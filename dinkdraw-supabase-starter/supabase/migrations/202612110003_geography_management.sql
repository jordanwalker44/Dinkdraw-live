BEGIN;
ALTER TABLE public.geographic_locations ALTER COLUMN city DROP NOT NULL;
ALTER TABLE public.tournament_geography ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE VIEW public.tournament_geography_report WITH (security_invoker=true) AS
SELECT t.id AS tournament_id,t.event_date,g.id AS geographic_location_id,g.venue_name,
 COALESCE(g.city,NULLIF(TRIM(t.city),'')) AS city,g.county,
 COALESCE(g.region,NULLIF(TRIM(t.region),'')) AS region,g.region_code,g.country,
 COALESCE(g.country_code,NULLIF(UPPER(TRIM(t.country_code)),'')) AS country_code,
 CASE WHEN g.id IS NOT NULL THEN g.source WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL OR NULLIF(TRIM(t.region),'') IS NOT NULL OR NULLIF(TRIM(t.city),'') IS NOT NULL THEN 'Organizer-supplied geography' ELSE NULL END AS geographic_data_source,
 CASE WHEN tg.geographic_location_id IS NOT NULL AND g.id IS NOT NULL THEN tg.verification_status WHEN g.id IS NOT NULL THEN 'unverified' WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL OR NULLIF(TRIM(t.region),'') IS NOT NULL OR NULLIF(TRIM(t.city),'') IS NOT NULL THEN 'unverified' ELSE 'unknown' END AS verification_status,
 COALESCE(tg.tournament_classification,'unclassified') AS tournament_classification,
 CASE WHEN tg.geographic_location_id IS NOT NULL THEN tg.match_method WHEN g.id IS NOT NULL THEN 'Organizer-specific alias match' WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL OR NULLIF(TRIM(t.region),'') IS NOT NULL OR NULLIF(TRIM(t.city),'') IS NOT NULL THEN 'Organizer-supplied geography' ELSE tg.match_method END AS match_method
FROM public.tournaments t LEFT JOIN public.tournament_geography tg ON t.id=tg.tournament_id
LEFT JOIN public.organizer_location_aliases ola ON ola.organizer_user_id=t.organizer_user_id AND ola.normalized_alias=LOWER(TRIM(t.location)) AND ola.verified=true AND tg.geographic_location_id IS NULL AND COALESCE(tg.verification_status,'unknown')='unknown' AND COALESCE(tg.tournament_classification,'unclassified')<>'test' AND NULLIF(TRIM(t.country_code),'') IS NULL AND NULLIF(TRIM(t.region),'') IS NULL AND NULLIF(TRIM(t.city),'') IS NULL
LEFT JOIN public.geographic_locations g ON g.id=COALESCE(tg.geographic_location_id,ola.geographic_location_id) AND (tg.geographic_location_id IS NOT NULL OR g.verification_status='verified');

CREATE OR REPLACE FUNCTION public.admin_assign_tournament_geography(
 p_tournament_ids uuid[], p_country_code text, p_country text,
 p_region text DEFAULT NULL, p_county text DEFAULT NULL, p_city text DEFAULT NULL,
 p_venue_name text DEFAULT NULL, p_verified boolean DEFAULT false
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_location_id uuid; v_count integer;
BEGIN
 IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF p_country_code IS NULL OR upper(trim(p_country_code)) !~ '^[A-Z]{2}$' OR NULLIF(trim(p_country),'') IS NULL THEN RAISE EXCEPTION 'A valid country is required'; END IF;
 IF COALESCE(cardinality(p_tournament_ids),0)=0 THEN RAISE EXCEPTION 'Select at least one tournament'; END IF;
 INSERT INTO public.geographic_locations(country_code,country,region,county,city,venue_name,source,verification_status)
 VALUES(upper(trim(p_country_code)),trim(p_country),NULLIF(trim(p_region),''),NULLIF(trim(p_county),''),NULLIF(trim(p_city),''),NULLIF(trim(p_venue_name),''),'Admin assignment',CASE WHEN p_verified THEN 'verified' ELSE 'unverified' END) RETURNING id INTO v_location_id;
 INSERT INTO public.tournament_geography(tournament_id,geographic_location_id,verification_status,match_method,updated_at)
 SELECT t.id,v_location_id,CASE WHEN p_verified THEN 'verified' ELSE 'unverified' END,'Manual admin assignment',now() FROM public.tournaments t WHERE t.id=ANY(p_tournament_ids)
 ON CONFLICT(tournament_id) DO UPDATE SET geographic_location_id=EXCLUDED.geographic_location_id,verification_status=EXCLUDED.verification_status,match_method=EXCLUDED.match_method,updated_at=now();
 GET DIAGNOSTICS v_count=ROW_COUNT;
 IF v_count=0 THEN RAISE EXCEPTION 'No matching tournaments found'; END IF;
 RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.admin_classify_tournaments(p_tournament_ids uuid[],p_classification text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_count integer;
BEGIN
 IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF p_classification IS NULL OR p_classification NOT IN ('production','test','unclassified') THEN RAISE EXCEPTION 'Invalid classification'; END IF;
 INSERT INTO public.tournament_geography(tournament_id,tournament_classification,classification_notes,updated_at)
 SELECT id,p_classification,'Classification updated by administrator',now() FROM public.tournaments WHERE id=ANY(p_tournament_ids)
 ON CONFLICT(tournament_id) DO UPDATE SET tournament_classification=EXCLUDED.tournament_classification,classification_notes=EXCLUDED.classification_notes,updated_at=now();
 GET DIAGNOSTICS v_count=ROW_COUNT; RETURN v_count;
END; $$;

CREATE OR REPLACE FUNCTION public.admin_get_tournament_geography()
RETURNS SETOF public.tournament_geography_report
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
 IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
 END IF;
 RETURN QUERY SELECT * FROM public.tournament_geography_report;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_tournament_player_usage()
RETURNS TABLE(tournament_id uuid, organizer_user_id uuid, player_count bigint, registered_player_count bigint, guest_player_count bigint, claimed_user_ids uuid[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT t.id,t.organizer_user_id,COUNT(tp.tournament_id)::bigint,COUNT(DISTINCT tp.claimed_by_user_id)::bigint,
 COUNT(tp.tournament_id) FILTER (WHERE tp.claimed_by_user_id IS NULL)::bigint,
 COALESCE(ARRAY_AGG(DISTINCT tp.claimed_by_user_id) FILTER (WHERE tp.claimed_by_user_id IS NOT NULL),ARRAY[]::uuid[])
 FROM public.tournaments t LEFT JOIN public.tournament_players tp ON tp.tournament_id=t.id
 WHERE t.started_at IS NOT NULL OR t.status IN ('started','completed')
 GROUP BY t.id,t.organizer_user_id;
END; $$;

REVOKE ALL ON FUNCTION public.admin_assign_tournament_geography(uuid[],text,text,text,text,text,text,boolean), public.admin_classify_tournaments(uuid[],text), public.admin_get_tournament_geography(), public.admin_get_tournament_player_usage() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_tournament_geography(uuid[],text,text,text,text,text,text,boolean), public.admin_classify_tournaments(uuid[],text), public.admin_get_tournament_geography(), public.admin_get_tournament_player_usage() TO authenticated;
REVOKE ALL ON public.tournament_geography_report FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tournament_geography_report TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.geographic_locations,public.location_aliases,public.organizer_location_aliases,public.tournament_geography,public.admin_users FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.admin_users TO authenticated;
COMMIT;
