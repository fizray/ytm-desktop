import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PlaybackClockStore } from "./playbackClock";

describe("PlaybackClockStore isolation & precision", () => {
  it("notifies only subscribed leaf listeners during rapid playback updates", () => {
    const clock = new PlaybackClockStore();
    const scrubberListener = vi.fn();
    const lyricListener = vi.fn();
    const unsubscribedRoot = vi.fn();

    const unsubScrubber = clock.subscribe(scrubberListener);
    const unsubLyric = clock.subscribe(lyricListener);

    for (let i = 1; i <= 50; i++) {
      clock.setPosition(i * 0.25);
    }

    expect(clock.getPosition()).toBe(12.5);
    expect(scrubberListener).toHaveBeenCalledTimes(50);
    expect(lyricListener).toHaveBeenCalledTimes(50);
    expect(unsubscribedRoot).not.toHaveBeenCalled();

    unsubLyric();
    clock.setPosition(13.0);
    expect(scrubberListener).toHaveBeenCalledTimes(51);
    expect(lyricListener).toHaveBeenCalledTimes(50);

    unsubScrubber();
  });

  it("ignores sub-10ms noise and clamps invalid values to 0", () => {
    const clock = new PlaybackClockStore();
    const listener = vi.fn();
    clock.subscribe(listener);

    clock.setPosition(10.0);
    expect(listener).toHaveBeenCalledTimes(1);

    clock.setPosition(10.004);
    expect(listener).toHaveBeenCalledTimes(1);

    clock.setPosition(-5);
    expect(clock.getPosition()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);

    clock.setDuration(245);
    expect(clock.getDuration()).toBe(245);
    expect(clock.getSnapshot()).toEqual({ position: 0, duration: 245 });
  });

  it("isolates App.tsx from position state re-renders", () => {
    const appSource = fs.readFileSync(
      path.resolve(__dirname, "../App.tsx"),
      "utf-8",
    );
    expect(appSource).not.toMatch(/\[\s*position\s*,\s*setPosition\s*\]\s*=\s*useState/);
    expect(appSource).toContain("playbackClock.setPosition");
  });
});
