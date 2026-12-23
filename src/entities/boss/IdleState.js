// src/entities/boss/IdleState.js
// Concrete State: the boss rests between two skills, then picks the next one.

import { CONFIG } from '../../config.js';
import { BossState } from './BossState.js';

/** Tolerance for floating-point drift when counting down (see update). */
const TIME_EPSILON = 1e-9;

/** How fast the eyes settle to their resting glow, per second. */
const EYE_EASE = 8;

/**
 * Idle state. Waits restTime seconds, with the eyes fading to a faint glow and
 * the jaw closed, then asks the brain for the next skill and switches to it.
 *
 * The brain decides WHICH skill comes next (so it can avoid repeating one and
 * skip skills that do not exist yet); this state only decides WHEN.
 * The countdown lives on the BossBrain (context), because state objects are shared.
 *
 * Complexity: enter and update are O(1); memory O(1).
 */
export class IdleState extends BossState {
  get name() {
    return 'Idle';
  }

  /** Start the rest. Reads the config each time so live tuning works. */
  enter(brain) {
    brain.timer = CONFIG.boss.restTime;
    brain.jawOpen = false;
  }

  /**
   * Count down while the eyes fade out; when the rest is over, start the next skill.
   * @param {{timer:number, eyeLevel:number, chooseSkill: function(): BossState,
   *   setState: function(BossState): void}} brain
   * @param {number} dt step length in seconds
   */
  update(brain, dt) {
    brain.eyeLevel += (CONFIG.boss.eyeIdle - brain.eyeLevel) * Math.min(1, dt * EYE_EASE);

    brain.timer -= dt;
    if (brain.timer > TIME_EPSILON) return;

    brain.setState(brain.chooseSkill());
  }
}