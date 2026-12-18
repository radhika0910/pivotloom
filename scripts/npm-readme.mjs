// The GitHub page and the npm page need different READMEs.
// `npm pack` and `npm publish` call this before and after packing:
//   prepack  -> README.md is saved to .README.github.md and README.npm.md takes its place
//   postpack -> README.md is put back
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs';

const [mode] = process.argv.slice(2);
const SAVED = '.README.github.md';

if (mode === 'swap') {
  if (existsSync(SAVED)) throw new Error(`${SAVED} already exists. A previous pack was interrupted: rename it back to README.md first.`);
  renameSync('README.md', SAVED);
  copyFileSync('README.npm.md', 'README.md');
} else if (mode === 'restore') {
  if (existsSync(SAVED)) {
    rmSync('README.md', { force: true });
    renameSync(SAVED, 'README.md');
  }
} else {
  throw new Error('Use "swap" or "restore".');
}
