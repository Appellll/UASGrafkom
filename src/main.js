import * as THREE from 'three';
import { F, LABELS, SUN } from './features.js';
import { buildWorld } from './world.js';
import { createStory, CAPTIONS, END } from './story.js';
import { createPost } from './post.js';
import { createFreeCamera, collide } from './camera.js';
import { createAudio } from './audio.js';

const $ = (s) => document.querySelector(s);
const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;                    // tone mapping dikerjakan di pass terakhir
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 2.39, 0.08, 400);

// ---- Pencahayaan: matahari (difus + spekular + bayangan), ambient tipis, pantulan bumi lewat environment ----
const sun = new THREE.DirectionalLight(0xfff4e6, 4.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.6; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 90 });
scene.add(sun, sun.target);
const ambient = new THREE.AmbientLight(0x8fb4d0, 0.16); scene.add(ambient);
for (const l of [sun, ambient]) l.layers.enableAll();

// ---- Planar reflection: kamera cermin terhadap meja kerja di ruang kargo ----
const mirror = { rt: new THREE.WebGLRenderTarget(768, 384, { type: THREE.HalfFloatType, samples: 2 }), cam: new THREE.PerspectiveCamera(), matrix: { value: new THREE.Matrix4() } };
mirror.tex = { value: mirror.rt.texture };
mirror.cam.layers.set(1);

const W = await buildWorld(scene, mirror, (p) => { $('#bar').style.width = `${p * 100}%`; });
const story = createStory(W), post = createPost(renderer, sun), free = createFreeCamera(camera, renderer.domElement, W);

// Environment map dirender dari langit sendiri, jadi cahaya biru bumi datang dari arah yang benar.
W.sky.material.uniforms.uSunDisk.value = 0;
story.update(60);
const envScene = new THREE.Scene(); envScene.add(W.sky);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(envScene, 0, 0.1, 50).texture; scene.environmentIntensity = 0.75;
scene.add(W.sky); W.sky.material.uniforms.uSunDisk.value = 1;

// Objek yang ikut dipantulkan (layer 1): tanpa badan pesawat dan spesialis supaya ringan.
for (const o of [W.sky, W.hubble.group, W.arm.shoulder, W.cmd.root, W.bay.group]) o.traverse((c) => c.layers.enable(1));
W.bay.deck.layers.set(0);

const PLANE_Y = 11.11, rp = new THREE.Vector3(), clip = new THREE.Vector4(), cq = new THREE.Vector4(), pl = new THREE.Plane(), fr = new THREE.Frustum(), vp = new THREE.Matrix4();
function renderMirror() {
  const c = mirror.cam;
  // Cermin hanya dirender bila mejanya masuk pandangan kamera.
  if (!F.planar.value || camera.position.y < PLANE_Y || !fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsObject(W.bay.deck)) return;
  c.position.set(camera.position.x, 2 * PLANE_Y - camera.position.y, camera.position.z);
  camera.getWorldDirection(rp); rp.y *= -1; rp.add(c.position);
  c.up.set(0, 1, 0).applyQuaternion(camera.quaternion); c.up.y *= -1; c.lookAt(rp);
  c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  mirror.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(W.bay.deck.matrixWorld);
  // Bidang dekat miring: buang semua yang ada di bawah cermin.
  pl.set(new THREE.Vector3(0, 1, 0), -PLANE_Y).applyMatrix4(c.matrixWorldInverse); clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
  const e = c.projectionMatrix.elements;
  cq.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  clip.multiplyScalar(2 / clip.dot(cq)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  renderer.setRenderTarget(mirror.rt); renderer.clear(); renderer.render(scene, c);
}

// ---- Waktu, mode, antarmuka ----
const S = { t: 0, playing: false, mode: 'film', scale: 0.85, max: 1, auto: true, w: 0, h: 0 };
function resize() {
  const w = innerWidth, h = innerHeight, film = S.mode === 'film', cw = film ? Math.min(w, h * 2.39) : w, ch = film ? cw / 2.39 : h;
  camera.aspect = cw / ch; camera.updateProjectionMatrix();
  renderer.setPixelRatio(1); S.w = Math.round(cw * S.scale); S.h = Math.round(ch * S.scale);
  renderer.setSize(S.w, S.h, false); post.setSize(S.w, S.h);
  Object.assign(renderer.domElement.style, { width: `${cw}px`, height: `${ch}px` });
}
addEventListener('resize', resize);

function setMode(m) {
  S.mode = m; document.body.dataset.mode = m;
  if (m === 'film') free.on = false; else free.enter(m);
  $('#mode').textContent = { film: 'Kamera film', free: 'Kamera bebas', orbit: 'Kamera orbit' }[m];
  resize();
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'T', 'Y', 'J', 'K', 'L', 'G'];
const toggles = Object.keys(LABELS).map((id, i) => {
  const b = document.createElement('button');
  b.innerHTML = `<kbd>${KEYS[i]}</kbd>${LABELS[id]}`; b.setAttribute('aria-pressed', 'true');
  b.onclick = () => {
    F[id].value = 1 - F[id].value; b.setAttribute('aria-pressed', String(!!F[id].value));
    if (id === 'shadow') sun.shadow.intensity = F.shadow.value;
    if (id === 'ambient') { ambient.intensity = 0.16 * F.ambient.value; }
    if (id === 'transparent') W.glass.forEach((o) => { o.material.opacity = F.transparent.value ? 0.14 : 1; o.material.depthWrite = !F.transparent.value; });
    b.blur();
  };
  $(i < 12 ? '#fx' : '#lights').append(b);
  return b;
});

// Browser baru mengizinkan suara setelah ada klik atau tombol, jadi audio dibuat saat pertama kali diputar.
let audio;
const mute = () => { S.mute = !S.mute; $('#mute').textContent = S.mute ? 'Suara mati' : 'Suara nyala'; $('#mute').setAttribute('aria-pressed', String(!S.mute)); };
$('#mute').onclick = mute;
document.addEventListener('visibilitychange', () => audio?.ctx[document.hidden ? 'suspend' : 'resume']());
const play = (on) => { if (on) { audio ??= createAudio(); audio.ctx.resume(); } S.playing = on; $('#play').textContent = on ? 'Jeda' : 'Putar'; document.body.classList.toggle('playing', on); };
let idle; addEventListener('pointermove', () => { document.body.classList.add('active'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.remove('active'), 2500); });
$('#play').onclick = () => { if (S.t >= END) S.t = 0; play(!S.playing); };
$('#seek').oninput = (e) => { S.t = +e.target.value; };
$('#film').onclick = () => setMode('film'); $('#free').onclick = () => setMode('free'); $('#orbit').onclick = () => setMode('orbit');
$('#start').onclick = () => { $('#intro').hidden = true; S.t = 0; play(true); };
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey) return;
  const i = KEYS.indexOf(e.key.toUpperCase());
  if (i >= 0) return toggles[i].click();
  const act = { Space: () => { e.preventDefault(); $('#intro').hidden ? $('#play').click() : $('#start').click(); }, KeyF: () => setMode('free'), KeyO: () => setMode('orbit'), KeyV: () => setMode('film'), KeyR: () => { S.t = 0; setMode('film'); play(true); }, KeyM: mute, KeyH: () => document.body.classList.toggle('clean') };
  act[e.code]?.();
});

