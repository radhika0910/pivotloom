// Runs after the bundle and the type declarations are written.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

copyFileSync('src/styles.css', 'dist/styles.css');

// With `moduleResolution: "nodenext"`, TypeScript only follows relative imports
// that have a file extension, and the compiler does not add them.
for (const file of readdirSync('dist', { recursive: true })) {
  if (!file.endsWith('.d.ts')) continue;
  const path = `dist/${file}`;
  const text = readFileSync(path, 'utf8');
  writeFileSync(path, text.replace(/(from\s+')(\.[^']+)(')/g, '$1$2.js$3'));
}
