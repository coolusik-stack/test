// Writes every 3D model and recording as a script (its bytes as text) into a folder, for hosts that serve scripts and
// pictures but not these files. js/world3d/assets.js and js/recordings.js fall back to them.
//   node scripts/pack-models.mjs <out folder>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '../assets'), out = process.argv[2];
if (!out) { console.error('usage: node scripts/pack-models.mjs <out folder>'); process.exit(1); }
mkdirSync(out, { recursive: true });
for (const [dir, ext] of [['3d', '.glb'], ['audio', '.mp3']]) {
  mkdirSync(join(out, dir), { recursive: true });
  for (const f of readdirSync(join(src, dir)).filter((n) => n.endsWith(ext))) {
    writeFileSync(join(out, dir, f + '.js'), `export default '${readFileSync(join(src, dir, f)).toString('base64')}';\n`);
    console.log(`${dir}/${f}.js`);
  }
}
