// 12 hidden golden Boilermaker Specials around campus.
import * as THREE from 'three';

// [id, anchor key (data.landmarks) or special, dx, dz, hint]
const SPOTS = [
  ['bell', 'bellTower', 0, 0, 'beneath the Bell Tower arches'],
  ['engfountain', 'engineeringFountain', 22, 0, 'by the Engineering Fountain'],
  ['blockp', 'blockP', 4, 4, 'at the Unfinished Block P'],
  ['loeb', 'loebFountain', 0, 12, 'beside Loeb Fountain'],
  ['johnpurdue', 'johnPurdueStatue', -5, 4, 'with John Purdue himself'],
  ['armstrong', 'armstrong', 0, 45, 'on the steps of the first man on the Moon'],
  ['mackey', 'mackey', 0, 80, 'outside Mackey Arena'],
  ['rossade', 'rossAde', 0, 0, 'on the 50-yard line at Ross–Ade'],
  ['pmu', 'memorialUnion', -55, 0, 'near the Memorial Union'],
  ['hovde', 'hovde', 0, 45, 'in front of Hovde Hall'],
  ['elliott', 'elliott', 0, -55, 'behind Elliott Hall of Music'],
  ['rail', '@rail', 0, 0, 'along the railroad tracks'],
];

export class Collectibles {
  constructor(ctx, collision, createModel) {
    this.ctx = ctx;
    this.items = [];
    const found = new Set(ctx.settings.get('collected') || []);
    const gold = new THREE.MeshStandardMaterial({ color: 0xcfb991, metalness: 1, roughness: 0.22, emissive: 0x6b5520, emissiveIntensity: 0.5 });
    const glowTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,230,160,0.9)'); r.addColorStop(0.3, 'rgba(230,190,90,0.35)'); r.addColorStop(1, 'rgba(230,190,90,0)');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const beamGeo = new THREE.CylinderGeometry(0.25, 0.6, 40, 12, 1, true).translate(0, 20, 0);

    let template;
    try { template = createModel ? createModel({ scale: 0.13, detail: 'low' }) : null; } catch (e) { console.warn('collectible model failed', e); }
    if (!template) {
      // fallback: golden block "P"
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(0, 1.2); s.lineTo(0.6, 1.2); s.absarc(0.6, 0.9, 0.3, Math.PI / 2, -Math.PI / 2, true); s.lineTo(0.3, 0.6); s.lineTo(0.3, 0); s.lineTo(0, 0);
      template = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }).center().translate(0, 0.6, 0));
    }
    template.traverse((o) => { if (o.isMesh) { o.material = gold; o.castShadow = true; } });

    const data = ctx.data;
    for (const [id, key, dx, dz, hint] of SPOTS) {
      let x, z;
      if (key === '@rail') {
        const r = (data.rails || []).slice().sort((a, b) => b.length - a.length)[0];
        if (!r) continue;
        const i = (r.length >> 2) << 1; x = r[i] + 4; z = r[i + 1];
      } else {
        const lm = data.landmarks[key];
        if (!lm) continue;
        x = lm.x + dx; z = lm.z + dz;
      }
      // nudge into free space
      if (id !== 'bell') {
        outer: for (let r = 0; r < 60; r += 2) {
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
            const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
            if (!collision.solidAt(px, 1, pz) && !collision.solidAt(px + 1, 1, pz) && !collision.solidAt(px - 1, 1, pz)) { x = px; z = pz; break outer; }
            if (r === 0) break;
          }
        }
      }
      const y = collision.groundAt(x, z, 2);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const model = template.clone();
      model.position.y = 0.55;
      g.add(model);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      glow.scale.setScalar(3.2); glow.position.y = 0.9;
      g.add(glow);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.visible = false;
      g.add(beam);
      ctx.scene.add(g);
      const item = { id, hint, x, z, y, group: g, model, glow, beam, found: found.has(id), t: Math.random() * 10 };
      g.visible = !item.found;
      this.items.push(item);
    }
    this.total = this.items.length;
  }

  get count() { return this.items.filter((i) => i.found).length; }

  // returns the item just collected (or null)
  update(dt, env, playerPos) {
    let got = null;
    for (const it of this.items) {
      if (it.found) continue;
      it.t += dt;
      const dx = playerPos.x - it.x, dz = playerPos.z - it.z, d2 = dx * dx + dz * dz;
      it.group.visible = d2 < 900 * 900;
      if (!it.group.visible) continue;
      it.model.rotation.y += dt * 1.2;
      it.model.position.y = 0.55 + Math.sin(it.t * 2) * 0.12;
      it.beam.visible = d2 < 90 * 90 && d2 > 6 * 6;
      it.glow.material.opacity = 0.6 + 0.4 * env.night;
      if (d2 < 2.2 * 2.2 && Math.abs(playerPos.y - it.y) < 2.5) {
        it.found = true; it.group.visible = false; got = it;
        const list = new Set(this.ctx.settings.get('collected') || []); list.add(it.id);
        this.ctx.settings.set('collected', [...list]);
      }
    }
    return got;
  }

  markers() { return this.items.map((i) => ({ x: i.x, z: i.z, found: i.found })); }
}
