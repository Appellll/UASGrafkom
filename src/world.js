import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enhance, foilMaps, panelMaps } from './materials.js';
import { makeRig, BONES } from './rig.js';
import { createSky, earthMaps } from './sky.js';

// Koordinat dunia (meter): X = ekor ke hidung shuttle, Y = keluar dari ruang kargo, Z = sisi kanan.
export const HUB = new THREE.Vector3(16.4, 12.3, 0);                      // dasar teleskop Hubble
export const DOOR = new THREE.Vector3(0.8, 0, -0.6);                       // arah pintu peralatan yang diperbaiki
const BAY = 'vOP.x>12.6&&vOP.x<30.&&vOP.y>11.6';                           // atap ruang kargo yang dibuka
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// UV dari posisi dunia (tri-planar per segitiga) supaya ukuran tekstur seragam.
function planarUV(geo, k) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2), A = v3(), B = v3(), C = v3();
  for (let i = 0; i < p.count; i += 3) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1).sub(A); C.fromBufferAttribute(p, i + 2).sub(A); B.cross(C);
    const n = [Math.abs(B.x), Math.abs(B.y), Math.abs(B.z)], ax = n.indexOf(Math.max(...n));
    for (let j = i; j < i + 3; j++) {
      const q = [p.getX(j), p.getY(j), p.getZ(j)];
      uv[j * 2] = q[ax === 0 ? 2 : 0] * k; uv[j * 2 + 1] = q[ax === 1 ? 2 : 1] * k;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Pengumpul geometri: semua bagian dengan material sama digabung jadi satu mesh.
function makeKit() {
  const bins = new Map();
  const add = (mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], uvScale = 0.5) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    g.applyMatrix4(new THREE.Matrix4().compose(v3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), v3(1, 1, 1)));
    if (uvScale) planarUV(g, uvScale);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
  };
  return {
    add,
    box: (mat, size, pos, rot, bevel = 0.02, k) => add(mat, new RoundedBoxGeometry(...size, 3, Math.min(bevel, ...size.map((s) => s * 0.45))), pos, rot, k),
    // Batang silinder dari titik A ke B.
    rod: (mat, A, B, r, seg = 10, k) => {
      const p = v3(...A), q = v3(...B), dir = q.clone().sub(p), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize()));
      add(mat, new THREE.CylinderGeometry(r, r, dir.length(), seg), p.add(q).multiplyScalar(0.5).toArray(), [e.x, e.y, e.z], k);
    },
    build: (parent, opt = {}) => [...bins].map(([mat, list]) => {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = m.receiveShadow = true; Object.assign(m, opt); parent.add(m); return m;
    }),
  };
}

