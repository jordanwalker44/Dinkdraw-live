BEGIN;
CREATE OR REPLACE FUNCTION public.admin_get_account_growth()
 RETURNS TABLE(registration_date date, new_accounts bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF public.is_dinkdraw_admin() IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Access denied'
        USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT
        (u.created_at AT TIME ZONE 'UTC')::date,
        COUNT(*)::bigint
    FROM auth.users u
    GROUP BY 1
    ORDER BY 1;
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_get_account_growth() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_account_growth() TO authenticated;
COMMIT;
