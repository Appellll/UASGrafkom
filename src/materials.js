import * as THREE from 'three';
import { F, U, NOISE } from './features.js';

// Menyuntikkan teknik per-permukaan ke MeshStandard/PhysicalMaterial bawaan three.js.
//   dirt    : kekuatan noise noda + variasi kekasaran      sss    : warna tembus cahaya (kain, kulit), null = padat
//   rim     : kekuatan fresnel rim                         caustic: pantulan kaustik laut dari arah bumi
//   mirror  : { tex, matrix } hasil planar reflection      cut    : GLSL, bagian yang dibuang (vOP = posisi lokal)
//   whiten  : ubah baju oranye jadi putih                    tiles  : ubin pelindung panas shuttle
export function enhance(mat, { dirt = 0.35, scale = 1.6, sss = null, thick = 0.5, rim = 0.35, caustic = 0.5, mirror = null, cut = '', whiten = false, tiles = false } = {}) {
  if (mat.userData.enhanced) return mat;
  mat.userData.enhanced = true;
  const own = {
    uDirt: { value: dirt }, uScale: { value: scale }, uRimK: { value: rim }, uCauK: { value: caustic },
    uSss: { value: new THREE.Color(sss ?? 0) }, uThick: { value: sss === null ? 0 : thick },
  };
  if (mirror) Object.assign(own, { tMirror: mirror.tex, uMirrorM: mirror.matrix });
  mat.customProgramCacheKey = () => `enh${mirror ? 'M' : ''}${whiten ? 'W' : ''}${tiles ? 'T' : ''}${cut}`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, U, {
      fNoise: F.noise, fNormal: F.normal, fRough: F.rough, fSss: F.sss, fRim: F.rim, fCau: F.caustic, fPlanar: F.planar,
      fAmb: F.ambient, fDif: F.diffuse, fSpe: F.specular,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vOP; ${mirror ? 'varying vec4 vMir; uniform mat4 uMirrorM;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vOP=position;
        vec4 wpE=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wpE=instanceMatrix*wpE;
        #endif
        vWP=(modelMatrix*wpE).xyz;
        ${mirror ? 'vMir=uMirrorM*vec4(position,1.);' : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vOP;
        uniform vec3 uSun,uEarth,uSss; uniform float uTime,uDirt,uScale,uRimK,uCauK,uThick;
        uniform float fNoise,fNormal,fRough,fSss,fRim,fCau,fPlanar,fAmb,fDif,fSpe;
        ${mirror ? 'varying vec4 vMir; uniform sampler2D tMirror;' : ''}
        ${NOISE}
        float gN;`)
      .replace('#include <map_fragment>', `${cut ? `if(${cut}) discard;` : ''}
        #include <map_fragment>
        ${whiten ? `{ vec3 c=diffuseColor.rgb; float mx=max(c.r,max(c.g,c.b)), sat=(mx-min(c.r,min(c.g,c.b)))/max(mx,.001);
          diffuseColor.rgb=mix(c,vec3(.80,.80,.77)*pow(mx,.75),smoothstep(.25,.6,sat)); diffuseColor.rgb=pow(diffuseColor.rgb,vec3(.45))*.88; }` : ''}
        ${tiles ? `{ vec3 a=abs(cross(dFdx(vOP),dFdy(vOP))); vec2 q=(a.y>max(a.x,a.z)?vOP.xz:a.z>a.x?vOP.xy:vOP.zy)/.34; q.x+=.5*mod(floor(q.y),2.);
          vec2 f=abs(fract(q)-.5), w=fwidth(q); float ln=max(smoothstep(.5-.03-w.x,.5,f.x),smoothstep(.5-.03-w.y,.5,f.y))*clamp(1.4-max(w.x,w.y)*2.5,0.,1.);
          diffuseColor.rgb*=(1.-.38*ln)*mix(1.,.86+.2*hash13(vec3(floor(q),3.)),fNoise*clamp(1.4-max(w.x,w.y)*2.,0.,1.)); }` : ''}
        gN=mix(.5,fbm(vOP*uScale),fNoise);
        diffuseColor.rgb*=1.-uDirt*fNoise*smoothstep(.42,.85,gN)*.75;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=mix(.6,clamp(roughnessFactor+(gN-.5)*uDirt*.9,.05,1.),fRough);`)
      .replace('#include <normal_fragment_maps>', `vec3 geoN=normal;
        #include <normal_fragment_maps>
        normal=normalize(mix(geoN,normal,fNormal));`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse*=fAmb; reflectedLight.directDiffuse*=fDif;
        reflectedLight.directSpecular*=fSpe; reflectedLight.indirectSpecular*=fSpe;`)
      .replace('#include <opaque_fragment>', `
        vec3 Vw=normalize(cameraPosition-vWP);
        vec3 Nw=inverseTransformDirection(normal,viewMatrix), Gw=inverseTransformDirection(geoN,viewMatrix);
        vec3 sunC=vec3(0.); float lit=0.;
        #if NUM_DIR_LIGHTS > 0
          sunC=directionalLights[0].color;                       // setelah loop, directLight.color sudah dikali bayangan
          lit=clamp(directLight.color.r/max(sunC.r,1e-4),0.,1.);
        #endif
        // SSS: cahaya melilit tepi gelap + menembus bagian tipis saat dilihat melawan matahari.
        if(uThick>0.){
          float nl=dot(Nw,uSun), w=.45;
          float wrap=max(0.,max(0.,(nl+w)/((1.+w)*(1.+w)))-max(0.,nl)*.69);
          float through=pow(clamp(dot(-Vw,normalize(uSun+Nw*.35)),0.,1.),3.)*(.35+.65*pow(1.-abs(dot(Nw,Vw)),1.5));
          outgoingLight+=fSss*uThick*sunC*RECIPROCAL_PI*diffuseColor.rgb*uSss*(wrap*mix(.35,1.,lit)+through*1.3*mix(.3,1.,lit));
        }
        float fr=pow(1.-clamp(dot(Nw,Vw),0.,1.),3.5);
        // Rim fresnel: matahari dari belakang + cahaya biru bumi.
        float back=smoothstep(-.25,.9,dot(Nw,uSun)+.45*dot(-Vw,uSun));
        outgoingLight+=fRim*uRimK*fr*(sunC*.10*back*mix(.25,1.,lit)+vec3(.16,.36,.55)*max(0.,.35+dot(Nw,uEarth)));
        // Kaustik: pantulan laut bergelombang jatuh ke sisi yang menghadap bumi.
        float cf=max(0.,dot(Gw,uEarth))*fCau*uCauK;
        if(cf>.01){
          vec3 e1=normalize(cross(uEarth,vec3(0.,0.,1.))), e2=cross(uEarth,e1);
          outgoingLight+=cf*caustics(vec2(dot(vWP,e1),dot(vWP,e2))*1.7,uTime)*vec3(.16,.42,.52)*(diffuseColor.rgb*.8+.2);
        }
        ${mirror ? `
        vec2 mj=(vec2(vnoise(vWP*vec3(3.,60.,60.)),vnoise(vWP*vec3(4.,70.,70.)+5.))-.5)*.2*roughnessFactor;
        vec3 mr=vec3(0.); vec2 mu=vMir.xy/vMir.w;
        for(int i=0;i<4;i++) mr+=texture2D(tMirror,mu+mj*(float(i)*.35-.5)+(normal.xy-geoN.xy)*.04).rgb;
        outgoingLight=mix(outgoingLight,mr*.25*vec3(.86,.93,1.),fPlanar*mix(.5,.95,fr));` : ''}
        #include <opaque_fragment>`);
  };
  return mat;
}

// ---- Tekstur prosedural di canvas: height -> normal + roughness ----
const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function mapsFromHeight(size, h, strength, rough) {
  const N = new Uint8Array(size * size * 4), R = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const l = 1 / Math.hypot(dx, dy, 1);
    N[i] = (dx * l * 0.5 + 0.5) * 255; N[i + 1] = (dy * l * 0.5 + 0.5) * 255; N[i + 2] = (l * 0.5 + 0.5) * 255; N[i + 3] = 255;
    R[i] = 255; R[i + 1] = Math.min(1, Math.max(0.05, rough(at(x, y), x, y))) * 255; R[i + 2] = 255; R[i + 3] = 255;
  }
  return [N, R].map((d) => {
    const t = new THREE.DataTexture(d, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  });
}

// Foil MLI: sel Voronoi, tiap sel bidang miring acak = lipatan kusut.
export function foilMaps(size = 512, cells = 13, seed = 7) {
  const r = rnd(seed), P = [];
  for (let i = 0; i < cells * cells; i++) P.push([(i % cells + r()) / cells, (Math.floor(i / cells) + r()) / cells, r() - 0.5, r() - 0.5, r()]);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, ci = Math.floor(u * cells), cj = Math.floor(v * cells);
    let d1 = 9, d2 = 9, b = P[0], bx = 0, by = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gi = (ci + i + cells) % cells, gj = (cj + j + cells) % cells, p = P[gj * cells + gi];
      const dx = u - p[0] - (ci + i - gi) / cells, dy = v - p[1] - (cj + j - gj) / cells, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; b = p; bx = dx; by = dy; } else if (d < d2) d2 = d;
    }
    h[y * size + x] = (bx * b[2] + by * b[3]) * cells * 0.9 + b[4] * 0.12 + Math.min(0.08, (Math.sqrt(d2) - Math.sqrt(d1)) * cells * 0.25);
  }
  return mapsFromHeight(size, h, 16, (_, x, y) => 0.22 + 0.25 * Math.abs(Math.sin(x * 0.13 + Math.cos(y * 0.09) * 2)));
}

