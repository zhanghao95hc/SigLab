import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const projectRoot = path.resolve(import.meta.dirname, '..');
const inputs = ['package.json', 'package-lock.json', 'index.html', 'tsconfig.json', 'vite.config.ts', 'scripts/build-info.mjs', 'scripts/build-manifest.mjs'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const textExtensions = new Set(['.ts','.tsx','.js','.mjs','.cjs','.css','.json','.html','.md','.yml','.yaml','.sh','.ps1','.cmd','.bat']);
function sourceDigest(file, bytes) {
 // Match Git's text normalization while preserving binary inputs byte for byte.
 return digest(textExtensions.has(path.extname(file)) ? Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n')) : bytes);
}
function filesIn(root, folder, skip = []) {
 const files = [];
 for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
  const relative = folder + '/' + entry.name;
  if (skip.includes(relative)) continue;
  if (entry.isDirectory()) files.push(...filesIn(root, relative, skip));
  else if (entry.isFile()) files.push(relative);
 }
 return files;
}
export function sourceFingerprint(root = projectRoot) {
 const paths = [...filesIn(root, 'src', ['src/buildInfo.ts']), ...filesIn(root, 'server'), ...inputs].sort();
 const sources = paths.map(file => ({ path: file, sha256: sourceDigest(file, fs.readFileSync(path.join(root, file))) }));
 const hash = createHash('sha256');
 for (const file of sources) hash.update(file.path + '\0' + file.sha256 + '\n');
 return { buildId: hash.digest('hex').slice(0, 24), sources };
}
function identity(root) {
 const generated = fs.readFileSync(path.join(root, 'src/buildInfo.ts'), 'utf8');
 const buildId = generated.match(/buildId = '([a-f0-9]{24})'/)?.[1];
 const courseVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
 if (!buildId || !generated.includes("courseVersion = '" + courseVersion + "'")) throw Error('Build identity is missing. Run npm run build.');
 return { buildId, courseVersion };
}
function distFiles(root) {
 return filesIn(root, 'dist', ['dist/build-manifest.json']).sort().map(file => {
  const bytes = fs.readFileSync(path.join(root, file));
  return { path: file.slice(5), bytes: bytes.length, sha256: digest(bytes) };
 });
}
export function writeBuildManifest(root = projectRoot) {
 const generated = identity(root), source = sourceFingerprint(root);
 if (generated.buildId !== source.buildId) throw Error('Source changed while building. Run npm run build again.');
 const manifest = { format: 'signal-lab-build', version: 1, sourceNormalization: 'git-lf-v1', ...generated, sources: source.sources, files: distFiles(root) };
 if (!manifest.files.some(file => file.path === 'index.html')) throw Error('Web build is missing dist/index.html.');
 fs.writeFileSync(path.join(root, 'dist/build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
 return manifest;
}
export function verifyBuildManifest(root = projectRoot) {
 let manifest;
 try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/build-manifest.json'), 'utf8')); }
 catch { throw Error('Web build manifest is missing. Run npm run build before starting or packaging.'); }
 const generated = identity(root), source = sourceFingerprint(root);
 if (manifest.format !== 'signal-lab-build' || manifest.version !== 1 || manifest.sourceNormalization !== 'git-lf-v1' || manifest.buildId !== generated.buildId ||
     manifest.courseVersion !== generated.courseVersion || manifest.buildId !== source.buildId ||
     JSON.stringify(manifest.sources) !== JSON.stringify(source.sources)) throw Error('Web build is stale. Run npm run build before starting or packaging.');
 if (JSON.stringify(manifest.files) !== JSON.stringify(distFiles(root))) throw Error('Web assets differ from the build manifest. Run npm run build.');
 return manifest;
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
 try {
  const manifest = process.argv.includes('--write') ? writeBuildManifest() : verifyBuildManifest();
  console.log('Verified Signal Lab ' + manifest.courseVersion + ' · ' + manifest.buildId);
 } catch (error) { console.error(error.message); process.exitCode = 1; }
}