// Lembar melengkung: profil [y,z] ditarik sepanjang X. Untuk pintu ruang kargo dan dinding dalam.
function sweep(profile, x0, x1) {
  const pos = [], uv = [], idx = [];
  let len = 0;
  profile.forEach(([y, z], i) => {
    if (i) len += Math.hypot(y - profile[i - 1][0], z - profile[i - 1][1]);
    pos.push(x0, y, z, x1, y, z); uv.push(x0 * 0.4, len * 0.4, x1 * 0.4, len * 0.4);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function makeMaterials(mirror) {
  const [foilN, foilR] = foilMaps(), [panN, panR] = panelMaps(1024, {}), [quiN, quiR] = panelMaps(1024, { cols: 8, rows: 6, rivets: 6, seed: 11, quilt: 4 });
  const std = (o, e) => enhance(new THREE.MeshStandardMaterial(o), e);
  const pan = { normalMap: panN, roughnessMap: panR }, foil = { normalMap: foilN, roughnessMap: foilR };
  return {
    gold: std({ ...foil, color: 0xe0a040, metalness: 1, roughness: 0.85, normalScale: v2(1.5) }, { dirt: 0.25 }),
    silver: std({ ...foil, color: 0xc9ced2, metalness: 1, roughness: 0.5, normalScale: v2(0.7) }, { dirt: 0.3 }),
    tube: std({ normalMap: quiN, roughnessMap: quiR, color: 0x868d92, metalness: 0.95, roughness: 0.9, normalScale: v2(0.8) }, { dirt: 0.55, scale: 0.9, rim: 0.4, caustic: 0.3 }),
    alu: std({ ...pan, color: 0xb9bec2, metalness: 0.9, roughness: 1 }, { dirt: 0.4 }),
    dark: std({ ...pan, color: 0x23272b, metalness: 0.6, roughness: 1.2 }, { dirt: 0.3, rim: 0.2 }),
    white: std({ ...pan, color: 0xd9d9d4, metalness: 0.05, roughness: 1.2, normalScale: v2(0.5) }, { dirt: 0.35 }),
    fabric: std({ ...foil, color: 0xd8d6cc, metalness: 0, roughness: 2.2, normalScale: v2(0.6) }, { dirt: 0.3, sss: 0xfff0dc, thick: 0.5 }),
    yellow: std({ color: 0xd8941e, metalness: 0.3, roughness: 0.45 }, { dirt: 0.5 }),
    radiator: std({ ...pan, color: 0x8f9894, metalness: 0.95, roughness: 0.95, normalScale: v2(0.5), side: THREE.DoubleSide }, { dirt: 0.45, rim: 0.3, caustic: 0.22 }),
    liner: std({ ...foil, color: 0xcfcdc4, metalness: 0.1, roughness: 1.8, normalScale: v2(0.7), side: THREE.DoubleSide }, { dirt: 0.4 }),
    solar: std({ color: 0x6b4a26, metalness: 0.55, roughness: 0.4, side: THREE.DoubleSide }, { dirt: 0.4, sss: 0xffa040, thick: 0.35 }),
    deck: std({ ...pan, color: 0x9aa4ad, metalness: 0.95, roughness: 0.5, normalScale: v2(0.35) }, { dirt: 0.3, mirror }),
    lamp: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfff1d0, emissiveIntensity: 4 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x46d6e8, emissiveIntensity: 1.6 }),
    beacon: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2a14, emissiveIntensity: 8 }),
  };
}
const v2 = (s) => new THREE.Vector2(s, s);

