import { Vector3, Matrix3 } from 'three';

// Uniform bersama: tiap teknik bisa dimatikan (0) atau dinyalakan (1) saat berjalan.
export const F = {
  noise: { value: 1 }, normal: { value: 1 }, rough: { value: 1 }, ao: { value: 1 },
  shadow: { value: 1 }, sss: { value: 1 }, planar: { value: 1 }, caustic: { value: 1 },
  rim: { value: 1 }, fog: { value: 1 }, bloom: { value: 1 }, aces: { value: 1 },
  ambient: { value: 1 }, diffuse: { value: 1 }, specular: { value: 1 }, transparent: { value: 1 },
};

export const LABELS = {
  noise: 'Procedural noise', normal: 'Normal mapping', rough: 'Roughness map', ao: 'Ambient occlusion',
  shadow: 'Soft directional shadows', sss: 'Subsurface scattering', planar: 'Planar reflection', caustic: 'Water caustics',
  rim: 'Fresnel rim light', fog: 'Volumetric fog', bloom: 'Emissive bloom', aces: 'ACES filmic tone mapping',
  ambient: 'Ambient', diffuse: 'Diffuse', specular: 'Specular', transparent: 'Transparency',
};

// Arah dunia dilihat dari shuttle. Bumi memakai arah matahari sendiri supaya sisi siangnya terlihat.
export const SUN = new Vector3(0.5, 0.45, -0.74).normalize();
export const EARTH = new Vector3(-0.55, 0.8, -0.2).normalize();
export const EARTH_SUN = SUN.clone().addScaledVector(EARTH, -0.95).normalize();

export const U = {
  uTime: { value: 0 },
  uSun: { value: SUN },
  uEarth: { value: EARTH },
};
export const EARTH_ROT = { value: new Matrix3() };

export const NOISE = /* glsl */`
float hash13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vnoise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s/.9375; }
// Jaring kaustik: pertemuan dua lapis noise beriak menghasilkan garis terang tipis.
float caustics(vec2 p,float t){
  vec3 q=vec3(p,t*.35);
  vec2 w=vec2(vnoise(q*1.3+7.),vnoise(q*1.3+31.))-.5;
  float a=1.-abs(2.*vnoise(vec3(p+w*1.3,t*.45))-1.);
  float b=1.-abs(2.*vnoise(vec3(p*1.37-w*1.1+9.,t*.4+5.))-1.);
  return pow(a*b,5.)*2.2;
}
`;
