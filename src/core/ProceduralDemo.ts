import * as THREE from 'three';

export const DEMO_NAME = 'Low-poly knight';

export function createProceduralDemo() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'KnightBody';
  root.add(body);

  const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true });
  const steel = material(0x718aa2);
  const silver = material(0xbfcdd5);
  const edge = material(0x425775);
  const leather = material(0x242a3a);
  const brass = material(0xd3a357);
  const wine = material(0x8e3a36);
  const cloth = material(0xa84e47);

  function piece(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    finish: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new THREE.Mesh(geometry, finish);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function box(
    parent: THREE.Object3D,
    finish: THREE.Material,
    size: [number, number, number],
    position: [number, number, number],
  ) {
    return piece(parent, new THREE.BoxGeometry(...size), finish, ...position);
  }

  function joint(name: string, x: number, y: number, z: number) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, y, z);
    body.add(group);
    return group;
  }

  const cuirass = piece(body, new THREE.CylinderGeometry(0.355, 0.235, 0.49, 6, 1), steel, 0, 1.15, 0);
  cuirass.scale.z = 0.72;
  piece(body, new THREE.CylinderGeometry(0.24, 0.31, 0.16, 6, 1), edge, 0, 0.87, 0).scale.z = 0.76;
  box(body, leather, [0.47, 0.095, 0.34], [0, 0.955, 0.012]);
  box(body, brass, [0.105, 0.085, 0.038], [0, 0.958, 0.192]);
  box(body, brass, [0.095, 0.095, 0.036], [0, 1.265, 0.224]).rotation.z = Math.PI / 4;

  const helmet = joint('Helmet', 0, 1.61, 0.012);
  piece(helmet, new THREE.CylinderGeometry(0.233, 0.233, 0.34, 8), steel, 0, -0.025, 0);
  piece(helmet, new THREE.CylinderGeometry(0.142, 0.233, 0.115, 8), silver, 0, 0.2, 0);
  box(helmet, silver, [0.335, 0.19, 0.087], [0, -0.028, 0.21]);
  box(helmet, leather, [0.304, 0.05, 0.013], [0, 0.01, 0.259]);
  for (const x of [-0.077, 0.077]) {
    box(helmet, brass, [0.079, 0.012, 0.008], [x, 0.005, 0.268]);
  }
  box(helmet, edge, [0.045, 0.086, 0.019], [0, -0.056, 0.26]);
  const plume = piece(helmet, new THREE.IcosahedronGeometry(1, 0), cloth, 0, 0.29, -0.086);
  plume.scale.set(0.088, 0.1, 0.223);
  plume.rotation.x = -0.21;

  const cape = joint('Cape', 0, 1.4, -0.175);
  const fabric = piece(cape, new THREE.CylinderGeometry(0.24, 0.4, 0.84, 5, 1), wine, 0, -0.4, -0.022);
  fabric.scale.z = 0.19;
  const capeFold = box(cape, cloth, [0.115, 0.79, 0.031], [0.033, -0.38, -0.069]);
  capeFold.rotation.z = 0.08;

  for (const [suffix, direction] of [['L', -1], ['R', 1]] as const) {
    const arm = joint('Arm' + suffix, direction * 0.31, 1.32, 0);
    const shoulder = piece(arm, new THREE.IcosahedronGeometry(0.16, 0), silver, direction * 0.035, -0.052, 0);
    shoulder.scale.set(1.05, 0.83, 1.06);
    box(arm, edge, [0.16, 0.25, 0.167], [direction * 0.048, -0.215, 0]);
    box(arm, steel, [0.181, 0.15, 0.177], [direction * 0.048, -0.334, 0.017]);
    box(arm, leather, [0.13, 0.115, 0.132], [direction * 0.048, -0.439, 0.023]);

    const leg = joint('Leg' + suffix, direction * 0.145, 0.84, 0);
    box(leg, leather, [0.192, 0.41, 0.188], [0, -0.19, 0]);
    box(leg, steel, [0.177, 0.35, 0.188], [0, -0.52, 0.004]);
    const knee = piece(leg, new THREE.IcosahedronGeometry(0.117, 0), silver, 0, -0.362, 0.066);
    knee.scale.z = 0.65;
    box(leg, edge, [0.192, 0.143, 0.3], [0, -0.742, 0.065]);
    box(leg, steel, [0.193, 0.06, 0.155], [0, -0.691, 0.147]);

    if (direction < 0) {
      arm.rotation.x = -0.36;
      const sword = new THREE.Group();
      sword.position.set(-0.058, -0.435, 0.026);
      sword.rotation.z = -0.92;
      sword.rotation.y = 0.33;
      arm.add(sword);
      box(sword, leather, [0.055, 0.16, 0.06], [0, 0, 0]);
      piece(sword, new THREE.IcosahedronGeometry(0.059, 0), brass, 0, 0.093, 0);
      box(sword, brass, [0.247, 0.048, 0.088], [0, -0.096, 0]);
      box(sword, silver, [0.127, 0.54, 0.055], [0, -0.378, 0]);
      box(sword, steel, [0.043, 0.527, 0.013], [0.023, -0.378, 0.031]);
      const tip = piece(sword, new THREE.ConeGeometry(0.072, 0.16, 4), silver, 0, -0.714, 0);
      tip.rotation.z = Math.PI;
      tip.scale.z = 0.42;
    } else {
      const shield = new THREE.Group();
      shield.position.set(0.102, -0.279, 0.135);
      shield.rotation.y = 0.36;
      arm.add(shield);
      const shieldPiece = (radius: number, depth: number, finish: THREE.Material, z: number) => {
        const mesh = piece(shield, new THREE.CylinderGeometry(radius, radius, depth, 6), finish, 0, 0, z);
        mesh.rotation.x = Math.PI / 2;
        mesh.scale.z = 1.32;
      };
      shieldPiece(0.282, 0.064, brass, 0);
      shieldPiece(0.249, 0.028, edge, 0.043);
      box(shield, brass, [0.129, 0.129, 0.024], [0, 0.037, 0.071]).rotation.z = Math.PI / 4;
      box(shield, silver, [0.066, 0.066, 0.028], [0, 0.037, 0.089]).rotation.z = Math.PI / 4;
    }
  }

  const idleTimes = [0, 0.6, 1.2, 1.8, 2.4];
  const walkTimes = [0, 0.25, 0.5, 0.75, 1];
  const track = (path: string, times: number[], values: number[]) =>
    new THREE.NumberKeyframeTrack(path, times, values);

  const clips = [
    new THREE.AnimationClip('Idle', 2.4, [
      track('KnightBody.position[y]', idleTimes, [0, 0.012, 0.024, 0.012, 0]),
      track('Helmet.rotation[y]', idleTimes, [-0.04, 0, 0.11, 0.03, -0.04]),
      track('ArmL.rotation[z]', idleTimes, [-0.04, -0.055, -0.07, -0.055, -0.04]),
      track('ArmR.rotation[z]', idleTimes, [0.08, 0.09, 0.1, 0.09, 0.08]),
      track('Cape.rotation[x]', idleTimes, [0.15, 0.19, 0.215, 0.19, 0.15]),
    ]),
    new THREE.AnimationClip('Walk', 1, [
      track('KnightBody.position[y]', walkTimes, [0, 0.038, 0, 0.038, 0]),
      track('KnightBody.rotation[y]', walkTimes, [-0.06, 0, 0.06, 0, -0.06]),
      track('Helmet.rotation[y]', walkTimes, [0.035, 0, -0.035, 0, 0.035]),
      track('LegL.rotation[x]', walkTimes, [0.47, 0.03, -0.47, -0.03, 0.47]),
      track('LegR.rotation[x]', walkTimes, [-0.47, -0.03, 0.47, 0.03, -0.47]),
      track('ArmL.rotation[x]', walkTimes, [-0.63, -0.43, -0.23, -0.43, -0.63]),
      track('ArmR.rotation[x]', walkTimes, [0.24, 0, -0.24, 0, 0.24]),
      track('ArmL.rotation[z]', walkTimes, [-0.12, -0.12, -0.12, -0.12, -0.12]),
      track('ArmR.rotation[z]', walkTimes, [0.095, 0.095, 0.095, 0.095, 0.095]),
      track('Cape.rotation[x]', walkTimes, [0.27, 0.38, 0.27, 0.38, 0.27]),
      track('Cape.rotation[z]', walkTimes, [-0.064, 0, 0.064, 0, -0.064]),
    ]),
  ];

  return { root, clips };
}
