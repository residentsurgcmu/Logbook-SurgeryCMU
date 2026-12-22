import assert from 'node:assert/strict';
import {validateGrantsMatrix} from '../data-api-grants-matrix.mjs';

// Called only with the in-memory DB populated by test-data-api-grants.
export async function checkAccess(db, read) {
  const sql = await read('supabase/manual/release_access_check.sql');
  const fix = await read('supabase/manual/review_legacy_web_grants.sql');
  const matrix = await read('supabase/manual/data_api_grants_check.sql');
  const required = [
    'tables_missing_rls','anonymous_table_grants','signed_in_maintenance_grants',
    'private_direct_access','web_role_bypass_rls','anonymous_definer',
    'signed_in_definer_missing_path','missing_required_rpc','anonymous_or_worker_rpc',
    'storage_without_rls','public_storage_buckets',
  ].sort();
  const check = async tx=>{
    const {rows}=await tx.query(sql);
    assert.deepEqual(rows.map(r=>r.check_name).sort(),required);
    return rows.filter(row=>row.exceptions!==0);
  };
  assert.deepEqual(await check(db),[]);
  await db.exec('begin');
  try {
    // Reproduce only historical grants on synthetic, unpopulated application tables.
    await db.exec(`grant all on table
      public.resident_assessment_scores,public.resident_assessments,
      public.resident_round_attendance,public.resident_round_sessions,
      public.resident_evaluator_assignments,public.resident_template_criteria,
      public.resident_template_definitions to anon,authenticated`);
    const detected=await check(db);
    assert.deepEqual(Object.fromEntries(detected.map(row=>[row.check_name,row.exceptions])),
      {anonymous_table_grants:7,signed_in_maintenance_grants:7});
    for (let repeat=0; repeat<2; repeat++) {
      await db.exec(fix);
      assert.deepEqual(await check(db),[]);
      assert.ok(validateGrantsMatrix((await db.query(matrix)).rows).every(row=>row.ok));
    }
  } finally {await db.exec('rollback');}
  console.log('PASS 11 release checks and offline rehearsal of the legacy ACL adjustment');
}
