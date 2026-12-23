// src/config.js
// Single source of truth for every tunable constant in the game.
// Units: pixels (px) and seconds (s) unless stated otherwise.

/**
 * Central game configuration.
 * Not frozen on purpose: the live tuning panel (added later)
 * edits these values at runtime to find the right game feel.
 */
export const CONFIG = {
  // ---- Screen and map grid ----
  screen: {
    width: 960,
    height: 640,
  },
  tileSize: 32, // 960 / 32 = 30 columns, 640 / 32 = 20 rows

    // ---- Camera ----
  // Visible height is fixed at screen.height; the visible width follows the
  // window aspect ratio but stays inside this range.
  camera: {
    minViewWidth: 960, // narrowest view (3:2 window or taller)
    maxViewWidth: 1600, // widest view (stops ultrawide screens seeing too much)
  },

  // ---- Game loop (fixed timestep) ----
  loop: {
    fixedStep: 1 / 60, // physics always advances in 1/60 s steps
    maxFrameTime: 0.25, // clamp long frames to avoid the "spiral of death"
  },

  // ---- Physics: these numbers define the game feel ----
  physics: {
    gravity: 1400, // px/s^2, pulls the player down
    maxSpeedX: 700, // px/s, horizontal speed cap
    maxSpeedY: 900, // px/s, vertical speed cap
    // Cap must stay below tileSize / fixedStep (= 1920 px/s) so that one step
    // never skips over a whole tile (tunneling).
  },

  // ---- Player ----
  player: {
    width: 14, // hitbox, a little narrower than the 17 px wide sprite
    height: 36, // hitbox, a little shorter than the 40 px tall sprite (feet aligned)
    runAccelGround: 2200, // px/s^2 when holding A/D on the ground
    runAccelAir: 900, // px/s^2 when holding A/D in the air (less control)
    maxRunSpeed: 220, // px/s, speed reached by A/D alone
    frictionGround: 1800, // px/s^2, slows down when no key is held on the ground
    frictionAir: 120, // px/s^2, small air drag when no key is held
    respawnDelay: 1.0, // s the player stays dead before reappearing at the spawn point
  },
  
    // ---- Health: hearts and the brief protection after a hit ----
  health: {
    maxHearts: 3, // the player dies when the last heart is lost
    invulnerableTime: 1.0, // s of protection after losing a heart
  },

  // ---- Weapon: shotgun, infinite ammo, 1-round magazine ----
  weapon: {
    reloadTime: 0.5, // s, time to chamber the next round after each shot
    recoilImpulse: 650, // px/s, speed added to the player opposite to the barrel (once per shot)
    pellets: 8, // rays fired per shot
    spreadDegrees: 20, // total cone angle: pellets fly within +-10 degrees of the aim
    range: 256, // px (8 tiles), shotgun is a close-range weapon
    tracerLifetime: 0.08, // s, how long the visual streak stays on screen
  },
    // ---- Gun sprite: where it is held and where the barrel ends (px) ----
  gun: {
    mountHeight: 15, // height of the hand above the player's feet; the gun turns around this point
    pivotX: 9, // point of gun.png that sits on the hand: px from its left edge
    pivotY: 4, // px from its top edge; keep it on the center line of the barrel
    muzzleLength: 23, // distance from the pivot to the end of the barrel (gun.png width - pivotX)
  },

    // ---- Hazards: lethal tiles from the Hazards layer ----
  // visible: false means the tile still kills the player but is not drawn.
  // top-left corner, in px. Spikes are smaller than their tile so the player
  // dies on the spike tips, not for brushing past empty space around them.
  hazards: {
    3: { x: 4, y: 16, w: 24, h: 16 }, // spikes
    4: { x: 0, y: 0, w: 32, h: 32, visible: false }, // abyss (bottom of a pit): lethal but not drawn
  },

    // ---- Boss: the skeleton in the cave. It is hurt only by pellets that hit its head. ----
  boss: {
    maxHealth: 1800, // pellets that must hit the head (a shotgun blast has 8, and not all of them hit)
    hitFlash: 0.1, // s the head flashes white after a hit
    // Head hitbox in px, measured from the middle of the skeleton (x) and from the bottom edge of
    // its picture (y, negative = up). Estimated from the artwork; the Z debug view draws it so
    // you can tune it by eye.
    head: { x: -100, y: -470, w: 200, h: 250 },
    restTime: 2.0, // s the boss waits between two skills
    eyeIdle: 0.4, // eye glow while the boss waits (0 dark, 1 full): the laser warning is the glow rising to 1
    // Skill 1: laser from the eyes.
    laser: {
      chargeTime: 1.2, // s from the moment the eyes start to brighten until the shot
      lockBefore: 0.2, // s before the shot when the player's position is sampled: the player can still dodge
      beamTime: 0.08, // s the beam stays on screen
      blastRadius: 120, // px, radius of the push: beyond it nothing happens
      blastDamageRadius: 50, // px, inner radius that also costs a heart
      blastSpeed: 900, // px/s thrown at a player in the very center; falls off linearly to 0 at the edge
      blastDamage: 1, // hearts lost when caught in the explosion
    },    
  },

  // ---- Object pools ----
  pools: {
    tracerCount: 32, // visual streaks pre-allocated once, then reused (4 full shots)
  },
}