import { cpSync, mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { cases, card, key } from '../lib/cases.mjs';
import { resolveLocal } from '../lib/resolve.mjs';
import { withReader } from '../lib/stdio.mjs';

const mode = process.argv[2];
assert.ok(['build','verify','replay'].includes(mode), 'choose build, verify or replay');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const original = join(root, 'pack');
const tmp = mkdtempSync(join(tmpdir(), 'clockfold-'));
const workspace = name => mkdirSync(join(tmp, name), {recursive:true}) || join(tmp,name);
const pkg = (id, bin) => join(root, 'node_modules','@knolo',id,'bin',bin+'.mjs');
const cli = pkg('cli','knolo'), box = pkg('box','knolo-box'), mcp = pkg('mcp','knolo-mcp');
const json = p => JSON.parse(readFileSync(p, 'utf8'));
const save = (p, obj) => writeFileSync(p,JSON.stringify(obj,null,2)+'\n');
const digest = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const settings = home => ({
  cwd: home,
  env: { HOME:home, USERPROFILE:home, PATH:process.env.PATH, TMPDIR:tmp, TEMP:tmp, TMP:tmp,
    ...(process.env.SystemRoot ? {SystemRoot:process.env.SystemRoot} : {}) }
});
function run(home, bin, ...args) {
  return execFileSync(process.execPath,[bin,...args],{
    ...settings(home),encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']
  }).trim();
}

function build(dest) {
  const pub = workspace('pub');
  const cfg = join(pub,'box.json');
  const skills = workspace('pub/skills');
  for (const row of cases) {
    assert.deepEqual(resolveLocal(row),row.expected);
    const dir = join(skills,row.id);
    mkdirSync(dir);
    writeFileSync(join(dir,'SKILL.md'),card(row));
  }
  run(pub,box,'init','--config',cfg,'--skills',skills,'--managed-skills',workspace('pub/empty'),'--agent','publisher');
  run(pub,box,'build','--config',cfg);
  const built = join(pub,'.knolo','box');
  const pins = json(join(built,'pins.json')).scopes;
  assert.deepEqual(Object.keys(pins), ['skills']);
  const {sha256,stateRoot} = pins.skills;
  const out = workspace('export');
  run(pub,box,'export','--config',cfg,'--out',out,'--license','Apache-2.0');
  copyFileSync(join(out,'skills.v5'),join(dest,'skills.v5'));
  copyFileSync(join(built,'policy.json'),join(dest,'policy.json'));
  save(join(dest,'pin.json'),{sha256,stateRoot});
}

async function exercise(dest) {
  const receiver = workspace('receiver');
  const image = join(dest,'skills.v5');
  const pin = json(join(dest,'pin.json'));
  assert.equal(digest(image),pin.sha256);
  const cfg = join(receiver,'mcp.json');
  run(receiver,cli,'verify',image);
  run(receiver,cli,'mount','add','sha256:'+pin.sha256,'--path',image,'--config',cfg,
    '--policy',join(dest,'policy.json'),'--id','skills','--agent','receiver','--audit-dir',workspace('receiver/audit'));
  const dir = join(dest,'receipts');
  mkdirSync(dir);
  await withReader(mcp,cfg,settings(receiver),async call => {
    for (const row of cases) {
      const found = await call('knolo_search',{query:key(row),imageIds:['skills']});
      const hit = found.hits[0];
      assert.equal(hit?.stateRoot,pin.stateRoot);
      const got = await call('knolo_get',{imageId:'skills',objectId:hit.objectId,stateRoot:hit.stateRoot});
      assert.ok(got.content.trim().endsWith(card(row).trim()), 'wrong source for '+row.id);
      const id = found.receipts[0].receiptId;
      assert.match(id,/^qr_[a-f0-9]+$/);
      run(receiver,cli,'receipt','export',id,'--config',cfg,'--redact','--out',join(dir,row.id+'.json'));
      console.log('MCP',row.id,id);
    }
  });
}

function verify(src, saveResults) {
  const check = workspace('check');
  const image = join(src,'skills.v5');
  const pin = json(join(src,'pin.json'));
  assert.equal(digest(image),pin.sha256);
  const record = {};
  for (const row of cases) {
    const path = join(src,'receipts',row.id+'.json');
    const bundle = json(path);
    assert.equal(bundle.pack.stateRoot,pin.stateRoot);
    assert.equal(bundle.pack.byteSha256,pin.sha256);
    const output = action => JSON.parse(run(check,cli,'receipt',action,path,'--pack',image));
    const verified = output('verify'), cited = output('cite');
    assert.equal(verified.ok,true);
    assert.equal(verified.decision,'allow');
    assert.equal(cited.bundleSha256,'sha256-' + digest(path));
    record[row.id] = {verify:verified,cite:cited};
    console.log('verified + cited', row.id, row.expected.status);
  }
  if (saveResults) save(join(src,'outputs.json'),record);
  else assert.deepEqual(record,json(join(src,'outputs.json')));
}

try {
  if (mode === 'verify') verify(original,false);
  else {
    const dest = workspace('rebuild');
    build(dest);
    if (mode === 'replay') {
      assert.deepEqual(json(join(dest,'pin.json')),json(join(original,'pin.json')));
      verify(original,false);
    }
    await exercise(dest);
    verify(dest,true);
    // Keep prior evidence intact if the build, MCP, or CLI checks fail.
    if (mode === 'build') cpSync(dest,original,{recursive:true});
  }
} finally {
  rmSync(tmp,{recursive:true,force:true});
}
