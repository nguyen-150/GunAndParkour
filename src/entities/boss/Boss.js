// src/entities/boss/Boss.js
// The skeleton boss: its health and where its head is. Pure numbers, no drawing.

import { CONFIG } from '../../config.js';

/**
 * Boss data. Kept apart from the drawing (BossBackdrop) and from the attacks,
 * so each of them can change without touching the others.
 *
 * The boss is hurt only through its head: the game casts the pellet rays
 * against the rectangle (headLeft, headTop, headWidth, headHeight) and calls
 * hurt() for every pellet that reaches it.
 *
 * Complexity: every method is O(1); memory O(1), nothing is allocated.
 */
export class Boss {
  constructor() {
    this.health = CONFIG.boss.maxHealth;
    this.flash = 0; // seconds of white flash left after a hit (visual only)

    // World position of the head hitbox. setPosition() fills it in.
    this.headLeft = 0;
    this.headTop = 0;
    this.headWidth = CONFIG.boss.head.w;
    this.headHeight = CONFIG.boss.head.h;
  }

  /** @returns {boolean} true when no health is left */
  get dead() {
    return this.health <= 0;
  }

  /** @returns {number} health as a fraction from 0 (dead) to 1 (full), for the health bar */
  get healthFraction() {
    return Math.max(0, this.health / CONFIG.boss.maxHealth);
  }

  /**
   * Place the head hitbox from where the skeleton picture stands.
   * Reads the config each time, so live tuning of the hitbox works.
   * @param {number} centerX world x of the middle of the skeleton
   * @param {number} bottomY world y of the bottom edge of its picture
   */
  setPosition(centerX, bottomY) {
    const head = CONFIG.boss.head;
    this.headLeft = centerX + head.x;
    this.headTop = bottomY + head.y;
    this.headWidth = head.w;
    this.headHeight = head.h;
  }

  /**
   * Take damage from a pellet and start the flash. Ignored once dead.
   * @param {number} [amount] health to remove
   * @returns {boolean} true if the damage was applied
   */
  hurt(amount = 1) {
    if (this.dead) return false;
    this.health = Math.max(0, this.health - amount);
    this.flash = CONFIG.boss.hitFlash;
    return true;
  }

  /**
   * Advance the flash timer by one fixed step.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);
  }

  /** Full health, for a new fight. */
  reset() {
    this.health = CONFIG.boss.maxHealth;
    this.flash = 0;
  }
}