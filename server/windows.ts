import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { execFileSync, type ChildProcess } from 'node:child_process';

function file(path: string) {
  try { return statSync(path).isFile(); } catch { return false; }
}

// Windows can't execFile a .cmd file. Resolve npm's JS entry point and pass
// argv directly to Node. Never let cmd.exe interpret a prompt or a folder name.
export function commandLine(bin: string, args: string[]) {
  if (process.platform !== 'win32' || isAbsolute(bin)) return { bin, args };
  const dirs = (process.env.PATH ?? '').split(';').map(s => s.replace(/^"|"$/g, ''))
    .filter(dir => isAbsolute(dir) && !dir.startsWith('\\\\'));
  for (const dir of dirs) {
    const exe = join(dir, bin + '.exe');
    if (file(exe)) return { bin: exe, args };
    const shim = join(dir, bin + '.cmd');
    if (!file(shim)) continue;
    const text = readFileSync(shim, 'utf8');
    const entry = /"%(?:dp0%|~dp0)[\\/]*(node_modules[\\/][^"\r\n%]+)"/i.exec(text)?.[1];
    if (!entry || entry.split(/[\\/]/).includes('..')) continue;
    const script = join(dir, entry);
    if (!file(script)) continue;
    if (/\.exe$/i.test(script)) return { bin: script, args };
    const node = [dir, ...dirs].map(d => join(d, 'node.exe')).find(file);
    if (node) return { bin: node, args: [script, ...args] };
  }
  // A bare name could run an executable inside an untrusted project folder.
  throw new Error(`Could not find ${bin} on PATH. Install the CLI and restart OpenWorld.`);
}

export function stopGroup(child: ChildProcess) {
  if (!child.pid || child.exitCode != null || child.signalCode != null) return;
  try {
    if (process.platform === 'win32') {
      const taskkill = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
      execFileSync(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 2500 });
    } else process.kill(-child.pid, 'SIGTERM');
  } catch { child.kill('SIGTERM'); }
}
