/**
 * `watchForLateArrival`, shared by the `?quickCard=`, `?flashcardDeck=` and
 * `?flashcard=` links: opens an item that arrives after its "not found"
 * notice once, withdraws the notice, and stops on dismissal.
 */

import { describe, expect, it } from 'vite-plus/test';
import { watchForLateArrival, type LateArrivalWatch } from '../src/editor/link-late-arrival';

function feed(waiting = true) {
  const listeners = new Set<() => void>();
  const state = { waiting, cleared: 0 };
  const watch: LateArrivalWatch = {
    subscribe: (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    stillWaiting: () => state.waiting,
    clear: () => void state.cleared++,
  };
  return { state, listeners, watch, change: () => [...listeners].forEach((fn) => fn()) };
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('watchForLateArrival', () => {
  it('ignores changes that do not bring the item in, then opens it once', () => {
    let present = false;
    const opened: string[] = [];
    const f = feed();
    watchForLateArrival('x', () => present, (id) => void opened.push(id), f.watch);
    f.change();
    expect(opened).toEqual([]);
    expect(f.listeners.size).toBe(1);
    present = true;
    f.change();
    f.change();
    expect(opened).toEqual(['x']);
    expect(f.state.cleared).toBe(1);
    expect(f.listeners.size).toBe(0);
  });

  it('stops without opening or clearing once the notice is gone', () => {
    const opened: string[] = [];
    const f = feed();
    watchForLateArrival('x', () => true, (id) => void opened.push(id), f.watch);
    f.state.waiting = false;
    f.change();
    expect(opened).toEqual([]);
    expect(f.state.cleared).toBe(0);
    expect(f.listeners.size).toBe(0);
  });

  it('swallows an open that throws or rejects, and still stops watching', async () => {
    for (const open of [
      () => {
        throw new Error('gone');
      },
      async () => Promise.reject(new Error('gone')),
    ]) {
      const f = feed();
      watchForLateArrival('x', () => true, open, f.watch);
      expect(() => f.change()).not.toThrow();
      await flush();
      expect(f.state.cleared).toBe(1);
      expect(f.listeners.size).toBe(0);
    }
  });

  it('unsubscribes when the subscribe reports at once and finds the item', () => {
    let unsubscribed = false;
    const opened: string[] = [];
    watchForLateArrival('x', () => true, (id) => void opened.push(id), {
      subscribe: (fn) => {
        fn();
        return () => void (unsubscribed = true);
      },
      stillWaiting: () => true,
      clear: () => {},
    });
    expect(opened).toEqual(['x']);
    expect(unsubscribed).toBe(true);
  });
});
