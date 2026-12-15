// src/render/SmokeSystem.js
// Owns the pool of smoke particles: spawn, age, recycle and draw them.

import { ObjectPool } from '../ds/ObjectPool.js';
import { Particle } from '../entities/Particle.js';

/** Dark greys, picked at random per particle. A fixed table, so nothing is allocated per burst. */
const SMOKE_COLORS = ['#141018', '#221a24', '#322a34', '#463e48'];

/** Smoke lives between these two durations, in seconds. */
const MIN_LIFE = 0.5;
const MAX_LIFE = 1.1;

/**
 * Manager for smoke puffs, built on ObjectPool (Object Pool pattern).
 *
 * Smoke is visual only, so if the pool is exhausted a particle is simply
 * skipped. Gameplay never depends on this system.
 *
 * Complexity: burst() is O(count); update() and render() are O(capacity),
 * which is tiny (64 by default). All memory is allocated once in the constructor.
 */
export class SmokeSystem {
  /**
   * @param {number} [capacity] how many particles can exist at the same time
   * @param {function(): number} [random] returns a number in [0, 1); inject a fixed one in tests
   */
  constructor(capacity = 64, random = Math.random) {
    this.pool = new ObjectPool(capacity, () => new Particle());
    this.random = random;
  }

  /**
   * Release a puff of smoke that rises from a point, in world px.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} [count] how many particles to try to create
   * @returns {number} how many were created (less than count if the pool ran out)
   */
  burst(x, y, count = 16) {
    const random = this.random;
    let made = 0;
    for (let i = 0; i < count; i++) {
      const p = this.pool.acquire();
      if (p === null) break; // pool exhausted: skip the rest
      const vx = (random() - 0.5) * 120; // drifts sideways a little
      const vy = -(60 + random() * 120); // and mostly up
      const size = 6 + Math.floor(random() * 3) * 2; // 6, 8 or 10 px
      const life = MIN_LIFE + random() * (MAX_LIFE - MIN_LIFE);
      const color = SMOKE_COLORS[Math.floor(random() * SMOKE_COLORS.length)];
      p.start(x + (random() - 0.5) * 16, y + (random() - 0.5) * 8, vx, vy, size, life, color);
      made++;
    }
    return made;
  }

  /**
   * Age every live particle and return expired ones to the pool.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.active && !p.update(dt)) this.pool.release(p);
    }
  }

  /**
   * Draw every live particle (call this inside the camera transform).
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].active) items[i].render(ctx);
    }
  }
}