function buildBay(M) {
  const g = new THREE.Group(), k = makeKit();
  // Dinding dalam ruang kargo.
  const half = [];
  for (let i = 0; i <= 24; i++) { const a = Math.PI * (i / 24); half.push([11.45 - Math.sin(a) * 2.6, -Math.cos(a) * 2.68]); }
  k.add(M.liner, sweep(half, 12.6, 30), undefined, undefined, 0);
  // Sekat depan dan belakang menutup potongan badan pesawat.
  const cap = new THREE.Shape();
  cap.moveTo(-2.76, -4); cap.lineTo(2.76, -4); cap.lineTo(2.76, 0.4); cap.quadraticCurveTo(2.6, 1.5, 0, 1.52); cap.quadraticCurveTo(-2.6, 1.5, -2.76, 0.4);
  const capGeo = new THREE.ExtrudeGeometry(cap, { depth: 0.12, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 });
  k.add(M.white, capGeo, [29.95, 11.55, 0], [0, Math.PI / 2, 0]); k.add(M.white, capGeo, [12.5, 11.55, 0], [0, Math.PI / 2, 0]);
  k.add(M.alu, new THREE.CylinderGeometry(0.75, 0.75, 0.5, 40), [29.8, 11.0, 0], [0, 0, Math.PI / 2]);   // palka airlock
  k.add(M.yellow, new THREE.TorusGeometry(0.8, 0.035, 10, 48), [29.52, 11.0, 0], [0, Math.PI / 2, 0]);
  // Longeron, rusuk, pegangan.
  for (const s of [-1, 1]) {
    k.box(M.white, [17.4, 0.2, 0.26], [21.3, 11.6, s * 2.72], [0, 0, 0], 0.05);
    k.rod(M.yellow, [13, 11.86, s * 2.72], [29.6, 11.86, s * 2.72], 0.022);
    for (let x = 13; x < 30; x += 1.18) { k.rod(M.yellow, [x, 11.68, s * 2.72], [x, 11.86, s * 2.72], 0.018, 6); }
    for (let i = 0; i < 6; i++) k.add(M.lamp, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 20), [14.4 + i * 2.9, 10.9, s * 2.5], [Math.PI / 2, 0, 0]);
  }
  for (let x = 13.4; x < 30; x += 1.5) {
    const arc = []; for (let i = 0; i <= 20; i++) { const a = Math.PI * (i / 20); arc.push(v3(x, 11.45 - Math.sin(a) * 2.55, -Math.cos(a) * 2.63)); }
    k.add(M.alu, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 32, 0.045, 6));
  }
  // Pintu ruang kargo terbuka: radiator di sisi dalam.
  for (const s of [-1, 1]) for (let p = 0; p < 4; p++) {
    const prof = [];
    for (let i = 0; i <= 14; i++) {
      const u = (i / 14) * Math.PI * 0.5, y = Math.sin(u) * 1.45, z = (Math.cos(u) - 1) * 2.75, r = 2.75;  // posisi tertutup relatif ke engsel, lalu diputar 157 derajat
      prof.push([11.72 + y * Math.cos(r) - z * Math.sin(r), s * (2.86 + z * Math.cos(r) + y * Math.sin(r))]);
    }
    const x = 12.75 + p * 4.32;
    k.add(M.radiator, sweep(prof, x, x + 4.2), undefined, undefined, 0);
    for (const e of [x, x + 4.2]) k.add(M.white, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(prof.map(([y, z]) => v3(e, y, z))), 20, 0.05, 6));
  }
  // Cincin dudukan Hubble.
  k.add(M.alu, new THREE.TorusGeometry(2.1, 0.12, 14, 72), [HUB.x, 11.75, 0], [Math.PI / 2, 0, 0]);
  k.add(M.dark, new THREE.CylinderGeometry(1.9, 1.6, 1.4, 48), [HUB.x, 10.9, 0]);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.box(M.alu, [0.3, 0.75, 0.3], [HUB.x + Math.cos(a) * 1.95, 12.0, Math.sin(a) * 1.95], [0, -a, 0]); }
  for (const s of [-1, 1]) { k.box(M.gold, [1.5, 1.0, 0.8], [HUB.x + 0.2, 10.6, s * 2.1], [0, 0, 0], 0.08, 1); k.box(M.gold, [1.0, 0.9, 1.1], [13.6, 10.9, s * 1.5], [0, 0, 0], 0.08, 1); }
  // Kotak peralatan berbalut foil emas + rangka.
  const boxes = [[20.0, 11.0, 1.75, 1.3, 1.15, 0.95], [21.8, 10.95, 1.8, 1.4, 1.0, 0.9], [23.8, 11.15, 1.75, 1.6, 1.4, 1.0], [26.0, 11.0, 1.7, 1.5, 1.1, 1.0],
    [20.2, 11.0, -1.85, 1.1, 1.0, 0.8], [22.2, 11.2, -1.8, 1.7, 1.45, 0.9], [24.6, 10.95, -1.85, 1.2, 0.95, 0.8], [26.6, 11.05, -1.75, 1.6, 1.15, 0.95]];
  boxes.forEach(([x, y, z, a, b, c], i) => {
    k.box(i === 1 ? M.silver : M.gold, [a, b, c], [x, y, z], [0, 0, 0], 0.07, 1);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.rod(M.alu, [x + sx * a * 0.52, y - b / 2 - 0.3, z + sz * c * 0.54], [x + sx * a * 0.52, y + b / 2 + 0.05, z + sz * c * 0.54], 0.03, 8);
    k.box(M.alu, [a * 0.5, 0.05, c * 0.5], [x, y + b / 2 + 0.03, z], [0, 0, 0], 0.02);
    k.rod(M.yellow, [x - a * 0.3, y + b / 2 + 0.16, z], [x + a * 0.3, y + b / 2 + 0.16, z], 0.02);
  });
  // Instrumen cadangan dan tabung di dekat kabin.
  for (const s of [-1, 1]) k.add(M.silver, new THREE.SphereGeometry(0.55, 32, 20), [28.5, 10.4, s * 1.4], undefined, 1);
  k.build(g);
  // Meja kerja mengilap: bidang pantul (planar reflection).
  const deck = new THREE.Mesh(new RoundedBoxGeometry(8.6, 0.12, 2.1, 3, 0.03), M.deck);
  deck.position.set(23.6, 11.05, 0); deck.receiveShadow = deck.castShadow = true;
  const uv = deck.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i));
  g.add(deck);
  return { group: g, deck };
}