// Panel logam: garis sambungan, keling, jahitan, goresan.
export function panelMaps(size = 1024, { cols = 4, rows = 4, rivets = 14, seed = 3, quilt = 0 } = {}) {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d', { willReadFrequently: true }), r = rnd(seed);
  g.fillStyle = '#303030'; g.fillRect(0, 0, size, size);
  const cw = size / cols, ch = size / rows;
  const rivet = (x, y) => {
    const s = g.createRadialGradient(x, y, 0, x, y, 4);
    s.addColorStop(0, '#fff'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(x - 4, y - 4, 8, 8);
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const split = r() < 0.35 ? 2 : 1, w = cw / split, y = j * ch;
    for (let k = 0; k < split; k++) {
      const x = i * cw + k * w, v = 118 + r() * 24;
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1.5, y + 1.5, w - 3, ch - 3);
      g.fillStyle = 'rgba(50,50,50,.55)';
      for (let q = 1; q < quilt; q++) g.fillRect(x, y + (q * ch) / quilt, w, 2);
      for (let q = 0; q < rivets; q++) {
        const a = (q + 0.5) / rivets;
        rivet(x + a * w, y + 9); rivet(x + a * w, y + ch - 9); rivet(x + 9, y + a * ch); rivet(x + w - 9, y + a * ch);
      }
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = r() * size, y = r() * size, a = r() * 6.28, l = r() * 60, v = r() < 0.5 ? 60 : 200;
    g.strokeStyle = `rgba(${v},${v},${v},.16)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const d = g.getImageData(0, 0, size, size).data, h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] / 255;
  return mapsFromHeight(size, h, 2.6, (v) => 0.38 + (0.5 - v) * 0.7);
}
