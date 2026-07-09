// ==========================================================================
//  Historically-grounded gladiator archetypes and armaments.
//  Sources: the standard Roman gladiator classes (1st–3rd c. AD).
//  Each type carries combat stats used by the engine plus visual config.
// ==========================================================================

export const GLADIATORS = {
  murmillo: {
    name: 'Murmillo',
    icon: '🐟',
    tag: 'Heavy / Shield',
    desc: 'The "fish-man." A heavy fighter behind the great rectangular scutum, ' +
          'wearing a brimmed, crested helm with a grille. Slow but nearly ' +
          'impregnable. Traditionally armed with the gladius.',
    // stats (0..1-ish scale, tuned in engine)
    maxHealth: 130,
    speed: 3.0,
    armor: 0.35,          // fraction of damage reduced
    hasShield: true,
    shieldType: 'scutum', // tall rectangular
    helmet: 'crested',
    plumeColor: 0x8a0f0f,
    tunicColor: 0x7a1f14,
    metalColor: 0x9aa0a8,
    defaultWeapon: 'gladius',
    allowedWeapons: ['gladius', 'spatha', 'sica'],
  },
  thraex: {
    name: 'Thraex',
    icon: '🦅',
    tag: 'Curved Blade',
    desc: 'The Thracian. Fights with the wicked curved sica, made to reach ' +
          'around a shield and open the back. Carries a small square ' +
          'parmula and a griffin-crested helm.',
    maxHealth: 100,
    speed: 4.2,
    armor: 0.18,
    hasShield: true,
    shieldType: 'parmula', // small square
    helmet: 'griffin',
    plumeColor: 0xc9a227,
    tunicColor: 0x5a3a8a,
    metalColor: 0xa8a29a,
    defaultWeapon: 'sica',
    allowedWeapons: ['sica', 'gladius'],
  },
  retiarius: {
    name: 'Retiarius',
    icon: '🔱',
    tag: 'Net & Trident',
    desc: 'The net-fighter. No helmet, no shield — only a shoulder guard ' +
          '(galerus), a weighted net, and the three-pointed trident. ' +
          'Fast and deadly at range, fragile up close.',
    maxHealth: 85,
    speed: 5.0,
    armor: 0.05,
    hasShield: false,
    shieldType: null,
    helmet: 'none',
    plumeColor: 0x2a7a3a,
    tunicColor: 0x2f6b4a,
    metalColor: 0xb08a3a,
    defaultWeapon: 'trident',
    allowedWeapons: ['trident'],
  },
  secutor: {
    name: 'Secutor',
    icon: '🛡️',
    tag: 'The Pursuer',
    desc: 'The "chaser," forged to hunt the retiarius. A smooth, round helm ' +
          'with tiny eye-holes so the net finds no purchase. Heavy scutum ' +
          'and gladius. Relentless.',
    maxHealth: 120,
    speed: 3.6,
    armor: 0.30,
    hasShield: true,
    shieldType: 'scutum',
    helmet: 'smooth',
    plumeColor: 0x333333,
    tunicColor: 0x8a2f1a,
    metalColor: 0x8f959c,
    defaultWeapon: 'gladius',
    allowedWeapons: ['gladius', 'spatha'],
  },
  hoplomachus: {
    name: 'Hoplomachus',
    icon: '🗡️',
    tag: 'Spear & Buckler',
    desc: 'Armed in the Greek style with a long thrusting spear (hasta), a ' +
          'small round bronze shield, and a gladius as backup. Keeps foes ' +
          'at the point of the spear.',
    maxHealth: 105,
    speed: 3.9,
    armor: 0.22,
    hasShield: true,
    shieldType: 'buckler', // small round
    helmet: 'crested',
    plumeColor: 0x1f5a8a,
    tunicColor: 0x2a4a6a,
    metalColor: 0xb5842f,
    defaultWeapon: 'spear',
    allowedWeapons: ['spear', 'gladius'],
  },
  dimachaerus: {
    name: 'Dimachaerus',
    icon: '⚔️',
    tag: 'Twin Blades',
    desc: 'The "two-knife man." No shield at all — a blade in each hand and ' +
          'nothing but speed and aggression between him and death. High risk, ' +
          'brutal reward.',
    maxHealth: 90,
    speed: 5.4,
    armor: 0.12,
    hasShield: false,
    shieldType: null,
    helmet: 'crested',
    plumeColor: 0x111111,
    tunicColor: 0x1a1a1a,
    metalColor: 0xc0c4c8,
    defaultWeapon: 'dualblades',
    allowedWeapons: ['dualblades'],
  },
};

export const WEAPONS = {
  gladius: {
    name: 'Gladius',
    icon: '🗡️',
    desc: 'The short Roman stabbing sword. Fast recovery, reliable, deadly in ' +
          'close quarters. The blade that conquered the world.',
    reach: 1.9,
    damage: 26,
    speed: 1.0,      // swing-speed multiplier
    stamina: 12,
    kind: 'sword',
    bladeLength: 0.62,
    curved: false,
    dual: false,
  },
  spatha: {
    name: 'Spatha',
    icon: '⚔️',
    desc: 'A longer cavalry sword. Greater reach and heavier bite than the ' +
          'gladius, but slower to recover.',
    reach: 2.4,
    damage: 34,
    speed: 0.78,
    stamina: 18,
    kind: 'sword',
    bladeLength: 0.92,
    curved: false,
    dual: false,
  },
  sica: {
    name: 'Sica',
    icon: '🔪',
    desc: 'The curved Thracian blade, angled to hook around a shield and ' +
          'rip into flesh behind it. Vicious slashing cuts.',
    reach: 2.0,
    damage: 30,
    speed: 0.95,
    stamina: 14,
    kind: 'sword',
    bladeLength: 0.66,
    curved: true,
    dual: false,
  },
  spear: {
    name: 'Hasta (Spear)',
    icon: '🔱',
    desc: 'A long thrusting spear. Superb reach lets you strike before the ' +
          'enemy can close, but leaves you exposed when they do.',
    reach: 3.4,
    damage: 32,
    speed: 0.85,
    stamina: 16,
    kind: 'polearm',
    bladeLength: 2.2,
    curved: false,
    dual: false,
  },
  trident: {
    name: 'Trident (Fuscina)',
    icon: '🔱',
    desc: 'The three-pronged fisher\'s spear of the retiarius. Long reach and ' +
          'a chance to catch and hold a foe.',
    reach: 3.2,
    damage: 30,
    speed: 0.88,
    stamina: 15,
    kind: 'polearm',
    bladeLength: 2.0,
    curved: false,
    dual: false,
  },
  dualblades: {
    name: 'Twin Swords',
    icon: '⚔️',
    desc: 'A blade in each fist. Rapid alternating strikes overwhelm a guard, ' +
          'but you carry no shield to hide behind.',
    reach: 1.9,
    damage: 19,       // per hit, but strikes come in fast pairs
    speed: 1.5,
    stamina: 9,
    kind: 'sword',
    bladeLength: 0.6,
    curved: false,
    dual: true,
  },
};

// Names the arena announcer draws from for enemy waves.
export const ENEMY_POOL = ['murmillo', 'thraex', 'secutor', 'hoplomachus', 'retiarius', 'dimachaerus'];
