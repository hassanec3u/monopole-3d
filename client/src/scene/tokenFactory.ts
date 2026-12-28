import * as THREE from 'three';
import type { TokenId } from '@shared/types';
import { createDiceFaceTexture } from './textureFactory';

function castShadowAll(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

export function createPlayerTokenMesh(token: TokenId, playerColorHex: string): THREE.Group {
  const root = new THREE.Group();

  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xe6e9ef,
    metalness: 0.85,
    roughness: 0.22,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf4c553,
    metalness: 0.88,
    roughness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(playerColorHex),
    metalness: 0.45,
    roughness: 0.32,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.35,
  });

  // Colored enamel plinth base so every player is immediately recognizable
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.08, 24), accentMat);
  base.position.y = 0.04;
  root.add(base);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.022, 10, 28), goldMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.075;
  root.add(rim);

  const figure = new THREE.Group();
  figure.position.y = 0.08;

  if (token === 'car') {
    // Sleek racing car
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.5), silverMat);
    chassis.position.y = 0.1;
    figure.add(chassis);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.2), accentMat);
    hood.position.set(0, 0.15, 0.12);
    figure.add(hood);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.2), darkMetal);
    cabin.position.set(0, 0.19, -0.04);
    figure.add(cabin);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.03, 0.07), accentMat);
    spoiler.position.set(0, 0.2, -0.22);
    figure.add(spoiler);

    const wheelGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.055, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelOffsets: [number, number][] = [
      [-0.145, 0.14],
      [0.145, 0.14],
      [-0.145, -0.14],
      [0.145, -0.14],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const w = new THREE.Mesh(wheelGeo, darkMetal);
      w.position.set(wx, 0.07, wz);
      figure.add(w);
    }
  } else if (token === 'hat') {
    // Classic gentleman's top hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.035, 28), silverMat);
    brim.position.y = 0.03;
    figure.add(brim);

    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.07, 24), accentMat);
    ribbon.position.y = 0.08;
    figure.add(ribbon);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.155, 0.34, 24), silverMat);
    crown.position.y = 0.27;
    figure.add(crown);
  } else if (token === 'ship') {
    // Classic battleship / yacht
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.46), silverMat);
    hull.position.y = 0.08;
    figure.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 4), silverMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.08, 0.3);
    figure.add(bow);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.24), accentMat);
    deck.position.set(0, 0.18, -0.02);
    figure.add(deck);

    const funnel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 12), goldMat);
    funnel1.position.set(0, 0.29, 0.04);
    figure.add(funnel1);

    const funnel2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.14, 12), goldMat);
    funnel2.position.set(0, 0.28, -0.08);
    figure.add(funnel2);
  } else if (token === 'dog') {
    // Sculpted Scottie terrier
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.3), silverMat);
    body.position.set(0, 0.17, 0);
    figure.add(body);

    const legGeo = new THREE.CylinderGeometry(0.032, 0.03, 0.12, 10);
    for (const [lx, lz] of [
      [-0.055, 0.1],
      [0.055, 0.1],
      [-0.055, -0.1],
      [0.055, -0.1],
    ]) {
      const leg = new THREE.Mesh(legGeo, silverMat);
      leg.position.set(lx, 0.06, lz);
      figure.add(leg);
    }

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.022, 8, 16), accentMat);
    collar.rotation.x = Math.PI / 2.6;
    collar.position.set(0, 0.26, 0.12);
    figure.add(collar);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.16), silverMat);
    head.position.set(0, 0.32, 0.16);
    figure.add(head);

    const earGeo = new THREE.ConeGeometry(0.03, 0.08, 6);
    const earL = new THREE.Mesh(earGeo, silverMat);
    earL.position.set(-0.04, 0.41, 0.12);
    const earR = new THREE.Mesh(earGeo, silverMat);
    earR.position.set(0.04, 0.41, 0.12);
    figure.add(earL, earR);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.12, 8), silverMat);
    tail.rotation.x = -0.35;
    tail.position.set(0, 0.29, -0.15);
    figure.add(tail);
  } else if (token === 'jet') {
    // Sleek private jet mounted on angled pedestal
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.2, 12), darkMetal);
    stand.position.y = 0.1;
    figure.add(stand);

    const plane = new THREE.Group();
    plane.position.y = 0.25;
    plane.rotation.x = -0.22;

    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.48, 16), silverMat);
    fuselage.rotation.x = Math.PI / 2;
    plane.add(fuselage);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 16), accentMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.3;
    plane.add(nose);

    const wings = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.13), silverMat);
    wings.position.set(0, -0.01, 0.02);
    plane.add(wings);

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.1), accentMat);
    tailFin.position.set(0, 0.08, -0.19);
    plane.add(tailFin);

    const tailWings = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.016, 0.07), silverMat);
    tailWings.position.set(0, 0.01, -0.2);
    plane.add(tailWings);

    figure.add(plane);
  } else {
    // Royal golden crown
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.14, 24), goldMat);
    band.position.y = 0.09;
    figure.add(band);

    const velvet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), accentMat);
    velvet.scale.y = 0.72;
    velvet.position.y = 0.17;
    figure.add(velvet);

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 8), goldMat);
      spike.position.set(Math.cos(angle) * 0.155, 0.22, Math.sin(angle) * 0.155);
      figure.add(spike);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), silverMat);
      pearl.position.set(Math.cos(angle) * 0.155, 0.31, Math.sin(angle) * 0.155);
      figure.add(pearl);
    }
  }

  root.add(figure);
  castShadowAll(root);
  return root;
}

