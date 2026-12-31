// src/entities/boss/BossDeath.js
// Timeline of the boss's death: explosions on the head, then the body sinks. Pure numbers.

const DURATION = 3.6; // s, whole animation
const SINK_START = 1.8; // s, when the body starts going down
const SINK_DEPTH = 480; // px, enough to hide the whole skeleton
const BURST_EVERY = 0.22; // s between two explosions

export class BossDeath {
  constructor() {
    this.reset();
  }

  reset() {
    this.time = 0;
    this.nextBurst = 0;
    this.spotX = 0.5; // where the last explosion is on the head, 0 to 1
    this.spotY = 0.5;
  }

  get done() {
    return this.time >= DURATION;
  }

  /** @returns {number} 0 at the death, 1 at the end */
  get progress() {
    return Math.min(1, this.time / DURATION);
  }

  /** @returns {number} px the body has sunk, slow at first and then faster */
  get sink() {
    const k = Math.max(0, Math.min(1, (this.time - SINK_START) / (DURATION - SINK_START)));
    return SINK_DEPTH * k * k;
  }

  /** @returns {boolean} true in the step where a new explosion happens */
  update(dt) {
    this.time += dt;
    if (this.done || this.time < this.nextBurst) return false;
    this.nextBurst += BURST_EVERY;
    this.spotX = (this.spotX + 0.618) % 1; // golden ratio steps spread the explosions evenly
    this.spotY = (this.spotY + 0.377) % 1;
    return true;
  }
}