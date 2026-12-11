BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS idx_geographic_locations_unique_normalized ON public.geographic_locations USING btree (upper(TRIM(BOTH FROM country_code)), lower(TRIM(BOTH FROM COALESCE(region, ''::text))), lower(TRIM(BOTH FROM COALESCE(county, ''::text))), lower(TRIM(BOTH FROM COALESCE(city, ''::text))), lower(TRIM(BOTH FROM COALESCE(venue_name, ''::text))));

CREATE OR REPLACE FUNCTION public.admin_assign_tournament_geography(p_tournament_ids uuid[], p_country_code text, p_country text, p_region text DEFAULT NULL::text, p_county text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_venue_name text DEFAULT NULL::text, p_verified boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_location_id uuid;
    v_count integer;
BEGIN
    IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
    END IF;
    IF p_country_code IS NULL
       OR UPPER(TRIM(p_country_code)) !~ '^[A-Z]{2}$'
       OR NULLIF(TRIM(p_country), '') IS NULL THEN
        RAISE EXCEPTION 'A valid country is required';
    END IF;
    IF COALESCE(cardinality(p_tournament_ids), 0) = 0 THEN
        RAISE EXCEPTION 'Select at least one tournament';
    END IF;
    INSERT INTO public.geographic_locations AS existing (
        country_code, country, region, county, city, venue_name, source, verification_status
    )
    VALUES (
        UPPER(TRIM(p_country_code)), TRIM(p_country),
        NULLIF(TRIM(p_region), ''), NULLIF(TRIM(p_county), ''),
        NULLIF(TRIM(p_city), ''), NULLIF(TRIM(p_venue_name), ''),
        'Admin assignment',
        CASE WHEN p_verified THEN 'verified' ELSE 'unverified' END
    )
    ON CONFLICT (
        (UPPER(TRIM(country_code))),
        (LOWER(TRIM(COALESCE(region, '')))),
        (LOWER(TRIM(COALESCE(county, '')))),
        (LOWER(TRIM(COALESCE(city, '')))),
        (LOWER(TRIM(COALESCE(venue_name, ''))))
    )
    DO UPDATE SET
        verification_status = CASE
            WHEN existing.verification_status = 'verified' THEN 'verified'
            WHEN EXCLUDED.verification_status = 'verified' THEN 'verified'
            ELSE existing.verification_status
        END,
        source = CASE
            WHEN existing.verification_status <> 'verified'
                 AND EXCLUDED.verification_status = 'verified' THEN 'Admin assignment'
            ELSE existing.source
        END
    RETURNING id INTO v_location_id;
    INSERT INTO public.tournament_geography (
        tournament_id, geographic_location_id, verification_status, match_method, updated_at
    )
    SELECT t.id, v_location_id,
        CASE WHEN p_verified THEN 'verified' ELSE 'unverified' END,
        'Manual admin assignment', now()
    FROM public.tournaments t
    WHERE t.id = ANY(p_tournament_ids)
    ON CONFLICT (tournament_id)
    DO UPDATE SET
        geographic_location_id = EXCLUDED.geographic_location_id,
        verification_status = EXCLUDED.verification_status,
        match_method = EXCLUDED.match_method,
        updated_at = now();
    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count = 0 THEN
        RAISE EXCEPTION 'No matching tournaments found';
    END IF;
    RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_assign_tournament_geography(uuid[],text,text,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_tournament_geography(uuid[],text,text,text,text,text,text,boolean) TO authenticated;
COMMIT;
