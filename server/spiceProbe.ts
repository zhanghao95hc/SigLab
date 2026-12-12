import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const readVersion = (executable: string) => run(executable, ['--version'], { timeout: 5000, windowsHide: true });
type ProbeResult = { version: string | null } | null;

export function createSpiceProbe(bundled: string, execute: (executable: string) => Promise<{ stdout: string; stderr: string }> = readVersion, now = Date.now) {
  const pending = new Map<string, Promise<ProbeResult>>();
  let cached: { key: string; stamp: string; version: string; expires: number } | undefined;

  async function check(executable: string, key: string): Promise<ProbeResult> {
    // Invalidate a replaced or removed local binary even during the short reuse window.
    const stamp = path.isAbsolute(executable)
      ? await stat(executable).then(file => [file.mtimeMs, file.size, file.ino].join('/'), () => null)
      : '';
    if (cached?.key === key && cached.stamp === stamp && now() < cached.expires) return { version: cached.version };
    for (let attempt = 0; ; attempt++) {
      try {
        const { stdout, stderr } = await execute(executable);
        const version = (stdout + '\n' + stderr).match(/\bngspice[-\s]+(\d+(?:\.\d+)*(?:[-+][A-Za-z0-9.]+)?)/i)?.[1] ?? null;
        // An unrecognized banner still indicates a runnable engine. Retry identification on the next call.
        if (version && stamp !== null) cached = { key, stamp, version, expires: now() + 30_000 };
        return { version };
      } catch (error) {
        const { code, killed } = error as NodeJS.ErrnoException & { killed?: boolean };
        if (attempt || !(killed || ['ETIMEDOUT', 'EAGAIN', 'EMFILE', 'ENFILE'].includes(code ?? ''))) return null;
        await delay(50);
      }
    }
  }

  function probe(executable: string) {
    const key = JSON.stringify([executable, process.env.NGSPICE_PATH, process.env.PATH, process.cwd()]);
    const active = pending.get(key);
    if (active) return active;
    const result = check(executable, key).finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  }

  return {
    async findSpice(): Promise<string | null> {
      for (const candidate of new Set([process.env.NGSPICE_PATH, bundled, 'ngspice'])) {
        if (candidate && await probe(candidate)) return candidate;
      }
      return null;
    },
    async getSpiceVersion(executable: string) {
      return (await probe(executable))?.version ?? null;
    },
  };
}
