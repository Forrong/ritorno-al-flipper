import * as THREE from 'three';
import {
  BUMPER_POSITIONS,
  DELOREAN_BAY,
  LEFT_FLIPPER,
  PLAYFIELD_BOTTOM,
  PLAYFIELD_LEFT,
  PLAYFIELD_RIGHT_OUTER,
  PLAYFIELD_TOP,
  RIGHT_FLIPPER,
  ROLLOVER_POSITIONS,
  SHOOTER_DIVIDER_X,
  SPINNER_POS,
  TABLE_WIDTH,
} from './constants';
import { sampleRampSpline } from './physics';

export interface DeLoreanRig {
  group: THREE.Group;
  leftDoorPivot: THREE.Group;
  rightDoorPivot: THREE.Group;
  wheelPivots: THREE.Group[];
  hoverGlowMeshes: THREE.Mesh[];
  fluxMat: THREE.MeshStandardMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  headLightMat: THREE.MeshStandardMaterial;
  mrFusionMat: THREE.MeshStandardMaterial;
}

export function createDeLoreanModel(
  brushedRoughnessMap: THREE.Texture,
  plateTexture: THREE.Texture,
): DeLoreanRig {
  const group = new THREE.Group();

  // Stainless steel DMC-12 body material
  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfd6df,
    metalness: 0.94,
    roughness: 0.24,
    roughnessMap: brushedRoughnessMap,
    anisotropy: 0.85,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.45,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    metalness: 0.25,
    roughness: 0.72,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1628,
    metalness: 0.15,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const fluxMat = new THREE.MeshStandardMaterial({
    color: 0x2ce6ff,
    emissive: 0x0a5570,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.15,
  });

  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0x806a30,
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xcc1810,
    emissive: 0x550805,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const mrFusionMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6f9,
    metalness: 0.1,
    roughness: 0.45,
  });

  // 1. Primary silhouette: Extruded DeLorean wedge profile (extruded along X, centered)
  const carLength = 2.65;
  const carWidth = 1.24;
  const bodyShape = new THREE.Shape();
  // Side profile in (Z_local, Y_local)
  bodyShape.moveTo(-1.32, 0.14); // front lower bumper
  bodyShape.lineTo(1.30, 0.14); // rear lower bumper
  bodyShape.lineTo(1.32, 0.42); // rear fascia
  bodyShape.lineTo(0.88, 0.56); // rear deck / louvers
  bodyShape.lineTo(0.32, 0.78); // roof rear
  bodyShape.lineTo(-0.22, 0.78); // roof front
  bodyShape.lineTo(-0.84, 0.48); // windshield base
  bodyShape.lineTo(-1.32, 0.34); // wedge nose
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: carWidth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  // Rotate so profile X->Z (length), profile Y->Y (up), extrusion Z->X (width)
  bodyGeo.rotateY(Math.PI / 2);
  bodyGeo.translate(-carWidth / 2, 0, 0);
  const bodyMesh = new THREE.Mesh(bodyGeo, steelMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Dark matte lower rocker skirt & bumpers
  const skirtMesh = new THREE.Mesh(new THREE.BoxGeometry(carWidth + 0.06, 0.11, carLength + 0.06), trimMat);
  skirtMesh.position.set(0, 0.14, 0);
  group.add(skirtMesh);

  // 2. Windshield & Rear Louvers
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(carWidth * 0.86, 0.05, 0.74), glassMat);
  windshield.position.set(0, 0.64, -0.54);
  windshield.rotation.x = 0.45;
  group.add(windshield);

  for (let i = 0; i < 4; i++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(carWidth * 0.84, 0.03, 0.11), trimMat);
    louver.position.set(0, 0.70 - i * 0.045, 0.42 + i * 0.14);
    louver.rotation.x = -0.32;
    group.add(louver);
  }

  // 3. Gullwing Doors (Left & Right hinged at roof edges)
  const makeGullwingDoor = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.56, 0.76, 0.04);

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.76), steelMat);
    doorPanel.position.set(side * 0.04, -0.18, 0);
    doorPanel.castShadow = true;
    pivot.add(doorPanel);

    const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.58), glassMat);
    doorWindow.position.set(side * 0.045, -0.11, 0);
    pivot.add(doorWindow);

    group.add(pivot);
    return pivot;
  };
  const leftDoorPivot = makeGullwingDoor(-1);
  const rightDoorPivot = makeGullwingDoor(1);

  // 4. Flux Emitter Coils wrapping nose & sides
  const frontCoil = new THREE.Mesh(new THREE.BoxGeometry(carWidth + 0.12, 0.05, 0.06), fluxMat);
  frontCoil.position.set(0, 0.30, -1.34);
  group.add(frontCoil);

  [-1, 1].forEach((side) => {
    const sideCoil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, carLength * 0.94), fluxMat);
    sideCoil.position.set(side * (carWidth * 0.5 + 0.05), 0.34, 0.02);
    group.add(sideCoil);
  });

  // 5. Rear Nuclear Reactor Deck, Mr. Fusion & Twin Exhaust Vents
  const reactorDeck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.46), trimMat);
  reactorDeck.position.set(0, 0.57, 0.98);
  group.add(reactorDeck);

  const mrFusionBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 16), mrFusionMat);
  mrFusionBase.position.set(0, 0.74, 0.98);
  group.add(mrFusionBase);

  const mrFusionCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.08, 16), trimMat);
  mrFusionCap.position.set(0, 0.88, 0.98);
  group.add(mrFusionCap);

  [-0.24, 0.24].forEach((vx) => {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 0.32, 8), trimMat);
    vent.rotation.x = Math.PI * 0.35;
    vent.position.set(vx, 0.60, 1.18);
    group.add(vent);

    const ventGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), fluxMat);
    ventGlow.rotation.x = Math.PI * 0.35;
    ventGlow.position.set(vx, 0.66, 1.29);
    group.add(ventGlow);
  });

  // 6. Quad Headlights, Taillights & OUTATIME License Plate
  [-0.44, -0.28, 0.28, 0.44].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.04), headLightMat);
    hl.position.set(hx, 0.28, -1.35);
    group.add(hl);
  });

  [-0.42, 0.42].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.04), tailLightMat);
    tl.position.set(tx, 0.33, 1.35);
    group.add(tl);
  });

  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture, roughness: 0.4, metalness: 0.2 });
  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), plateMat);
  plateMesh.position.set(0, 0.31, 1.36);
  group.add(plateMesh);

  // 7. 4 Folding Hover Wheels
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.86, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.22, metalness: 0.92 });
  const wheelPivots: THREE.Group[] = [];
  const hoverGlowMeshes: THREE.Mesh[] = [];

  const wheelCoords: Array<[number, number, number]> = [
    [-0.64, 0.21, -0.84],
    [0.64, 0.21, -0.84],
    [-0.64, 0.21, 0.84],
    [0.64, 0.21, 0.84],
  ];

  wheelCoords.forEach(([wx, wy, wz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.14, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    pivot.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.15, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    pivot.add(rim);

    const hoverDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), fluxMat);
    hoverDisc.rotation.z = Math.PI / 2;
    hoverDisc.position.set(wx < 0 ? 0.05 : -0.05, 0, 0);
    hoverDisc.visible = false;
    pivot.add(hoverDisc);
    hoverGlowMeshes.push(hoverDisc);

    group.add(pivot);
    wheelPivots.push(pivot);
  });

  // Ground contact shadow beneath DeLorean
  const shadowGeo = new THREE.PlaneGeometry(1.75, 3.15);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  group.add(contactShadow);

  return {
    group,
    leftDoorPivot,
    rightDoorPivot,
    wheelPivots,
    hoverGlowMeshes,
    fluxMat,
    tailLightMat,
    headLightMat,
    mrFusionMat,
  };
}

