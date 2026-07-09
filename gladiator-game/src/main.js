import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { GLADIATORS, WEAPONS, ENEMY_POOL } from './data.js';
import { buildArena, animateCrowd, ARENA_RX, ARENA_RZ } from './arena.js';
import { buildGladiator, buildWeapon } from './fighter.js';
import { GoreSystem } from './gore.js';
import { Audio } from './audio.js';

// ==========================================================================
//  BLOOD OF THE ARENA — engine, combat, AI, waves and HUD.
// ==========================================================================

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

class Game {
  constructor() {
    this.canvas = null;
    this.selGladiator = 'murmillo';
    this.selWeapon = 'gladius';
    this.state = 'menu'; // menu | playing | paused | dead | victory
    this.keys = {};
    this.enemies = [];
    this.wave = 0;
    this.kills = 0;
    this.audio = new Audio();
    this._setupRenderer();
    this._buildMenu();
    this._bindGlobalInput();
    document.getElementById('loading').classList.add('hidden');
    this._loop = this._loop.bind(this);
    this.clock = new THREE.Clock();
    requestAnimationFrame(this._loop);
  }

  // -------------------------------------------------- renderer & scene
  _setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 600);

    buildArena(this.scene);
    this.gore = new GoreSystem(this.scene);

    // idle menu camera orbit target
    this.camera.position.set(0, 8, 30);
    this.camera.lookAt(0, 2, 0);

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  // -------------------------------------------------- menu
  _buildMenu() {
    const gl = document.getElementById('gladiator-list');
    const wl = document.getElementById('weapon-list');
    const gdesc = document.getElementById('gladiator-desc');
    const wdesc = document.getElementById('weapon-desc');

    const renderWeapons = () => {
      wl.innerHTML = '';
      const allowed = GLADIATORS[this.selGladiator].allowedWeapons;
      if (!allowed.includes(this.selWeapon)) this.selWeapon = allowed[0];
      for (const key of allowed) {
        const w = WEAPONS[key];
        const card = document.createElement('div');
        card.className = 'card' + (key === this.selWeapon ? ' active' : '');
        card.innerHTML = `<div class="icon">${w.icon}</div><div class="name">${w.name}</div>
          <div class="tag">DMG ${w.damage} · RCH ${w.reach.toFixed(1)}</div>`;
        card.onclick = () => {
          this.selWeapon = key;
          wdesc.textContent = w.desc;
          renderWeapons();
        };
        wl.appendChild(card);
      }
      wdesc.textContent = WEAPONS[this.selWeapon].desc;
    };

    for (const key of Object.keys(GLADIATORS)) {
      const g = GLADIATORS[key];
      const card = document.createElement('div');
      card.className = 'card' + (key === this.selGladiator ? ' active' : '');
      card.innerHTML = `<div class="icon">${g.icon}</div><div class="name">${g.name}</div>
        <div class="tag">${g.tag}</div>`;
      card.onclick = () => {
        this.selGladiator = key;
        gdesc.textContent = g.desc;
        [...gl.children].forEach((c, i) => c.classList.toggle('active', Object.keys(GLADIATORS)[i] === key));
        renderWeapons();
      };
      gl.appendChild(card);
    }
    gdesc.textContent = GLADIATORS[this.selGladiator].desc;
    renderWeapons();

    document.getElementById('start-btn').onclick = () => this._start();
  }

  // -------------------------------------------------- start match
  _start() {
    this.audio.init();
    this.audio.resume();
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');

    // player state
    const g = GLADIATORS[this.selGladiator];
    const w = WEAPONS[this.selWeapon];
    this.player = {
      pos: V(0, 1.7, ARENA_RZ - 6),
      vel: V(0, 0, 0),
      yaw: Math.PI,
      health: 100 + Math.round((g.maxHealth - 100) * 0.6),
      maxHealth: 100 + Math.round((g.maxHealth - 100) * 0.6),
      stamina: 100, maxStamina: 100,
      armor: g.armor,
      speed: 5.4 + (g.speed - 4) * 0.5,
      hasShield: g.hasShield,
      weapon: w,
      attacking: false, swingT: 0, swingHit: false, comboSide: 0,
      blocking: false, blockAmt: 0,
      dodgeT: 0, dodgeDir: V(0, 0, 0),
      hurtFlash: 0, invuln: 0,
    };

    this._buildViewmodel();

    // controls
    this.controls = new PointerLockControls(this.camera, this.canvas);
    this.camera.position.copy(this.player.pos);
    this.scene.add(this.controls.getObject?.() || this.camera);

    this.controls.addEventListener('unlock', () => {
      if (this.state === 'playing') this._pause();
    });

    this.canvas.requestPointerLock();
    this.controls.lock?.();

    this.wave = 0; this.kills = 0;
    this.enemies = [];
    document.getElementById('kills').textContent = '0';
    this.state = 'playing';
    this._nextWave();
    this._updateHUD();
  }

  _buildViewmodel() {
    if (this.viewmodel) this.camera.remove(this.viewmodel);
    const vm = new THREE.Group();
    // weapon in right hand — held low-right, blade angled up into the scene
    const weapon = buildWeapon(this.selWeapon);
    const kind = this.selWeapon;
    if (WEAPONS[kind].kind === 'polearm') {
      weapon.scale.setScalar(0.62);
      weapon.position.set(0.42, -0.62, -1.15);
      weapon.rotation.set(-0.62, -0.12, 0.06);
    } else if (WEAPONS[kind].dual) {
      weapon.scale.setScalar(0.7);
      weapon.position.set(0.16, -0.58, -0.98);
      weapon.rotation.set(-1.0, 0.0, 0.0);
    } else {
      weapon.scale.setScalar(0.72);
      weapon.position.set(0.40, -0.60, -1.02);
      weapon.rotation.set(-1.02, -0.24, 0.16);
    }
    vm.add(weapon);
    this.vmWeapon = weapon;
    this.vmWeaponRest = { pos: weapon.position.clone(), rot: weapon.rotation.clone() };

    // shield in left hand — smaller and pushed to the lower-left edge
    if (GLADIATORS[this.selGladiator].hasShield) {
      const sh = buildViewShield(GLADIATORS[this.selGladiator]);
      sh.scale.setScalar(0.62);
      sh.position.set(-0.62, -0.55, -1.05);
      sh.rotation.set(0.12, 0.62, 0.05);
      vm.add(sh);
      this.vmShield = sh;
      this.vmShieldRest = { pos: sh.position.clone(), rot: sh.rotation.clone() };
    } else {
      this.vmShield = null;
    }

    this.camera.add(vm);
    this.viewmodel = vm;
  }

  // -------------------------------------------------- waves
  _nextWave() {
    this.wave++;
    document.getElementById('wave-num').textContent = this.wave;
    this._centerMsg(this.wave === 1 ? 'FIGHT!' : `WAVE ${this.wave}`, 1600);
    this.audio.cheer();

    const count = Math.min(1 + Math.floor(this.wave / 2), 3);
    for (let i = 0; i < count; i++) {
      const typeKey = ENEMY_POOL[(Math.random() * ENEMY_POOL.length) | 0];
      const t = GLADIATORS[typeKey];
      const wk = t.allowedWeapons[(Math.random() * t.allowedWeapons.length) | 0];
      this._spawnEnemy(typeKey, wk, i, count);
    }
  }

  _spawnEnemy(typeKey, weaponKey, i, count) {
    const model = buildGladiator(typeKey, weaponKey);
    const ang = Math.PI * 1.5 + (i - (count - 1) / 2) * 0.5;
    const spawn = V(Math.cos(ang) * (ARENA_RX - 5), 0, Math.sin(ang) * (ARENA_RZ - 5));
    model.root.position.copy(spawn);
    this.scene.add(model.root);

    const t = GLADIATORS[typeKey];
    const w = WEAPONS[weaponKey];
    const scale = 1 + this.wave * 0.06; // enemies toughen over waves
    const enemy = {
      model, type: t, weapon: w, typeKey,
      pos: spawn.clone(),
      health: t.maxHealth * scale, maxHealth: t.maxHealth * scale,
      speed: t.speed, armor: t.armor,
      state: 'approach', // approach | strike | recover | block | stagger | dead
      timer: 0, attackCd: 1 + Math.random(),
      facing: ang + Math.PI,
      walkPhase: Math.random() * 6,
      swingT: 0, hasHit: false, deadT: 0,
      strikeReach: w.reach + 0.6,
    };
    this.enemies.push(enemy);
  }

  // -------------------------------------------------- input
  _bindGlobalInput() {
    addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Escape' && this.state === 'playing') this._pause();
      if ((e.code === 'Space') && this.state === 'playing') e.preventDefault();
      if (e.code === 'KeyF' && this.state === 'playing') this._tryExecute();
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return;
      if (e.button === 0) this._attack();
      if (e.button === 2) this._setBlock(true);
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this._setBlock(false);
    });
    addEventListener('contextmenu', (e) => e.preventDefault());

    document.getElementById('overlay-btn').onclick = () => {
      if (this.state === 'paused') this._resume();
      else this._backToMenu();
    };
  }

  _pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    document.exitPointerLock?.();
    this._showOverlay('PAUSED', '', 'RESUME');
  }
  _resume() {
    this._hideOverlay();
    this.state = 'playing';
    this.canvas.requestPointerLock();
  }
  _backToMenu() {
    location.reload();
  }

  // -------------------------------------------------- player combat
  _attack() {
    const p = this.player;
    if (p.attacking || p.dodgeT > 0) return;
    if (p.stamina < p.weapon.stamina) return;
    p.attacking = true; p.swingT = 0; p.swingHit = false;
    p.stamina -= p.weapon.stamina;
    p.comboSide ^= 1;
    this.audio.swing();
  }

  _setBlock(on) {
    if (!this.player) return;
    this.player.blocking = on && this.player.stamina > 5;
  }

  _tryExecute() {
    // finish a staggered enemy in reach for a brutal kill
    const p = this.player;
    const fwd = this._forward();
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const to = e.pos.clone().sub(p.pos); to.y = 0;
      const dist = to.length();
      if (dist < p.weapon.reach + 0.8 && (e.state === 'stagger' || e.health < e.maxHealth * 0.18)) {
        if (fwd.dot(to.normalize()) > 0.5) {
          this._killEnemy(e, fwd, true);
          return;
        }
      }
    }
    this._attack();
  }

  _forward() {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    d.y = 0; d.normalize();
    return d;
  }

  _resolvePlayerHit() {
    const p = this.player;
    const fwd = this._forward();
    let hitAny = false;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const to = e.pos.clone().sub(p.pos); to.y = 0;
      const dist = to.length();
      if (dist > p.weapon.reach + 0.7) continue;
      to.normalize();
      if (fwd.dot(to) < 0.45) continue; // must face them (~63° cone)

      // enemy blocking with shield facing us reduces damage a lot
      let dmg = p.weapon.damage * (1 - e.armor);
      const enemyFwd = V(Math.cos(e.facing), 0, Math.sin(e.facing));
      const facingUs = enemyFwd.dot(to.clone().negate());
      let blocked = false;
      if (e.state === 'block' && facingUs > 0.3) { dmg *= 0.15; blocked = true; }

      e.health -= dmg;
      hitAny = true;
      const hitPos = e.pos.clone(); hitPos.y = 1.2 + Math.random() * 0.3;
      if (blocked) {
        this.audio.clang();
        this.gore.spray(hitPos, fwd.clone().negate(), 6, 0.4); // sparks-ish
      } else {
        this.audio.flesh();
        this.gore.spray(hitPos, fwd.clone().negate().add(V(0, 0.6, 0)), 45, 1.1);
        this.gore.decal(e.pos.x + (Math.random() - 0.5), e.pos.z + (Math.random() - 0.5), 0.7);
        e.state = 'stagger'; e.timer = 0.35;
      }
      this._hitMarker();

      if (e.health <= 0) this._killEnemy(e, fwd, false);
    }
    return hitAny;
  }

  _killEnemy(e, fwd, execution) {
    if (e.state === 'dead') return;
    e.state = 'dead'; e.deadT = 0;
    this.kills++;
    document.getElementById('kills').textContent = this.kills;
    this.audio.death();
    this.audio.cheer();

    const p = e.model.parts;
    const gushPos = e.pos.clone(); gushPos.y = 1.6;

    if (execution || Math.random() < 0.55) {
      // decapitation or dismemberment
      const roll = Math.random();
      if (execution || roll < 0.4) {
        // behead
        this.gore.dismember(p.neck);
        this.gore.gush(V(e.pos.x, 1.55, e.pos.z), V(0, 1, 0));
      } else if (roll < 0.7) {
        this.gore.dismember(p.armR.shoulder);
        this.gore.gush(gushPos, fwd);
      } else {
        this.gore.dismember(p.legL.hip);
        this.gore.gush(V(e.pos.x, 0.9, e.pos.z), fwd);
      }
    } else {
      this.gore.gush(gushPos, fwd);
    }
    this.gore.decal(e.pos.x, e.pos.z, 2.2);
    this._centerMsgFlash();
  }

  // -------------------------------------------------- enemy AI + anim
  _updateEnemy(e, dt) {
    const p = this.player;
    const parts = e.model.parts;

    if (e.state === 'dead') {
      e.deadT += dt;
      // collapse: sink and topple
      const k = Math.min(e.deadT / 0.6, 1);
      e.model.root.rotation.z = lerp(0, Math.PI / 2 * (e.deadT > 0.1 ? 1 : 0), easeOut(k));
      e.model.root.position.y = lerp(0, -0.2, easeOut(k));
      // bleed out into the sand
      if (e.deadT < 2 && Math.random() < 0.3) {
        this.gore.spray(V(e.pos.x, 0.3, e.pos.z), V(0, 0.4, 0).add(V((Math.random()-.5),0,(Math.random()-.5))), 8, 0.4);
      }
      if (e.deadT > 6) {
        this.scene.remove(e.model.root);
        e._remove = true;
      }
      return;
    }

    const toPlayer = p.pos.clone().sub(e.pos); toPlayer.y = 0;
    const dist = toPlayer.length();
    toPlayer.normalize();
    const targetFacing = Math.atan2(toPlayer.z, toPlayer.x);
    e.facing = angLerp(e.facing, targetFacing, dt * 6);
    e.model.root.rotation.y = -e.facing + Math.PI / 2;

    e.timer -= dt;
    e.attackCd -= dt;

    let moving = false;
    if (e.state === 'stagger') {
      if (e.timer <= 0) e.state = 'approach';
      // recoil pose
      parts.torso.rotation.x = lerp(parts.torso.rotation.x, -0.3, dt * 10);
    } else if (e.state === 'approach') {
      parts.torso.rotation.x = lerp(parts.torso.rotation.x, 0, dt * 8);
      const keep = e.strikeReach - 0.4;
      if (dist > keep) {
        e.pos.addScaledVector(toPlayer, e.speed * dt);
        moving = true;
      }
      // occasionally raise guard when close
      if (dist < e.strikeReach + 1.5 && e.type.hasShield && Math.random() < dt * 0.6) {
        e.state = 'block'; e.timer = 0.6 + Math.random() * 0.6;
      }
      if (dist <= e.strikeReach && e.attackCd <= 0) {
        e.state = 'strike'; e.swingT = 0; e.hasHit = false;
        e.attackCd = 1.4 + Math.random() * 1.2;
      }
    } else if (e.state === 'block') {
      parts.armL.shoulder.rotation.x = lerp(parts.armL.shoulder.rotation.x, -1.4, dt * 10);
      if (dist > e.strikeReach + 0.6) e.pos.addScaledVector(toPlayer, e.speed * 0.4 * dt), moving = true;
      if (e.timer <= 0) e.state = 'approach';
      if (dist <= e.strikeReach && e.attackCd <= 0 && Math.random() < dt * 2) {
        e.state = 'strike'; e.swingT = 0; e.hasHit = false;
        e.attackCd = 1.4 + Math.random() * 1.2;
      }
    } else if (e.state === 'strike') {
      e.swingT += dt * 2.4 * e.weapon.speed;
      const sw = e.swingT;
      // wind-up then chop
      const swing = sw < 0.4 ? -sw * 1.5 : lerp(-0.6, 1.6, (sw - 0.4) / 0.6);
      parts.armR.shoulder.rotation.x = -1.2 + swing;
      // land the hit at mid-swing
      if (!e.hasHit && sw > 0.55) {
        e.hasHit = true;
        if (dist <= e.strikeReach + 0.3) this._enemyHitsPlayer(e);
        this.audio.swing();
      }
      if (sw >= 1.2) {
        e.state = 'recover'; e.timer = 0.35;
        parts.armR.shoulder.rotation.x = -0.6;
      }
    } else if (e.state === 'recover') {
      parts.armR.shoulder.rotation.x = lerp(parts.armR.shoulder.rotation.x, -0.6, dt * 8);
      if (e.timer <= 0) e.state = 'approach';
    }

    // relax shield arm when not blocking
    if (e.state !== 'block') {
      parts.armL.shoulder.rotation.x = lerp(parts.armL.shoulder.rotation.x, -0.5, dt * 6);
    }

    // walk cycle
    if (moving) {
      e.walkPhase += dt * 9;
      const s = Math.sin(e.walkPhase), c = Math.cos(e.walkPhase);
      parts.legL.hip.rotation.x = s * 0.6;
      parts.legR.hip.rotation.x = -s * 0.6;
      parts.legL.knee.rotation.x = Math.max(0, c) * 0.5;
      parts.legR.knee.rotation.x = Math.max(0, -c) * 0.5;
      e.model.root.position.y = Math.abs(Math.sin(e.walkPhase)) * 0.06;
    } else {
      parts.legL.hip.rotation.x = lerp(parts.legL.hip.rotation.x, 0, dt * 8);
      parts.legR.hip.rotation.x = lerp(parts.legR.hip.rotation.x, 0, dt * 8);
      e.model.root.position.y = lerp(e.model.root.position.y, 0, dt * 8);
    }

    // keep inside arena and away from other enemies
    this._confine(e.pos, 2.5);
    e.model.root.position.x = e.pos.x;
    e.model.root.position.z = e.pos.z;
  }

  _enemyHitsPlayer(e) {
    const p = this.player;
    if (p.invuln > 0 || p.dodgeT > 0) return;
    let dmg = e.weapon.damage * (0.7 + this.wave * 0.05);
    // blocking?
    const fwd = this._forward();
    const toE = e.pos.clone().sub(p.pos); toE.y = 0; toE.normalize();
    if (p.blocking && fwd.dot(toE) > 0.3) {
      dmg *= 0.12;
      p.stamina -= 14;
      this.audio.clang();
      if (p.stamina < 0) { p.stamina = 0; p.blocking = false; }
    } else {
      dmg *= (1 - p.armor);
      this.audio.hurt();
    }
    p.health -= dmg;
    p.hurtFlash = 1; p.invuln = 0.4;
    this._damageFlash();
    if (p.health <= 0) { p.health = 0; this._playerDies(); }
  }

  _confine(pos, margin) {
    const rx = ARENA_RX - margin, rz = ARENA_RZ - margin;
    const nx = pos.x / rx, nz = pos.z / rz;
    const d = nx * nx + nz * nz;
    if (d > 1) {
      const s = 1 / Math.sqrt(d);
      pos.x = pos.x * s; pos.z = pos.z * s;
    }
  }

  // -------------------------------------------------- player update
  _updatePlayer(dt) {
    const p = this.player;
    // stamina/regen
    if (!p.blocking) p.stamina = Math.min(p.maxStamina, p.stamina + 22 * dt);
    else p.stamina = Math.max(0, p.stamina - 6 * dt);
    if (p.stamina <= 0) p.blocking = false;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3);

    // movement
    const fwd = this._forward();
    const right = V(fwd.z, 0, -fwd.x);
    let move = V(0, 0, 0);
    if (this.keys['KeyW']) move.add(fwd);
    if (this.keys['KeyS']) move.sub(fwd);
    if (this.keys['KeyD']) move.add(right);
    if (this.keys['KeyA']) move.sub(right);
    if (move.lengthSq() > 0) move.normalize();

    // dodge
    if (this.keys['ShiftLeft'] && p.dodgeT <= 0 && p.stamina > 25 && move.lengthSq() > 0) {
      p.dodgeT = 0.28; p.dodgeDir = move.clone(); p.stamina -= 25; p.invuln = 0.3;
    }
    let speed = p.speed * (p.blocking ? 0.5 : 1);
    if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      p.pos.addScaledVector(p.dodgeDir, 16 * dt);
    } else {
      p.pos.addScaledVector(move, speed * dt);
    }
    this._confine(p.pos, 1.6);
    // push out of enemies
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = p.pos.clone().sub(e.pos); d.y = 0;
      const dl = d.length();
      if (dl < 1.3 && dl > 0.001) p.pos.add(d.normalize().multiplyScalar((1.3 - dl)));
    }

    this.camera.position.set(p.pos.x, 1.7 + Math.sin(performance.now() * 0.006) * (move.lengthSq() > 0 ? 0.05 : 0.015), p.pos.z);

    // attack swing animation + hit window
    if (p.attacking) {
      p.swingT += dt * 3.4 * p.weapon.speed;
      if (!p.swingHit && p.swingT > 0.42) { p.swingHit = true; this._resolvePlayerHit(); }
      if (p.swingT >= 1) { p.attacking = false; p.swingT = 0; }
    }
    this._animateViewmodel(dt, move);
  }

  _animateViewmodel(dt, move) {
    const p = this.player;
    const wpn = this.vmWeapon;
    if (!wpn) return;
    const rest = this.vmWeaponRest;
    let t = 0;
    if (p.attacking) {
      // arc: raise then slash down/across
      const s = p.swingT;
      const raise = s < 0.42 ? s / 0.42 : 1 - (s - 0.42) / 0.58;
      const dual = p.weapon.dual;
      const side = p.comboSide ? 1 : -1;
      wpn.position.x = rest.pos.x - raise * 0.25 * side;
      wpn.position.y = rest.pos.y + Math.sin(s * Math.PI) * 0.28;
      wpn.position.z = rest.pos.z + (s > 0.42 ? (s - 0.42) * 0.5 : -raise * 0.2);
      wpn.rotation.x = rest.rot.x - Math.sin(s * Math.PI) * (dual ? 1.9 : 1.5);
      wpn.rotation.z = rest.rot.z + side * raise * 0.6;
    } else {
      // idle sway + walk bob
      const b = performance.now() * 0.003;
      const sway = move.lengthSq() > 0 ? 0.04 : 0.015;
      wpn.position.x = lerp(wpn.position.x, rest.pos.x + Math.sin(b) * sway, dt * 8);
      wpn.position.y = lerp(wpn.position.y, rest.pos.y + Math.cos(b * 2) * sway * 0.6, dt * 8);
      wpn.position.z = lerp(wpn.position.z, rest.pos.z, dt * 8);
      wpn.rotation.x = lerp(wpn.rotation.x, rest.rot.x, dt * 8);
      wpn.rotation.z = lerp(wpn.rotation.z, rest.rot.z, dt * 8);
    }
    if (this.vmShield) {
      const sh = this.vmShield, r = this.vmShieldRest;
      const raise = p.blocking ? 1 : 0;
      sh.position.x = lerp(sh.position.x, r.pos.x + raise * 0.45, dt * 12);
      sh.position.y = lerp(sh.position.y, r.pos.y + raise * 0.28, dt * 12);
      sh.position.z = lerp(sh.position.z, r.pos.z + raise * 0.18, dt * 12);
      sh.rotation.y = lerp(sh.rotation.y, r.rot.y - raise * 0.4, dt * 12);
    }
  }

  _playerDies() {
    this.state = 'dead';
    document.exitPointerLock?.();
    this._showOverlay('YOU ARE SLAIN', `You fell in wave ${this.wave} after ${this.kills} kills. The crowd turns its thumbs down.`, 'RETURN TO THE LUDUS');
    this.audio.cheer();
  }

  _victory() {
    this.state = 'victory';
    document.exitPointerLock?.();
    this._showOverlay('YOU LIVE!', `${this.kills} gladiators lie dead in the sand. The mob chants your name.`, 'FIGHT AGAIN');
  }

  // -------------------------------------------------- HUD helpers
  _updateHUD() {
    const p = this.player;
    if (!p) return;
    document.getElementById('health-bar').style.width = (p.health / p.maxHealth * 100) + '%';
    document.getElementById('stamina-bar').style.width = (p.stamina / p.maxStamina * 100) + '%';

    const living = this.enemies.filter(e => e.state !== 'dead');
    const wrap = document.getElementById('enemy-bar-wrap');
    if (living.length) {
      // show the nearest living enemy's bar
      let near = living[0], best = Infinity;
      for (const e of living) {
        const d = e.pos.distanceToSquared(p.pos);
        if (d < best) { best = d; near = e; }
      }
      wrap.classList.remove('hidden');
      document.getElementById('enemy-name').textContent = near.type.name.toUpperCase();
      document.getElementById('enemy-bar').style.width = (near.health / near.maxHealth * 100) + '%';
    } else {
      wrap.classList.add('hidden');
    }
  }

  _damageFlash() {
    const el = document.getElementById('damage-flash');
    el.style.opacity = '1';
    setTimeout(() => { el.style.opacity = '0'; }, 90);
  }
  _hitMarker() {
    const el = document.getElementById('hit-marker');
    el.style.transition = 'none'; el.style.opacity = '1'; el.style.transform = 'translate(-50%,-50%) scale(1)';
    requestAnimationFrame(() => {
      el.style.transition = 'opacity 0.35s, transform 0.35s';
      el.style.opacity = '0'; el.style.transform = 'translate(-50%,-50%) scale(1.6)';
    });
  }
  _centerMsg(text, dur) {
    const el = document.getElementById('center-msg');
    el.textContent = text; el.style.opacity = '1';
    clearTimeout(this._msgTO);
    this._msgTO = setTimeout(() => { el.style.opacity = '0'; }, dur);
  }
  _centerMsgFlash() {
    const words = ['BRUTAL!', 'FATALITY!', 'GLORY!', 'FOR ROME!', 'CARNAGE!', 'SLAUGHTER!'];
    this._centerMsg(words[(Math.random() * words.length) | 0], 900);
  }
  _showOverlay(title, text, btn) {
    document.getElementById('overlay-title').textContent = title;
    document.getElementById('overlay-text').textContent = text;
    document.getElementById('overlay-btn').textContent = btn;
    document.getElementById('overlay').classList.remove('hidden');
  }
  _hideOverlay() { document.getElementById('overlay').classList.add('hidden'); }

  // -------------------------------------------------- main loop
  _loop() {
    requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    if (this.state === 'menu') {
      // slow orbit of the empty arena
      const a = t * 0.12;
      this.camera.position.set(Math.cos(a) * 30, 9 + Math.sin(t * 0.3) * 1.5, Math.sin(a) * 24);
      this.camera.lookAt(0, 2, 0);
    }

    if (this.state === 'playing') {
      this._updatePlayer(dt);
      for (const e of this.enemies) this._updateEnemy(e, dt);
      this.enemies = this.enemies.filter(e => !e._remove);
      this.gore.update(dt);
      this._updateHUD();

      // wave cleared once no living enemies remain
      const living = this.enemies.reduce((n, e) => n + (e.state !== 'dead' ? 1 : 0), 0);
      if (living === 0 && !this._waveClearing) {
        this._waveClearing = true;
        this._centerMsg('THE CROWD ROARS!', 1400);
        setTimeout(() => {
          this._waveClearing = false;
          if (this.state !== 'playing') return;
          if (this.wave >= 8) this._victory();
          else this._nextWave();
        }, 1800);
      }
    } else if (this.state === 'dead' || this.state === 'paused' || this.state === 'victory') {
      this.gore.update(dt);
    }

    // crowd always alive
    animateCrowd(this.scene.children.find(c => c.userData?.crowd) || this.scene, t,
      this.state === 'playing' ? 1.2 : 0.6);

    this.renderer.render(this.scene, this.camera);
  }
}

function buildViewShield(type) {
  // reuse the NPC shield builder shape at viewmodel scale
  const g = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ color: 0x8a2f1a, roughness: 0.5, metalness: 0.4 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.35, metalness: 0.7 });
  const boss = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.3, metalness: 0.8 });
  if (type.shieldType === 'scutum') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.4, 0.12), face));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), boss); b.position.z = 0.09; g.add(b);
    const tt = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.14), rim); tt.position.y = 0.68;
    const tb = tt.clone(); tb.position.y = -0.68; g.add(tt, tb);
  } else if (type.shieldType === 'parmula') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.1), face));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), boss); b.position.z = 0.08; g.add(b);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.1, 24),
      new THREE.MeshStandardMaterial({ color: 0xb5842f, roughness: 0.4, metalness: 0.7 }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), boss); b.position.z = 0.08; g.add(b);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// small easing / angle helpers
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function angLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
}

// boot
window.addEventListener('DOMContentLoaded', () => { window.__game = new Game(); });
