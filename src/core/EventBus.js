// src/core/EventBus.js
// Observer pattern: publishers emit named events, subscribers react to them.

/**
 * Minimal event bus. The publisher does not know who is listening, so game
 * logic stays independent from audio, HUD and other reactions.
 *
 * Roles in the Observer pattern: EventBus = Subject; each listener = Observer.
 *
 * Complexity: on() is O(1) on average; emit() is O(listeners of that event)
 * and allocates nothing; memory O(total listeners).
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Array<function(): void>>} listeners by event name */
    this.listeners = new Map();
  }

  /**
   * Subscribe to an event.
   * @param {string} name event name, for example 'shot'
   * @param {function(): void} listener called on every emit of that event
   */
  on(name, listener) {
    const list = this.listeners.get(name);
    if (list === undefined) this.listeners.set(name, [listener]);
    else list.push(listener);
  }

  /**
   * Call every listener of an event, in the order they subscribed.
   * An event nobody listens to is ignored.
   * @param {string} name event name
   */
  emit(name) {
    const list = this.listeners.get(name);
    if (list === undefined) return;
    for (let i = 0; i < list.length; i++) list[i]();
  }
}