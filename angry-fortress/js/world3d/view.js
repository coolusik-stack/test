// The match in 3D. Drawing only: physics, turns, CPU and online play know nothing of it. One WebGL
// canvas sits under the game's 2D canvas, which keeps the name tags, numbers and speech bubbles.
//   assets.js   models and pictures, made in Blender (blender/)
//   land.js     the islands, rebuilt where a crater bites     plants.js  what grows on and under them
//   folk.js     captains, carts, 깡단                         things.js  blocks, nuts, trees, props
//   sky.js      sky, clouds, water, weather                  fx.js      bursts, trails, aim guide
//   director.js the camera                               portrait.js pictures for menus and HUD
import * as THREE from '../../vendor/three.module.min.js';
import { loadAssets } from './assets.js';
import { clamp } from './style.js';
import { Land } from './land.js';
import { Plants } from './plants.js';
import { Folk } from './folk.js';
import { Blocks, Nuts, Trees, Props, Roots } from './things.js';
import { Sky } from './sky.js';
import { Stage } from './worlds.js';
import { Fx } from './fx.js';
import { Director } from './director.js';
import { Studio } from './portrait.js';
import { WORLD } from '../terrain.js';

export { loadAssets, Studio };

let owner = null; // the world now on the shared canvas
let gl = null; // one renderer for the whole session (phones allow only a few)

function renderer() {
  if (gl) return gl;
  const canvas = document.createElement('canvas');
  canvas.id = 'game3d';
  canvas.setAttribute('aria-hidden', 'true');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 1.0;
  r.info.autoReset = true;
  return (gl = { r, canvas });
}

// the light of each map: where the sun stands and what colour the day is
function daylight(th) {
  const tint = th.tint || '', night = !!th.night, winter = th.season === 'winter';
  const L = night ? { sun: '#a9c0ff', k: 1.7, sky: '#5a78c8', ground: '#2a3050', h: 1.55, up: 0.95 }
    : tint === 'evening' ? { sun: '#ffc27a', k: 3.3, sky: '#c4c8ee', ground: '#a87a68', h: 1.75, up: 0.62 }
      : tint === 'morning' ? { sun: '#ffe2bc', k: 3.1, sky: '#cfe2ff', ground: '#b79a8c', h: 1.85, up: 0.8 }
        : tint === 'haze' ? { sun: '#fff0dc', k: 2.4, sky: '#dfe8f0', ground: '#a09a94', h: 2.2, up: 0.95 }
          : winter ? { sun: '#fff2e2', k: 2.7, sky: '#cfe2ff', ground: '#a8b4c8', h: 1.95, up: 0.85 }
            : { sun: '#fff0d2', k: 3.3, sky: '#c6e2ff', ground: '#a89474', h: 1.85, up: 1.0 };
  const side = (th.sun?.x ?? 0.7) < 0.5 ? -1 : 1;
  Object.assign(L, th.day || {}); // another world, another sun
  return { ...L, dir: new THREE.Vector3(side * 0.62, L.up, 0.78).normalize() };
}

export class World3D {
  constructor(game, low = false) {
    this.g = game;
    this.free = true;
    owner = this;
    this.low = low;
    const { r, canvas } = renderer();
    this.r = r;
    this.canvas = canvas;
    const under = game.canvas;
    under.parentNode.insertBefore(canvas, under);
    const scene = (this.scene = new THREE.Scene());
    const D = (this.day = daylight(game.theme));
    this.hemi = new THREE.HemisphereLight(D.sky, D.ground, D.h);
    const sun = (this.sun = new THREE.DirectionalLight(D.sun, D.k));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 3;
    scene.add(this.hemi, sun, sun.target);
    this.land = new Land(game, scene);
    this.land.update();
    this.sky = new Sky(game, scene, this.land, low);
    this.sky.flow();
    this.trees = new Trees(game, scene);
    this.blocks = new Blocks(game, scene);
    this.blocks.trees = this.trees;
    this.nuts = new Nuts(game, scene);
    this.props = new Props(game, scene);
    this.roots = game.theme.world ? null : new Roots(game, scene, this.land);
    this.stage = game.theme.world || game.gadgets.any ? new Stage(game, scene, this.land, low) : null;
    this.plants = new Plants(game, scene, this.land, low);
    this.plants.build();
    this.folk = new Folk(game, scene);
    this.fx = new Fx(game, scene, low);
    this.fx.glows = [];
    for (const H of this.trees.homes) {
      const y = H.h.y, z = -2.3;
      this.fx.glows.push([H.h.x + H.f * 0.35, y + 3.3, z + 1.35, 2.0], [H.h.x + H.lamp.position.x, y + 2.05, z + 1.1, 1.5]);
    }
    this.dir = new Director(game, this.land);
    this.focus = game.players.map(() => new THREE.Vector3());
    this.fade = 0;
    this.stats = {};
  }

