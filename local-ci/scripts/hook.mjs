// What a commit or a merge on the branch calls: marks the commit as pending, releases the runner and leaves. Nothing else
// is imported here, because whoever committed is waiting.
import { spawn } from 'node:child_process';
import { renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dir, sha] = process.argv.slice(2);
const pending = join(dir, 'pending');
writeFileSync(`${pending}.${process.pid}`, sha);
renameSync(`${pending}.${process.pid}`, pending);
const engine = fileURLToPath(new URL('local-ci.mjs', import.meta.url));
spawn(process.execPath, [engine, 'execute', dir], { cwd: homedir(), detached: true, stdio: 'ignore', windowsHide: true }).unref();