function buildHubble(M) {
  const g = new THREE.Group(), k = makeKit(); g.position.copy(HUB);
  const lathe = (pts, seg = 96) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const wrap = (geo, u, v) => { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return geo; };
  const ang = Math.atan2(-DOOR.z, DOOR.x);
  // Badan utama.
  k.add(M.tube, wrap(lathe([[2.08, 0.12], [2.14, 0.2], [2.14, 3.5], [2.1, 3.56]]), 3, 0.8), undefined, undefined, 0);
  k.add(M.tube, wrap(lathe([[2.12, 5.12], [2.12, 5.2], [1.6, 5.62], [1.55, 5.7], [1.55, 9.4], [1.62, 9.45], [1.62, 9.6], [1.55, 9.65], [1.55, 13.15], [1.5, 13.2], [1.44, 13.1], [1.44, 9.8]]), 2.4, 2.4), undefined, undefined, 0);
  k.add(M.dark, new THREE.CylinderGeometry(1.42, 1.42, 0.05, 64), [0, 9.9, 0]);
  k.add(M.silver, new THREE.CylinderGeometry(2.08, 1.95, 0.14, 72), [0, 0.1, 0]);
  // Bagian peralatan: 12 pintu, satu terbuka memperlihatkan rak elektronik.
  k.add(M.dark, new THREE.CylinderGeometry(1.75, 1.75, 1.6, 48), [0, 4.34, 0]);
  for (const y of [3.6, 5.08]) k.add(M.alu, new THREE.TorusGeometry(2.1, 0.06, 10, 96), [0, y, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const a = ang + (i * Math.PI) / 6, x = Math.cos(a), z = -Math.sin(a);
    k.box(M.alu, [0.14, 1.46, 0.08], [Math.cos(a + 0.262) * 2.08, 4.34, -Math.sin(a + 0.262) * 2.08], [0, a + 0.262, 0]);
    if (!i) continue;
    k.box(i % 3 ? M.tube : M.silver, [0.09, 1.38, 0.98], [x * 2.05, 4.34, z * 2.05], [0, a, 0], 0.03, 0.4);
    k.rod(M.yellow, [x * 2.18 + z * 0.3, 4.0, z * 2.18 - x * 0.3], [x * 2.18 + z * 0.3, 4.7, z * 2.18 - x * 0.3], 0.02, 8);
  }
  const D = (r, y, s) => [Math.cos(ang) * r + Math.sin(ang) * s, y, -Math.sin(ang) * r + Math.cos(ang) * s];
  for (let i = 0; i < 15; i++) k.box(i % 4 === 1 ? M.alu : M.dark, [0.3, 0.42, 0.018], D(1.92, 4.72, -0.4 + i * 0.055), [0, ang, 0], 0.005);
  k.box(M.alu, [0.1, 0.62, 0.86], D(1.86, 4.08, 0), [0, ang, 0], 0.03);
  for (let i = 0; i < 4; i++) k.box(M.silver, [0.16, 0.22, 0.17], D(1.96, 4.0 + (i % 2) * 0.26, -0.28 + i * 0.18), [0, ang, 0], 0.02, 2);
  k.box(M.screen, [0.02, 0.05, 0.12], D(2.05, 4.28, 0.26), [0, ang, 0], 0.005);
  for (const s of [-1, 1]) k.box(M.tube, [0.5, 1.38, 0.05], D(2.32, 4.34, s * 0.58), [0, ang + s * 0.25, 0], 0.02, 0.4);   // daun pintu terbuka
  // Pegangan kuning, rusuk, kabel.
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + 0.2, x = Math.cos(a), z = Math.sin(a);
    k.rod(M.yellow, [x * 2.24, 0.7, z * 2.24], [x * 2.24, 3.1, z * 2.24], 0.022, 8);
    for (const y of [0.7, 1.5, 2.3, 3.1]) k.rod(M.yellow, [x * 2.12, y, z * 2.12], [x * 2.24, y, z * 2.24], 0.018, 6);
    if (i % 2) k.rod(M.yellow, [x * 1.66, 6.3, z * 1.66], [x * 1.66, 8.6, z * 1.66], 0.022, 8);
    k.box(M.dark, [0.12, 0.36, 0.5], [x * 2.16, 1.9 + (i % 3) * 0.3, z * 2.16], [0, -a - 0.35, 0], 0.03);
  }
  k.add(M.yellow, new THREE.TorusGeometry(2.24, 0.025, 8, 96), [0, 0.35, 0], [Math.PI / 2, 0, 0]);
  for (const y of [6.6, 8.2, 10.6, 11.8]) k.add(M.alu, new THREE.TorusGeometry(1.56, 0.025, 8, 80), [0, y, 0], [Math.PI / 2, 0, 0]);
  // Antena parabola (quadric: paraboloid) di dua tiang.
  const dish = lathe(Array.from({ length: 14 }, (_, i) => { const r = 0.02 + (i / 13) * 0.62; return [r, r * r * 0.55]; }), 48);
  for (const s of [-1, 1]) {
    const x = 0.8 * s, z = -0.6 * s;
    k.rod(M.white, [x * 1.5, 6.2, z * 1.5], [x * 3.1, 6.9, z * 3.1], 0.035);
    k.add(M.radiator, dish, [x * 3.15, 6.95, z * 3.15], [0.5 * s, 0, -0.7 * s]);
    k.rod(M.white, [x * 3.15, 6.95, z * 3.15], [x * 3.5, 7.35, z * 3.5], 0.012, 6);
  }
  // Tutup lubang teleskop.
  k.add(M.tube, new THREE.CylinderGeometry(1.55, 1.55, 0.08, 64), [-1.45, 14.55, 0], [0, 0, Math.PI / 2 + 0.25]);
  k.build(g);
  // Dua panel surya; yang satu lepas saat puing menghantam.
  const panels = [1, -1].map((s) => {
    const p = new THREE.Group(), pk = makeKit(), z = s * 2.95;
    p.position.set(0.6 * s * 1.6, 8.2, 0.8 * s * 1.6); p.rotation.y = 0.6435;
    pk.rod(M.alu, [0, 0, 0], [0, 0, z], 0.05);
    for (const h of [-1, 1]) {
      pk.box(M.solar, [0.02, 3.1, 2.4], [0, h * 1.75, z], [0, 0, 0], 0.005, 1);
      for (let r = 0; r <= 8; r++) pk.box(M.dark, [0.035, 0.025, 2.42], [0, h * (0.2 + r * 0.385), z], [0, 0, 0], 0.005);
      for (let c = 0; c <= 5; c++) pk.box(M.dark, [0.035, 3.1, 0.022], [0, h * 1.75, z - 1.2 + c * 0.48], [0, 0, 0], 0.005);
      pk.rod(M.alu, [0, h * 3.32, z - 1.28], [0, h * 3.32, z + 1.28], 0.045);
    }
    pk.build(p); g.add(p); return p;
  });
  return { group: g, panels };
}