export interface FluxCapacitorRig {
  group: THREE.Group;
  tubeMat: THREE.MeshStandardMaterial;
  coreMesh: THREE.Mesh;
}

export function createFluxCapacitorModel(): FluxCapacitorRig {
  const group = new THREE.Group();

  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x262d3d,
    metalness: 0.78,
    roughness: 0.35,
  });

  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0x5ce0ff,
    emissive: 0x146580,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  // Housing
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.15, 0.42), boxMat);
  box.castShadow = true;
  group.add(box);

  // Inner dark cavity
  const inner = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.94, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x080b14, roughness: 0.7 }),
  );
  inner.position.z = 0.17;
  group.add(inner);

  // 3 Y-shaped Flux Tubes
  const arms: Array<[number, number]> = [
    [-0.28, 0.32],
    [0.28, 0.32],
    [0, -0.34],
  ];
  arms.forEach(([ax, ay]) => {
    const curve = new THREE.LineCurve3(new THREE.Vector3(0, 0, 0.22), new THREE.Vector3(ax, ay, 0.22));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 4, 0.042, 8, false), tubeMat);
    group.add(tube);

    const terminal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xff5522, roughness: 0.4, metalness: 0.3 }),
    );
    terminal.rotation.x = Math.PI / 2;
    terminal.position.set(ax, ay, 0.22);
    group.add(terminal);
  });

  const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), tubeMat);
  coreMesh.position.z = 0.23;
  group.add(coreMesh);

  // Glass window cover
  const cover = new THREE.Mesh(
    new THREE.PlaneGeometry(0.88, 0.98),
    new THREE.MeshPhysicalMaterial({
      color: 0xdff8ff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      depthWrite: false,
    }),
  );
  cover.position.z = 0.27;
  cover.renderOrder = 2;
  group.add(cover);

  return { group, tubeMat, coreMesh };
}

