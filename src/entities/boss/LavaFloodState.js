// src/entities/boss/LavaFloodState.js
// Concrete State: skill 2. Both hands go down on the floor, lava pours and floods the room.

import { BossState } from './BossState.js';
import { FLOOD, sampleFlood } from './FloodTimeline.js';

/** Tolerance for floating-point drift when comparing times (864 steps of 1/60 may not sum to 14.4 exactly). */
const TIME_EPSILON = 1e-9;

/**
 * Lava flood state. All the animation is decided by FloodTimeline.sampleFlood(),
 * a pure function of the time since the skill started; this state only counts that
 * time, copies the result into the brain (`brain.flood`, `brain.jawOpen`) for the game
 * to read, and ends the skill when the timeline is over.
 *
 * The clock and the result live on the BossBrain (context), because state objects are shared.
 *
 * Complexity: enter and update are O(1); memory O(1).
 */
export class LavaFloodState extends BossState {
  get name() {
    return 'LavaFlood';
  }

  /** Start the clock and put the pose at its first frame. */
  enter(brain) {
    brain.skillTime = 0;
    brain.targetLocked = false; // no laser target is pending
    sampleFlood(0, brain.flood);
    brain.jawOpen = brain.flood.jawOpen;
  }

  /**
   * Advance the clock, publish the pose, and go back to resting when the timeline ends.
   * @param {{skillTime:number, flood:object, jawOpen:boolean, idle: BossState,
   *   setState: function(BossState): void}} brain
   * @param {number} dt step length in seconds
   */
  update(brain, dt) {
    brain.skillTime += dt;
    sampleFlood(Math.min(brain.skillTime, FLOOD.duration), brain.flood);
    brain.jawOpen = brain.flood.jawOpen;

    if (brain.skillTime >= FLOOD.duration - TIME_EPSILON) {
      brain.setState(brain.idle); // everything is back to neutral at the end of the timeline
    }
  }
}