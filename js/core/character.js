// Stylised low-poly student with procedural walk cycle and customisation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function mat(color, rough = 0.7, metal = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function capsule(r, len, seg = 8) { return new THREE.CapsuleGeometry(r, len, 4, seg); }

export class Character {
  constructor() {
    this.root = new THREE.Group();
    this.mats = {
      skin: mat('#c99a74', 0.6), shirt: mat('#cfb991', 0.8), pants: mat('#1c1c1c', 0.85),
      shoes: mat('#f2f2f2', 0.5), hair: mat('#2b1d14', 0.9), hat: mat('#000000', 0.6), hatGold: mat('#cfb991', 0.45, 0.3),
      pack: mat('#222222', 0.8), eye: new THREE.MeshBasicMaterial({ color: 0x111111 }), white: mat('#f5f5f5', 0.6),
    };
    const M = this.mats;
    const add = (geo, m, parent, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh); return mesh;
    };

    // hips pivot at 0.95 m
    this.hips = new THREE.Group(); this.hips.position.y = 0.95; this.root.add(this.hips);
    add(new THREE.BoxGeometry(0.34, 0.16, 0.2).translate(0, 0, 0), M.pants, this.hips);
    // torso
    this.torso = new THREE.Group(); this.torso.position.y = 0.06; this.hips.add(this.torso);
    const torsoGeo = capsule(0.17, 0.32, 10).scale(1.05, 1, 0.7).translate(0, 0.3, 0);
    add(torsoGeo, M.shirt, this.torso);
    // "PURDUE" chest stripe
    add(new THREE.BoxGeometry(0.3, 0.035, 0.005).translate(0, 0.38, 0.122), M.hat, this.torso);
    // neck + head
    add(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 8).translate(0, 0.62, 0), M.skin, this.torso);
    this.head = new THREE.Group(); this.head.position.y = 0.76; this.torso.add(this.head);
    add(new THREE.SphereGeometry(0.115, 18, 14).scale(0.95, 1.08, 1), M.skin, this.head);
    // hair cap
    const hairGeo = new THREE.SphereGeometry(0.122, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.97, 1.08, 1.02).translate(0, 0.012, -0.008);
    this.hair = add(hairGeo, M.hair, this.head);
    // eyes
    add(new THREE.SphereGeometry(0.014, 6, 6), M.eye, this.head, 0.04, 0.02, 0.105);
    add(new THREE.SphereGeometry(0.014, 6, 6), M.eye, this.head, -0.04, 0.02, 0.105);
    add(new THREE.SphereGeometry(0.018, 6, 6).scale(1, 1.2, 1), M.skin, this.head, 0, -0.01, 0.115);
    // hats
    this.hats = {};
    const cap = new THREE.Group();
    add(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.03, 0), M.hat, cap);
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 16, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.9).translate(0, 0.035, 0.06), M.hat, cap);
    add(new THREE.BoxGeometry(0.05, 0.05, 0.005).translate(0, 0.09, 0.118), M.hatGold, cap);
    this.hats.cap = cap;
    const hard = new THREE.Group();
    add(new THREE.SphereGeometry(0.14, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.03, 0), M.hatGold, hard);
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 20).translate(0, 0.035, 0.01), M.hatGold, hard);
    add(new THREE.BoxGeometry(0.03, 0.03, 0.29).translate(0, 0.16, 0), M.hatGold, hard);
    this.hats.hardhat = hard;
    const eng = new THREE.Group(); // striped railroad engineer cap
    const stripeTex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
      g.fillStyle = '#20314d'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#e8e8e8';
      for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 64);
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 1); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const engMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.8 });
    add(new THREE.CylinderGeometry(0.135, 0.125, 0.09, 18).translate(0, 0.07, 0), engMat, eng);
    add(new THREE.SphereGeometry(0.135, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.4, 1).translate(0, 0.115, 0), engMat, eng);
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 16, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.03, 0.06), M.hat, eng);
    this.hats.engineer = eng;
    for (const h of Object.values(this.hats)) { h.visible = false; this.head.add(h); }

    // arms (pivot at shoulder)
    const armGeo = mergeGeometries([capsule(0.05, 0.26, 6).translate(0, -0.17, 0)]);
    const foreGeo = capsule(0.045, 0.22, 6).translate(0, -0.14, 0);
    const handGeo = new THREE.SphereGeometry(0.05, 8, 6).scale(0.8, 1, 0.6).translate(0, -0.3, 0);
    this.arms = [];
    for (const side of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(side * 0.22, 0.52, 0); this.torso.add(sh);
      add(armGeo, M.shirt, sh);
      const el = new THREE.Group(); el.position.y = -0.32; sh.add(el);
      add(foreGeo, M.skin, el);
      add(handGeo, M.skin, el);
      this.arms.push({ sh, el, side });
    }
    // legs (pivot at hip)
    const thigh = capsule(0.075, 0.3, 8).translate(0, -0.22, 0);
    const shin = capsule(0.062, 0.3, 8).translate(0, -0.2, 0);
    const shoe = new THREE.BoxGeometry(0.11, 0.08, 0.26).translate(0, -0.42, 0.04);
    this.legs = [];
    for (const side of [-1, 1]) {
      const hp = new THREE.Group(); hp.position.set(side * 0.1, -0.02, 0); this.hips.add(hp);
      add(thigh, M.pants, hp);
      const kn = new THREE.Group(); kn.position.y = -0.44; hp.add(kn);
      add(shin, M.pants, kn);
      add(shoe, M.shoes, kn);
      this.legs.push({ hp, kn, side });
    }
    // backpack
    this.pack = new THREE.Group();
    add(new THREE.BoxGeometry(0.3, 0.38, 0.14).translate(0, 0.32, -0.19), M.pack, this.pack);
    add(new THREE.BoxGeometry(0.24, 0.16, 0.05).translate(0, 0.2, -0.27), M.pack, this.pack);
    add(new THREE.BoxGeometry(0.31, 0.03, 0.15).translate(0, 0.42, -0.19), M.hatGold, this.pack);
    this.torso.add(this.pack);

    this.phase = 0;
    this.blend = 0;
  }

  apply(c) {
    const M = this.mats;
    M.skin.color.set(c.skin); M.shirt.color.set(c.shirt); M.pants.color.set(c.pants);
    M.shoes.color.set(c.shoes); M.hair.color.set(c.hair);
    for (const [k, h] of Object.entries(this.hats)) h.visible = c.hat === k;
    this.hair.visible = true;
    this.pack.visible = !!c.backpack;
  }

  // speed m/s, grounded, vy vertical velocity
  animate(dt, speed, grounded, vy) {
    const target = grounded ? Math.min(1, speed / 4) : 0.25;
    this.blend += (target - this.blend) * Math.min(1, dt * 8);
    const run = Math.min(1, Math.max(0, (speed - 4.5) / 4));
    this.phase += dt * (grounded ? (4.2 + speed * 1.15) : 0);
    const s = Math.sin(this.phase), b = this.blend;
    const amp = (0.55 + run * 0.35) * b;
    for (const l of this.legs) {
      const p = s * l.side;
      l.hp.rotation.x = p * amp;
      l.kn.rotation.x = Math.max(0, -Math.cos(this.phase + (l.side > 0 ? 0 : Math.PI))) * amp * 1.4;
    }
    for (const a of this.arms) {
      a.sh.rotation.x = -s * a.side * amp * 0.9;
      a.sh.rotation.z = a.side * (0.08 + run * 0.05);
      a.el.rotation.x = -(0.25 + run * 0.9) * b - 0.1;
    }
    if (!grounded) {
      for (const l of this.legs) { l.hp.rotation.x = -0.35 * l.side * 0.3 - 0.25; l.kn.rotation.x = 0.6; }
      for (const a of this.arms) { a.sh.rotation.z = a.side * (0.5 + Math.min(0.6, Math.max(0, vy * 0.06))); }
    }
    this.hips.position.y = 0.95 + Math.abs(Math.cos(this.phase)) * 0.045 * b - 0.02 * b;
    this.torso.rotation.x = 0.06 * b + run * 0.12;
    this.torso.rotation.y = s * 0.08 * b;
    this.head.rotation.y = -s * 0.05 * b;
    // idle breathing
    this.torso.scale.y = 1 + Math.sin(performance.now() * 0.002) * 0.008 * (1 - b);
  }
}