// Lengan robot shuttle: transformasi hierarkis bahu -> siku -> pergelangan -> pijakan.
function buildArm(M) {
  const L1 = 6.7, L2 = 7.1, shoulder = new THREE.Group(), elbow = new THREE.Group(), wrist = new THREE.Group();
  shoulder.position.set(28.4, 12.0, -2.85); elbow.position.y = L1; wrist.position.y = L2; shoulder.add(elbow); elbow.add(wrist);
  const seg = (parent, L) => {
    const k = makeKit();
    k.rod(M.fabric, [0, 0.35, 0], [0, L - 0.35, 0], 0.17, 28, 0.8);
    for (const y of [0.35, L * 0.5, L - 0.35]) k.add(M.alu, new THREE.CylinderGeometry(0.2, 0.2, 0.12, 28), [0, y, 0]);
    k.add(M.white, new THREE.CylinderGeometry(0.24, 0.24, 0.52, 28), [0, 0, 0], [Math.PI / 2, 0, 0]);
    k.box(M.dark, [0.16, 0.3, 0.22], [0.24, L * 0.72, 0]); k.rod(M.dark, [0.19, 0.5, 0.08], [0.19, L - 0.5, 0.08], 0.018, 6);
    k.build(parent);
  };
  seg(shoulder, L1); seg(elbow, L2);
  const k = makeKit();
  k.add(M.white, new THREE.CylinderGeometry(0.2, 0.2, 0.44, 24), [0, 0, 0], [Math.PI / 2, 0, 0]);
  k.rod(M.white, [0, 0.1, 0], [0, 0.9, 0], 0.14, 20); k.rod(M.alu, [0, 0.9, 0], [0, 1.25, 0], 0.18, 20);
  k.box(M.alu, [0.7, 0.06, 0.6], [0, 1.3, 0], [0, 0, 0], 0.02); k.rod(M.yellow, [-0.32, 1.33, 0.28], [-0.32, 2.2, 0.28], 0.022); k.rod(M.yellow, [0.32, 1.33, 0.28], [0.32, 2.2, 0.28], 0.022); k.rod(M.yellow, [-0.32, 2.2, 0.28], [0.32, 2.2, 0.28], 0.022);
  k.build(wrist);
  return { shoulder, elbow, wrist, L1, L2 };
}

