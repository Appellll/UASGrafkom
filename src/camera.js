import * as THREE from 'three';
import { HUB } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RADIUS = 0.45;                                                       // jari-jari bola tabrakan kamera

// Penghalang: kapsul (titik a-b, jari-jari r) dan kotak (pusat c, setengah ukuran h).
const SOLIDS = [
  { n: 'Hubble', a: V(HUB.x, HUB.y + 1.6, 0), b: V(HUB.x, HUB.y + 3.6, 0), r: 2.3 },
  { n: 'Hubble', a: V(HUB.x, HUB.y + 5.5, 0), b: V(HUB.x, HUB.y + 12, 0), r: 1.7 },
  { n: 'Hidung shuttle', a: V(31.6, 10, 0), b: V(36.6, 9.2, 0), r: 2.6 },
  { n: 'Mesin shuttle', a: V(3.5, 10, 0), b: V(11, 10, 0), r: 3.6 },
  { n: 'Lantai ruang kargo', c: V(21.3, 8.4, 0), h: V(8.8, 2.75, 2.9) },
  { n: 'Dinding ruang kargo', c: V(21.3, 9.4, 2.75), h: V(8.8, 2.4, 0.2) },
  { n: 'Dinding ruang kargo', c: V(21.3, 9.4, -2.75), h: V(8.8, 2.4, 0.2) },
  { n: 'Sayap', c: V(9, 7.8, 0), h: V(6.5, 0.7, 11) },
  { n: 'Ekor', c: V(3.2, 17, 0), h: V(3, 5, 0.35) },
];
const ab = V(), ap = V(), cp = V();

// Dorong kamera keluar dari semua penghalang; mengembalikan nama objek yang disentuh.
export function collide(p, moving = []) {
  let hit = '';
  for (let pass = 0; pass < 3; pass++) for (const s of [...SOLIDS, ...moving]) {
    if (s.a) { ab.subVectors(s.b, s.a); const u = THREE.MathUtils.clamp(ap.subVectors(p, s.a).dot(ab) / ab.lengthSq(), 0, 1); cp.copy(s.a).addScaledVector(ab, u); }
    else cp.set(...['x', 'y', 'z'].map((k) => THREE.MathUtils.clamp(p[k], s.c[k] - s.h[k], s.c[k] + s.h[k])));
    const min = RADIUS + (s.r || 0), d = ap.subVectors(p, cp), l = d.length();
    if (l >= min) continue;
    hit = s.n;
    if (l > 1e-4) p.addScaledVector(d, (min - l) / l);
    else { const k = ['x', 'y', 'z'].map((q) => s.h ? s.h[q] - Math.abs(p[q] - s.c[q]) : 1), i = k.indexOf(Math.min(...k)), q = 'xyz'[i]; p[q] = s.h ? s.c[q] + Math.sign(p[q] - s.c[q] || 1) * (s.h[q] + min) : p[q] + min; }
  }
  return hit;
}

// Kamera bebas (WASD/QE, mouse, Z/C roll, roda = zoom) dan kamera orbit, keduanya memakai collision.
export function createFreeCamera(cam, dom, W) {
  const keys = {}, vel = V(0, 0, 0), target = V(HUB.x, 17, 0), sph = new THREE.Spherical(12, 1.2, 1);
  const q = new THREE.Quaternion(), ax = V(0, 0, 0), S = { mode: 'free', hit: '', keys, target, sph };
  let fov = 45, drag = false;
  const rot = (x, y, z) => { for (const [a, v] of [[V(0, 1, 0), y], [V(1, 0, 0), x], [V(0, 0, 1), z]]) if (v) cam.quaternion.multiply(q.setFromAxisAngle(a, v)); };
  dom.addEventListener('pointerdown', (e) => { drag = true; dom.setPointerCapture(e.pointerId); });
  dom.addEventListener('pointerup', () => { drag = false; });
  dom.addEventListener('pointermove', (e) => {
    if (!drag || !S.on) return;
    if (S.mode === 'free') rot(-e.movementY * 0.0025, -e.movementX * 0.0025, 0);
    else { sph.theta -= e.movementX * 0.005; sph.phi = THREE.MathUtils.clamp(sph.phi - e.movementY * 0.005, 0.12, 3.0); }
  });
  dom.addEventListener('wheel', (e) => {
    if (!S.on) return;
    e.preventDefault();
    if (S.mode === 'free') fov = THREE.MathUtils.clamp(fov * (1 + e.deltaY * 0.0006), 12, 85);
    else sph.radius = THREE.MathUtils.clamp(sph.radius * (1 + e.deltaY * 0.0008), 2, 60);
  }, { passive: false });
  addEventListener('keydown', (e) => { keys[e.code] = true; });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  S.enter = (mode) => {
    S.on = true; S.mode = mode; fov = cam.fov; vel.set(0, 0, 0);
    if (mode === 'orbit') { sph.setFromVector3(ap.subVectors(cam.position, target)); sph.radius = Math.max(sph.radius, 13); sph.phi = Math.min(sph.phi, 1.75); }
  };
  S.update = (dt) => {
    const k = (a, b) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0);
    const moving = [W.cmd, W.spec].map((r, i) => ({ n: i ? 'Spesialis' : 'Komandan', a: r.root.localToWorld(V(0, -0.5, 0)), b: r.root.localToWorld(V(0, 0.6, 0)), r: 0.5 }));
    if (S.mode === 'free') {
      rot(k('ArrowUp', 'ArrowDown') * dt * 0.9, k('ArrowLeft', 'ArrowRight') * dt * 0.9, k('KeyZ', 'KeyC') * dt * 0.9);   // pitch, yaw, roll
      ax.set(k('KeyD', 'KeyA'), k('KeyE', 'KeyQ'), k('KeyS', 'KeyW')).applyQuaternion(cam.quaternion);
      vel.addScaledVector(ax, dt * (keys.ShiftLeft ? 40 : 14)).multiplyScalar(Math.exp(-dt * 2.6));
      fov = THREE.MathUtils.clamp(fov * (1 - k('Equal', 'Minus') * dt), 12, 85);
      cam.position.addScaledVector(vel, dt);
      S.hit = collide(cam.position, moving);
      if (S.hit) vel.multiplyScalar(0.6);
    } else {
      sph.theta += (k('ArrowRight', 'ArrowLeft') * 0.8 + (drag ? 0 : 0.12)) * dt; sph.phi = THREE.MathUtils.clamp(sph.phi + k('ArrowDown', 'ArrowUp') * dt * 0.8, 0.12, 3.0);
      sph.radius = THREE.MathUtils.clamp(sph.radius * (1 - k('KeyW', 'KeyS') * dt), 2, 60);
      cam.position.setFromSpherical(sph).add(target);
      S.hit = collide(cam.position, moving);
      cam.up.set(0, 1, 0); cam.lookAt(target);
    }
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  };
  return S;
}
