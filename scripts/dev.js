import { spawn } from 'node:child_process';

const npmCli = process.env.npm_execpath;
if (!npmCli) {
  throw new Error('npm_execpath is unavailable. Start this script with `npm run dev`.');
}

const children = [
  ['server', ['run', 'dev', '--prefix', 'server']],
  ['client', ['run', 'dev', '--prefix', 'client']]
].map(([name, args]) => {
  const child = spawn(process.execPath, [npmCli, ...args], { stdio: 'inherit' });
  child.on('error', error => {
    console.error(`[${name}] failed to start:`, error.message);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${name}] exited${signal ? ` due to ${signal}` : ` with code ${code}`}`);
      shutdown(code || 1);
    }
  });
  return child;
});

let stopping = false;

function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill();
  }
  process.exitCode = code;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
