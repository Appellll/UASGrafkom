import * as THREE from 'three';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a = V(), b = V(), c = V(), d = V(), q1 = Q(), q2 = Q();

// Nama tulang tiap model -> nama umum.
export const BONES = {
  spice: { spine: 'Spine_16_5', chest: 'Spine_38_7', head: 'head42_41',
    lArm: 'L_Arm10_9', lFore: 'L_Elbow11_10', lHand: 'L_Wrist12_11', rArm: 'R_Arm44_43', rFore: 'R_Elbow45_44', rHand: 'R_Wrist46_45',
    lLeg: 'L_Thigh82_81', lKnee: 'L_Knee83_82', lFoot: 'L_Ankle84_83', rLeg: 'R_Thigh88_87', rKnee: 'R_Knee89_88', rFoot: 'R_Ankle90_89' },
  mixamo: { spine: 'Spine_011', chest: 'Spine2_013', head: 'Head_054',
    lArm: 'LeftArm_035', lFore: 'LeftForeArm_036', lHand: 'LeftHand_037', rArm: 'RightArm_016', rFore: 'RightForeArm_017', rHand: 'RightHand_018',
    lLeg: 'LeftUpLeg_02', lKnee: 'LeftLeg_03', lFoot: 'LeftFoot_04', rLeg: 'RightUpLeg_00', rKnee: 'RightLeg_07', rFoot: 'RightFoot_08' },
};

// Bungkus model jadi rig: titik pusat di pinggul, menghadap +Z, tinggi = height meter.
export function makeRig(model, names, height, pelvis) {
  const body = new THREE.Group(), root = new THREE.Group();
  root.add(body); body.add(model);
  model.updateMatrixWorld(true);
  const bone = {};
  for (const [k, n] of Object.entries(names)) {
    const o = model.getObjectByName(n);
    if (!o) throw new Error(`Tulang ${n} tidak ada`);
    bone[k] = { o, rest: o.quaternion.clone(), parent: o.parent.getWorldQuaternion(Q()), parentInv: o.parent.getWorldQuaternion(Q()).invert() };
  }
  const s = height / pelvis.full;
  body.scale.setScalar(s); body.position.y = -pelvis.y * s;
  return { root, body, bone };
}

// Putar satu tulang memakai sumbu badan (x kiri, y atas, z depan), hierarkis terhadap induknya.
export function turn(rig, name, x, y = 0, z = 0) {
  const k = rig.bone[name];
  q1.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  k.o.quaternion.copy(k.parentInv).multiply(q1).multiply(k.parent).multiply(k.rest);
}

// Arahkan tulang `o` supaya anaknya `child` menunjuk ke arah dunia `dir`.
function aim(o, child, dir) {
  o.getWorldPosition(a); child.getWorldPosition(b);
  o.getWorldQuaternion(q2);
  q1.setFromUnitVectors(b.sub(a).normalize(), dir).multiply(q2);
  o.quaternion.copy(o.parent.getWorldQuaternion(q2).invert()).multiply(q1);
  o.updateWorldMatrix(false, true);
}

// Inverse kinematics dua ruas: tangan menyentuh target dunia, siku ditekuk ke arah `pole`.
export function reach(rig, side, target, pole) {
  const up = rig.bone[side + 'Arm'].o, fo = rig.bone[side + 'Fore'].o, ha = rig.bone[side + 'Hand'].o;
  up.updateWorldMatrix(true, true);
  const S = up.getWorldPosition(V()), E = fo.getWorldPosition(V()), H = ha.getWorldPosition(V());
  const L1 = S.distanceTo(E), L2 = E.distanceTo(H);
  const to = c.copy(target).sub(S), dist = Math.min(Math.max(to.length(), Math.abs(L1 - L2) + 0.02), (L1 + L2) * 0.995);
  to.normalize();
  const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const side1 = d.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  const dirUp = to.clone().multiplyScalar(cosA).addScaledVector(side1, sinA).normalize();
  const elbow = S.clone().addScaledVector(dirUp, L1), hand = S.clone().addScaledVector(to, dist);
  aim(up, fo, dirUp);
  aim(fo, ha, hand.sub(elbow).normalize());
}
