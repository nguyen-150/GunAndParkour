// src/entities/boss/LaserState.js
// Concrete State: skill 1. The eyes brighten, the player's position is sampled, the laser fires.

import { CONFIG } from '../../config.js';
import { BossState } from './BossState.js';

/** Tolerance for floating-point drift when counting down (see update). */
const TIME_EPSILON = 1e-9;

/** Slow start and end: the glow swells instead of ramping up in a straight line. */
function smooth(x) {
  return x * x * (3 - 2 * x);
}

/**
 * Laser state, in three phases over chargeTime seconds:
 *   1. the eyes brighten from their resting glow to full (the only warning the player gets);
 *   2. lockBefore seconds before the end, the player's position is copied into
 *      targetX / targetY (a player who keeps moving has left it by the time of the shot);
 *   3. at the end the eyes are at full glow, `brain.shot` is set for one step and the boss rests.
 *
 * The state does not know about beams or explosions: the game reads `brain.shot`
 * and creates them. The countdown, the target and the flags live on the BossBrain
 * (context), because state objects are shared.
 *
 * Complexity: enter and update are O(1); memory O(1).
 */
export class LaserState extends BossState {
  get name() {
    return 'Laser';
  }

  /** Start charging. Reads the config each time so live tuning works. */
  enter(brain) {
    brain.timer = CONFIG.boss.laser.chargeTime;
    brain.targetLocked = false;
    brain.jawOpen = false;
  }

  /**
   * Brighten the eyes, lock the target in time, fire at the end.
   * @param {{timer:number, eyeLevel:number, playerX:number, playerY:number, targetX:number,
   *   targetY:number, targetLocked:boolean, shot:boolean, idle: BossState,
   *   setState: function(BossState): void}} brain
   * @param {number} dt step length in seconds
   */
  update(brain, dt) {
    const cfg = CONFIG.boss.laser;
    brain.timer -= dt;

    // The glow rises from the resting level to full over the whole charge.
    const progress = Math.min(1, Math.max(0, 1 - brain.timer / cfg.chargeTime));
    brain.eyeLevel = CONFIG.boss.eyeIdle + (1 - CONFIG.boss.eyeIdle) * smooth(progress);

    // Sample the player's position once, lockBefore seconds before the shot.
    if (!brain.targetLocked && brain.timer <= cfg.lockBefore + TIME_EPSILON) {
      brain.targetX = brain.playerX;
      brain.targetY = brain.playerY;
      brain.targetLocked = true;
    }

    // Fire. The lock check above comes first, so even a very long step locks before it fires.
    if (brain.timer <= TIME_EPSILON) {
      brain.eyeLevel = 1;
      brain.shot = true;
      brain.setState(brain.idle);
    }
  }
}