function buildShuttle(gltf, M) {
  const g = new THREE.Group(), toWorld = new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, -1, 0, -1, 0, 0, 0, 0, 0, 0, 1);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.name.startsWith('SM_Shuttle_M')) return;                  // tangki dan roket pendorong tidak dipakai di orbit
    const geo = o.geometry.clone();
    for (const n of ['position', 'normal']) {                                      // meshopt memakai integer: ubah ke float dulu
      const a = geo.attributes[n], f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
      geo.setAttribute(n, new THREE.BufferAttribute(f, 3));
    }
    geo.applyMatrix4(o.matrixWorld).applyMatrix4(toWorld);
    const hull = o.name.startsWith('SM_Shuttle_M_Orig');
    let mat;
    if (hull) {
      mat = new THREE.MeshStandardMaterial({ map: o.material.map, roughnessMap: o.material.roughnessMap, metalness: 0.05, roughness: 1, color: 0xc9cbca });
      enhance(mat, { dirt: 0.4, scale: 0.7, cut: BAY, rim: 0.4, caustic: 0.3, tiles: true });
    } else if (o.name.includes('Glas')) {
      mat = enhance(new THREE.MeshPhysicalMaterial({ color: 0x0a1116, roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.72 }), { dirt: 0.1, rim: 0.8 });
    } else mat = enhance(new THREE.MeshStandardMaterial({ color: 0x35383b, metalness: 0.7, roughness: 0.5 }), { cut: BAY });
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
    if (!o.name.includes('Glas')) {                                                // bayangan ikut berlubang di ruang kargo
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
      m.customDepthMaterial.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <project_vertex>', 'vOP=position;\n#include <project_vertex>');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <map_fragment>', `if(${BAY}) discard;\n#include <map_fragment>`);
      };
    }
    g.add(m);
  });
  return g;
}

// Kaca helm: bening, memantul, tanpa transmission pass yang berat.
const visor = (tint = 0xbfd6e2, opacity = 0.14) => enhance(new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity, envMapIntensity: 2.2, depthWrite: false }), { dirt: 0.12, scale: 9, rim: 1.1, caustic: 1 });

