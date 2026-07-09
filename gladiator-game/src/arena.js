import * as THREE from 'three';

// ==========================================================================
//  The Colosseum. Built procedurally: an elliptical sand floor ringed by a
//  podium wall, tiered stone seating, and a roaring instanced crowd, all lit
//  by a warm afternoon sun with volumetric-ish haze.
// ==========================================================================

export const ARENA_RX = 34;   // arena radius X (long axis)
export const ARENA_RZ = 26;   // arena radius Z (short axis)

export function buildArena(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // ---- Sky dome (gradient) ----
  const skyGeo = new THREE.SphereGeometry(400, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      top: { value: new THREE.Color(0x2a5a8a) },
      bottom: { value: new THREE.Color(0xe8c9a0) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);} `,
    fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 bottom;
      void main(){ float h = clamp((normalize(vP).y*0.5+0.5),0.0,1.0);
      vec3 c = mix(bottom, top, pow(h,0.7)); gl_FragColor = vec4(c,1.0);} `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // ---- Sand floor ----
  const sandTex = makeSandTexture();
  const floorGeo = new THREE.CircleGeometry(1, 96);
  // squash circle into ellipse
  floorGeo.scale(ARENA_RX, ARENA_RZ, 1);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: sandTex, color: 0xcdb488, roughness: 0.98, metalness: 0.0,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  floor.position.y = 0;
  group.add(floor);
  group.userData.floor = floor;

  // faint concentric drag-marks in the sand
  for (let i = 0; i < 5; i++) {
    const r = 6 + i * 5;
    const ringGeo = new THREE.RingGeometry(r, r + 0.15, 96);
    ringGeo.scale(ARENA_RX / 34, ARENA_RZ / 26, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: 0xb59a68, transparent: true, opacity: 0.18,
    }));
    ring.position.y = 0.02;
    group.add(ring);
  }

  // ---- Podium wall (the barrier between arena and crowd) ----
  const wallH = 5.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 0.95 });
  const wallGeo = ellipseWall(ARENA_RX + 0.4, ARENA_RZ + 0.4, wallH, 80, 1.4);
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.receiveShadow = true; wall.castShadow = true;
  group.add(wall);

  // decorative marble cap on the wall
  const capGeo = ellipseWall(ARENA_RX + 0.7, ARENA_RZ + 0.7, 0.5, 80, 0.0);
  const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xcfc4a8, roughness: 0.6 }));
  cap.position.y = wallH;
  group.add(cap);

  // ---- Tiered seating ----
  const tierMat = new THREE.MeshStandardMaterial({ color: 0xbdae8e, roughness: 0.9 });
  const tiers = 7;
  for (let t = 0; t < tiers; t++) {
    const rx = ARENA_RX + 2 + t * 3.4;
    const rz = ARENA_RZ + 2 + t * 3.4;
    const y = wallH + t * 1.7;
    const g = ellipseWall(rx, rz, 1.7, 72, 3.2);
    const m = new THREE.Mesh(g, tierMat);
    m.position.y = y;
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- Crowd (instanced) ----
  addCrowd(group, tiers, wallH);

  // ---- Imperial box (editor's balcony) with awning ----
  const box = buildImperialBox();
  box.position.set(0, wallH + 1.2, -(ARENA_RZ + 2.2));
  group.add(box);

  // ---- Two gates (Porta Sanavivaria / Libitinaria) ----
  addGate(group, 0, ARENA_RZ + 0.4, 0);              // life gate
  addGate(group, Math.PI, ARENA_RZ + 0.4, Math.PI);  // death gate

  // ---- Scattered atmosphere: skulls & bloodstains in the sand ----
  scatterProps(group);

  // ---- Lighting ----
  setupLights(scene);

  // warm dusty fog
  scene.fog = new THREE.FogExp2(0xd8b98a, 0.006);

  return group;
}

// -------- helpers --------

