import * as THREE from 'three';

// ==========================================================================
//  Gore system: arterial blood spray (GPU points), physical blood-gob
//  droplets that pool into decals on the sand, and limb dismemberment with
//  ragdoll physics. Unapologetically visceral.
// ==========================================================================

const GRAVITY = -22;

export class GoreSystem {
  constructor(scene) {
    this.scene = scene;
    this.decals = [];
    this.chunks = [];      // flying severed limbs / gibs
    this.maxDecals = 120;

    // --- persistent GPU particle pool for spray ---
    this.MAX = 1400;
    this.geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.MAX * 3);
    this.velocities = new Float32Array(this.MAX * 3);
    this.life = new Float32Array(this.MAX);
    this.size = new Float32Array(this.MAX);
    this.cursor = 0;
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { color: { value: new THREE.Color(0x9a0808) } },
      vertexShader: `
        attribute float psize;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = psize * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 color;
        void main(){
          vec2 d = gl_PointCoord - 0.5;
          if(dot(d,d) > 0.25) discard;
          gl_FragColor = vec4(color, 0.95);
        }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < this.MAX; i++) this.life[i] = 0;
  }

  // Emit a spray of blood from a world point, biased along `dir`.
  spray(pos, dir = new THREE.Vector3(0, 1, 0), amount = 40, force = 1) {
    const d = dir.clone().normalize();
    for (let i = 0; i < amount; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.MAX;
      this.positions[idx * 3] = pos.x;
      this.positions[idx * 3 + 1] = pos.y;
      this.positions[idx * 3 + 2] = pos.z;
      const spread = 0.6;
      const vx = d.x * (2 + Math.random() * 5) * force + (Math.random() - 0.5) * spread * 6;
      const vy = d.y * (2 + Math.random() * 4) * force + Math.random() * 5 + 1;
      const vz = d.z * (2 + Math.random() * 5) * force + (Math.random() - 0.5) * spread * 6;
      this.velocities[idx * 3] = vx;
      this.velocities[idx * 3 + 1] = vy;
      this.velocities[idx * 3 + 2] = vz;
      this.life[idx] = 0.7 + Math.random() * 0.8;
      this.size[idx] = 2 + Math.random() * 5;
    }
  }

  // A big kill gush.
  gush(pos, dir) {
    this.spray(pos, dir, 220, 1.6);
    this.spray(pos, new THREE.Vector3(0, 1, 0), 120, 1.1);
  }

  // Detach a mesh subtree from a fighter and let it fall as a gib.
  dismember(limbGroup) {
    if (!limbGroup) return;
    const world = new THREE.Vector3();
    limbGroup.getWorldPosition(world);
    const quat = new THREE.Quaternion();
    limbGroup.getWorldQuaternion(quat);
    limbGroup.parent.remove(limbGroup);
    this.scene.add(limbGroup);
    limbGroup.position.copy(world);
    limbGroup.quaternion.copy(quat);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 4,
      3 + Math.random() * 3,
      (Math.random() - 0.5) * 4
    );
    const spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8);
    this.chunks.push({ mesh: limbGroup, vel, spin, life: 12, rest: false });
    this.spray(world, new THREE.Vector3(0, 1, 0), 90, 1.3);
  }

  // Splat a blood decal on the sand at (x,z).
  decal(x, z, scale = 1) {
    const geo = new THREE.CircleGeometry(0.5 * scale + Math.random() * 0.4, 12);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x5a0805).lerp(new THREE.Color(0x2a0402), Math.random()),
      transparent: true, opacity: 0.85, depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * 6;
    m.position.set(x, 0.04 + Math.random() * 0.01, z);
    this.scene.add(m);
    this.decals.push(m);
    // splatter droplets around it
    for (let i = 0; i < 4; i++) {
      const dg = new THREE.Mesh(new THREE.CircleGeometry(0.08 + Math.random() * 0.12, 8), mat.clone());
      dg.rotation.x = -Math.PI / 2;
      const a = Math.random() * 6, r = 0.6 + Math.random() * 1.2;
      dg.position.set(x + Math.cos(a) * r, 0.04, z + Math.sin(a) * r);
      this.scene.add(dg);
      this.decals.push(dg);
    }
    while (this.decals.length > this.maxDecals) {
      const old = this.decals.shift();
      this.scene.remove(old);
      old.geometry.dispose(); old.material.dispose();
    }
  }

  update(dt) {
    // particles
    let anyMoved = false;
    for (let i = 0; i < this.MAX; i++) {
      if (this.life[i] <= 0) continue;
      anyMoved = true;
      this.life[i] -= dt;
      const b = i * 3;
      this.velocities[b + 1] += GRAVITY * dt;
      this.positions[b] += this.velocities[b] * dt;
      this.positions[b + 1] += this.velocities[b + 1] * dt;
      this.positions[b + 2] += this.velocities[b + 2] * dt;
      if (this.positions[b + 1] <= 0.05) {
        // hit the sand — leave a small stain sometimes
        if (Math.random() < 0.12) this.decal(this.positions[b], this.positions[b + 2], 0.5);
        this.life[i] = 0;
        this.positions[b + 1] = -9999;
      }
    }
    if (anyMoved) this.geo.attributes.position.needsUpdate = true;

    // gibs / severed limbs
    for (let k = this.chunks.length - 1; k >= 0; k--) {
      const c = this.chunks[k];
      c.life -= dt;
      if (!c.rest) {
        c.vel.y += GRAVITY * dt;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.rotation.x += c.spin.x * dt;
        c.mesh.rotation.y += c.spin.y * dt;
        c.mesh.rotation.z += c.spin.z * dt;
        if (c.mesh.position.y <= 0.15) {
          c.mesh.position.y = 0.15;
          c.rest = true;
          this.decal(c.mesh.position.x, c.mesh.position.z, 1.2);
          // trailing blood while it rolled
          this.spray(c.mesh.position, new THREE.Vector3(0, 1, 0), 20, 0.5);
        }
      }
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.chunks.splice(k, 1);
      }
    }
  }
}
