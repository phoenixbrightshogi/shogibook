// Copies the YaneuraOu WebAssembly engine (the engine lishogi uses for
// standard shogi, GPL-3.0) and coi-serviceworker (MIT) into public/ so they
// are served next to the page. Runs before dev and build.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engineSrc = join(root, 'node_modules', '@mizarjp', 'yaneuraou.k-p');
const engineOut = join(root, 'public', 'engine');
mkdirSync(engineOut, { recursive: true });
for (const f of ['yaneuraou.k-p.js', 'yaneuraou.k-p.worker.js', 'yaneuraou.k-p.wasm']) {
  copyFileSync(join(engineSrc, 'lib', f), join(engineOut, f));
}
copyFileSync(join(engineSrc, 'LICENSE.md'), join(engineOut, 'LICENSE.md'));
copyFileSync(join(root, 'node_modules', 'coi-serviceworker', 'coi-serviceworker.min.js'), join(root, 'public', 'coi-serviceworker.min.js'));
console.log('Engine files copied to public/.');