function ellipseWall(rx, rz, height, seg, depth) {
  // Build a thick elliptical wall ring as a single BufferGeometry.
  const positions = [];
  const normals = [];
  const uvs = [];
  const push = (x, y, z, nx, ny, nz, u, v) => {
    positions.push(x, y, z); normals.push(nx, ny, nz); uvs.push(u, v);
  };
  const inner = 0, outer = depth;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const p = (a, r) => [Math.cos(a) * (rx + r), Math.sin(a) * (rz + r)];
    const [x0i, z0i] = p(a0, inner), [x1i, z1i] = p(a1, inner);
    const [x0o, z0o] = p(a0, outer), [x1o, z1o] = p(a1, outer);
    // inner face
    quad(push, [x0i, 0, z0i], [x1i, 0, z1i], [x1i, height, z1i], [x0i, height, z0i], [-Math.cos(a0), 0, -Math.sin(a0)]);
    // top face
    quad(push, [x0i, height, z0i], [x1i, height, z1i], [x1o, height, z1o], [x0o, height, z0o], [0, 1, 0]);
    if (outer > 0) {
      // outer face
      quad(push, [x0o, height, z0o], [x1o, height, z1o], [x1o, 0, z1o], [x0o, 0, z0o], [Math.cos(a0), 0, Math.sin(a0)]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

function quad(push, a, b, c, d, n) {
  push(a[0], a[1], a[2], n[0], n[1], n[2], 0, 0);
  push(b[0], b[1], b[2], n[0], n[1], n[2], 1, 0);
  push(c[0], c[1], c[2], n[0], n[1], n[2], 1, 1);
  push(a[0], a[1], a[2], n[0], n[1], n[2], 0, 0);
  push(c[0], c[1], c[2], n[0], n[1], n[2], 1, 1);
  push(d[0], d[1], d[2], n[0], n[1], n[2], 0, 1);
}

function addCrowd(group, tiers, wallH) {
  const count = 2600;
  const geo = new THREE.CapsuleGeometry(0.28, 0.5, 3, 6);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1.0, vertexColors: false });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const dummy = new THREE.Object3D();
  const colorArr = [];
  const palette = [0x8a3020, 0xb0a070, 0x6a4a30, 0x9a2a2a, 0xd0c8b0, 0x4a5a6a, 0x7a6a4a, 0xc9a227];
  let n = 0;
  for (let t = 0; t < tiers && n < count; t++) {
    const rx = ARENA_RX + 2.4 + t * 3.4;
    const rz = ARENA_RZ + 2.4 + t * 3.4;
    const y = wallH + t * 1.7 + 1.1;
    const perTier = Math.floor(count / tiers);
    for (let i = 0; i < perTier && n < count; i++) {
      const a = (i / perTier) * Math.PI * 2 + (t % 2) * 0.05;
      const jitter = (Math.random() - 0.5) * 0.5;
      dummy.position.set(Math.cos(a) * (rx + jitter), y + Math.random() * 0.2, Math.sin(a) * (rz + jitter));
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.scale.setScalar(0.85 + Math.random() * 0.4);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      const c = new THREE.Color(palette[(Math.random() * palette.length) | 0]);
      c.multiplyScalar(0.6 + Math.random() * 0.5);
      colorArr.push(c.r, c.g, c.b);
      n++;
    }
  }
  mesh.count = n;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(colorArr), 3);
  group.add(mesh);

  // remember per-instance phase + resting Y so the "roar" bob is applied absolutely
  const phase = new Float32Array(n);
  const baseY = new Float32Array(n);
  const tmp = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    phase[i] = Math.random() * Math.PI * 2;
    mesh.getMatrixAt(i, tmp.matrix);
    tmp.matrix.decompose(tmp.position, tmp.quaternion, tmp.scale);
    baseY[i] = tmp.position.y;
  }
  group.userData.crowd = { mesh, phase, baseY };
}

const _crowdDummy = new THREE.Object3D();
export function animateCrowd(group, t, intensity = 1) {
  const crowd = group.userData.crowd;
  if (!crowd) return;
  const { mesh, phase, baseY } = crowd;
  const dummy = _crowdDummy;
  const step = 4; // update a subset per frame for perf
  const off = (Math.floor(t * 60) % step);
  for (let i = off; i < mesh.count; i += step) {
    mesh.getMatrixAt(i, dummy.matrix);
    dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
    dummy.position.y = baseY[i] + Math.sin(t * 6 + phase[i]) * 0.08 * intensity;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function buildImperialBox() {
  const g = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x8a1f1f, roughness: 0.7 });
  const platform = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, 5), floorMat);
  g.add(platform);
  // gold columns
  const colMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.6 });
  for (const x of [-6, -2, 2, 6]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 5, 12), colMat);
    c.position.set(x, 2.8, -2);
    g.add(c);
  }
  // purple awning
  const awn = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.3, 5.5),
    new THREE.MeshStandardMaterial({ color: 0x4a1f6a, roughness: 0.8 }));
  awn.position.set(0, 5.4, -1.2);
  g.add(awn);
  return g;
}

function addGate(group, angle, rz, rot) {
  const g = new THREE.Group();
  const x = Math.sin(angle) * 0; // gates on the short axis ends
  const z = Math.cos(angle) * rz;
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.9 });
  const archMat = new THREE.MeshStandardMaterial({ color: 0x574835, roughness: 0.85 });
  const opening = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 1.2), mat);
  opening.position.set(0, 2.5, 0);
  g.add(opening);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 1.3, 16, 1, false, 0, Math.PI), archMat);
  arch.rotation.z = Math.PI; arch.rotation.y = Math.PI / 2;
  arch.position.set(0, 5, 0);
  g.add(arch);
  g.position.set(0, 0, z);
  g.rotation.y = rot;
  group.add(g);
}

function scatterProps(group) {
  // dark bloodstains already soaked into the sand
  for (let i = 0; i < 16; i++) {
    const r = Math.random();
    const a = Math.random() * Math.PI * 2;
    const rad = 4 + Math.random() * 20;
    const px = Math.cos(a) * rad * (ARENA_RX / 30);
    const pz = Math.sin(a) * rad * (ARENA_RZ / 30);
    const s = 0.8 + Math.random() * 2.2;
    const stain = new THREE.Mesh(
      new THREE.CircleGeometry(s, 12),
      new THREE.MeshBasicMaterial({ color: 0x4a0a06, transparent: true, opacity: 0.4 + r * 0.3, depthWrite: false })
    );
    stain.rotation.x = -Math.PI / 2;
    stain.position.set(px, 0.03, pz);
    group.add(stain);
  }
  // a few skulls
  const skullMat = new THREE.MeshStandardMaterial({ color: 0xd8cfb0, roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 8 + Math.random() * 16;
    const skull = new THREE.Group();
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), skullMat);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.3), skullMat);
    jaw.position.y = -0.28;
    skull.add(cranium, jaw);
    skull.position.set(Math.cos(a) * rad, 0.3, Math.sin(a) * rad * 0.8);
    skull.rotation.set(Math.random(), Math.random() * 6, Math.random() * 0.5);
    group.add(skull);
  }
}

function setupLights(scene) {
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xc9a870, 0.65);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
  sun.position.set(40, 60, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 200;
  const d = 60;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xffd9a0, 0.5);
  fill.position.set(-30, 25, -20);
  scene.add(fill);
}

function makeSandTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cdb488';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    const shade = Math.random();
    ctx.fillStyle = shade > 0.5
      ? `rgba(160,138,96,${Math.random() * 0.4})`
      : `rgba(225,205,165,${Math.random() * 0.4})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}
