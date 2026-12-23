-- Apply as one transaction after the closed 4H.1 installation.
SET LOCAL lock_timeout='3s';
DO $$
BEGIN
 IF obj_description('rcst'::regnamespace,'pg_namespace') IS DISTINCT FROM 'RCST 4G manual v1'
 OR (SELECT count(*) FROM rcst.permission WHERE capability='manage')<>1
 OR (SELECT count(*) FROM rcst.identity_map WHERE resident_id IS NOT NULL)<>37
 OR (SELECT count(*) FROM rcst.identity_map WHERE match_kind='withdrawn')<>2
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='rcst'::regnamespace AND relkind='r' AND relrowsecurity)<>13
 THEN RAISE EXCEPTION 'RCST prerequisites changed'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.rcst_open_logbook(uuid,integer),public.rcst_manage(text,jsonb,text,boolean)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.rcst_fern_import(p_action text,p_data jsonb DEFAULT '{}',p_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT rcst.manager() THEN RAISE EXCEPTION 'manager denied'; END IF;
 IF p_action='overview' THEN RETURN public.rcst_manage('overview','{}',NULL,false); END IF;
 IF p_action IS NULL OR p_action NOT IN ('preview','apply')
    OR coalesce(p_data->>'kind','') NOT IN ('baseline','essential')
 THEN RAISE EXCEPTION 'import only'; END IF;
 RETURN public.rcst_manage(p_action,p_data,p_token,false);
END $$;
REVOKE ALL ON FUNCTION public.rcst_fern_import(text,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rcst_fern_import(text,jsonb,text) TO authenticated;
DO $$
BEGIN
 IF EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) r
  WHERE has_schema_privilege(r,'rcst','USAGE')
  OR has_function_privilege(r,'public.rcst_open_logbook(uuid,integer)','EXECUTE')
  OR has_function_privilege(r,'public.rcst_manage(text,jsonb,text,boolean)','EXECUTE')
  OR has_function_privilege(r,'public.rcst_fern_import(text,jsonb,text)','EXECUTE')<>(r='authenticated'))
 THEN RAISE EXCEPTION 'unexpected RCST permissions'; END IF;
END $$;
