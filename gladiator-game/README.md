# ⚔️ BLOOD OF THE ARENA

A first-person gladiator combat game set in the Roman Colosseum, built with
[Three.js](https://threejs.org/). Pick a historically-grounded gladiator class
and armament, then fight wave after wave of opponents on the blood-soaked sand
while the mob roars.

![arena](docs/screenshot.png)

## Play

The game is fully self-contained — Three.js is vendored under `vendor/`, so no
internet connection is required. ES modules must be served over HTTP (not opened
as a `file://`), so start any static server from this folder:

```bash
cd gladiator-game
python3 -m http.server 8099
# then open http://localhost:8099 in a modern browser (Chrome/Edge/Firefox)
```

Click **ENTER THE COLOSSEUM**, then click the screen once to lock the mouse.

## Controls

| Action            | Key / Button              |
|-------------------|---------------------------|
| Move              | **W A S D**               |
| Look              | **Mouse**                 |
| Attack            | **Left Click**            |
| Block / raise shield | **Right Click** or **Space** |
| Dodge (costs stamina) | **Shift** + a move key |
| Execute a staggered foe | **F**                |
| Pause             | **Esc**                   |

Blocking drains stamina; dodging grants brief invulnerability. Land a hit on a
staggered or near-dead enemy with **F** for a brutal execution.

## Gladiator classes (historically grounded)

| Class          | Style                | Notes                                              |
|----------------|----------------------|----------------------------------------------------|
| **Murmillo**   | Heavy / shield       | Tall scutum, crested grille-helm, gladius          |
| **Thraex**     | Curved blade         | Curved *sica*, small square *parmula*, griffin helm |
| **Retiarius**  | Net & trident        | No helmet or shield; shoulder guard, fast & fragile |
| **Secutor**    | The pursuer          | Smooth helm (net-proof), heavy scutum, gladius     |
| **Hoplomachus**| Spear & buckler      | Long *hasta*, small round shield, backup gladius   |
| **Dimachaerus**| Twin blades          | Two swords, no shield — all offense                |

## Weapons

Gladius, Spatha, Sica, Hasta (spear), Trident (fuscina) and twin swords — each
with its own reach, damage, speed and stamina cost. A class can only wield the
armaments it was historically paired with.

## Warning

This game contains stylised but deliberate **gore** — arterial blood spray,
dismemberment and decapitation. It is not for the squeamish.

## Tech

- **Three.js** (r161, vendored) with PCF soft shadows, ACES filmic tone mapping.
- Procedurally-built arena, gladiator models, and blood/dismemberment system.
- **WebAudio**-synthesised sound (no audio assets): sword swings, metal clangs,
  flesh impacts, death cries and a living crowd bed.
- Zero build step, zero external runtime dependencies.
