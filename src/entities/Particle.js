// src/entities/Particle.js
// A short-lived square of smoke. Pooled and reused, like Tracer.

/**
 * Visual-only particle: it drifts, slows down, shrinks a little and fades out.
 * It has no physics against the map and deals no damage.
 *
 * Pool contract: has an `active` flag (managed by ObjectPool). The Particle
 * does not know about the pool; its owner releases it when update() returns false.
 *
 * Complexity: start, update and render are O(1); memory O(1). Fading uses
 * globalAlpha (a number), so drawing allocates nothing.
 */
export class Particle {
  constructor() {
    this.active = false; // required by ObjectPool
    this.x = 0; // center, world px
    this.y = 0;
    this.vx = 0; // px/s
    this.vy = 0;
    this.size = 0; // side of the square at the start, px
    this.age = 0; // seconds since start()
    this.lifetime = 0; // seconds the particle lasts
    this.color = '#000000';
  }

  /**
   * (Re)initialise this particle. Called after ObjectPool.acquire().
   * @param {number} x start x
   * @param {number} y start y
   * @param {number} vx start velocity x, px/s
   * @param {number} vy start velocity y, px/s (negative = up)
   * @param {number} size square side in px
   * @param {number} lifetime seconds until it disappears
   * @param {string} color fill color
   */
  start(x, y, vx, vy, size, lifetime, color) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.size = size;
    this.age = 0;
    this.lifetime = lifetime;
    this.color = color;
  }

  /**
   * Age the particle by one fixed step.
   * @param {number} dt step length in seconds
   * @returns {boolean} true while still visible, false once expired
   */
  update(dt) {
    this.age += dt;
    const drag = Math.max(0, 1 - 2 * dt); // smoke slows down as it rises
    this.vx *= drag;
    this.vy *= drag;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    return this.age < this.lifetime;
  }

  /**
   * Draw a fading square. Whole pixels keep it crisp like the rest of the art.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    const t = this.age / this.lifetime;
    const s = Math.max(2, Math.round(this.size * (1 - 0.4 * t))); // shrinks to 60%
    ctx.globalAlpha = Math.max(0, 0.8 * (1 - t));
    ctx.fillStyle = this.color;
    ctx.fillRect(Math.round(this.x - s / 2), Math.round(this.y - s / 2), s, s);
    ctx.globalAlpha = 1; // leave the context clean for whatever is drawn next
  }
}