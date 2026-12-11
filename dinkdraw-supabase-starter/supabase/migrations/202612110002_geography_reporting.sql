BEGIN;
CREATE TABLE IF NOT EXISTS public.geographic_locations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_name text, city text NOT NULL, county text, region text, region_code text, country text NOT NULL, country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'), source text NOT NULL, source_reference text, verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified','unverified','unknown')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.location_aliases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), geographic_location_id uuid NOT NULL REFERENCES public.geographic_locations(id), alias text NOT NULL, normalized_alias text GENERATED ALWAYS AS (lower(trim(alias))) STORED, verified boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(normalized_alias, geographic_location_id)
);
CREATE TABLE IF NOT EXISTS public.tournament_geography (
 tournament_id uuid PRIMARY KEY REFERENCES public.tournaments(id) ON DELETE CASCADE, geographic_location_id uuid REFERENCES public.geographic_locations(id), match_method text, verification_status text NOT NULL DEFAULT 'unknown' CHECK (verification_status IN ('verified','unverified','unknown')), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tournament_geography ADD COLUMN IF NOT EXISTS tournament_classification text NOT NULL DEFAULT 'unclassified' CHECK (tournament_classification IN ('production','test','unclassified'));
ALTER TABLE public.tournament_geography ADD COLUMN IF NOT EXISTS classification_notes text;
CREATE TABLE IF NOT EXISTS public.organizer_location_aliases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organizer_user_id uuid NOT NULL, geographic_location_id uuid NOT NULL REFERENCES public.geographic_locations(id), alias text NOT NULL, normalized_alias text GENERATED ALWAYS AS (lower(trim(alias))) STORED, verified boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organizer_user_id, normalized_alias)
);
CREATE INDEX IF NOT EXISTS idx_geo_country ON public.geographic_locations(country_code);
CREATE INDEX IF NOT EXISTS idx_geo_region ON public.geographic_locations(country_code, region_code);
CREATE INDEX IF NOT EXISTS idx_geo_city ON public.geographic_locations(city);
CREATE INDEX IF NOT EXISTS idx_location_alias ON public.location_aliases(normalized_alias);
CREATE INDEX IF NOT EXISTS idx_tournament_geo_location ON public.tournament_geography(geographic_location_id);
ALTER TABLE public.geographic_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_geography ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_location_aliases ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE VIEW public.tournament_geography_report WITH (security_invoker = true) AS
SELECT t.id AS tournament_id,t.event_date,g.id AS geographic_location_id,g.venue_name,
 COALESCE(g.city,NULLIF(TRIM(t.city),'')) AS city,g.county,
 COALESCE(g.region,NULLIF(TRIM(t.region),'')) AS region,g.region_code,g.country,
 COALESCE(g.country_code,NULLIF(UPPER(TRIM(t.country_code)),'')) AS country_code,
 CASE WHEN g.id IS NOT NULL THEN g.source WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL THEN 'Organizer-supplied geography' ELSE NULL END AS geographic_data_source,
 CASE WHEN tg.geographic_location_id IS NOT NULL THEN tg.verification_status WHEN g.id IS NOT NULL THEN 'unverified' WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL THEN 'unverified' ELSE COALESCE(tg.verification_status,'unknown') END AS verification_status,
 COALESCE(tg.tournament_classification,'unclassified') AS tournament_classification,
 CASE WHEN tg.geographic_location_id IS NOT NULL THEN tg.match_method WHEN g.id IS NOT NULL THEN 'Organizer-specific alias match' WHEN NULLIF(TRIM(t.country_code),'') IS NOT NULL THEN 'Organizer-supplied geography' ELSE tg.match_method END AS match_method
FROM public.tournaments t
LEFT JOIN public.tournament_geography tg ON t.id=tg.tournament_id
LEFT JOIN public.organizer_location_aliases ola ON ola.organizer_user_id=t.organizer_user_id AND ola.normalized_alias=LOWER(TRIM(t.location)) AND ola.verified=true AND tg.geographic_location_id IS NULL AND COALESCE(tg.verification_status,'unknown')='unknown' AND COALESCE(tg.tournament_classification,'unclassified')<>'test' AND NULLIF(TRIM(t.country_code),'') IS NULL AND NULLIF(TRIM(t.region),'') IS NULL AND NULLIF(TRIM(t.city),'') IS NULL
LEFT JOIN public.geographic_locations g ON g.id=COALESCE(tg.geographic_location_id,ola.geographic_location_id) AND g.verification_status='verified';
REVOKE ALL ON public.tournament_geography_report FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tournament_geography_report TO service_role;
CREATE OR REPLACE FUNCTION public.admin_get_tournament_geography()
RETURNS SETOF public.tournament_geography_report LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT * FROM public.tournament_geography_report;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_get_tournament_geography() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_tournament_geography() TO authenticated;
COMMIT;
