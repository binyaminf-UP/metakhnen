/* בונה קובץ HTML יחיד, לפרסום כארטיפקט: node kvishim/tools/single.mjs יעד.html */
import { build } from 'esbuild'; import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('..', import.meta.url).pathname, out = process.argv[2] || 'kvishim-single.html';
const r = await build({ entryPoints: [dir + 'src/ui.js'], bundle: true, write: false, format: 'iife', charset: 'utf8', target: 'es2022' });
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
writeFileSync(out, readFileSync(dir + 'index.html', 'utf8').replace('<script type="module" src="./src/ui.js"></script>', () => `<script>\n${js}</script>`)); console.log(out);