  // compile the shaders before showing anything, so the first turn doesn't stutter
  async ready() {
    this.step(0.016, this.g.cssW || 800, this.g.cssH || 400, 0, 0);
    try { await this.r.compileAsync(this.scene, this.dir.cam); } catch (e) { /* it compiles as it draws */ }
  }

  step(dt, vw, vh, shx, shy) {
    const g = this.g;
    const done = this.land.update();
    if (this.land.fresh) {
      this.land.fresh = false;
      for (const c of this.land.changed || []) if (c.r > 0.5) this.fx.crater(c.x, c.y, Math.min(3, c.r));
    }
    if (done) {
      this.plants.build();
      this.props.reground();
      this.stage?.reground();
      this.sky.flow();
      this.stats.buildMs = this.land.buildMs;
    }
    this.fx.spray = this.sky.spray;
    this.land.ride();
    this.nuts.sync(dt);
    for (const n of this.nuts.gone) if (n.last && n.P.kind !== 'fall' && n.last[1] > WORLD.SEA) this.dir.landed(n.last[0], n.last[1]);
    this.dir.update(dt, vw, vh, shx, shy);
    const cam = this.dir.cam;
    g.players.forEach((p, i) => { const q = p.body.getPosition(); this.focus[i].set(q.x, q.y + 0.6, p.z); });
    this.folk.sync(dt, cam);
    this.blocks.sync();
    this.trees.sync(dt, cam, this.focus);
    this.props.sync(dt);
    this.roots?.sync(dt);
    this.stage?.sync(dt);
    this.sky.sync(dt, cam, this.dir.look);
    this.fx.dizzy = this.folk.caps.map((c) => c.dizzy).filter(Boolean);
    this.fx.sync(dt, cam, this.dir.s.dist.v);
    // the sun follows the camera so shadows stay sharp where you look
    const s = this.sun, sc = s.shadow.camera, dist = this.dir.s.dist.v, R = clamp(dist * 0.72, 14, 46), texel = (2 * R) / s.shadow.mapSize.x;
    const L = this.dir.look, snap = (v) => Math.round(v / texel) * texel;
    s.target.position.set(snap(L.x), snap(L.y), -1.5);
    s.position.copy(s.target.position).addScaledVector(this.day.dir, 70);
    s.target.updateMatrixWorld();
    if (this.R !== R) { this.R = R; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 5; sc.far = 150; sc.updateProjectionMatrix(); }
    const rain = this.sky.rainK || 0;
    s.intensity = this.day.k * (1 - 0.55 * rain);
    this.hemi.intensity = this.day.h * (1 - 0.25 * rain);
  }

  // the phone is struggling (the game has lowered its sharpness): lighter shadows and less grass too
  ease() {
    this.low = true;
    this.sun.shadow.mapSize.setScalar(1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.plants.low = true;
    this.plants.build();
  }

  resize(vw, vh, dpr) {
    if (dpr <= 1.3 && !this.low) this.ease();
    const pr = Math.min(dpr, 2);
    if (this.vw === vw && this.vh === vh && this.pr === pr) return;
    this.vw = vw; this.vh = vh; this.pr = pr;
    this.r.setPixelRatio(pr);
    this.r.setSize(vw, vh, false);
  }

  render(dpr, vw, vh, shx, shy) {
    const t0 = performance.now(), g = this.g;
    this.resize(vw, vh, dpr);
    this.step(Math.min(0.05, g._frameDt || 0.016), vw, vh, shx, shy);
    this.r.render(this.scene, this.dir.cam);
    this.canvas.style.visibility = 'visible';
    this.lastMs = performance.now() - t0;
    this.frames = (this.frames || 0) + 1;
  }

  toScreen(x, y, z = 0) { return this.dir.project(x, y, z, this.vw || this.g.cssW, this.vh || this.g.cssH); }

  aimAngle(rest, dx, dy, keep) { return this.dir.aimAngle({ ...rest, z: this.g.players[this.g.turn].z }, dx, dy, this.vw, this.vh, keep); }

  // Run a 2D drawing made for the side view as if the world point (x, y) were where the 3D camera
  // sees it, at a size that stays readable.
  pin(ctx, dpr, x, y, lo, hi, draw, edge = 0, depth = 0) {
    const p = this.toScreen(x, y, depth), cam = this.g.cam, z = clamp(p.ppm, lo, hi), was = cam.zoom;
    if (p.behind) return;
    if (edge && p.x > 0 && p.x < this.vw) p.x = clamp(p.x, edge, this.vw - edge); // keep it whole at the sides
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (p.x - x * z), dpr * (p.y + y * z));
    cam.zoom = z;
    try { draw(p); } finally { cam.zoom = was; }
  }

