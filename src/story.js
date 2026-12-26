import * as THREE from 'three';
import { turn, reach } from './rig.js';
import { HUB, DOOR } from './world.js';
import { U } from './features.js';
import { setGroundTrack } from './sky.js';

export const END = 127;                     // 00:00 - 02:07, satu take tanpa potongan
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Kurva kunci: Hermite dengan tangen Catmull-Rom, jarak waktu boleh tidak sama.
function track(keys) {
  const n = keys[0].length - 1, T = keys.map((k) => k[0]);
  const tan = keys.map((k, i) => Array.from({ length: n }, (_, j) => {
    if (!i || i === keys.length - 1) return 0;
    const p = keys[i - 1], q = keys[i + 1], l = (k[j + 1] - p[j + 1]) / (k[0] - p[0]), r = (q[j + 1] - k[j + 1]) / (q[0] - k[0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);      // monoton: tidak kebablasan melewati kunci
  }));
  return (t) => {
    if (t <= T[0]) return keys[0].slice(1);
    if (t >= T[T.length - 1]) return keys[T.length - 1].slice(1);
    let i = 0; while (t >= T[i + 1]) i++;
    const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u;
    return tan[i].map((m, j) => (2 * u3 - 3 * u2 + 1) * keys[i][j + 1] + (u3 - 2 * u2 + u) * h * m + (3 * u2 - 2 * u3) * keys[i + 1][j + 1] + (u3 - u2) * h * tan[i + 1][j]);
  };
}
export const span = (t, a, b, f = 1) => THREE.MathUtils.smoothstep(t, a, a + f) * (1 - THREE.MathUtils.smoothstep(t, b - f, b));

// Kamera: waktu, posisi, titik pandang, roll (derajat), fov.
const camTrack = track([
  [0, 16.9, 17.3, -4.6, 19.9, 16.4, -2.5, 0, 40],
  [8, 17.0, 17.5, -4.9, 19.8, 16.2, -2.6, 4, 40],
  [13, 17.0, 18.0, -5.0, 19.6, 15.9, -2.5, 9, 40],
  [21, 17.2, 17.8, -4.9, 19.3, 15.9, -2.5, 11, 38],
  [28, 17.4, 17.6, -5.2, 18.9, 16.4, -2.6, 5, 38],
  [31.5, 19.3, 18.5, -5.3, 18.5, 16.7, -2.6, 2, 40],
  [35, 20.9, 16.6, -4.2, 18.4, 16.6, -2.4, -4, 40],
  [40, 19.3, 13.9, -4.5, 18.3, 16.9, -2.4, -10, 46],
  [45, 18.7, 14.1, -4.5, 18.35, 16.7, -2.4, -14, 44],
  [50.5, 18.6, 15.0, -4.25, 18.72, 16.7, -1.85, -8, 23],
  [55, 19.6, 16.4, -6.4, 18.6, 17.4, -3.4, 0, 48],
  [58.5, 18.6, 21.9, -6.4, 20.6, 14.4, -2.4, 24, 46],
  [62, 19.6, 19.0, -6.9, 20.8, 12.9, -2.6, 14, 44],
  [66, 22.6, 14.2, -5.6, 20.3, 12.7, -2.8, 0, 42],
  [70, 22.0, 13.5, -5.4, 19.8, 12.8, -2.7, -6, 42],
  [74, 20.4, 14.4, -5.7, 17.9, 13.4, -2.4, -8, 42],
  [80, 22.6, 15.9, -6.6, 17.2, 14.6, -1.6, 0, 42],
  [85, 25.2, 17.4, -2.2, 16.6, 15.8, -0.8, 12, 44],
  [90, 27.0, 15.4, 5.0, 15.6, 17.0, -1.6, 22, 46],
  [97, 27.6, 15.0, 6.0, 16.2, 17.0, -1.6, 24, 46],
  [102.5, 27.4, 15.3, 5.8, 20.6, 16.2, 0.4, 18, 42],
  [106.5, 26.6, 17.2, 5.0, 25.6, 16.0, -4.8, 4, 42],
  [114, 26.4, 17.4, 4.8, 25.4, 16.2, -5.0, 0, 38],
  [116.6, 26.2, 17.2, 4.8, 19.4, 15.8, -1.8, -10, 46],
  [118.4, 26.0, 16.6, 4.6, 21.6, 16.2, -3.0, 8, 44],
  [120.6, 25.8, 15.8, 4.4, 25.6, 17.6, -5.0, 16, 42],
  [122.2, 25.7, 14.4, 3.2, 23.6, 14.6, -3.0, -10, 46],
  [123.6, 25.4, 11.9, 1.0, 21.4, 11.9, -0.4, -16, 48],
  [127, 25.0, 11.0, 0.5, 20.6, 12.2, -0.2, -6, 44],
]);

// Komandan: posisi pinggul, arah hadap, arah kepala.
const cmdTrack = track([
  [0, 20.35, 16.0, -3.45, -0.8, 0.0, 0.1, 0.1, 1, 0.1],
  [8, 20.45, 16.2, -3.4, -0.8, 0.0, 0.2, 0.2, 1, 0.1],
  [13, 19.9, 15.7, -3.75, -0.6, -0.1, 0.55, 0.1, 1, 0.1],
  [21, 19.55, 15.75, -3.85, -0.7, -0.1, 0.5, 0.0, 1, 0.1],
  [28, 19.2, 15.95, -3.95, -0.8, 0.0, 0.3, 0.0, 1, 0.0],
  [33, 18.4, 15.95, -3.8, -0.1, 0.0, 0.95, 0.0, 1, 0.1],
  [38, 17.5, 16.15, -3.05, 0.8, -0.1, 0.35, 0.0, 1, 0.1],
  [52, 17.5, 16.2, -3.0, 0.85, -0.15, 0.3, 0.0, 1, 0.15],
  [54.5, 18.6, 17.4, -4.5, 0.7, 0.2, -0.5, -0.2, 1, -0.3],
  [57.5, 19.6, 19.0, -4.3, 0.6, -0.7, 0.2, 0.7, 0.6, 0.1],
  [61, 20.9, 16.2, -3.6, 0.3, -0.8, 0.5, 0.7, 0.3, 0.3],
  [65, 20.7, 13.3, -3.7, -0.2, -0.3, 0.9, 0.3, 0.9, 0.2],
  [70, 20.3, 12.8, -3.25, -0.1, -0.45, 0.85, 0.1, 0.9, 0.4],
  [74, 18.4, 13.4, -3.2, -0.5, 0.0, 0.8, 0.0, 1, 0.1],
  [86, 18.2, 13.4, -3.0, -0.55, 0.0, 0.8, 0.0, 1, 0.1],
  [89, 19.0, 13.9, -3.0, 0.5, 0.1, 0.4, 0.2, 1, 0.3],
  [95, 21.2, 14.8, 0.0, 0.8, 0.2, 0.6, 0.6, -0.2, -0.6],
  [100, 24.0, 15.9, 2.9, 0.7, 0.0, 0.7, 0.1, -1, 0.0],
  [103, 25.6, 16.6, 3.6, 0.7, 0.0, 0.7, 0.0, -1, 0.1],
  [106, 27.8, 18.0, 2.6, 0.6, 0.2, -0.6, 0.2, -0.8, -0.3],
  [112, 28.8, 15.6, -0.8, -0.6, 0.0, -0.8, 0.0, 1, 0.0],
  [124, 28.6, 14.0, -0.6, -0.8, 0.0, -0.4, 0.0, 1, 0.1],
]);

// Hantaman puing: waktu dan tempat.
export const HITS = [[116.4, 17.6, 20.4, -2.0], [117.5, 18.9, 16.4, -1.9], [118.7, 24.6, 12.2, -1.8], [120.4, 16.6, 23.0, 1.2], [122.7, 22.3, 12.0, -1.6]];

export const CAPTIONS = [
  [1.5, 6, 'KENDALI MISI: Semua kru, misi dihentikan. Lepaskan teleskop dan kembali ke pesawat.'],
  [9, 14, 'KOMANDAN: Diterima. Aku jemput Spesialis dulu.'],
  [23, 29, 'KENDALI MISI: Awan puing satelit bergerak ke orbit kalian.'],
  [39, 44, 'SPESIALIS: Sebentar, kartunya belum terpasang.'],
  [47, 51, 'KOMANDAN: Tinggalkan. Kita pergi sekarang.'],
  [64, 69, 'KOMANDAN: Membuka pengunci ruang kargo.'],
  [76, 81, 'KOMANDAN: Teleskop siap dilepas.'],
  [92, 98, 'KENDALI MISI: Satelit komunikasi mulai tumbang. Sinyal bisa hilang kapan saja.'],
  [108, 113, 'KOMANDAN: Aku melihat sesuatu. Arah jam sembilan.'],
  [116.5, 120, 'KOMANDAN: Pegangan!'],
];

const M = new THREE.Matrix4(), fwd = V(), up = V(), right = V(), tmp = V(), Y = V(0, 1, 0);
function orient(root, p, f, u) {
  fwd.fromArray(f).normalize(); right.fromArray(u).cross(fwd).normalize(); up.crossVectors(fwd, right);
  root.position.fromArray(p); root.quaternion.setFromRotationMatrix(M.makeBasis(right, up, fwd));
}

export function createStory(W) {
  const r = (() => { let s = 5; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  // Arus puing datang dari arah pandang 01:45, melintasi area kerja.
  const FLOW = V(0.1, 0.12, 0.98).normalize(), SPEED = 34;
  const debris = Array.from({ length: W.debris.count }, () => ({
    t: 115 + Math.pow(r(), 0.8) * 12, c: V(8 + r() * 28, 12.6 + r() * 15, 0), s: 0.35 + Math.pow(r(), 3) * 5,
    ax: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: 2 + r() * 9,
  }));
  const sats = [{ t: 117.2, c: V(23, 21, 0), w: 1.4 }, { t: 119.6, c: V(12, 19, 0), w: 2.2 }, { t: 121.6, c: V(30, 18, 0), w: 3 }, { t: 124.5, c: V(17, 23, 0), w: 1.1 }];
  const sparks = Array.from({ length: W.sparks.count }, (_, i) => ({ h: HITS[i % HITS.length], v: V(r() - 0.5, r() - 0.3, r() - 0.2).normalize().multiplyScalar(2 + r() * 9), l: 0.4 + r() * 0.9 }));
  const obj = new THREE.Object3D(), specHome = HUB.clone().addScaledVector(DOOR, 3.02).add(V(0, 3.72, 0));
  const tangent = V().crossVectors(Y, DOOR).normalize(), W2 = W.arm;
  const jet = { pos: V(), dir: V(), power: 0 };

  function crewPose(rig, t, seed, flex) {
    const s = (f, p = 0) => Math.sin(t * f + seed + p);
    turn(rig, 'spine', 0.08 + 0.05 * s(0.5), 0.05 * s(0.37), 0.04 * s(0.41, 1));
    turn(rig, 'chest', 0.1 + 0.04 * s(0.6), 0.06 * s(0.3, 2), 0);
    turn(rig, 'lLeg', -0.45 * flex + 0.09 * s(0.53), 0, 0.12); turn(rig, 'rLeg', -0.25 * flex + 0.1 * s(0.47, 2), 0, -0.12);
    turn(rig, 'lKnee', 0.75 * flex + 0.12 * s(0.61, 1), 0, 0); turn(rig, 'rKnee', 0.6 * flex + 0.12 * s(0.44, 3), 0, 0);
    turn(rig, 'lFoot', 0.35, 0, 0); turn(rig, 'rFoot', 0.3, 0, 0);
  }
  const local = (rig, x, y, z) => rig.root.localToWorld(tmp.set(x, y, z)).clone();

  function update(t) {
    U.uTime.value = t;
    setGroundTrack(t);

    // ---- Komandan ----
    const k = cmdTrack(t), bob = (f, p) => Math.sin(t * f + p) * 0.03;
    orient(W.cmd.root, [k[0] + bob(0.7, 0), k[1] + bob(0.5, 1), k[2] + bob(0.6, 2)], k.slice(3, 6), k.slice(6, 9));
    crewPose(W.cmd, t, 0, 1);
    const flying = span(t, 53.5, 63, 1.5) + span(t, 88, 106, 2);
    turn(W.cmd, 'head', -0.05 - 0.35 * flying + 0.1 * Math.sin(t * 0.4), 0.35 * Math.sin(t * 0.27), 0);
    W.cmd.root.updateMatrixWorld(true);
    const poleL = tmp.set(0.7, -0.7, -0.35).applyQuaternion(W.cmd.root.quaternion).clone(), poleR = tmp.set(-0.7, -0.7, -0.35).applyQuaternion(W.cmd.root.quaternion).clone();
    const armL = local(W.cmd, 0.42, 0.18 + bob(0.8, 0), 0.42), armR = local(W.cmd, -0.42, 0.14 + bob(0.7, 2), 0.44);
    const wide = local(W.cmd, 0.85, 0.35, 0.25), wideR = local(W.cmd, -0.85, 0.3, 0.3);
    armL.lerp(wide, flying * 0.8); armR.lerp(wideR, flying * 0.8);
    const panelL = HUB.clone().addScaledVector(DOOR, 2.45).add(V(0, 4.0, 0)).addScaledVector(tangent, 0.75);
    armL.lerp(panelL, span(t, 38, 53)); armR.lerp(panelL.clone().add(V(-0.35, 0.25, -0.2)), span(t, 41, 53));
    armL.lerp(V(20.35, 11.95, -2.3), span(t, 65, 72.5)); armR.lerp(V(19.95, 11.9, -2.35), span(t, 66, 72));
    const rail = (a) => V(HUB.x + Math.cos(a) * 2.3, 13.55, Math.sin(a) * 2.3);
    armL.lerp(rail(-0.75), span(t, 73, 87.5)); armR.lerp(rail(-1.1), span(t, 73.5, 87));
    armR.lerp(W.cmd.root.position.clone().add(V(-0.45, 0.55, -1.1)), span(t, 109, 115));       // menunjuk puing
    reach(W.cmd, 'l', armL, poleL); reach(W.cmd, 'r', armR, poleR);

    // ---- Spesialis ----
    const loose = Math.max(0, t - 117.5), p = specHome.clone();
    p.y += Math.sin(t * 0.45) * 0.03;
    p.addScaledVector(V(1.75, 0.12, 0.35), Math.max(0, loose - 0.1) * Math.min(1, loose) ).add(V(0, 0, -Math.sin(Math.min(loose, 4) * 0.8) * 2.4));
    const side = span(t, 30, 54, 6);                              // badan menyamping saat berdiskusi dengan komandan
    p.add(V(0.55 * side, 0, 0.35 * side));
    orient(W.spec.root, p.toArray(), [-1 + 0.2 * side, -0.05 - 0.2 * side, -0.12 - 0.6 * side], [0.05 * Math.sin(t * 0.3), 1, 0.05]);
    if (loose) W.spec.root.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0.5, 0.35, 0.8).normalize(), loose * 1.9));   // rotasi sumbu bebas
    crewPose(W.spec, t + 9, 2, 0.8);
    turn(W.spec, 'head', 0.22 - 0.2 * span(t, 29, 38) + 0.06 * Math.sin(t * 0.5), 0.5 * span(t, 29, 39) + 0.35 * span(t, 44, 54) + 0.08 * Math.sin(t * 0.33), 0);
    W.spec.root.updateMatrixWorld(true);
    const sL = tmp.set(0.75, -0.6, -0.3).applyQuaternion(W.spec.root.quaternion).clone(), sR = tmp.set(-0.75, -0.6, -0.3).applyQuaternion(W.spec.root.quaternion).clone();
    const work = HUB.clone().addScaledVector(DOOR, 2.3), fl = Math.min(1, loose * 1.6);
    const hL = work.clone().add(V(0, 4.15 + 0.05 * Math.sin(t * 1.3), 0)).addScaledVector(tangent, 0.3), hR = work.clone().add(V(0, 4.45 + 0.08 * Math.sin(t * 0.9), 0)).addScaledVector(tangent, -0.24 + 0.05 * Math.sin(t * 1.7));
    hL.lerp(local(W.spec, 0.85, 0.6 + 0.3 * Math.sin(t * 5), 0.3), fl); hR.lerp(local(W.spec, -0.85, 0.7 + 0.3 * Math.sin(t * 4.3), 0.2), fl);
    reach(W.spec, 'l', hL, sL); reach(W.spec, 'r', hR, sR);

    // ---- Lengan robot (hierarki) ----
    const hit = Math.max(0, t - 118.7), swing = THREE.MathUtils.smoothstep(t, 70, 87), wr = V(26 - 7.6 * swing + 0.4 * Math.sin(t * 0.08), 21 - 1.4 * swing + 0.4 * Math.sin(t * 0.11), -9.4 + 3 * swing).add(V(1.5, -0.8, 1.2).multiplyScalar(Math.min(hit, 3)));
    const S = W2.shoulder.position, to = wr.clone().sub(S), d = Math.min(to.length(), W2.L1 + W2.L2 - 0.05); to.normalize();
    const ca = (W2.L1 ** 2 + d * d - W2.L2 ** 2) / (2 * W2.L1 * d), out = V(0.55, 0.8, -0.25); out.addScaledVector(to, -out.dot(to)).normalize();
    const e = S.clone().addScaledVector(to, ca * W2.L1).addScaledVector(out, Math.sqrt(1 - ca * ca) * W2.L1), end = S.clone().addScaledVector(to, d);
    W2.shoulder.quaternion.setFromUnitVectors(Y, e.clone().sub(S).normalize());
    W2.elbow.quaternion.copy(W2.shoulder.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(Y, end.sub(e).normalize()));
    W2.wrist.quaternion.copy(W2.shoulder.quaternion).multiply(W2.elbow.quaternion).invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15 * Math.sin(t * 0.3), 2.2 + hit * 1.2, 0.1 + hit * 0.7)));
    W.tool.rotation.y = 2.4 + 0.12 * Math.sin(t * 0.25);

    // ---- Panel surya lepas (translasi + rotasi) ----
    const off = Math.max(0, t - 116.4), P = W.hubble.panels[1];
    P.position.set(-0.96 + off * 0.9, 8.2 + off * 0.5, -1.28 + off * 0.7); P.rotation.set(off * 0.5, 0.6435 + off * 0.35, off * 0.8);

    // ---- Tali: kurva dari pinggang komandan ke spesialis, lalu ke rel ruang kargo ----
    const A = local(W.cmd, -0.18, 0.0, 0.24), B0 = local(W.spec, 0.2, -0.05, 0.1), B1 = V(21.6, 11.86, -2.72);
    const swap = THREE.MathUtils.smoothstep(t, 53, 57), B = B0.lerp(B1, swap), len = A.distanceTo(B), sag = Math.max(0.1, 0.55 - len * 0.05);
    const c = [A]; for (let i = 1; i < 5; i++) { const u = i / 5, w = Math.sin(u * Math.PI); c.push(A.clone().lerp(B, u).add(V(Math.sin(t * 0.8 + u * 5) * 0.16 * w, -sag * w, Math.cos(t * 0.6 + u * 4) * 0.16 * w))); } c.push(B);
    W.tether.geometry.dispose(); W.tether.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 48, 0.018, 6);
    W.tether.visible = t < 104;

    // ---- Puing, satelit, percikan ----
    const active = t > 104; W.debris.visible = active;
    if (active) {
      debris.forEach((q, i) => {
        const dt = t - q.t, on = dt > -6.5 && dt < 1.2;
        obj.position.copy(q.c).addScaledVector(FLOW, dt * SPEED); obj.quaternion.setFromAxisAngle(q.ax, t * q.w); obj.scale.setScalar(on ? q.s : 0);
        obj.updateMatrix(); W.debris.setMatrixAt(i, obj.matrix);
      });
      W.debris.instanceMatrix.needsUpdate = true;
    }
    W.sats.forEach((s, i) => { const q = sats[i], dt = t - q.t; s.visible = active && dt > -7 && dt < 2.5; s.position.copy(q.c).addScaledVector(FLOW, dt * SPEED * 0.7); s.rotation.set(t * q.w, t * q.w * 0.6, 0); });
    W.sparks.visible = t > 116;
    if (W.sparks.visible) {
      sparks.forEach((q, i) => { const dt = t - q.h[0], u = dt / q.l; obj.position.set(q.h[1], q.h[2], q.h[3]).addScaledVector(q.v, dt); obj.quaternion.identity(); obj.scale.setScalar(u > 0 && u < 1 ? (1 - u) * 1.3 : 0); obj.updateMatrix(); W.sparks.setMatrixAt(i, obj.matrix); });
      W.sparks.instanceMatrix.needsUpdate = true;
    }

    // Semburan pendorong jetpack untuk volumetric fog.
    jet.power = Math.max(span(t, 9, 12, 0.6), span(t, 54, 60, 0.8), span(t, 88, 92, 0.6), span(t, 98, 102, 0.6));
    jet.pos.copy(local(W.cmd, 0, 0.1, -0.5)); jet.dir.set(0, -0.35, -1).applyQuaternion(W.cmd.root.quaternion).normalize();
  }

  const look = V(), q = new THREE.Quaternion();
  function camera(cam, t) {
    const c = camTrack(t);
    let shake = 0; for (const h of HITS) if (t > h[0]) shake += Math.exp(-(t - h[0]) * 2.4);
    const n = (f, p) => Math.sin(t * f + p) + 0.6 * Math.sin(t * f * 1.73 + p * 2.1);
    cam.position.set(c[0] + 0.03 * n(0.5, 0) + 0.05 * shake * n(31, 1), c[1] + 0.03 * n(0.43, 2) + 0.05 * shake * n(37, 3), c[2] + 0.03 * n(0.39, 4));
    cam.up.set(0, 1, 0); cam.lookAt(look.set(c[3], c[4], c[5]));
    cam.quaternion.multiply(q.setFromEuler(new THREE.Euler(0.008 * shake * n(41, 0), 0.008 * shake * n(35, 5), THREE.MathUtils.degToRad(c[6] + 0.4 * n(0.31, 1)))));
    cam.fov = c[7]; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  return { update, camera, jet, focus: (t) => camTrack(t).slice(3, 6) };
}