export function createClockTowerModel(clockDialTex: THREE.Texture): {
  group: THREE.Group;
  lightningMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x9e9585,
    roughness: 0.82,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xd6ccb8,
    roughness: 0.65,
    metalness: 0.08,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x262e3d,
    roughness: 0.55,
    metalness: 0.35,
  });
  const lightningMat = new THREE.MeshStandardMaterial({
    color: 0xb87333,
    metalness: 0.72,
    roughness: 0.38,
  });

  // Base Courthouse Facade
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.35, 0.9), stoneMat);
  base.position.y = 0.675;
  base.castShadow = true;
  group.add(base);

  // 4 Classical Columns
  [-0.88, -0.32, 0.32, 0.88].forEach((cx) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 1.25, 12), trimMat);
    col.position.set(cx, 0.65, 0.48);
    col.castShadow = true;
    group.add(col);
  });

  // Pediment Triangle
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-1.3, 0);
  pedShape.lineTo(1.3, 0);
  pedShape.lineTo(0, 0.62);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  pedGeo.translate(0, 0, -0.48);
  const pediment = new THREE.Mesh(pedGeo, trimMat);
  pediment.position.set(0, 1.35, 0.05);
  group.add(pediment);

  // Upper Clock Turret
  const turret = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 0.72), stoneMat);
  turret.position.set(0, 2.05, -0.05);
  group.add(turret);

  const dome = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.55, 4), roofMat);
  dome.rotation.y = Math.PI / 4;
  dome.position.set(0, 2.75, -0.05);
  group.add(dome);

  // 10:04 Clock Dial (painted antique cream dial, no strobe glow)
  const dialMat = new THREE.MeshStandardMaterial({
    map: clockDialTex,
    roughness: 0.65,
    metalness: 0.05,
  });
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.38, 28), dialMat);
  dial.position.set(0, 1.72, 0.56);
  group.add(dial);

  // Copper Lightning Rod Spire
  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.045, 0.85, 8),
    new THREE.MeshStandardMaterial({ color: 0xc97b38, metalness: 0.88, roughness: 0.25 }),
  );
  spire.position.set(0, 3.25, -0.05);
  group.add(spire);

  const sparkOrb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), lightningMat);
  sparkOrb.position.set(0, 3.68, -0.05);
  group.add(sparkOrb);

  return { group, lightningMat };
}

export interface BumperRig {
  group: THREE.Group;
  skirtMesh: THREE.Mesh;
  capMat: THREE.MeshStandardMaterial;
}

export function createPopBumperModel(colorHex: number): BumperRig {
  const group = new THREE.Group();

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8e4,
    metalness: 0.65,
    roughness: 0.35,
  });

  const capMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.12,
  });

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.18, 20), chromeMat);
  baseRing.position.y = 0.09;
  group.add(baseRing);

  const skirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.42, 0.14, 24), capMat);
  skirtMesh.position.y = 0.22;
  group.add(skirtMesh);

  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 0.14, 24), capMat);
  capTop.position.y = 0.42;
  capTop.castShadow = true;
  group.add(capTop);

  const innerBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 18), chromeMat);
  innerBadge.position.y = 0.43;
  group.add(innerBadge);

  return { group, skirtMesh, capMat };
}

