// Shrinks the exported models for the phone: webp pictures, small numbers for vertices, no repeated
// keyframes. node pack.mjs <out folder> <raw .glb ...> (see build.sh)
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, resample, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [out, ...files] = process.argv.slice(2);
for (const f of files) {
  const before = statSync(f).size;
  const doc = await io.read(f);
  const max = /hats|cart|nuts|rocks|isles/.test(f) ? 512 : 1024;
  await doc.transform(
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE, PropertyType.MATERIAL] }),
    resample({ tolerance: 2e-4 }),
    weld(),
    prune({ keepAttributes: true, keepLeaves: true }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8, quantizeWeight: 8 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, slots: /baseColor/i, resize: [max, max] }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, slots: /normal/i, resize: [max / 2, max / 2] }),
  );
  const to = `${out}/${f.split('/').pop()}`;
  await io.write(to, doc);
  console.log(f.split('/').pop(), Math.round(before / 1024), '->', Math.round(statSync(to).size / 1024), 'KB');
}
