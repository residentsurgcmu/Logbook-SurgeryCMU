-- Candidate for separate DBA review. Not part of migrations or a deploy.
-- Restrict the seven legacy table ACLs to the repository's explicit grants.
-- Record the original ACLs and verify both read-only matrices first. Abort
-- on drift. Re-check in the same transaction before committing manually.
-- Run all statements together in an operator-controlled transaction.
revoke all privileges on table
  public.resident_assessment_scores, public.resident_assessments,
  public.resident_round_attendance, public.resident_round_sessions,
  public.resident_evaluator_assignments, public.resident_template_criteria,
  public.resident_template_definitions from anon;
revoke insert,update,delete,truncate,references,trigger on table
  public.resident_assessment_scores, public.resident_assessments,
  public.resident_round_attendance, public.resident_round_sessions from authenticated;
revoke delete,truncate,references,trigger on table
  public.resident_evaluator_assignments, public.resident_template_criteria,
  public.resident_template_definitions from authenticated;
do $$
begin
  if current_setting('server_version_num')::integer >= 170000 then
    execute 'revoke maintain on table
      public.resident_assessment_scores, public.resident_assessments,
      public.resident_round_attendance, public.resident_round_sessions,
      public.resident_evaluator_assignments, public.resident_template_criteria,
      public.resident_template_definitions from authenticated';
  end if;
end $$;
