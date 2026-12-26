import * as THREE from 'three';
import { F, U, EARTH, EARTH_SUN, EARTH_ROT, NOISE } from './features.js';

// Langit satu segitiga layar penuh: bintang, matahari, bumi (ray-sphere), awan, laut, atmosfer.
export function createSky(maps) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      ...U, uEarthRot: EARTH_ROT, uSunE: { value: EARTH_SUN }, uNoise: F.noise, uCaustic: F.caustic, uNormalOn: F.normal, uRim: F.rim,
      tDay: { value: maps.day }, tCloud: { value: maps.cloud }, tNight: { value: maps.night }, uSunDisk: { value: 1 },
    },
    vertexShader: /* glsl */`
      varying vec3 vRay;
      void main(){
        vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.);
        vRay=transpose(mat3(viewMatrix))*(v.xyz/v.w);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vRay;
      uniform vec3 uSun,uSunE,uEarth; uniform mat3 uEarthRot; uniform float uTime,uNoise,uCaustic,uNormalOn,uRim,uSunDisk;
      uniform sampler2D tDay,tCloud,tNight;
      ${NOISE}
      vec2 sphUV(vec3 n){ return vec2(atan(n.z,n.x)/(2.*PI)+.5, asin(clamp(n.y,-1.,1.))/PI+.5); }
      float stars(vec3 d){
        float s=0.;
        for(int k=0;k<2;k++){
          float g=k==0?110.:210.; vec3 p=d*g, c=floor(p), h=hash33(c+float(k)*71.);
          float r=length(fract(p)-.25-.5*h);
          s+=step(.972,h.x)*smoothstep(.16,.0,r)*(.25+2.*pow(h.y,6.));
        }
        return s;
      }
      void main(){
        vec3 rd=normalize(vRay);
        vec3 C=uEarth*1.088;                      // satuan = jari-jari bumi, tinggi orbit 560 km
        float b=dot(rd,C), h2=dot(C,C)-b*b, disc=1.-h2;
        bool hit=disc>0.&&b>0.;
        float t=b-sqrt(max(disc,0.));
        vec3 n=normalize(rd*t-C);
        vec3 g=uEarthRot*n;
        vec2 uv=sphUV(g), dx=dFdx(uv), dy=dFdy(uv);
        float px=length(fwidth(g))*900.;
        dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
        dx=clamp(dx,-.01,.01); dy=clamp(dy,-.01,.01);
        vec3 col=vec3(0.);
        float sd=dot(rd,uSun);
        if(hit){
          float mu=dot(n,uSunE), day=smoothstep(-.12,.32,mu), vz=max(dot(n,-rd),0.);
          float fade=uNoise*clamp(1.4-px*.35,0.,1.);   // detail noise dipudarkan bila lebih kecil dari piksel
          vec3 alb=textureGrad(tDay,uv,dx,dy).rgb;
          float ocean=smoothstep(.0,.03,alb.b-max(alb.r,alb.g)*1.05);
          float coast=smoothstep(.01,.12,textureLod(tDay,uv,4.5).g);
          vec3 land=pow(alb,vec3(.9))*mix(1.,.7+.6*fbm(g*320.),fade);
          vec3 sea=mix(vec3(.008,.075,.17),vec3(.02,.24,.30),coast)*mix(1.,.75+.5*fbm(g*60.+3.),fade);
          vec3 wn=n;                                    // riak laut lewat normal prosedural
          if(uNormalOn>.5) wn=normalize(n+(vec3(vnoise(g*900.),vnoise(g*900.+9.),vnoise(g*900.+21.))-.5)*.10*clamp(1.6-px*.3,0.,1.));
          vec3 H=normalize(uSunE-rd);
          float glint=pow(max(dot(wn,H),0.),90.)*1.6+pow(max(dot(n,H),0.),14.)*.16;
          vec3 surf=mix(land,sea,ocean)*(day*1.9)+ocean*glint*vec3(1.,.93,.8)*day;
          // Kaustik air: jaring cahaya di laut dangkal dan di sekitar kilau matahari.
          float cs=caustics(uv*vec2(1500.,750.),uTime)*clamp(1.6-px*.45,0.,1.);
          surf+=uCaustic*ocean*cs*day*vec3(.07,.24,.26)*(.12+1.3*coast+1.5*pow(max(dot(n,H),0.),10.));
          // Awan: peta awan + erosi fbm, bayangannya digeser ke arah matahari.
          vec2 su=sphUV(uEarthRot*normalize(n+uSunE*.006));
          float cRaw=textureGrad(tCloud,uv,dx,dy).r, cSh=textureLod(tCloud,su,2.).r;
          float er=mix(.5,fbm(g*110.+uTime*.004),fade), er2=mix(.5,fbm(g*420.),fade*.8);
          float cl=smoothstep(.16,.78,cRaw*1.15+(er-.5)*.42+(er2-.5)*.26)*smoothstep(.02,.16,cRaw);
          float relief=mix(1.,clamp(1.+(cRaw-cSh)*2.6+(er2-.5)*.5,.45,1.5),uNormalOn);
          surf*=1.-.55*smoothstep(.25,.8,cSh)*(1.-cl);
          vec3 cc=mix(vec3(1.,.72,.5),vec3(.97,.99,1.),smoothstep(0.,.35,mu))*day*1.75*relief;
          surf=mix(surf,cc,cl*.95);
          surf+=textureGrad(tNight,uv,dx,dy).r*vec3(1.,.62,.28)*(1.-day)*(1.-cl)*1.2;
          // Hamburan udara: makin miring makin biru lalu putih.
          float path=1.-exp(-.115/(vz+.045));
          vec3 air=mix(vec3(.13,.42,.82),vec3(.62,.84,1.),pow(path,2.2))*day*1.25;
          col=mix(surf,air,path*.86)+uRim*pow(1.-vz,5.)*vec3(.35,.7,1.)*day*.9;
        } else {
          col=vec3(.85,.92,1.)*stars(rd)*.55;
          float alt=sqrt(h2)-1.;
          float day=smoothstep(-.15,.35,dot(normalize(rd*b-C),uSunE));
          if(b>0.) col+=(exp(-alt/.0045)*vec3(.55,.82,1.)*1.7+exp(-alt/.016)*vec3(.06,.26,.75)*.55)*day*mix(.45,1.,uRim);
          col+=uSunDisk*(smoothstep(.99994,.99998,sd)*400.+pow(max(sd,0.),2600.)*6.)*vec3(1.,.96,.9);
        }
        col=mix(vec3(dot(col,vec3(.25,.6,.15))),col,mix(.5,1.,uSunDisk));   // versi environment map dibuat lebih netral
        gl_FragColor=vec4(max(col,0.),1.);
      }`,
  });
  mat.defines = { PI: '3.14159265' };
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = 1000; // digambar terakhir di antara objek padat, jadi piksel tertutup tidak dihitung
  return sky;
}

