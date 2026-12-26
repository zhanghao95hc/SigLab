import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sourceFingerprint, writeBuildManifest, verifyBuildManifest, projectRoot } from './build-manifest.mjs';
function fixture() {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'siglab-build-'));
 fs.mkdirSync(path.join(root, 'src')); fs.mkdirSync(path.join(root, 'server')); fs.mkdirSync(path.join(root, 'scripts')); fs.mkdirSync(path.join(root, 'dist/assets'), { recursive: true });
 fs.writeFileSync(path.join(root, 'src/app.ts'), 'export const example = 1;'); fs.writeFileSync(path.join(root, 'server/index.ts'), 'export const server = 1;');
 for (const file of ['package.json','package-lock.json','index.html','tsconfig.json','vite.config.ts','scripts/build-info.mjs','scripts/build-manifest.mjs']) fs.copyFileSync(path.join(projectRoot,file), path.join(root,file));
 const { buildId } = sourceFingerprint(root), version = JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
 fs.writeFileSync(path.join(root,'src/buildInfo.ts'), "export const buildId = '" + buildId + "';\nexport const courseVersion = '" + version + "';\n");
 fs.writeFileSync(path.join(root,'dist/index.html'), '<script src="/assets/app.js"></script>'); fs.writeFileSync(path.join(root,'dist/assets/app.js'), 'console.log(1)');
 writeBuildManifest(root); return root;
}
test('fingerprints include dependency lock, entry HTML and compiler/bundler configuration', () => {
 for (const file of ['package-lock.json','index.html','tsconfig.json','vite.config.ts']) {
  const root = fixture();
  try { assert.ok(verifyBuildManifest(root)); fs.appendFileSync(path.join(root,file),'\n'); assert.throws(()=>verifyBuildManifest(root),/stale/); }
  finally { fs.rmSync(root,{recursive:true}); }
 }
});
test('manifest verifies every dist file and detects extra, changed and missing assets', () => {
 for (const action of ['add','change','remove']) {
  const root=fixture();
  try { const file=path.join(root,'dist/assets/app.js'); if(action==='add')fs.writeFileSync(path.join(root,'dist/assets/extra.js'),'extra');else if(action==='remove')fs.unlinkSync(file);else fs.appendFileSync(file,';');assert.throws(()=>verifyBuildManifest(root),/assets differ/); }
  finally { fs.rmSync(root,{recursive:true}); }
 }
});
test('a source edit or mismatched generated identity prevents release validation', () => {
 const root=fixture();try {fs.appendFileSync(path.join(root,'server/index.ts'),'\n');assert.throws(()=>verifyBuildManifest(root),/stale/);assert.throws(()=>writeBuildManifest(root),/changed while building/);}finally{fs.rmSync(root,{recursive:true});}
});
test('Git-managed text has a stable fingerprint across LF and CRLF checkouts while binaries remain exact', () => {
 const root=fixture();
 try {
  const before=sourceFingerprint(root);
  for(const file of before.sources){const target=path.join(root,file.path);fs.writeFileSync(target,fs.readFileSync(target,'utf8').replace(/\r?\n/g,'\r\n'));}
  assert.equal(sourceFingerprint(root).buildId,before.buildId);
  assert.equal(verifyBuildManifest(root).buildId,before.buildId);
  const image=path.join(root,'src/image.png');fs.writeFileSync(image,Buffer.from([0,13,10,255]));
  const binaryId=sourceFingerprint(root).buildId;fs.writeFileSync(image,Buffer.from([0,10,255]));
  assert.notEqual(sourceFingerprint(root).buildId,binaryId);
 } finally {fs.rmSync(root,{recursive:true});}
});

test('direct production server and launcher reject stale or missing web assets before opening a database',()=>{
 const root=fixture();
 try {
  for(const folder of ['src','server']) fs.cpSync(path.join(projectRoot,folder),path.join(root,folder),{recursive:true});
  fs.copyFileSync(path.join(projectRoot,'scripts/launch.mjs'),path.join(root,'scripts/launch.mjs'));
  const {buildId}=sourceFingerprint(root);
  const identity=path.join(root,'src/buildInfo.ts');
  fs.writeFileSync(identity,fs.readFileSync(identity,'utf8').replace(/buildId = '[a-f0-9]+'/,"buildId = '"+buildId+"'"));
  writeBuildManifest(root);
  const data=path.join(root,'test-data');
  for(const [file,error] of [['dist/assets/app.js',/assets differ/],['src/app.ts',/stale/],['dist/build-manifest.json',/manifest is missing/]]){
   if(file.includes('manifest'))fs.unlinkSync(path.join(root,file));else fs.appendFileSync(path.join(root,file),'\n');
   for(const args of [['server/index.ts','--production'],['scripts/launch.mjs','--no-browser','--port=5307']]){
    const result=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,PORT:'0',SIGNAL_LAB_DATA:data,SIGNAL_LAB_RUNTIME:data},timeout:10000,encoding:'utf8',windowsHide:true});
    assert.ifError(result.error);
    assert.ok(result.status>0);assert.match(result.stderr,error);assert.ok(!fs.existsSync(data));
   }
  }
 }finally{fs.rmSync(root,{recursive:true});}
});
