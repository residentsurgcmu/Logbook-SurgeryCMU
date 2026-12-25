// Local only. Run with the same RCST_INSTALL_SQL as monthly-v3-db.mjs.
import {setup} from './monthly-v3-db.mjs'
import {prepare} from '../src/features/rcst/prepare.mjs'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const {db,login,scalar,office,a,officeRPC,log,res}=await setup()
const script=async file=>db.exec(await readFile(new URL('../supabase/manual/'+file+'.sql',import.meta.url),'utf8'))
try{
 await db.exec(`reset role;
 insert into rcst.permission values ('${office}','manage');
 insert into resident_user_roles select gen_random_uuid(),'resident',true from generate_series(1,36);
 insert into resident_profiles(user_id,full_name) select user_id,'Example' from resident_user_roles where user_id not in (select user_id from resident_profiles);
 insert into rcst.identity_map(rcst_id,resident_id,source_name,match_kind) select (100+row_number() over())::text,user_id,'Example','exact' from resident_profiles where full_name='Example';
 insert into rcst.identity_map(rcst_id,source_name,match_kind) values('137','Left','withdrawn'),('138','Left','withdrawn');
 update rcst.report set read_at='2026-12-01';
 insert into rcst.import_log(batch_id,action,actor,reason) select id,'apply','${office}','test' from rcst.batch;`)
 await db.exec('begin')
 await script('rcst_fern_only')
 await db.exec('commit;grant execute on function public.rcst_open_logbook(uuid,integer) to authenticated;set role authenticated')
 const call=(act='overview',data={},token=null)=>scalar('select public.rcst_fern_import($1,$2,$3)',[act,JSON.stringify(data),token])
 await login(office)
 const mapping=(await call()).mapping
 const raw={format:'RCST-local-0.3',mode:'all',complete:true,updated:'2026-12-26T00:00:00Z',period:{be:2569,month:12},extra:true,expected:39,processed:39,done:mapping.map(({id,name})=>({id,name,found:1,pages:1,rows:[{id,name,date:'1/12/69',sequence:1,procedure:'LC',role:'Surgeon',teacher:'Demo',diagnosis:'Sample',outcome:'',pathology:''}]}))}
 const data=prepare(raw,mapping)
 assert.equal(data.skipped,2)
 assert.throws(()=>prepare({...raw,complete:false},mapping))
 await assert.rejects(call('preview',data),/import only/)
 const round=(await officeRPC([{resident:res,unit:'Upper GI',education:office,roster:[a],coordinator:a}])).opened[0].id
 await login(a);assert.equal((await log(round)).found,1)
 await db.exec('reset role');await script('fern_d1_enable');await db.exec('set role authenticated')
 await assert.rejects(call('preview',data),/manager denied/)
 await login(office)
 await assert.rejects(call('preview',{...data,reports:data.reports.slice(1)}),/monthly scope/)
 const noClinical=prepare({...raw,extra:false},mapping)
 const loss=await call('preview',noClinical)
 assert.equal(loss.loss,1)
 await assert.rejects(call('apply',noClinical,loss.token),/consent/)
 const preview=await call('preview',data)
 assert.equal(preview.changes.length,37)
 assert.equal(preview.changes.filter(c=>c.pinned).length,1)
 await assert.rejects(call('apply',data,'wrong'),/consent/)
 await call('apply',data,preview.token)
 await assert.rejects(call('preview',data),/duplicate/)
 await assert.rejects(call('preview',prepare({...raw,updated:'2026-12-24T00:00:00Z'},mapping)),/stale/)
 assert.equal((await call()).reports.length,37)
 await db.exec('reset role');await script('fern_d1_rollback');await db.exec('set role authenticated')
 await assert.rejects(call('preview',data),/import only/)
 assert.equal((await call()).reports.length,37)
 await login(a);assert.equal((await log(round)).ops[0].diagnosis,'Gallstones')
 console.log('PASS D1 full monthly import, scope, permissions, stale, duplicate, loss, preview, rollback, pin')
}finally{await db.close()}
