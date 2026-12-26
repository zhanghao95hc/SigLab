import { spawn, execFile } from 'node:child_process';
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify, parseArgs } from 'node:util';
import { verifyBuildManifest } from './scripts/build-manifest.mjs';
const { buildId } = verifyBuildManifest();

const run = promisify(execFile);
process.title = 'Signal Lab';
const host = '127.0.0.1';
const [engine, ...args] = process.argv.slice(2);
const noBrowser = args.includes('--no-browser');
let logPath;

async function readHealth(origin) {
  try {
    const response = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(500), redirect: 'error' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function portInUse(port) {
  return new Promise(resolve => {
    const socket = createConnection({ host, port, timeout: 500 });
    const finish = busy => { socket.destroy(); resolve(busy); };
    socket.once('connect', () => finish(true));
    socket.once('error', error => finish(error.code !== 'ECONNREFUSED'));
    socket.once('timeout', () => finish(true));
  });
}

async function openCourse(origin) {
  if (!noBrowser) await run('/usr/bin/open', [origin], { timeout: 5000 });
}

async function launch() {
  const { values } = parseArgs({ args: args.filter(arg => !arg.startsWith('-psn_')), options: {
    port: { type: 'string', default: '5173' }, 'no-browser': { type: 'boolean' },
  } });
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port < 1024 || port > 65535) throw Error('端口需要是 1024 到 65535 之间的整数。');
  const origin = `http://${host}:${port}`;
  const matches = health => health?.app === 'signal-lab' && health.buildId === buildId && health.webBuildId === buildId && health.buildMatched === true;
  if (await portInUse(port)) {
    const existing = await readHealth(origin);
    if (matches(existing)) return openCourse(origin);
    throw Error(existing?.app === 'signal-lab'
      ? `端口 ${port} 上运行着其他版本的 Signal Lab。退出该版本后再打开此应用。`
      : `端口 ${port} 已被占用。关闭占用程序后重试，或在终端用 --port= 指定其他端口。`);
  }

  const logs = path.join(homedir(), 'Library', 'Logs', 'Signal Lab');
  await mkdir(logs, { recursive: true, mode: 0o700 });
  logPath = path.join(logs, `server-${port}.log`);
  const scratch = await mkdtemp(path.join(tmpdir(), 'signal-lab-'));
  let child, done, log;
  const ownProcessGroup = process.platform === 'darwin';
  const stop = () => {
    if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
    try {
      if (ownProcessGroup) process.kill(-child.pid, 'SIGTERM');
      else child.kill('SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') console.error(error.message);
    }
  };
  try {
    log = await open(logPath, 'w', 0o600);
    child = spawn(process.execPath, ['server/index.ts', '--production'], {
      cwd: import.meta.dirname,
      env: { ...process.env, PORT: String(port), NGSPICE_PATH: engine, SIGNAL_LAB_RUNTIME: scratch,
        SIGNAL_LAB_DATA: path.join(homedir(), 'Library', 'Application Support', 'Signal Lab') },
      stdio: ['ignore', log.fd, log.fd], detached: ownProcessGroup, windowsHide: true,
    });
    done = new Promise(resolve => {
      child.once('error', error => resolve({ error }));
      child.once('close', (code, signal) => resolve({ code, signal }));
    });
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const outcome = await Promise.race([done, delay(175)]);
      if (outcome) {
        if (outcome.signal) return;
        if (matches(await readHealth(origin))) return openCourse(origin);
        throw Error(outcome.error?.message ?? 'Signal Lab 本地服务提前退出。');
      }
      if (!matches(await readHealth(origin))) continue;
      await openCourse(origin);
      const result = await done;
      if (!result.signal && result.code !== 0) throw Error('Signal Lab 本地服务已异常退出。');
      return;
    }
    throw Error('Signal Lab 本地服务启动超时。');
  } finally {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    stop();
    await done;
    await log?.close();
    await rm(scratch, { recursive: true, force: true });
  }
}

try {
  await launch();
} catch (error) {
  const message = error.message + (logPath ? `\n\n日志位置：${logPath}` : '');
  console.error(message);
  if (!noBrowser) await run('/usr/bin/osascript', [
    '-e', 'on run argv', '-e', 'display alert "Signal Lab" message (item 1 of argv)', '-e', 'end run', message,
  ], { timeout: 120000 }).catch(() => {});
  process.exitCode = 1;
}
