// The game as one web page for hosts that serve scripts and pictures only (the private play link):
// no manifest, icons or offline cache, models and recordings as scripts.
//   node scripts/page.mjs <out folder>
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2];
if (!out) { console.error('usage: node scripts/page.mjs <out folder>'); process.exit(1); }
mkdirSync(out, { recursive: true });
for (const d of ['js', 'css', 'vendor', 'assets/maps', 'assets/sky', 'assets/fonts']) cpSync(join(root, d), join(out, d), { recursive: true });
cpSync(join(root, 'assets/3d'), join(out, 'assets/3d'), { recursive: true, filter: (f) => !f.endsWith('.glb') });
execFileSync('node', [join(root, 'scripts/pack-models.mjs'), join(out, 'assets')]);
const html = readFileSync(join(root, 'index.html'), 'utf8')
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '')
  .replace(/<meta property="og:[^>]*>\n/g, '')
  .replace('</title>\n', `</title>\n<meta name="claude:search" content="도토리깡: 다람쥐 새총 1대1 포격 게임. 각도와 세기를 당겨 도토리를 쏘아 상대 대장을 맞히거나 발밑을 파서 떨어뜨려요. 달나라, 화산, 해적선, 용궁 같은 서른여덟 맵, CPU 원정과 친구 대결. A cute 3D squirrel artillery game like Fortress or Worms.">\n`);
writeFileSync(join(out, 'index.html'), html);
console.log('page written to', out);