export function createFlipperModel(isLeft: boolean, length: number): THREE.Group {
  const pivot = new THREE.Group();

  // Extrude tapered flipper bat profile along +X (for left, mirrored or rotated via pivot)
  const rBase = 0.22;
  const rTip = 0.125;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rBase, Math.PI / 2, (Math.PI * 3) / 2, false);
  shape.lineTo(length, -rTip);
  shape.absarc(length, 0, rTip, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(0, rBase);

  const batGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  batGeo.rotateX(Math.PI / 2);
  batGeo.translate(0, 0.30, 0);

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0x3a0f00,
    roughness: 0.78,
    metalness: 0.05,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2ff,
    roughness: 0.25,
    metalness: 0.4,
  });

  const batMesh = new THREE.Mesh(batGeo, rubberMat);
  batMesh.castShadow = true;
  pivot.add(batMesh);

  // Top decorative cap
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 16), topMat);
  topCap.position.y = 0.18;
  pivot.add(topCap);

  // Matte painted racing stripe along top of flipper (zero LED glow)
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(length * 0.78, 0.04, 0.09),
    new THREE.MeshStandardMaterial({
      color: isLeft ? 0x1aa8cc : 0xe09800,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  stripe.position.set(length * 0.45, 0.33, 0);
  pivot.add(stripe);

  return pivot;
}

export function createFluxRampGroup(): { group: THREE.Group; railMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const railMat = new THREE.MeshStandardMaterial({
    color: 0x35b8d6,
    metalness: 0.65,
    roughness: 0.32,
  });

  const bedMat = new THREE.MeshPhysicalMaterial({
    color: 0x6ceeff,
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
    metalness: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Sample spline into left/right twin wireform rails + translucent center bed
  const leftPts: THREE.Vector3[] = [];
  const rightPts: THREE.Vector3[] = [];
  const centerPts: THREE.Vector3[] = [];

  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = sampleRampSpline(t);
    // Perpendicular vector in XZ
    const nx = -s.tz;
    const nz = s.tx;
    const halfW = 0.34;
    const railY = s.y - 0.10;
    leftPts.push(new THREE.Vector3(s.x - nx * halfW, railY + 0.12, s.z - nz * halfW));
    rightPts.push(new THREE.Vector3(s.x + nx * halfW, railY + 0.12, s.z + nz * halfW));
    centerPts.push(new THREE.Vector3(s.x, railY, s.z));
  }

  const leftCurve = new THREE.CatmullRomCurve3(leftPts);
  const rightCurve = new THREE.CatmullRomCurve3(rightPts);
  const centerCurve = new THREE.CatmullRomCurve3(centerPts);

  const leftTube = new THREE.Mesh(new THREE.TubeGeometry(leftCurve, 64, 0.04, 8, false), railMat);
  const rightTube = new THREE.Mesh(new THREE.TubeGeometry(rightCurve, 64, 0.04, 8, false), railMat);
  const bedTube = new THREE.Mesh(new THREE.TubeGeometry(centerCurve, 64, 0.30, 6, false), bedMat);
  bedTube.scale.y = 0.18;
  bedTube.renderOrder = 1;

  group.add(leftTube, rightTube, bedTube);

  // Support posts grounded to playfield
  [0.2, 0.45, 0.7, 0.9].forEach((t) => {
    const s = sampleRampSpline(t);
    const postH = Math.max(0.2, s.y - 0.12);
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, postH, 10),
      new THREE.MeshStandardMaterial({ color: 0xbac4d4, metalness: 0.9, roughness: 0.2 }),
    );
    post.position.set(s.x, postH * 0.5, s.z);
    group.add(post);
  });

  return { group, railMat };
}

// Iconic Back to the Future 3D Props (replacing all little flashing lights)

export function createHoverboardProp(): THREE.Group {
  const group = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xff3f96, roughness: 0.52, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x36e66c, roughness: 0.55, metalness: 0.08 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1b2030, roughness: 0.82 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.35, metalness: 0.7 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.96), deckMat);
  deck.castShadow = true;
  group.add(deck);

  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.045, 0.16), trimMat);
  noseStripe.position.z = -0.34;
  group.add(noseStripe);

  const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.28), padMat);
  footPad.position.set(0, 0.025, 0.06);
  group.add(footPad);

  [-0.28, 0.28].forEach((hz) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 14), discMat);
    disc.position.set(0, -0.025, hz);
    group.add(disc);
  });

  return group;
}

export function createSkateboardProp(): THREE.Group {
  const group = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xd92b1c, roughness: 0.6, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffc400, roughness: 0.55 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.035, 0.28), deckMat);
  deck.castShadow = true;
  group.add(deck);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.038, 0.12), stripeMat);
  group.add(stripe);

  [-0.26, 0.26].forEach((tx) => {
    [-0.12, 0.12].forEach((tz) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(tx, -0.025, tz);
      group.add(wheel);
    });
  });

  return group;
}

