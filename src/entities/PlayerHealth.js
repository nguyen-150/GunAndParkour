// src/entities/PlayerHealth.js
// Hearts and the short invulnerability after a hit. Pure numbers, no drawing.

import { CONFIG } from '../config.js';

/** Tolerance for floating-point drift when counting the timer down. */
const TIME_EPSILON = 1e-9;

/**
 * Health of the player: a few hearts, and a timer during which new hits are ignored.
 * Kept apart from Player so the body only moves and the rules about damage live here.
 *
 * Complexity: every method is O(1); memory O(1), nothing is allocated.
 */
export class PlayerHealth {
  constructor() {
    this.hearts = CONFIG.health.maxHearts;
    this.invulnerableTimer = 0; // seconds of protection left
  }

  /** @returns {boolean} true when the last heart is gone */
  get dead() {
    return this.hearts <= 0;
  }

  /** @returns {boolean} true while new hits are ignored */
  get invulnerable() {
    return this.invulnerableTimer > TIME_EPSILON;
  }

  /**
   * Advance the protection timer by one fixed step.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    }
  }

  /**
   * Lose one heart and start the protection time.
   * Ignored when already dead or still protected, so touching hazards
   * in consecutive steps costs only one heart.
   * @returns {boolean} true if a heart was actually lost
   */
  hurt() {
    if (this.dead || this.invulnerable) return false;
    this.hearts--;
    this.invulnerableTimer = CONFIG.health.invulnerableTime;
    return true;
  }

  /** Lose every heart at once (spikes and pits are not survivable). */
  kill() {
    this.hearts = 0;
    this.invulnerableTimer = 0;
  }

  /** Full hearts and no protection, for example after a respawn. */
  reset() {
    this.hearts = CONFIG.health.maxHearts;
    this.invulnerableTimer = 0;
  }
}