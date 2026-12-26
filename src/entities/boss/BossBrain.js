// src/entities/boss/BossBrain.js
// Context of the State pattern: owns the boss's attack data and its states.

import { IdleState } from './IdleState.js';
import { LaserState } from './LaserState.js';
import { LavaFloodState } from './LavaFloodState.js';
import { createFloodPose, sampleFlood } from './FloodTimeline.js';

/**
 * The part of the boss that decides what it does. It repeats: rest, then use a skill, then rest...
 *
 * Roles in the State pattern: BossBrain = Context; IdleState, LaserState (and later
 * the lava and summon skills) = Concrete States. The states decide WHAT happens in
 * each phase; the brain stores the data they share and switches between them.
 *
 * The flags are what the rest of the game reads, so the states never need to know
 * about the player, the bullets or the canvas:
 *   eyeLevel   0 dark ... 1 full glow (the only warning of the laser)
 *   jawOpen    the mouth is open
 *   shot       true for exactly one step when the laser fires
 *
 * Complexity: update(), setState() and chooseSkill() are O(1); memory O(1), nothing
 * is allocated after the constructor.
 */
export class BossBrain {
  /**
   * @param {function(): number} [random] returns a number in [0, 1); inject a fixed one in tests
   */
  constructor(random = Math.random) {
    this.random = random;

    // Data shared with the states (they hold behaviour only).
    this.timer = 0; // seconds left in the current state
    this.eyeLevel = 1;
    this.jawOpen = false;
    this.playerX = 0; // center of the player, written by the game every step
    this.playerY = 0;
    this.targetX = 0; // where the laser will hit (the player's position when it was locked)
    this.targetY = 0;
    this.targetLocked = false;
    this.shot = false;
    this.skillTime = 0; // seconds since the current skill began (used by the skills that follow a timeline)
    this.flood = createFloodPose(); // what the lava flood skill shows right now: hands, lava, pupils...

    // The states are created once and reused, so switching never allocates.
    this.idle = new IdleState();
    this.laser = new LaserState();
    this.lavaFlood = new LavaFloodState();

    /** Skills the boss can pick from. Add a state here when a new skill exists. */
    this.skills = [this.laser, this.lavaFlood];
    this.lastSkill = -1; // index of the skill used last, -1 before the first one

    this.state = this.idle;
    this.state.enter(this);
  }

  /** @returns {string} name of the current state, shown on the HUD while testing */
  get stateName() {
    return this.state.name;
  }

  /**
   * Switch to another state and let it initialise itself.
   * @param {import('./BossState.js').BossState} next
   */
  setState(next) {
    this.state = next;
    next.enter(this);
  }

  /**
   * Pick the next skill at random, never the one used last (unless it is the only one).
   * Draw among the other n-1 skills, then step over the index of the last one, so no
   * array is built and every other skill is equally likely.
   * @returns {import('./BossState.js').BossState}
   */
  chooseSkill() {
    const n = this.skills.length;
    let pick = 0;
    if (n > 1) {
      if (this.lastSkill < 0) {
        pick = Math.floor(this.random() * n); // nothing was used yet: every skill is possible
      } else {
        pick = Math.floor(this.random() * (n - 1)); // draw among the others, then step over the last one
        if (pick >= this.lastSkill) pick++;
      }
    }
    this.lastSkill = pick;
    return this.skills[pick];
  }
  
  /**
   * Advance the boss by one fixed step. The shot flag lasts one step only.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    this.shot = false;
    this.state.update(this, dt);
  }

  /** Back to resting with nothing pending: for a respawn or a new fight. The glow of the eyes is left as it is. */
  reset() {
    this.shot = false;
    this.targetLocked = false;
    this.skillTime = 0;
    sampleFlood(0, this.flood); // hands away, lava at its resting level, pupils back
    this.setState(this.idle);
  }
}