export function createPlutoniumRodProp(): THREE.Group {
  const group = new THREE.Group();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.5, metalness: 0.65 });
  const fuelMat = new THREE.MeshStandardMaterial({ color: 0xe6b800, roughness: 0.45, metalness: 0.25 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xd9381e, roughness: 0.6 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.06, 12), capMat);
  group.add(base);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 12), fuelMat);
  core.position.y = 0.15;
  group.add(core);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.05, 12), bandMat);
  band.position.y = 0.15;
  group.add(band);

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), capMat);
  topCap.position.y = 0.28;
  group.add(topCap);

  return group;
}

export function createPlutoniumCaseProp(): THREE.Group {
  const group = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe8b200, roughness: 0.55, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.78 });
  const latchMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd9, roughness: 0.3, metalness: 0.75 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.68), yellowMat);
  box.position.y = 0.21;
  box.castShadow = true;
  group.add(box);

  const lidSeam = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.04, 0.70), darkMat);
  lidSeam.position.y = 0.28;
  group.add(lidSeam);

  [-0.28, 0.28].forEach((lx) => {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.04), latchMat);
    latch.position.set(lx, 0.26, 0.35);
    group.add(latch);
  });

  const trefoil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16), darkMat);
  trefoil.position.set(0, 0.425, 0);
  group.add(trefoil);

  return group;
}

export function createTwinPinesSignProp(): THREE.Group {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.85 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x193829, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6a119, roughness: 0.6 });

  [-0.32, 0.32].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.75, 8), postMat);
    post.position.set(px, 0.375, 0);
    group.add(post);
  });

  const board = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.06), boardMat);
  board.position.y = 0.62;
  board.castShadow = true;
  group.add(board);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.07), trimMat);
  bar.position.y = 0.62;
  group.add(bar);

  return group;
}

export interface TableAssemblyRig {
  tableGroup: THREE.Group;
  ballsGroup: THREE.Group;
  leftFlipperPivot: THREE.Group;
  rightFlipperPivot: THREE.Group;
  plungerTip: THREE.Group;
  bumperRigs: BumperRig[];
  slingGlowMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  leftDropMeshes: THREE.Mesh[];
  rightDropMeshes: THREE.Mesh[];
  spinnerPlate: THREE.Mesh;
  rolloverRods: THREE.Group[];
  hoverboardKickback: THREE.Group;
  skateboardSave: THREE.Group;
  deloreanRig: DeLoreanRig;
  fluxRig: FluxCapacitorRig;
  clockRig: { group: THREE.Group; lightningMat: THREE.MeshStandardMaterial };
  rampRailMat: THREE.MeshStandardMaterial;
  backboxMesh: THREE.Mesh;
  glassMesh: THREE.Mesh;
}

