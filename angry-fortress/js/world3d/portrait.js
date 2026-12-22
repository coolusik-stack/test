// A small photo studio: takes pictures of the 3D captains, carts and nuts for the menus and the HUD,
// so what you pick is what you play. It has its own little WebGL canvas; still pictures are kept.
import * as THREE from '../../vendor/three.module.min.js';
import { lib } from './assets.js';
import { Squirrel, cartOf } from './folk.js';

const TEAM_WHO = ['tori', 'bambo'];

export class Studio {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.r.setPixelRatio(1);
    this.scene = new THREE.Scene();
    const key = new THREE.DirectionalLight('#fff0d8', 3.2), rim = new THREE.DirectionalLight('#bfe0ff', 1.3);
    key.position.set(-1.5, 2.6, 3);
    rim.position.set(2, 1.5, -2);
    this.scene.add(new THREE.HemisphereLight('#dcebff', '#c8a888', 2.1), key, rim);
    this.cam = new THREE.PerspectiveCamera(22, 1, 0.1, 60);
    this.kept = new Map(); // key → a finished picture
    this.sets = new Map(); // key → a posed model, for the moving ones
  }

  // point the camera so a circle of radius r round (x, y) fills the picture
  _frame(x, y, r, yaw = 0, pitch = 0.08) {
    const a = this.canvas.width / this.canvas.height, d = r / Math.sin((this.cam.fov * Math.PI) / 360) / Math.min(1, a);
    this.cam.aspect = a;
    this.cam.updateProjectionMatrix();
    this.cam.position.set(x - Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    this.cam.lookAt(x, y, 0);
    this.cam.updateMatrixWorld();
  }

  _shoot(out, obj, frame) {
    const w = out.width, h = out.height;
    if (this.canvas.width !== w || this.canvas.height !== h) this.r.setSize(w, h, false);
    this._frame(...frame);
    this.scene.add(obj);
    this.r.render(this.scene, this.cam);
    this.scene.remove(obj);
    const x = out.getContext('2d');
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, w, h);
    x.drawImage(this.canvas, 0, 0);
    x.restore();
    return true;
  }

  _still(out, key, make) {
    if (!lib.ready || !out.width) return false;
    const k = `${key}|${out.width}x${out.height}`;
    let c = this.kept.get(k);
    if (!c) {
      c = document.createElement('canvas');
      c.width = out.width; c.height = out.height;
      try { const [obj, frame] = make(); this._shoot(c, obj, frame); } catch (e) { return false; }
      if (this.kept.size > 80) this.kept.clear();
      this.kept.set(k, c);
    }
    const x = out.getContext('2d');
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, out.width, out.height);
    x.drawImage(c, 0, 0);
    x.restore();
    return true;
  }

  _squirrel(team, look, move, time, hat = true) {
    const who = lib.folk[look?.who] ? look.who : TEAM_WHO[team ? 1 : 0], key = `${who}|${team ? 1 : 0}|${look?.hat}|${hat}`;
    let s = this.sets.get(key);
    if (!s) {
      s = new Squirrel(who, team ? 1 : 0, look?.hat || 'acorn', { shadows: false });
      s.hat.visible = s.band.visible = hat;
      if (this.sets.size > 12) this.sets.clear();
      this.sets.set(key, s);
    }
    s.play(move, 0);
    s.mixer.setTime(0);
    s.update(time);
    s.root.updateMatrixWorld(true);
    return s;
  }

  // a captain's head and shoulders, turned a little toward its own side of the bar
  face(out, team, look) {
    const bare = !!look?.bare;
    return this._still(out, `face|${team ? 1 : 0}|${look?.who}|${look?.hat}|${bare}`, () => {
      const s = this._squirrel(team, look, 'idle', 0.25, !bare), g = new THREE.Group();
      g.add(s.root);
      s.root.position.set(0, 0, 0);
      s.root.rotation.y = -0.95;
      s.root.updateMatrixWorld(true);
      this._frame(0, 1.12, 0.8);
      s.look(3, 0.1, 0.4, 1);
      s.finish(this.cam.position, 0.7);
      return [g, [0.02, bare ? 1.14 : 1.2, bare ? 0.76 : 0.84, 0, 0.05]];
    });
  }

  // a whole captain in the cart, alive (the closet)
  figure(out, team, look, time = 0) {
    if (!lib.ready || !out.width) return false;
    try {
      const g = new THREE.Group(), cart = new THREE.Group();
      cartOf(look?.cart, cart);
      const loop = time % 6, move = loop < 4 ? 'idle' : 'cheer';
      const s = this._squirrel(team, look, move, move === 'idle' ? loop : loop - 4);
      s.root.position.set(-0.1, -0.1, 0);
      s.root.scale.setScalar(0.95);
      s.root.rotation.y = -0.8;
      g.add(cart, s.root);
      g.rotation.y = -0.25;
      g.updateMatrixWorld(true);
      this._frame(0, 0.6, 1.62);
      s.look(3, 0.4, 3, 1);
      s.finish(this.cam.position, 0.9);
      this._shoot(out, g, [-0.12, 0.5, 1.42, 0, 0.1]);
      s.root.scale.setScalar(1);
      return true;
    } catch (e) { return false; }
  }

  // one of the 깡단, jumping about (the title and the result)
  mate(out, team, look, pose, time) {
    if (!lib.ready || !out.width) return false;
    try {
      const s = this._squirrel(team, { ...look, hat: 'acorn' }, pose, time), g = new THREE.Group();
      g.add(s.root);
      s.root.position.set(0.1, 0, 0);
      s.root.rotation.y = -0.85;
      s.root.updateMatrixWorld(true);
      this._frame(0, 0.95, 1.2);
      s.look(3, 0.2, 2, 1);
      s.finish(this.cam.position);
      return this._shoot(out, g, [-0.05, 0.98, 1.2, 0, 0.08]);
    } catch (e) { return false; }
  }

  cart(out, id) {
    return this._still(out, 'cart|' + id, () => { const g = new THREE.Group(), c = cartOf(id, g); c.sling.visible = false; g.rotation.y = -0.5; return [g, [0, -0.2, 0.86, 0, 0.3]]; });
  }

  nut(out, type) {
    const geo = lib.geo['nut_' + type];
    if (!geo) return false;
    return this._still(out, 'nut|' + type, () => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo, lib.mat.nuts)); g.rotation.set(0.05, -0.12, 0.12); const r = geo.boundingSphere.radius; return [g, [geo.boundingSphere.center.x * 0.6, 0, r * (type === 'burr' ? 0.86 : 0.92), 0, 0.12]]; });
  }
}
