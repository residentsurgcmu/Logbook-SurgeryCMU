// Boot a disposable Vite server. Never reuse a running development or production site.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const temp = await mkdtemp(join(tmpdir(), 'rc-browser-'));
const suites = ['my-space', 'qr-routing', 'password-confirmation', 'admin-followup',
  'assessment-inbox', 'friday-discussion', 'communications'];
const selected = process.argv.slice(2);
if (selected.some(s => !suites.includes(s))) throw Error('Unknown browser suite');
const output = resolve('qa-results/ui');
await mkdir(output, {recursive:true});
let server;
const failures = [];
try {
  server = await createServer({
    configFile:false, envDir:false, cacheDir:join(temp, 'vite'),
    define:{
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://fixture.supabase.co'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('synthetic-fixture-key'),
      'import.meta.env.VITE_ALLOWED_STAGING_PROJECT_REF': JSON.stringify('fixture'),
      'import.meta.env.VITE_RC_SUPPORT_MAILBOX': JSON.stringify('true'),
      'import.meta.env.VITE_RC_MONTHLY_PUSH_PUBLIC_KEY': JSON.stringify('B'+'A'.repeat(86))
    },
    server:{host:'127.0.0.1',port:0,hmr:false},
    optimizeDeps:{entries:['index.html','tests/*browser.html','tests/support/*.jsx'],include:['react','react-dom/client']},
  });
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  for (const name of selected.length ? selected : suites) {
    console.log('Running browser suite', name);
    const env = { ...process.env, RC_TEST_ORIGIN:origin, RC_FIXTURE_HOST:"fixture.supabase.co", RC_SCREENSHOT_DIR:join(output,name) };
    const child = spawn(process.execPath,['tests/'+name+'.browser.mjs'],{stdio:'inherit',env,timeout:240000});
    const code = await new Promise((resolve,reject) => child.once('error',reject).once('exit',resolve));
    if (code!==0) failures.push(name);
  }
} finally {
  await server?.close();
  await rm(temp,{recursive:true,force:true});
}
if (failures.length) throw Error('Browser suites failed: '+failures.join(', '));