export async function buildWorld(scene, mirror, onProgress) {
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), names = ['earth', 'space_shuttle', 'astronaut_animated', 'mercenary_astronaut', 'space_suit', 'robotic_arm', 'satellite'];
  let done = 0;
  const G = Object.fromEntries(await Promise.all(names.map(async (n) => {
    const g = await L.loadAsync(`assets/models/${n}.glb`); onProgress(++done / names.length, n); return [n, g];
  })));
  const M = makeMaterials(mirror), W = { M, glass: [] };

  W.sky = createSky(earthMaps(G.earth)); scene.add(W.sky);
  W.shuttle = buildShuttle(G.space_shuttle, M); scene.add(W.shuttle);
  Object.assign(W, { bay: buildBay(M), hubble: buildHubble(M), arm: buildArm(M) });
  scene.add(W.bay.group, W.hubble.group, W.arm.shoulder);

  const prep = (root, fn) => root.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; fn(o); } });
  const suit = { dirt: 0.3, sss: 0xfff0dc, thick: 0.6, rim: 0.55, caustic: 0.7 };

  // Komandan (jetpack) dan Spesialis (perbaikan Hubble).
  const A = G.astronaut_animated.scene;
  prep(A, (o) => { o.material.color.setRGB(1.02, 1.14, 1.36); o.material.metalness = 0; o.material.roughness = 0.95; enhance(o.material, { ...suit, scale: 1.4 }); });
  W.cmd = makeRig(A, BONES.spice, 2.05, { y: 1.7, full: 2.85 }); scene.add(W.cmd.root);
  const B = G.mercenary_astronaut.scene, glassMat = visor();
  prep(B, (o) => {
    const n = o.material.name;
    if (/glass|eye_transp/.test(n)) { o.material = glassMat; o.castShadow = false; W.glass.push(o); return; }
    const skin = /head|teeth/.test(n), soft = /body/.test(n);
    o.material.metalness = 0;
    if (skin) { o.material.emissive.set(0x4a3d34); o.material.emissiveMap = o.material.map; }   // lampu kecil di dalam helm
    enhance(o.material, skin ? { dirt: 0.05, sss: 0xff6a48, thick: 1.1, rim: 0.3, caustic: 0.3 } : { ...suit, sss: soft ? 0xfff0dc : null, whiten: true, scale: 2 });
  });
  W.spec = makeRig(B, BONES.mixamo, 2.0, { y: 1.16, full: 2.5 }); scene.add(W.spec.root);
  // Kru ketiga di ujung lengan robot.
  const C = G.space_suit.scene;
  prep(C, (o) => { if (!/helm_gold/.test(o.material.name)) o.material.metalness = 0; enhance(o.material, { ...suit, scale: 3, sss: /helm_gold/.test(o.material.name) ? null : 0xfff0dc }); });
  C.position.y = 2.28; W.arm.wrist.add(C); W.crew = C;

  // Alat bantu di samping Hubble: model lengan robot sci-fi.
  const T = G.robotic_arm.scene;
  prep(T, (o) => enhance(o.material, { dirt: 0.3, scale: 0.1 }));
  T.scale.setScalar(0.062); T.position.set(19.1, 11.75, 0.9); T.rotation.y = 2.4; scene.add(T); W.tool = T;
  // Satelit: satu utuh melintas, beberapa jadi puing.
  prep(G.satellite.scene, (o) => { o.frustumCulled = true; enhance(o.material, { dirt: 0.4 }); });
  W.sats = Array.from({ length: 4 }, () => { const s = new THREE.Group(), m = G.satellite.scene.clone(); m.position.y = -2.55; s.add(m); s.visible = false; scene.add(s); return s; });

  // Tali pengaman: kurva 3D Catmull-Rom yang dihitung ulang tiap frame.
  W.tether = new THREE.Mesh(new THREE.BufferGeometry(), M.fabric); W.tether.frustumCulled = false; W.tether.castShadow = true; scene.add(W.tether);

  // Puing: serpihan logam instanced.
  const shard = new THREE.TetrahedronGeometry(0.16, 1), sp = shard.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setXYZ(i, sp.getX(i) * 1.8, sp.getY(i) * 0.35, sp.getZ(i) * 0.9);
  shard.computeVertexNormals();
  const N = 420;
  W.debris = new THREE.InstancedMesh(shard, enhance(new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.85, roughness: 0.4, flatShading: true }), { dirt: 0.3 }), N);
  W.debris.castShadow = true; W.debris.frustumCulled = false; scene.add(W.debris);
  // Percikan tumbukan (emissive, jadi sumber bloom).
  W.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.03, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 7, 2.4) }), 140);
  W.sparks.frustumCulled = false; scene.add(W.sparks);
  return W;
}
