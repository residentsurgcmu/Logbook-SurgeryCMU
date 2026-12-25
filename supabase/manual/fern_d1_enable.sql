-- Requires the existing Fern wrapper. Preserve the Staff RPC and all stored reports.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF to_regprocedure('public.rcst_fern_import(text,jsonb,text)') IS NULL
 OR has_function_privilege('authenticated','public.rcst_manage(text,jsonb,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Check RCST installation'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.rcst_fern_import(p_action text,p_data jsonb DEFAULT '{}',p_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT rcst.manager() THEN RAISE EXCEPTION 'manager denied'; END IF;
 IF p_action='overview' THEN RETURN public.rcst_manage('overview','{}',NULL,false); END IF;
 IF p_action IS NULL OR p_action NOT IN ('preview','apply')
    OR coalesce(p_data->>'kind','') NOT IN ('baseline','essential','monthly')
 THEN RAISE EXCEPTION 'import only'; END IF;
 IF p_data->>'kind'='monthly' AND (
    p_data->>'expected' IS DISTINCT FROM '39' OR p_data->>'skipped' IS DISTINCT FROM '2'
    OR jsonb_array_length(p_data->'reports') IS DISTINCT FROM 37
    OR (SELECT count(DISTINCT x.month) FROM jsonb_to_recordset(p_data->'reports') x(month date))<>1)
 THEN RAISE EXCEPTION 'monthly scope'; END IF;
 RETURN public.rcst_manage(p_action,p_data,p_token,false);
END $$;
REVOKE ALL ON FUNCTION public.rcst_fern_import(text,jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.rcst_fern_import(text,jsonb,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