const focus = new THREE.Vector3();
let tick = 0;
renderer.shadowMap.autoUpdate = false;                            // shadow map diperbarui tiap dua frame
function frame(dt) {
  if (S.playing) { S.t += dt; if (S.t >= END) { S.t = END; play(false); if (S.mode === 'film') setMode('orbit'); } }
  story.update(S.t);
  if (S.mode === 'film') { story.camera(camera, S.t); S.hit = collide(camera.position); camera.updateMatrixWorld(true); focus.fromArray(story.focus(S.t)); } else { free.update(dt); focus.set(0, 0, -7).applyMatrix4(camera.matrixWorld); }
  // Shadow map mengikuti titik fokus kamera, digeser per texel supaya tepi bayangan tidak bergetar.
  focus.lerp(camera.position, 0.35); const g = 22 / 2048 * 8; focus.set(Math.round(focus.x / g) * g, Math.round(focus.y / g) * g, Math.round(focus.z / g) * g);
  sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN, 45);
  renderer.shadowMap.needsUpdate = !S.playing || tick++ % 2 === 0;
  scene.updateMatrixWorld();
  renderMirror();
  post.final.uniforms.uFade.value = S.mode === 'film' ? Math.min(1, S.t / 1.5 + (S.playing ? 0 : 1), (END - S.t) / 1.5 + (S.playing ? 0 : 1)) : 1;
  post.render(scene, camera, story.jet);

  audio?.update(S.t, audio.ctx.currentTime, dt, { level: S.mute ? 0 : S.playing ? 1 : S.mode === 'film' ? 0 : 0.6, playing: S.playing, jet: story.jet.power, hit: S.mode === 'film' ? S.hit : free.hit });

  const m = Math.floor(S.t / 60), s = Math.floor(S.t % 60);
  $('#time').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; $('#seek').value = S.t;
  const cap = CAPTIONS.find((c) => S.t >= c[0] && S.t < c[1]); $('#cap').textContent = cap && S.mode === 'film' ? cap[2] : '';
  $('#hit').textContent = S.mode !== 'film' && free.hit ? `Tabrakan: ${free.hit}` : '';
}

// Resolusi adaptif: turun bila di bawah 40 fps, naik lagi pelan-pelan bila longgar.
let last = performance.now(), acc = 0, n = 0;
function loop(now) {
  const real = (now - last) / 1000; last = now;
  frame(Math.min(0.1, real)); acc += real; n++;
  if (acc > 1.2) {
    const fps = n / acc; S.fps = fps; $('#fps').textContent = `${fps.toFixed(0)} fps, ${S.w}x${S.h}`;
    if (S.auto) { S.max = fps < 40 ? Math.max(0.6, S.scale * 0.93) : Math.min(1, S.max * 1.012); const next = THREE.MathUtils.clamp(S.scale * (fps < 40 ? 0.88 : fps > 56 ? 1.08 : 1), 0.6, S.max); if (Math.abs(next - S.scale) > 0.01) { S.scale = next; resize(); } }
    acc = 0; n = 0;
  }
  S.raf = requestAnimationFrame(loop);
}
$('#seek').max = END; setMode('film');
for (const t of [118, 60, 0]) { S.t = t; frame(0); }              // pemanasan: semua shader dikompilasi sebelum film mulai
last = performance.now();
$('#load').hidden = true; $('#start').hidden = false;
S.raf = requestAnimationFrame(loop);
window.FILM = { get audio() { return audio; }, collide, S, frame, story, W, F, camera, free, sun, post, renderer, scene, setMode, resize, THREE };   // untuk tes dan debug
