// The 3D world's models and pictures (assets/3d, made by the Blender scripts in blender/), loaded
// once and shared by every match.
import * as THREE from '../../vendor/three.module.min.js';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { stylise } from './style.js';

const BASE = new URL('../../assets/3d/', import.meta.url).href;
const KITS = ['hats', 'cart', 'nuts', 'blocks', 'props', 'trees', 'plants', 'rocks', 'isles', 'crowns'];
const FOLK = ['tori', 'dart', 'bambo'];
const PICS = { leaves: true, ground: false, groundn: false, grass: false, clouds: true, puffs: true };

export const lib = { geo: {}, kit: {}, mat: {}, tex: {}, folk: {}, ready: false };
let loading = null;

// Vertices come packed as small integers with a scale on their node: unpack them, so a model can be
// merged, stretched and instanced like any other.
function unpack(mesh) {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  mesh.updateWorldMatrix(true, false);
  for (const [name, a] of Object.entries(src.attributes)) {
    const n = a.count, k = a.itemSize, out = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) out[i * k + c] = a.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(out, k));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function loadAssets(onProgress) {
  if (loading) return loading;
  stylise();
  const total = KITS.length + FOLK.length + Object.keys(PICS).length;
  let done = 0;
  const tick = (v) => { onProgress?.(++done / total); return v; };
  const gl = new GLTFLoader();
  // decode pictures through <img> (works under a strict content policy, where fetch(blob:) may not)
  gl.register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'img_textures' }; });
  const kit = async (k) => {
    const s = await gl.loadAsync(`${BASE}${k}.glb`);
    s.scene.updateMatrixWorld(true);
    s.scene.traverse((o) => {
      if (!o.isMesh) return;
      lib.geo[o.name] = unpack(o);
      lib.kit[o.name] = k;
      lib.mat[k] ||= o.material;
    });
    const m = lib.mat[k];
    if (m.map) { m.map.anisotropy = 4; }
    m.roughness = 0.82;
    m.metalness = 0;
    if (m.normalMap) m.normalScale.set(0.9, 0.9);
    tick();
  };
  const folk = async (w) => {
    const s = await gl.loadAsync(`${BASE}${w}.glb`);
    s.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const face = /_face$/.test(o.material.name);
      o.material.metalness = 0;
      o.material.roughness = face ? 1 : 0.88;
      if (face) o.material.userData.gloss = true;
      if (o.material.map) o.material.map.anisotropy = 4;
      if (o.material.normalMap) o.material.normalScale.set(1.1, 1.1);
    });
    lib.folk[w] = { scene: s.scene, clips: Object.fromEntries(s.animations.map((a) => [a.name, a])) };
    tick();
  };
  const pic = async (n) => {
    const t = await new THREE.TextureLoader().loadAsync(`${BASE}${n}.webp`);
    t.colorSpace = PICS[n] ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (!PICS[n]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    lib.tex[n] = t;
    tick();
  };
  loading = Promise.all([...KITS.map(kit), ...FOLK.map(folk), ...Object.keys(PICS).map(pic)]).then(() => {
    lib.ready = true;
    return lib;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}
