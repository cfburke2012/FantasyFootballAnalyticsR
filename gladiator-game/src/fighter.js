import * as THREE from 'three';
import { GLADIATORS, WEAPONS } from './data.js';

// ==========================================================================
//  Builds gladiator character models from primitives — a stylised but
//  anatomically-jointed humanoid with helmet, armour, shield and weapon,
//  configured per historical class. Also builds the first-person viewmodel.
// ==========================================================================

const SKIN = 0xb07a52;

function metal(color, rough = 0.35) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.75 });
}
function cloth(color, rough = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 });
}
function skinMat() {
  return new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.7 });
}

// Build a weapon mesh (shared by NPC hands and — scaled — the viewmodel).
export function buildWeapon(weaponKey) {
  const w = WEAPONS[weaponKey];
  const g = new THREE.Group();
  const steel = metal(0xd8dde2, 0.25);
  const dark = metal(0x3a3a3e, 0.5);
  const wood = cloth(0x5a3a20, 0.8);
  const bronze = metal(0xb5842f, 0.4);

  const makeBlade = (len, curved) => {
    const bg = new THREE.BufferGeometry();
    // a flat tapered blade in the XY plane, pointing +Y
    const hw = 0.05;
    const pts = curved
      ? [[0, 0], [hw, 0.1], [hw * 1.2, len * 0.6], [0.02, len]]  // curved outline
      : [[0, 0], [hw, 0.05], [hw, len * 0.85], [0, len]];
    const verts = [];
    const push = (x, y, z) => verts.push(x, y, z);
    // two mirrored halves, front & back
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        push(0, y0, 0.012 * s); push(x0 * s, y0, 0); push(x1 * s, y1, 0);
        push(0, y0, 0.012 * s); push(x1 * s, y1, 0); push(0, y1, 0.012 * s);
      }
    }
    bg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    bg.computeVertexNormals();
    const blade = new THREE.Mesh(bg, steel);
    blade.castShadow = true;
    if (curved) blade.rotation.z = -0.25;
    return blade;
  };

  if (w.kind === 'sword') {
    const build = () => {
      const s = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 8), wood);
      grip.position.y = -0.11; s.add(grip);
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), bronze);
      pommel.position.y = -0.24; s.add(pommel);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.08), bronze);
      s.add(guard);
      const blade = makeBlade(w.bladeLength, w.curved);
      s.add(blade);
      return s;
    };
    if (w.dual) {
      const a = build(); a.position.x = -0.18;
      const b = build(); b.position.x = 0.18;
      g.add(a, b);
      g.userData.dual = true;
    } else {
      g.add(build());
    }
  } else if (w.kind === 'polearm') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, w.bladeLength, 8), wood);
    shaft.position.y = w.bladeLength / 2 - 0.6;
    g.add(shaft);
    if (weaponKey === 'trident') {
      const head = new THREE.Group();
      for (const dx of [-0.14, 0, 0.14]) {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.5, 6), steel);
        prong.position.set(dx, 0.25, 0);
        head.add(prong);
      }
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.08), steel);
      head.add(base);
      head.position.y = w.bladeLength - 0.6;
      g.add(head);
    } else {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.55, 8), steel);
      tip.position.y = w.bladeLength - 0.6 + 0.2;
      g.add(tip);
    }
  }
  return g;
}

