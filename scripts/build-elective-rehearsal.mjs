import { build } from "vite";
import { copyFile, mkdir, readFile, readdir, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { accountHelpers, rehearsalMigrations } from "../tests/support/elective-rehearsal.mjs";

// Separate synthetic QA entry point. Never included in the production Vite build.
const root = fileURLToPath(new URL("../", import.meta.url));
const outDir = path.resolve(process.argv[2] || path.join(root,"preview-dist","elective"));
const pkg = path.join(root,"node_modules/@electric-sql/pglite/dist");
const read = file => readFile(path.join(root,file),"utf8");
const fixtures = {
  bootstrap: await read("tests/support/supabase-grants-bootstrap.sql"),
  helpers: accountHelpers(await read("supabase/migrations/20261018090000_accounts_piece1_edit_deactivate.sql")),
  migration: (await Promise.all(rehearsalMigrations.map(read))).join("\n"),
};
await build({ root, publicDir:false, envDir:false, configFile:false,
  plugins:[{ name:"elective-test-fixtures",
    resolveId(id) {
      if (id === "virtual:elective-fixtures") return "\0" + id;
    },
    load(id) { if (id === "\0virtual:elective-fixtures") return Object.entries(fixtures).map(([k,v]) => "export const " + k + "=" + JSON.stringify(v)).join(";\n"); },
  }],
  build:{outDir, emptyOutDir:false, rolldownOptions:{input:path.join(root,"tests/elective-rehearsal.html")}},
});
await rename(path.join(outDir,"tests/elective-rehearsal.html"),path.join(outDir,"index.html"));
await mkdir(path.join(outDir,"fonts"),{recursive:true});
await copyFile(path.join(root,"public/fonts/NotoSansThai.ttf"),path.join(outDir,"fonts/NotoSansThai.ttf"));
await copyFile(path.join(root,"public/rc-relay-v1.svg"),path.join(outDir,"rc-relay-v1.svg"));
await copyFile(path.join(root,"public/rc-relay-v1-152.png"),path.join(outDir,"rc-relay-v1-152.png"));
await mkdir(path.join(outDir,"db"),{recursive:true});
await copyFile(path.join(pkg,"../LICENSE"),path.join(outDir,"db/LICENSE"));
for (const name of await readdir(pkg)) {
  if (/^(index\.js|chunk-[\w-]+\.js|pglite\.(js|wasm|data)|initdb\.(wasm|js))$/.test(name)) {
    await copyFile(path.join(pkg,name),path.join(outDir,"db",name));
  }
}