export function createHouseMesh(): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    roughness: 0.35,
    metalness: 0.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x14532d,
    roughness: 0.45,
    metalness: 0.1,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.17, 0.21), wallMat);
  body.position.y = 0.085;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.13, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.235;
  g.add(roof);

  const win = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.22), winMat);
  win.position.y = 0.095;
  g.add(win);

  castShadowAll(g);
  return g;
}

export function createHotelMesh(): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.2,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    roughness: 0.4,
    metalness: 0.15,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf5c451,
    roughness: 0.25,
    metalness: 0.85,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.4,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.32, 0.28), wallMat);
  body.position.y = 0.16;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.09, 0.32), roofMat);
  roof.position.y = 0.36;
  g.add(roof);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.025, 0.34), goldMat);
  cornice.position.y = 0.315;
  g.add(cornice);

  // Two rows of warm hotel windows
  for (const wx of [-0.17, 0, 0.17]) {
    for (const wy of [0.1, 0.22]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.292), winMat);
      w.position.set(wx, wy, 0);
      g.add(w);
    }
  }

  castShadowAll(g);
  return g;
}

/**
 * BoxGeometry face order in Three.js:
 * 0: +X (right)  -> 3
 * 1: -X (left)   -> 4
 * 2: +Y (top)    -> 1
 * 3: -Y (bottom) -> 6
 * 4: +Z (front)  -> 2
 * 5: -Z (back)   -> 5
 */
export function createDiceMesh(): THREE.Mesh {
  const faceValues = [3, 4, 1, 6, 2, 5];
  const materials = faceValues.map(
    (v) =>
      new THREE.MeshStandardMaterial({
        map: createDiceFaceTexture(v),
        roughness: 0.24,
        metalness: 0.08,
      }),
  );
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Returns target Euler rotation so the specified pip value (1..6) faces UP (+Y). */
export function getDiceRotationForValue(value: number): THREE.Euler {
  switch (value) {
    case 1:
      return new THREE.Euler(0, 0, 0);
    case 6:
      return new THREE.Euler(Math.PI, 0, 0);
    case 2:
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case 5:
      return new THREE.Euler(Math.PI / 2, 0, 0);
    case 3:
      return new THREE.Euler(0, 0, Math.PI / 2);
    case 4:
      return new THREE.Euler(0, 0, -Math.PI / 2);
    default:
      return new THREE.Euler(0, 0, 0);
  }
}