function buildShield(type, color) {
  const g = new THREE.Group();
  const face = metal(0x8a2f1a, 0.5);
  const rim = metal(0xc9a227, 0.35);
  const boss = metal(0xd8dde2, 0.3);
  if (type === 'scutum') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.55, 0.12), face);
    // slight curve via scaling front
    g.add(body);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), boss);
    b.position.z = 0.09; g.add(b);
    const trimT = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.14), rim); trimT.position.y = 0.77;
    const trimB = trimT.clone(); trimB.position.y = -0.77;
    g.add(trimT, trimB);
  } else if (type === 'parmula') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.1), face);
    g.add(body);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), boss); b.position.z = 0.08; g.add(b);
  } else if (type === 'buckler') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 24), metal(0xb5842f, 0.4));
    body.rotation.x = Math.PI / 2; g.add(body);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), boss); b.position.z = 0.08; g.add(b);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function buildHelmet(type, plumeColor, metalColor) {
  const g = new THREE.Group();
  const m = metal(metalColor, 0.3);
  if (type === 'none') {
    return g; // retiarius: bare head
  }
  // dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), m);
  dome.scale.y = 1.15;
  g.add(dome);
  // face guard / grille
  if (type === 'smooth') {
    const faceg = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4), m);
    faceg.position.y = -0.02; g.add(faceg);
    // two tiny eye holes (dark)
    for (const dx of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
      eye.position.set(dx, 0, 0.25); g.add(eye);
    }
  } else {
    // brimmed helm with grille bars
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 8, 20), m);
    brim.rotation.x = Math.PI / 2; brim.position.y = 0.02; g.add(brim);
    const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.28, 12, 1, true), m);
    grille.position.set(0, -0.14, 0.02);
    g.add(grille);
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.02), metal(0x2a2a2a, 0.5));
      bar.position.set(i * 0.06, -0.14, 0.2); g.add(bar);
    }
  }
  // crest / plume
  if (type === 'crested' || type === 'griffin') {
    const crestMat = cloth(plumeColor, 0.85);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.5), crestMat);
    crest.position.set(0, 0.28, -0.02); g.add(crest);
    // fan of plume
    for (let i = 0; i < 7; i++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.28, 5), crestMat);
      feather.position.set(0, 0.32, -0.22 + i * 0.075);
      feather.rotation.x = Math.PI;
      g.add(feather);
    }
    if (type === 'griffin') {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), metal(0xc9a227, 0.4));
      beak.position.set(0, 0.42, 0.18); beak.rotation.x = Math.PI / 2.2; g.add(beak);
    }
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// The full NPC gladiator model. Returns { root, parts } where parts hold the
// joints the animator drives + limbs that can be severed for gore.
export function buildGladiator(typeKey, weaponKey) {
  const type = GLADIATORS[typeKey];
  weaponKey = weaponKey || type.defaultWeapon;
  const root = new THREE.Group();

  const tunic = cloth(type.tunicColor);
  const arm = metal(type.metalColor, 0.4);
  const skin = skinMat();

  // pelvis pivot
  const pelvis = new THREE.Group();
  pelvis.position.y = 1.05;
  root.add(pelvis);

  // torso
  const torso = new THREE.Group();
  pelvis.add(torso);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.34), tunic);
  chest.position.y = 0.35; chest.castShadow = true;
  torso.add(chest);
  // segmented armour plate (lorica-ish) for heavy types
  if (type.armor > 0.2) {
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.38), arm);
      band.position.y = 0.15 + i * 0.2; band.castShadow = true;
      torso.add(band);
    }
  }
  // shoulder guard (galerus) for retiarius on left shoulder
  if (typeKey === 'retiarius') {
    const gal = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.34), metal(type.metalColor, 0.4));
    gal.position.set(-0.42, 0.55, 0); gal.castShadow = true;
    torso.add(gal);
  }

  // head + neck
  const neck = new THREE.Group();
  neck.position.y = 0.72;
  torso.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), skin);
  head.position.y = 0.12; head.scale.y = 1.15; head.castShadow = true;
  neck.add(head);
  const helm = buildHelmet(type.helmet, type.plumeColor, type.metalColor);
  helm.position.y = 0.14;
  neck.add(helm);

  // legs
  const mkLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(0.16 * side, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.4, 4, 8), skin);
    thigh.position.y = -0.28; thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -0.52; hip.add(knee);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.4, 4, 8), skin);
    shin.position.y = -0.26; shin.castShadow = true;
    knee.add(shin);
    // greave on the leading leg for shielded types
    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.4, 10), arm);
    greave.position.y = -0.26; knee.add(greave);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.34), cloth(0x3a281a));
    foot.position.set(0, -0.5, 0.07); knee.add(foot);
    pelvis.add(hip);
    return { hip, knee };
  };
  const legL = mkLeg(1), legR = mkLeg(-1);

  // arms
  const mkArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.36 * side, 0.55, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.34, 4, 8), skin);
    upper.position.y = -0.22; upper.castShadow = true;
    shoulder.add(upper);
    // manica (arm guard) on the sword arm
    const manica = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.4, 10), arm);
    manica.position.y = -0.22; shoulder.add(manica);
    const elbow = new THREE.Group(); elbow.position.y = -0.44; shoulder.add(elbow);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.3, 4, 8), skin);
    fore.position.y = -0.18; fore.castShadow = true;
    elbow.add(fore);
    const hand = new THREE.Group(); hand.position.y = -0.36; elbow.add(hand);
    torso.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const armR = mkArm(1);   // weapon arm
  const armL = mkArm(-1);  // shield arm

  // weapon in right hand
  const weapon = buildWeapon(weaponKey);
  weapon.rotation.x = -Math.PI / 2.1;
  armR.hand.add(weapon);

  // shield in left hand
  let shield = null;
  if (type.hasShield) {
    shield = buildShield(type.shieldType, type.metalColor);
    shield.position.set(-0.1, -0.1, 0.1);
    shield.rotation.y = 0.2;
    armL.hand.add(shield);
  } else if (typeKey === 'retiarius') {
    // net draped in the left hand
    const net = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a4030, roughness: 1, wireframe: true }));
    net.position.y = -0.1; armL.hand.add(net);
  }

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });

  return {
    root,
    parts: { pelvis, torso, neck, head, helm, legL, legR, armR, armL, weapon, shield },
    type, weaponKey,
  };
}
