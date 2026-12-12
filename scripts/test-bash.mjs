import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Git for Windows usually puts git.exe on PATH without its companion Bash.
function findBash() {
  if (process.platform === 'win32') {
    const gitCore = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
    const bash = resolve(gitCore, '../../../bin/bash.exe');
    if (existsSync(bash)) return bash;
  }
  return 'bash';
}

export const testBash = findBash();
