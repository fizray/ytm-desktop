import type { Item, PlayerState } from "./types";

export function selectRecommendations(items: Item[], queue: Item[], seen: Set<string>): Item[] {
  const excluded = new Set([...seen, ...queue.map(item => item.id)]);
  const result: Item[] = [];
  for (const item of items) {
    if (item.kind !== "song" || !item.id || excluded.has(item.id)) continue;
    excluded.add(item.id);
    result.push({ ...item, recommended: true });
  }
  return result;
}

// The scheduler and manual controls share the same order. Repeat-one only
// applies to natural endings; manual Next advances normally.
export function nextQueueIndex(state: PlayerState, natural = false): number {
  if (!state.queue.length || state.index < 0) return -1;
  if (natural && state.repeat === "one") return state.index;
  if (state.index + 1 < state.queue.length) return state.index + 1;
  return state.repeat === "all" ? 0 : -1;
}

export function shuffleUpcoming(state: PlayerState, enabled: boolean, random = Math.random): PlayerState {
  // Preserve active object identity: replacing it would restart the audio effect.
  const queue = state.queue.slice(0, state.index + 1);
  const upcoming = state.queue.slice(state.index + 1).map((item, index) => ({
    ...item, shuffleOrder: item.shuffleOrder ?? state.index + 1 + index,
  }));
  const manual = upcoming.filter(item => item.queueSource === "manual");
  const context = upcoming.filter(item => item.queueSource !== "manual" && !item.recommended);
  const radio = upcoming.filter(item => item.queueSource !== "manual" && item.recommended);
  if (enabled) {
    for (let i = context.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [context[i], context[j]] = [context[j], context[i]];
    }
  } else context.sort((a, b) => a.shuffleOrder - b.shuffleOrder);
  return { ...state, shuffle: enabled, queue: [...queue, ...manual, ...context, ...radio] };
}

export function replaceQueue(
  state: PlayerState,
  items: Item[],
  chosen: Item,
): PlayerState {
  const queue = items.filter((item) => item.kind === "song");
  let index = queue.indexOf(chosen);
  if (index < 0) index = queue.findIndex((item) => item.id === chosen.id);
  if (index < 0) { queue.push(chosen); index = queue.length - 1; }
  const manual = state.queue.slice(state.index + 1).filter(item => item.queueSource === "manual");
  const context = queue.map(({ shuffleOrder: _order, queueSource: _source, ...item }) => item);
  context.splice(index + 1, 0, ...manual);
  const result = { ...state, queue: context, index, position: 0 };
  return state.shuffle ? shuffleUpcoming(result, true) : result;
}
export function addQueue(
  state: PlayerState,
  item: Item,
  next: boolean,
): PlayerState {
  if (item.kind !== "song") return state;
  if (!state.queue.length)
    return { ...state, queue: [item], index: 0, position: 0 };
  const queue = [...state.queue];
  let insertAt = state.index + 1;
  if (!next) while (insertAt < queue.length && queue[insertAt].queueSource === "manual") insertAt++;
  queue.splice(insertAt, 0, { ...item, queueSource: "manual", shuffleOrder: undefined });
  return { ...state, queue };
}
export function removeQueue(state: PlayerState, index: number): PlayerState {
  if (index < 0 || index >= state.queue.length) return state;
  const queue = state.queue.filter((_, i) => i !== index);
  const activeRemoved = index === state.index;
  const nextIndex = !queue.length
    ? -1
    : index < state.index
      ? state.index - 1
      : Math.min(state.index, queue.length - 1);
  return {
    ...state,
    queue,
    index: nextIndex,
    position: activeRemoved ? 0 : state.position,
  };
}
export function moveQueue(
  state: PlayerState,
  from: number,
  to: number,
): PlayerState {
  if (
    from < 0 ||
    to < 0 ||
    from >= state.queue.length ||
    to >= state.queue.length ||
    from === to
  )
    return state;
  const queue = [...state.queue];
  const [item] = queue.splice(from, 1);
  queue.splice(to, 0, item);
  let index = state.index;
  if (index === from) index = to;
  else if (from < index && to >= index) index--;
  else if (from > index && to <= index) index++;
  return { ...state, queue, index };
}
export function time(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const seconds = Math.floor(value);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
