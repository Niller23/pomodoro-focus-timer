import { describe, expect, it } from "vitest";
import {
  ao5GoalProgress,
  backupSnapshot,
  backupStatus,
  DEFAULT_SETTINGS,
  type Solve,
} from "@/lib/cstimer";

const solves = (times: number[]): Solve[] =>
  times.map((timeMs, index) => ({
    id: `${index}`,
    timeMs,
    penalty: "ok",
    scramble: "R U",
    date: "2026-12-17T00:00:00Z",
  }));

describe("backup status", () => {
  it("requires a successful copy and detects changes", () => {
    const snapshot = backupSnapshot({ sessions: { "1": [] }, settings: DEFAULT_SETTINGS });
    expect(backupStatus(snapshot, null)).toBe("none");
    expect(backupStatus(snapshot, snapshot)).toBe("current");
    const changed = backupSnapshot({
      sessions: { "1": solves([12000]) },
      settings: DEFAULT_SETTINGS,
    });
    expect(backupStatus(changed, snapshot)).toBe("changed");
    expect(backupStatus(snapshot, snapshot)).toBe("current");
  });
  it("includes penalties and settings in the backup state", () => {
    const data = { sessions: { "1": solves([12000]) }, settings: DEFAULT_SETTINGS };
    expect(
      backupStatus(
        backupSnapshot({ ...data, settings: { ...DEFAULT_SETTINGS, theme: "dark" } }),
        backupSnapshot(data),
      ),
    ).toBe("changed");
    expect(
      backupStatus(
        backupSnapshot({
          ...data,
          sessions: { "1": [{ ...solves([12000])[0]!, penalty: "dnf" }] },
        }),
        backupSnapshot(data),
      ),
    ).toBe("changed");
  });
});

describe("ao5 goal", () => {
  it("waits for five solves", () => {
    expect(ao5GoalProgress(solves([10000]), 20000)).toEqual({
      average: null,
      percent: 0,
      achieved: false,
      gap: null,
    });
  });
  it("reports the current average, gap and target-to-average ratio", () => {
    expect(ao5GoalProgress(solves([22000, 24000, 26000, 28000, 30000]), 20000)).toEqual({
      average: 26000,
      percent: 77,
      achieved: false,
      gap: 6000,
    });
  });
  it("marks an equal or faster ao5 as achieved and caps progress", () => {
    for (const target of [14000, 20000])
      expect(ao5GoalProgress(solves([10000, 12000, 14000, 16000, 18000]), target)).toEqual({
        average: 14000,
        percent: 100,
        achieved: true,
        gap: 0,
      });
  });
  it("cannot achieve a goal with a DNF average", () => {
    const times = solves([10000, 12000, 14000, 16000, 18000]);
    times[0]!.penalty = "dnf";
    times[1]!.penalty = "dnf";
    expect(ao5GoalProgress(times, 20000)).toEqual({
      average: "DNF",
      percent: 0,
      achieved: false,
      gap: null,
    });
  });
});