  overlay(ctx, dpr, vw, vh) {
    const g = this.g;
    this.tags = [];
    for (const p of g.players) {
      if (p.dead || g.finale || g.over || (g.state === 'intro' && g.opts.campaign)) continue;
      const q = p.body.getPosition();
      this.pin(ctx, dpr, q.x, q.y + 2.55, 24, 46, (at) => { this.tags.push({ x: at.x, y: at.y, w: 34, h: 9 }); g._drawTag(ctx, p); }, 40, p.z);
    }
    const a = g.aim, cur = g.players[g.turn];
    if (a && ['aim', 'ai-aim', 'remote'].includes(g.state)) { const q = cur.body.getPosition(); this.pin(ctx, dpr, q.x, q.y + 3.25, 26, 46, (at) => { this.tags.push({ x: at.x, y: at.y, w: 56, h: 15 }); g._drawAimLabel(ctx, cur); }, 58, cur.z); }
    // where the last shot came down, and how it was aimed: what to change this time
    const L = cur.lastShot;
    if (L && g.state === 'aim' && !cur.isAI && !cur.remote) this.pin(ctx, dpr, L.x, L.y, 26, 46, () => g._drawLastShot(ctx, L), 60, L.z);
    for (const m of g.emotes) { const q = g.players[m.p].body.getPosition(); this.pin(ctx, dpr, q.x, q.y + 3, 24, 46, () => g._drawEmote(ctx, m), 0, g.players[m.p].z); }
    for (const pair of g.crew.squad) for (const m of pair) if (m.bubble) this.pin(ctx, dpr, m.x + m.ox, -(m.y + m.oy), 24, 46, () => g.crew.drawBubbles(ctx, g.cam.zoom, m), 0, m.p.z);
    // floating numbers
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const crate = g.events.drop && this.toScreen(g.events.drop.x, g.events.drop.showY);
    if (crate && !crate.behind) this.tags.push({ x: crate.x, y: clamp(crate.y, 40, vh), w: 34, h: 44 });
    const taken = this.tags; // nothing is written over a captain's tag, or over other words: each takes the next free row up
    for (const t of g.fx.texts) {
      const near = g.players.find((q) => { const a = q.body.getPosition(); return Math.abs(a.x - t.x) < 1.2 && t.y - a.y > 0 && t.y - a.y < 6; }); // a number over a captain
      const p = this.toScreen(t.x, t.y, near ? near.z : 0);
      if (p.behind) continue;
      const k = t.life / t.max, pop = t.pop < 1 ? 0.6 + 0.6 * Math.sin(t.pop * Math.PI * 0.75) : 1, px = clamp(t.size * p.ppm, 17, 58) * pop;
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.font = `${Math.round(px)}px Jua, "Black Han Sans", system-ui, sans-serif`;
      const w = ctx.measureText(t.str).width / 2 + 8, x = clamp(p.x, w, vw - w), top = (vw < vh ? 150 : Math.abs(x - vw / 2) < w + 90 ? 98 : 62) + px / 2; // (clear of the bars up there)
      let y = clamp(p.y, top, vh - 24);
      const h = px * 0.56, hits = (yy) => taken.find((b) => Math.abs(b.x - x) < b.w + w && Math.abs(b.y - yy) < b.h + h);
      for (let n = 0, b; n < 6 && (b = hits(y)); n++) y = b.y - b.h - h - 1;
      if (y < top) { y = clamp(p.y, top, vh - 24); for (let n = 0, b; n < 8 && (b = hits(y)); n++) y = b.y + b.h + h + 1; } // no room above: below
      taken.push({ x, y, w, h, s: t.str });
      ctx.lineWidth = Math.max(3, px * 0.18);
      ctx.strokeStyle = t.stroke;
      ctx.strokeText(t.str, x, y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, x, y);
    }
    ctx.globalAlpha = 1;
  }

  info() {
    const i = this.r.info.render;
    return { calls: i.calls, tris: i.triangles, ms: this.lastMs, build: this.stats.buildMs ?? this.land.buildMs };
  }

  // names the checks (tests/suites/look3d.mjs) read
  get terrainVersion() { return this.land.version; }

  dispose() {
    this.stage?.dispose();
    for (const k of ['folk', 'blocks', 'nuts', 'trees', 'props', 'plants', 'sky', 'fx', 'land']) this[k].dispose();
    this.sun.shadow.map?.dispose();
    this.r.renderLists.dispose();
    if (owner !== this) return; // a newer match has the canvas by now
    this.canvas.style.visibility = 'hidden';
    this.canvas.remove();
  }
}

