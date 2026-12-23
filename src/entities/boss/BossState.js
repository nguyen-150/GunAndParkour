// src/entities/boss/BossState.js
// Base class of the State pattern for the boss.
// Roles: BossBrain = Context, BossState = State,
//        IdleState / LaserState / ... = Concrete States (one per skill, plus the rest between them).

/**
 * Base boss state. Subclasses override the methods they care about.
 * The defaults do nothing, so a new state is safe until it opts in.
 *
 * States hold behaviour only. Data that belongs to the boss (the countdown,
 * the glow of the eyes, the target) lives on the BossBrain, because the
 * state objects are created once and shared.
 *
 * Complexity: every method is O(1); states are created once and reused,
 * so switching state never allocates memory.
 */
export class BossState {
  /** @returns {string} state name, shown on the HUD while testing */
  get name() {
    return 'Base';
  }

  /**
   * Called once when the boss switches into this state.
   * @param {object} brain the BossBrain (context) that owns this state
   */
  enter(brain) {}

  /**
   * Called every fixed step while this state is active.
   * @param {object} brain the BossBrain (context)
   * @param {number} dt step length in seconds
   */
  update(brain, dt) {}
}