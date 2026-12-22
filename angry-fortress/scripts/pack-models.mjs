// Writes every 3D model as a script (its bytes as text) into a folder, for hosts that serve scripts and
// pictures but not model files. js/world3d/assets.js falls back to these.
//   node scripts/pack-models.mjs <out folder>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '../assets/3d'), out = process.argv[2];
if (!out) { console.error('usage: node scripts/pack-models.mjs <out folder>'); process.exit(1); }
mkdirSync(out, { recursive: true });
for (const f of readdirSync(src).filter((n) => n.endsWith('.glb'))) {
  writeFileSync(join(out, f + '.js'), `export default '${readFileSync(join(src, f)).toString('base64')}';\n`);
  console.log(f + '.js');
}
