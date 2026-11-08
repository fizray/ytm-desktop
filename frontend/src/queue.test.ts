import { describe, expect, it } from "vitest";
import { addQueue, moveQueue, removeQueue, replaceQueue, nextQueueIndex, shuffleUpcoming, selectRecommendations } from "./queue";
import { defaults } from "./types";
import type { Item } from "./types";
const song = (id: string): Item => ({
  id,
  title: id,
  artist: "Artist",
  duration: 200,
  kind: "song",
});
const a = song("a"),
  b = song("b"),
  c = song("c");
describe("queue continuity", () => {
  it("deduplicates against session history, queue and repeated radio results", () => {
    const found = selectRecommendations([a, b, b, c, { ...c, kind: "album" }], [a], new Set(["c"]));
    expect(found.map(item => item.id)).toEqual(["b"]);
    expect(found[0].recommended).toBe(true);
  });
  it("preserves manual priority and keeps recommendations after shuffled context", () => {
    const initial = { ...defaults, queue: [a, { ...b, queueSource: "manual" as const }, c, { ...a, recommended: true }], index: 0 };
    const mixed = shuffleUpcoming(initial, true, () => 0);
    expect(mixed.queue[1].queueSource).toBe("manual");
    expect(mixed.queue.at(-1)?.recommended).toBe(true);
    expect(shuffleUpcoming(mixed, false).queue[1].queueSource).toBe("manual");
  });
  it("repeats natural endings but manual Next escapes repeat-one", () => {
    const state = { ...defaults, queue: [a, b], index: 0, repeat: "one" as const };
    expect(nextQueueIndex(state, true)).toBe(0);
    expect(nextQueueIndex(state)).toBe(1);
    expect(nextQueueIndex({ ...state, index: 1 })).toBe(-1);
    expect(nextQueueIndex({ ...state, index: 1, repeat: "all" })).toBe(0);
    expect(nextQueueIndex(defaults, true)).toBe(-1);
  });
  it("shuffles future occurrences and restores them without replacing active audio", () => {
    const state = { ...defaults, queue: [a, b, a, c], index: 0, position: 41 };
    const mixed = shuffleUpcoming(state, true, () => 0);
    expect(mixed.queue[0]).toBe(a);
    expect(mixed.position).toBe(41);
    expect(mixed.queue.map(x => x.id)).toEqual(["a", "a", "c", "b"]);
    expect(shuffleUpcoming(mixed, false).queue.map(x => x.id)).toEqual(["a", "b", "a", "c"]);
  });
  it("keeps active occurrence when duplicate IDs are reordered", () => {
    const state = { ...defaults, queue: [a, b, a], index: 2, position: 41 };
    const moved = moveQueue(state, 2, 0);
    expect(moved.queue).toEqual([a, a, b]);
    expect(moved.index).toBe(0);
    expect(moved.position).toBe(41);
  });
  it("keeps current position when an earlier item is removed", () => {
    const result = removeQueue(
      { ...defaults, queue: [a, b, c], index: 1, position: 42 },
      0,
    );
    expect(result.index).toBe(0);
    expect(result.queue[0]).toBe(b);
    expect(result.position).toBe(42);
  });
  it("starts the next item at zero when current is removed", () => {
    const result = removeQueue(
      { ...defaults, queue: [a, b, c], index: 1, position: 42 },
      1,
    );
    expect(result.queue[result.index]).toBe(c);
    expect(result.position).toBe(0);
  });
  it("preserves pending manual additions when playing a new context", () => {
    const manual = addQueue({ ...defaults, queue: [a], index: 0 }, b, true);
    const replaced = replaceQueue(manual, [c, a], c);
    expect(replaced.queue.map(item => item.id)).toEqual(["c", "b", "a"]);
    expect(replaced.queue[1].queueSource).toBe("manual");
  });
  it("retains manual additions and their order after serialization and context change", () => {
    let state = addQueue({ ...defaults, queue: [a, c], index: 0 }, b, false);
    state = addQueue(state, a, false);
    state = JSON.parse(JSON.stringify(state));
    const replaced = replaceQueue(state, [c, b], c);
    expect(replaced.queue.map(item => item.id)).toEqual(["c", "b", "a", "b"]);
    expect(replaced.queue.slice(1, 3).every(item => item.queueSource === "manual")).toBe(true);
  });
  it("supports empty queue and ignores non-song additions", () => {
    expect(addQueue(defaults, a, true).index).toBe(0);
    expect(addQueue(defaults, { ...a, kind: "album" }, true)).toBe(defaults);
    expect(removeQueue({ ...defaults, queue: [a], index: 0 }, 0).index).toBe(
      -1,
    );
  });
});
