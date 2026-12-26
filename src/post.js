import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { F, U, SUN, NOISE } from './features.js';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const RT = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

// Rantai: render HDR -> AO + kabut volumetrik (setengah resolusi) -> gabung -> bloom -> ACES + lensa.
export function createPost(renderer, sun) {
  const main = RT({ depthBuffer: true, samples: 4 }), half = RT(), comp = RT();
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.55, 0.65, 1.15);

  const volume = new THREE.ShaderMaterial({
    vertexShader: VERT, depthTest: false, depthWrite: false,
    uniforms: {
      ...U, tDepth: { value: main.depthTexture }, tShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() },
      uInvP: { value: new THREE.Matrix4() }, uCamM: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() },
      uJetP: { value: new THREE.Vector3() }, uJetD: { value: new THREE.Vector3() }, uJet: { value: 0 }, uAO: F.ao, uFog: F.fog, uShadow: F.shadow, uNoise: F.noise,
    },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D tDepth; uniform highp sampler2DShadow tShadow;
      uniform mat4 uShadowM,uInvP,uCamM,uP; uniform vec2 uRes; uniform vec3 uSun,uEarth,uJetP,uJetD; uniform float uTime,uJet,uAO,uFog,uShadow,uNoise;
      ${NOISE}
      vec3 vpos(vec2 uv){ vec4 p=uInvP*vec4(vec3(uv,texture2D(tDepth,uv).r)*2.-1.,1.); return p.xyz/p.w; }
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      void main(){
        float z=texture2D(tDepth,vUv).r; vec3 P=vpos(vUv); float dn=ign(gl_FragCoord.xy);
        // --- Ambient occlusion layar: 12 sampel spiral, radius 0,55 m ---
        float ao=1.;
        if(uAO>.5&&z<1.){
          vec2 e=1./uRes;
          vec3 r=vpos(vUv+vec2(e.x,0.))-P,l=P-vpos(vUv-vec2(e.x,0.)),u=vpos(vUv+vec2(0.,e.y))-P,d=P-vpos(vUv-vec2(0.,e.y));
          vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));
          float R=.55, rad=min(R*uP[1][1]*.5/-P.z,.22), s=0.;
          for(int i=0;i<12;i++){
            float a=(float(i)+dn)*2.39996, k=(float(i)+.5)/12.;
            vec3 v=vpos(vUv+vec2(cos(a)*uRes.y/uRes.x,sin(a))*rad*k)-P;
            float vv=dot(v,v);
            s+=max(0.,dot(v,N)-.012*-P.z*.2)/(vv+.012)*max(0.,1.-vv/(R*R));
          }
          ao=clamp(1.-s*.62/12.*R*2.2,0.,1.); ao*=ao;
        }
        // --- Kabut volumetrik: partikel es dan gas buang, disinari matahari lewat shadow map ---
        vec3 fog=vec3(0.);
        if(uFog>.5){
          vec3 o=uCamM[3].xyz, W=(uCamM*vec4(P,1.)).xyz-o; float L=length(W); vec3 rd=W/L; L=min(L,34.);
          float st=L/14., mu=dot(rd,uSun), g=.62, ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.08;
          for(int i=0;i<14;i++){
            vec3 p=o+rd*(float(i)+dn)*st;
            float bay=exp(-pow(max(p.y-11.5,0.)/3.2,2.))*smoothstep(4.5,2.,abs(p.z))*smoothstep(10.,14.,p.x)*smoothstep(33.,28.,p.x);
            float n=uNoise>.5?vnoise(p*.55+vec3(uTime*.12,0.,uTime*.05))*vnoise(p*1.4-uTime*.1)*2.:.5;
            float den=.00035+bay*.03*n;
            if(uJet>0.){
              vec3 q=p-uJetP; float a=dot(q,uJetD), w=.07+max(a,0.)*.42, rr=length(q-uJetD*a);
              den+=uJet*step(0.,a)*exp(-a*.9)*exp(-rr*rr/(w*w))*(.6+1.2*n)*1.1;
            }
            vec4 sc=uShadowM*vec4(p,1.); sc.xyz/=sc.w;
            float sh=1.;
            if(uShadow>.5&&all(greaterThan(sc.xyz,vec3(0.)))&&all(lessThan(sc.xyz,vec3(1.)))) sh=texture(tShadow,vec3(sc.xy,sc.z-.002));
            fog+=den*st*(sh*ph*vec3(1.,.95,.88)*9.+vec3(.05,.10,.14));
          }
        }
        gl_FragColor=vec4(fog,ao);
      }`,
  });

  const combine = new THREE.ShaderMaterial({
    vertexShader: VERT, depthTest: false, depthWrite: false,
    uniforms: { tMain: { value: main.texture }, tHalf: { value: half.texture }, tDepth: { value: main.depthTexture }, uTex: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() } },
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tMain,tHalf,tDepth; uniform vec2 uTex,uNF;
      float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
      void main(){
        vec3 c=texture2D(tMain,vUv).rgb; float z=lin(texture2D(tDepth,vUv).r);
        vec4 s=vec4(0.); float w=0.;
        for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){            // blur 4x4 sadar kedalaman, menghapus pola dither
          vec2 u=vUv+(vec2(x,y)-.5)*uTex; float k=exp(-abs(lin(texture2D(tDepth,u).r)-z)/(z*.03+.02))+1e-4;
          s+=texture2D(tHalf,u)*k; w+=k;
        }
        s/=w;
        float lum=dot(c,vec3(.2126,.7152,.0722));
        c*=mix(s.a,1.,.55*smoothstep(.35,1.6,lum));                // area kena matahari langsung lebih sedikit digelapkan
        gl_FragColor=vec4(min(c+s.rgb,vec3(60.)),1.);
      }`,
  });

  const final = new THREE.ShaderMaterial({
    vertexShader: VERT, depthTest: false, depthWrite: false,
    uniforms: { tMap: { value: comp.texture }, tDepth: { value: main.depthTexture }, uTime: U.uTime, uAces: F.aces, uSunUV: { value: new THREE.Vector3() }, uAspect: { value: 1 }, uExposure: { value: 0.95 }, uFade: { value: 1 } },
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tMap,tDepth; uniform float uTime,uAces,uAspect,uExposure,uFade; uniform vec3 uSunUV;
      vec3 rrt(vec3 v){ return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); }
      vec3 aces(vec3 c){
        const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        return clamp(O*rrt(I*(c/.6)),0.,1.);
      }
      float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 q=vUv-.5; vec3 c;
        c.r=texture2D(tMap,vUv+q*dot(q,q)*.006).r; c.g=texture2D(tMap,vUv).g; c.b=texture2D(tMap,vUv-q*dot(q,q)*.006).b;
        // Pantulan lensa dari matahari bila tidak tertutup objek.
        if(uSunUV.z>0.){
          float vis=0.; for(int i=0;i<9;i++){ vec2 o=vec2(float(i%3)-1.,float(i/3)-1.)*.006; vis+=step(1.,texture2D(tDepth,clamp(uSunUV.xy+o,0.001,.999)).r); }
          vis=vis/9.*uSunUV.z; vec2 s=uSunUV.xy-.5, A=vec2(uAspect,1.);
          c+=vis*vec3(.5,.62,.8)*.16*exp(-length((vUv-uSunUV.xy)*A)*3.2);
          for(int i=0;i<4;i++){ float k=float(i); vec2 g=(q+s*(.35+k*.42))*A; float r=.035+.03*k; c+=vis*mix(vec3(.1,.25,.5),vec3(.4,.12,.05),k/3.)*.05*smoothstep(r,r*.7,length(g)); }
          c+=vis*vec3(.12,.2,.35)*.10*smoothstep(.02,.0,abs(length((q+s*.2)*A)-.42));
        }
        c*=uExposure*uFade;
        c=uAces>.5?aces(c):clamp(c,0.,1.);
        c=mix(c,c*vec3(.93,1.01,1.06),.7*(1.-c));                 // bayangan condong biru-hijau seperti referensi
        c*=1.-.32*dot(q,q)*2.;
        c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(hash(vUv*913.+fract(uTime)*7.)-.5)*.022;
        gl_FragColor=vec4(c,1.);
      }`,
  });

  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quad, cam); };
  const sv = new THREE.Vector3();
  return {
    final, bloom, main,
    setSize(w, h) {
      main.setSize(w, h); comp.setSize(w, h); half.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); bloom.setSize(w, h);
      volume.uniforms.uRes.value.set(half.width, half.height); combine.uniforms.uTex.value.set(1 / half.width, 1 / half.height);
    },
    render(scene, camera, jet) {
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
      const u = volume.uniforms;
      u.tShadow.value = sun.shadow.map.depthTexture; u.uShadowM.value.copy(sun.shadow.matrix);
      u.uInvP.value.copy(camera.projectionMatrixInverse); u.uP.value.copy(camera.projectionMatrix); u.uCamM.value.copy(camera.matrixWorld);
      u.uJetP.value.copy(jet.pos); u.uJetD.value.copy(jet.dir); u.uJet.value = jet.power;
      pass(volume, half);
      combine.uniforms.uNF.value.set(camera.near, camera.far);
      pass(combine, comp);
      if (F.bloom.value) bloom.render(renderer, null, comp, 0, false);
      sv.copy(camera.position).addScaledVector(SUN, 100).project(camera);
      const front = SUN.dot(camera.getWorldDirection(new THREE.Vector3())) > 0, edge = Math.max(Math.abs(sv.x), Math.abs(sv.y));
      final.uniforms.uSunUV.value.set(sv.x * 0.5 + 0.5, sv.y * 0.5 + 0.5, front ? THREE.MathUtils.clamp((1.25 - edge) * 4, 0, 1) : 0);
      final.uniforms.uAspect.value = camera.aspect;
      pass(final, null);
    },
  };
}