export function createPinballCabinetAndPlayfield(
  playfieldTexture: THREE.Texture,
  brushedRoughnessMap: THREE.Texture,
  plateTexture: THREE.Texture,
  clockDialTexture: THREE.Texture,
  backboxTexture: THREE.Texture,
  isSoftwareGl: boolean,
): TableAssemblyRig {
  const tableGroup = new THREE.Group();

  // Playfield Deck (matte-satin mylar so painted textures stay rich and glare-free)
  const playfieldLen = PLAYFIELD_BOTTOM - PLAYFIELD_TOP;
  const playfieldMat = new THREE.MeshStandardMaterial({
    map: playfieldTexture,
    roughness: 0.66,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });
  const playfieldMesh = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_WIDTH, 0.4, playfieldLen),
    playfieldMat,
  );
  playfieldMesh.position.set(0, -0.2, (PLAYFIELD_TOP + PLAYFIELD_BOTTOM) * 0.5);
  playfieldMesh.receiveShadow = true;
  tableGroup.add(playfieldMesh);

  // Cabinet Wooden Body & Matte Anodized Border Rails (zero specular border glare)
  const cabinetMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f1f,
    roughness: 0.9,
    metalness: 0.05,
    envMapIntensity: 0.0,
  });
  const borderTrimMat = new THREE.MeshStandardMaterial({
    color: 0x182038,
    roughness: 0.92,
    metalness: 0.05,
    envMapIntensity: 0.0,
  });
  const railMetalMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8bf,
    metalness: 0.65,
    roughness: 0.45,
    envMapIntensity: 0.35,
  });

  // Left & Right outer cabinet walls
  [-1, 1].forEach((side) => {
    const xPos = side * (TABLE_WIDTH * 0.5 + 0.35);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.4, playfieldLen + 1.4), cabinetMat);
    wall.position.set(xPos, -0.5, 0.05);
    wall.castShadow = true;
    tableGroup.add(wall);

    const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, playfieldLen + 1.45), borderTrimMat);
    sideTrim.position.set(xPos, 0.72, 0.05);
    tableGroup.add(sideTrim);
  });

  // Front Lockbar & Rear Cabinet Wall
  const lockbar = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.42, 0.45, 0.85), borderTrimMat);
  lockbar.position.set(0, 0.55, PLAYFIELD_BOTTOM + 0.42);
  tableGroup.add(lockbar);

  const frontBox = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.4, 2.2, 0.7), cabinetMat);
  frontBox.position.set(0, -0.6, PLAYFIELD_BOTTOM + 0.38);
  tableGroup.add(frontBox);

  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.4, 2.4, 0.7), cabinetMat);
  rearWall.position.set(0, -0.5, PLAYFIELD_TOP - 0.35);
  tableGroup.add(rearWall);

  // 4 Matte Legs grounded to arcade floor
  [
    [-5.6, -9.2],
    [5.6, -9.2],
    [-5.6, 9.6],
    [5.6, 9.6],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.5, 0.45), borderTrimMat);
    leg.position.set(lx, -5.2, lz);
    tableGroup.add(leg);
  });

  // Backbox Cabinet + Illuminated Time Circuits Display
  const backboxGroup = new THREE.Group();
  backboxGroup.position.set(0, 4.1, PLAYFIELD_TOP - 0.5);

  const backboxFrame = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.4, 6.2, 1.3), cabinetMat);
  backboxGroup.add(backboxFrame);

  const backboxTrim = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.5, 6.3, 0.2), borderTrimMat);
  backboxTrim.position.z = 0.58;
  backboxGroup.add(backboxTrim);

  const backboxScreenMat = new THREE.MeshStandardMaterial({
    map: backboxTexture,
    emissive: 0xffffff,
    emissiveMap: backboxTexture,
    emissiveIntensity: 0.52,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  const backboxMesh = new THREE.Mesh(new THREE.PlaneGeometry(TABLE_WIDTH + 0.5, 5.4), backboxScreenMat);
  backboxMesh.position.z = 0.70;
  backboxGroup.add(backboxMesh);
  tableGroup.add(backboxGroup);

  // Physical Playfield Walls, Shooter Divider, Inlanes & Arch (matte satin, zero border glare)
  const wallRailMat = new THREE.MeshStandardMaterial({
    color: 0x2d3852,
    metalness: 0.12,
    roughness: 0.88,
    envMapIntensity: 0.0,
  });

  const addWallBar = (x1: number, z1: number, x2: number, z2: number, h = 0.55, thick = 0.12, mat: THREE.Material = wallRailMat) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len, h, thick), mat);
    bar.position.set((x1 + x2) * 0.5, h * 0.5, (z1 + z2) * 0.5);
    bar.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    bar.castShadow = true;
    tableGroup.add(bar);
  };

  // Top arch 3D curve
  const archSteps = 24;
  for (let i = 0; i < archSteps; i++) {
    const t1 = (i / archSteps) * Math.PI;
    const t2 = ((i + 1) / archSteps) * Math.PI;
    addWallBar(
      5.35 * Math.cos(t1),
      -5.0 - 4.9 * Math.sin(t1),
      5.35 * Math.cos(t2),
      -5.0 - 4.9 * Math.sin(t2),
      0.62,
      0.16,
    );
  }

  // Shooter divider & lane guides
  addWallBar(SHOOTER_DIVIDER_X, -5.3, SHOOTER_DIVIDER_X, 9.6, 0.58, 0.14);
  addWallBar(-4.40, 3.45, -4.40, 6.05, 0.45, 0.11);
  addWallBar(-4.40, 6.05, LEFT_FLIPPER.pivotX, LEFT_FLIPPER.pivotZ, 0.45, 0.11);
  addWallBar(3.50, 3.45, 3.50, 6.05, 0.45, 0.11);
  addWallBar(3.50, 6.05, RIGHT_FLIPPER.pivotX, RIGHT_FLIPPER.pivotZ, 0.45, 0.11);

  // Apron guides
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x131b36,
    roughness: 0.9,
    metalness: 0.05,
    envMapIntensity: 0.0,
  });
  addWallBar(PLAYFIELD_LEFT, 6.65, -1.35, 9.85, 0.52, 0.16, apronMat);
  addWallBar(SHOOTER_DIVIDER_X, 6.65, 0.45, 9.85, 0.52, 0.16, apronMat);

  // Ramp entrance guide rails
  addWallBar(-2.12, -0.25, -2.02, -1.10, 0.55, 0.10);
  addWallBar(-0.98, -0.25, -1.08, -1.10, 0.55, 0.10);

  // Rollover lane dividers
  [-1.25, -0.45, 0.35].forEach((rx) => {
    addWallBar(rx, -8.45, rx, -7.15, 0.42, 0.12);
  });

  // Slingshots (Left & Right triangular housings, painted matte orange, zero LED flash)
  const makeSling = (pts: [number, number][], colorHex: number) => {
    const slingMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.55,
      metalness: 0.08,
    });
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    shape.lineTo(pts[1][0], -pts[1][1]);
    shape.lineTo(pts[2][0], -pts[2][1]);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02 });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, slingMat);
    mesh.position.y = 0.02;
    mesh.castShadow = true;
    tableGroup.add(mesh);
    return slingMat;
  };

  const leftSlingMat = makeSling(
    [
      [-3.45, 3.6],
      [-3.45, 5.7],
      [-2.35, 6.35],
    ],
    0xd9531e,
  );
  const rightSlingMat = makeSling(
    [
      [2.55, 3.6],
      [2.55, 5.7],
      [1.45, 6.35],
    ],
    0xd9531e,
  );

  // Flippers
  const leftFlipperPivot = createFlipperModel(true, LEFT_FLIPPER.length);
  leftFlipperPivot.position.set(LEFT_FLIPPER.pivotX, 0.01, LEFT_FLIPPER.pivotZ);
  tableGroup.add(leftFlipperPivot);

  const rightFlipperPivot = createFlipperModel(false, RIGHT_FLIPPER.length);
  rightFlipperPivot.position.set(RIGHT_FLIPPER.pivotX, 0.01, RIGHT_FLIPPER.pivotZ);
  tableGroup.add(rightFlipperPivot);

  // Plunger Spring & Rod
  const plungerTip = new THREE.Group();
  plungerTip.position.set(4.9, 0.27, 8.95);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.8, 12), railMetalMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.z = 0.9;
  const rubberTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.16, 0.22, 14),
    new THREE.MeshStandardMaterial({ color: 0xff3b1f, roughness: 0.7 }),
  );
  rubberTip.rotation.x = Math.PI / 2;
  plungerTip.add(rod, rubberTip);
  tableGroup.add(plungerTip);

  // 3 Pop Bumpers
  const bumperColors = [0xd9481a, 0x1f9ec2, 0xd49600];
  const bumperRigs: BumperRig[] = BUMPER_POSITIONS.map((b, idx) => {
    const rig = createPopBumperModel(bumperColors[idx]);
    rig.group.position.set(b.x, 0, b.z);
    tableGroup.add(rig.group);
    return rig;
  });

  // Drop Targets (Left 3-bank, Right 3-bank, solid painted blades)
  const makeDropBank = (coords: Array<[number, number, number, number]>, color: number) => {
    const meshes: THREE.Mesh[] = [];
    coords.forEach(([x1, z1, x2, z2]) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.56, 0.14),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.48,
          metalness: 0.1,
        }),
      );
      blade.position.set((x1 + x2) * 0.5, 0.28, (z1 + z2) * 0.5);
      blade.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      tableGroup.add(blade);
      meshes.push(blade);
    });
    return meshes;
  };

  const leftDropMeshes = makeDropBank(
    [
      [-5.05, 0.25, -4.85, 0.85],
      [-4.85, 0.95, -4.65, 1.55],
      [-4.65, 1.65, -4.45, 2.25],
    ],
    0x1fa3c4,
  );
  const rightDropMeshes = makeDropBank(
    [
      [4.15, 0.25, 3.95, 0.85],
      [3.95, 0.95, 3.75, 1.55],
      [3.75, 1.65, 3.55, 2.25],
    ],
    0xd69600,
  );

  // 88 MPH Spinner in Left Orbit
  const spinnerBracket = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.03, 8, 16, Math.PI),
    railMetalMat,
  );
  spinnerBracket.position.set(SPINNER_POS.x, 0.45, SPINNER_POS.z);
  tableGroup.add(spinnerBracket);

  const spinnerPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.42, 0.04),
    new THREE.MeshStandardMaterial({
      color: 0xe6a100,
      metalness: 0.45,
      roughness: 0.35,
    }),
  );
  spinnerPlate.position.set(SPINNER_POS.x, 0.62, SPINNER_POS.z);
  tableGroup.add(spinnerPlate);

  // Top Rollover 3D Plutonium Fuel Rods (replaces flashing rollover LEDs)
  const rolloverRods: THREE.Group[] = ROLLOVER_POSITIONS.map((r) => {
    const rodProp = createPlutoniumRodProp();
    rodProp.position.set(r.x, 0.45, r.z - 0.55);
    tableGroup.add(rodProp);
    return rodProp;
  });

  // 2015 Hoverboard Kickback Pad in Left Outlane (replaces green LED)
  const hoverboardKickback = createHoverboardProp();
  hoverboardKickback.position.set(-4.88, 0.06, 6.45);
  tableGroup.add(hoverboardKickback);

  // 1985 Marty Skateboard Ball-Save Emblem between flippers (replaces blinking cyan LED)
  const skateboardSave = createSkateboardProp();
  skateboardSave.position.set(-0.45, 0.05, 8.60);
  tableGroup.add(skateboardSave);

  // Extra BTTF 3D Props: Doc Brown's Plutonium Case & Twin Pines Mall Sign
  const plutoniumCase = createPlutoniumCaseProp();
  plutoniumCase.position.set(3.25, 0.0, -4.65);
  plutoniumCase.rotation.y = -0.35;
  tableGroup.add(plutoniumCase);

  const twinPinesSign = createTwinPinesSignProp();
  twinPinesSign.position.set(-4.72, 0.68, 3.15);
  twinPinesSign.rotation.y = 0.4;
  tableGroup.add(twinPinesSign);

  // Hero Models: DeLorean DMC-12, Flux Capacitor, Hill Valley Clock Tower, Elevated Flux Ramp
  const deloreanRig = createDeLoreanModel(brushedRoughnessMap, plateTexture);
  deloreanRig.group.position.set(DELOREAN_BAY.x, 0.02, DELOREAN_BAY.z);
  deloreanRig.group.rotation.y = DELOREAN_BAY.yaw;
  deloreanRig.group.scale.setScalar(1.06);
  tableGroup.add(deloreanRig.group);

  const fluxRig = createFluxCapacitorModel();
  fluxRig.group.position.set(-0.45, 0.95, -9.15);
  fluxRig.group.rotation.x = 0.22;
  tableGroup.add(fluxRig.group);

  const clockRig = createClockTowerModel(clockDialTexture);
  clockRig.group.position.set(2.85, 0, -7.25);
  clockRig.group.rotation.y = -0.35;
  tableGroup.add(clockRig.group);

  // Copper power hook cable arching from Clock Tower spire to DeLorean hook!
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.85, 3.65, -7.25),
    new THREE.Vector3(0.4, 2.95, -5.8),
    new THREE.Vector3(DELOREAN_BAY.x, 1.45, DELOREAN_BAY.z),
  ]);
  const wireMesh = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 28, 0.025, 6, false),
    clockRig.lightningMat,
  );
  tableGroup.add(wireMesh);

  const { group: rampGroup, railMat: rampRailMat } = createFluxRampGroup();
  tableGroup.add(rampGroup);

  // Balls container
  const ballsGroup = new THREE.Group();
  tableGroup.add(ballsGroup);

  // No top glass glare plane so playfield and borders stay completely crisp
  const glassMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.01, 0.01),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  glassMesh.visible = false;

  return {
    tableGroup,
    ballsGroup,
    leftFlipperPivot,
    rightFlipperPivot,
    plungerTip,
    bumperRigs,
    slingGlowMats: [leftSlingMat, rightSlingMat],
    leftDropMeshes,
    rightDropMeshes,
    spinnerPlate,
    rolloverRods,
    hoverboardKickback,
    skateboardSave,
    deloreanRig,
    fluxRig,
    clockRig,
    rampRailMat,
    backboxMesh,
    glassMesh,
  };
}