// Ambil tekstur bumi dari earth.glb (permukaan, awan, lampu kota).
export function earthMaps(gltf) {
  const m = {};
  gltf.scene.traverse((o) => { if (o.isMesh) m[o.name.split('_')[0]] = o.material; });
  const maps = { day: m.Surface.map, night: m.Surface.emissiveMap, cloud: m.atmos.map };
  for (const t of Object.values(maps)) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; }
  return maps;
}

// Titik di bawah shuttle bergerak mengikuti orbit. Peta model terbalik (utara di v=0), jadi lintang dicerminkan.
export function setGroundTrack(t) {
  const lat = -(21 + t * 0.022) * Math.PI / 180, lon = (-84 + t * 0.06) * Math.PI / 180;
  const n = EARTH.clone().negate();
  const e = new THREE.Vector3(0.6, 0, 0.8).cross(n).normalize(), k = n.clone().cross(e);
  const g = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
  const ge = new THREE.Vector3(-Math.sin(lon), 0, Math.cos(lon)), gk = g.clone().cross(ge);
  const A = new THREE.Matrix3().set(g.x, ge.x, gk.x, g.y, ge.y, gk.y, g.z, ge.z, gk.z);
  const B = new THREE.Matrix3().set(n.x, n.y, n.z, e.x, e.y, e.z, k.x, k.y, k.z);
  EARTH_ROT.value.multiplyMatrices(A, B);
}
