import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { projectRoot, verifyBuildManifest } from './build-manifest.mjs';

class LaunchError extends Error {
 constructor(message) { super(message); this.exitCode = 2; }
}
const option = process.argv.find(value => value.startsWith('--port='));
const port = Number(option?.slice(7) || process.env.PORT || 5173);
const url = 'http://127.0.0.1:' + port;
async function health() {
 try {
  const response = await fetch(url + '/api/health', { signal: AbortSignal.timeout(800) });
  return response.ok ? await response.json() : null;
 } catch { return null; }
}
function assertService(state, buildId) {
 if (state?.app !== 'signal-lab') throw new LaunchError('Port ' + port + ' is used by another application. Choose another PORT or --port.');
 if (state.buildId !== buildId || state.webBuildId !== buildId || state.buildMatched !== true) throw new LaunchError('Signal Lab build mismatch on port ' + port + '. Running: ' + (state.buildId || 'unidentified') + '; current: ' + buildId + '. Close the previous course service or choose --port.');
}
async function occupied() {
 return await new Promise(resolve => {
  const socket = net.createConnection({ host: '127.0.0.1', port });
  const finish = value => { socket.destroy(); resolve(value); };
  socket.once('connect', () => finish(true));
  socket.once('error', () => finish(false));
  socket.setTimeout(800, () => finish(true));
 });
}
try {
 if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Node.js 24 or newer is required. See README.md.');
 if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be an integer between 1 and 65535.');
 const manifest = verifyBuildManifest();
 const current = await health();
 if (current) assertService(current, manifest.buildId);
 else {
  if (await occupied()) throw new LaunchError('Port ' + port + ' is occupied and did not return a Signal Lab health response. Choose another PORT or --port.');
  await mkdir(path.join(projectRoot, '.runtime'), { recursive: true });
  const suffix = port === 5173 ? '' : '-' + port;
  const out = await open(path.join(projectRoot, '.runtime/server' + suffix + '.log'), 'a');
  const err = await open(path.join(projectRoot, '.runtime/server' + suffix + '-error.log'), 'a');
  const child = spawn(process.execPath, [path.join(projectRoot, 'server/index.ts'), '--production'], {
   cwd: projectRoot, env: { ...process.env, PORT: String(port) }, detached: true, windowsHide: true,
   stdio: ['ignore', out.fd, err.fd],
  });
  let launchError;
  child.once('error', error => { launchError = error; });
  child.unref(); await out.close(); await err.close();
  let ready = false;
  for (let i = 0; i < 40; i++) {
   if (launchError) throw launchError;
   const state = await health();
   if (state) { assertService(state, manifest.buildId); ready = true; break; }
   await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw Error('Server did not start. See .runtime/server' + suffix + '-error.log.');
 }
 if (!process.argv.includes('--no-browser')) {
  if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '', url], { windowsHide: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' }).unref();
 }
 console.log('Signal Lab is ready: ' + url + ' · ' + manifest.buildId);
} catch (error) { console.error(error.message); process.exitCode = error.exitCode || 1; }
