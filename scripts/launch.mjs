import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const url = 'http://127.0.0.1:5173';
async function health() { try { return await (await fetch(url + '/api/health', { signal: AbortSignal.timeout(800) })).json(); } catch { return null; } }
try {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js 24 or newer is required. See README.md.');
  const current = await health();
  if (current && current.app !== 'signal-lab') throw new Error('Port 5173 is used by another application. Set PORT manually.');
  if (!current) {
    await mkdir(path.join(root, '.runtime'), { recursive: true });
    const out = await open(path.join(root, '.runtime/server.log'), 'a');
    const err = await open(path.join(root, '.runtime/server-error.log'), 'a');
    const child = spawn(process.execPath, [path.join(root, 'server/index.ts'), '--production'], { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', out.fd, err.fd] });
    child.unref(); await out.close(); await err.close();
    let ready = false;
    for (let i = 0; i < 40; i++) { const state = await health(); if (state?.app === 'signal-lab') { ready = true; break; } await new Promise(resolve => setTimeout(resolve, 250)); }
    if (!ready) throw new Error('Server did not start. See .runtime/server-error.log');
  }
  if (!process.argv.includes('--no-browser')) {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '', url], { windowsHide: true, stdio: 'ignore' }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' }).unref();
  }
  console.log(`Signal Lab is ready: ${url}`);
} catch (e) { console.error(e.message); process.exitCode = 1; }
