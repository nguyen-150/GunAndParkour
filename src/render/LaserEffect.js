// src/render/LaserEffect.js
// The look of the boss laser: two beams from the eyes, a flash, a shock ring and sparks.

import { CONFIG } from '../config.js';
import { ObjectPool } from '../ds/ObjectPool.js';
import { Particle } from '../entities/Particle.js';

const SPARK_COUNT = 24; // sparks thrown by one explosion
const SPARK_POOL = 48; // room for two explosions, so a late one never finds the pool empty
const SPARK_COLORS = ['#fff2b0', '#ffc060', '#ff8a30', '#ff5a20'];

const FLASH_TIME = 0.18; // s the white flash lasts
const RING_TIME = 0.4; // s the shock ring takes to reach the blast radius

const BEAM_GLOW = '#ff3a2a'; // wide red halo around each beam
const BEAM_CORE = '#fff0d0'; // thin bright core
const BEAM_GLOW_WIDTH = 16; // px
const BEAM_CORE_WIDTH = 5; // px
const RING_COLOR = '#ffd9a0';

/** Colors of the flash from its center (0) to the edge (1). */
const FLASH_STOPS = [
  [0, 'rgba(255, 245, 210, 1)'],
  [0.35, 'rgba(255, 150, 70, 0.55)'],
  [1, 'rgba(255, 90, 30, 0)'],
];

/**
 * Visual effect of one laser shot. fire() starts it; update() ages it by one
 * fixed step; render() draws it in world space; addLights() lights the cave.
 *
 * Only one explosion can exist at a time (the boss rests at least a few seconds
 * between skills), so the effect is a single object, not a pool of effects. The
 * sparks are Particles from an ObjectPool, like the smoke.
 *
 * Complexity: fire() is O(sparks); update() and render() are O(pool size), a
 * small constant (48). All memory is allocated once in the constructor.
 */
export class LaserEffect {
  /**
   * @param {CanvasRenderingContext2D} ctx used to create the flash gradient once
   * @param {function(): number} [random] returns a number in [0, 1); inject a fixed one in tests
   */
  constructor(ctx, random = Math.random) {
    this.random = random;
    this.pool = new ObjectPool(SPARK_POOL, () => new Particle());

    // Unit-size flash: radius 1 around the origin; render() scales it to the real size.
    this.flash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [offset, color] of FLASH_STOPS) this.flash.addColorStop(offset, color);

    this.beamTimer = 0; // seconds of beam left
    this.flashAge = FLASH_TIME; // seconds since the flash began; at FLASH_TIME it is over
    this.ringAge = RING_TIME; // same for the ring

    // Where the beams go and the center of the explosion, in world px.
    this.eye1x = 0;
    this.eye1y = 0;
    this.eye2x = 0;
    this.eye2y = 0;
    this.ex = 0;
    this.ey = 0;
  }

  /** @returns {boolean} true while any part of the effect is still visible */
  get active() {
    return this.beamTimer > 0 || this.flashAge < FLASH_TIME || this.ringAge < RING_TIME || this.pool.activeCount > 0;
  }

  /** @returns {number} strength of the light of the explosion, 1 at the moment of the blast to 0 */
  get lightLevel() {
    return this.flashAge < FLASH_TIME ? 1 - this.flashAge / FLASH_TIME : 0;
  }

  /**
   * Start the effect: both beams reach the explosion point at once.
   * @param {number} x1 x of the first eye
   * @param {number} y1 y of the first eye
   * @param {number} x2 x of the second eye
   * @param {number} y2 y of the second eye
   * @param {number} ex x of the explosion
   * @param {number} ey y of the explosion
   */
  fire(x1, y1, x2, y2, ex, ey) {
    this.eye1x = x1;
    this.eye1y = y1;
    this.eye2x = x2;
    this.eye2y = y2;
    this.ex = ex;
    this.ey = ey;
    this.beamTimer = CONFIG.boss.laser.beamTime;
    this.flashAge = 0;
    this.ringAge = 0;

    const random = this.random;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = this.pool.acquire();
      if (p === null) break; // pool exhausted: the sparks are only decoration
      const angle = random() * Math.PI * 2;
      const speed = 150 + random() * 300;
      const life = 0.25 + random() * 0.25;
      const color = SPARK_COLORS[Math.floor(random() * SPARK_COLORS.length)];
      p.start(ex, ey, Math.cos(angle) * speed, Math.sin(angle) * speed, 4, life, color);
    }
  }

  /**
   * Age the effect by one fixed step and return expired sparks to the pool.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    if (this.beamTimer > 0) this.beamTimer = Math.max(0, this.beamTimer - dt);
    if (this.flashAge < FLASH_TIME) this.flashAge += dt;
    if (this.ringAge < RING_TIME) this.ringAge += dt;

    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.active && !p.update(dt)) this.pool.release(p);
    }
  }

  /** Stroke both beams as one path (two lines from the eyes to the explosion). */
  strokeBeams(ctx) {
    ctx.beginPath();
    ctx.moveTo(this.eye1x, this.eye1y);
    ctx.lineTo(this.ex, this.ey);
    ctx.moveTo(this.eye2x, this.eye2y);
    ctx.lineTo(this.ex, this.ey);
    ctx.stroke();
  }

  /**
   * Draw the effect in world space (call it inside the camera transform, after the terrain).
   * Everything is drawn with 'lighter', so it adds light instead of painting over the scene.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    if (!this.active) return;
    const radius = CONFIG.boss.laser.blastRadius;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // The two beams: a wide red halo and a thin bright core, fading over beamTime.
    if (this.beamTimer > 0) {
      const a = this.beamTimer / CONFIG.boss.laser.beamTime;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.6 * a;
      ctx.strokeStyle = BEAM_GLOW;
      ctx.lineWidth = BEAM_GLOW_WIDTH;
      this.strokeBeams(ctx);
      ctx.globalAlpha = a;
      ctx.strokeStyle = BEAM_CORE;
      ctx.lineWidth = BEAM_CORE_WIDTH;
      this.strokeBeams(ctx);
    }

    // The flash: the unit gradient, scaled up and fading.
    if (this.flashAge < FLASH_TIME) {
      const p = this.flashAge / FLASH_TIME;
      const r = radius * (0.6 + 0.4 * p);
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.translate(this.ex, this.ey);
      ctx.scale(r, r);
      ctx.fillStyle = this.flash;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }

    // The shock ring: grows to the blast radius, thinning and fading as it goes.
    if (this.ringAge < RING_TIME) {
      const p = this.ringAge / RING_TIME;
      const eased = 1 - (1 - p) * (1 - p) * (1 - p); // fast at first, slowing down
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = RING_COLOR;
      ctx.lineWidth = 2 + 10 * (1 - p);
      ctx.beginPath();
      ctx.arc(this.ex, this.ey, radius * eased, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sparks.
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].active) items[i].render(ctx);
    }
    ctx.restore();
  }

  /**
   * Add the glow of the explosion to a Lighting instance (the cave brightens for a moment).
   * @param {{addLight: function(string, number, number, number, number): void}} lighting
   * @param {{x:number, y:number}} camera top-left of the view, to convert to screen px
   */
  addLights(lighting, camera) {
    const level = this.lightLevel;
    if (level <= 0) return;
    lighting.addLight('lava', this.ex - camera.x, this.ey - camera.y, CONFIG.boss.laser.blastRadius * 3, level);
  }
}