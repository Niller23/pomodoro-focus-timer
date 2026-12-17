import { describe, expect, it } from "vitest";

import {
  averageOf,
  bestTime,
  formatTime,
  generateScramble,
  parseBackup,
  type Solve,
} from "@/lib/cstimer";

function solve(timeMs: number, penalty: Solve["penalty"] = "ok"): Solve {
  return {
    id: `${timeMs}-${penalty}`,
    timeMs,
    penalty,
    scramble: "R U R' U'",
    date: "2026-12-17T00:00:00.000Z",
  };
}

describe("WCA statistics", () => {
  it("removes the fastest and slowest solves from ao5", () => {
    expect(
      averageOf(
        [10000, 12000, 14000, 16000, 18000].map((time) => solve(time)),
        5,
      ),
    ).toBe(14000);
  });

  it("adds two seconds before calculating an average", () => {
    expect(
      averageOf([solve(10000, "plus2"), solve(12000), solve(14000), solve(16000), solve(18000)], 5),
    ).toBe(14000);
  });

  it("allows one DNF as the discarded worst solve", () => {
    expect(
      averageOf([solve(10000), solve(12000), solve(14000), solve(16000), solve(18000, "dnf")], 5),
    ).toBe(14000);
  });

  it("returns DNF when two solves in an average are DNF", () => {
    expect(
      averageOf(
        [solve(10000), solve(12000), solve(14000), solve(16000, "dnf"), solve(18000, "dnf")],
        5,
      ),
    ).toBe("DNF");
  });

  it("requires five solves before returning ao5", () => {
    expect(
      averageOf(
        [10000, 12000, 14000, 16000].map((time) => solve(time)),
        5,
      ),
    ).toBeNull();
  });

  it("finds the best valid time including penalties", () => {
    expect(bestTime([solve(12000), solve(9000, "plus2"), solve(8000, "dnf")])).toBe(11000);
  });
});

describe("time formatting", () => {
  it("formats hundredths and minutes like csTimer", () => {
    expect(formatTime(61234)).toBe("1:01.23");
    expect(formatTime(9234)).toBe("9.23");
  });

  it("supports millisecond precision", () => {
    expect(formatTime(9234, 3)).toBe("9.234");
  });
});

describe("scrambles and backup", () => {
  it("generates twenty moves without repeating the same face", () => {
    const moves = generateScramble("333").split(" ");
    expect(moves).toHaveLength(20);
    for (let index = 1; index < moves.length; index += 1) {
      expect(moves[index]?.[0]).not.toBe(moves[index - 1]?.[0]);
    }
  });

  it("round-trips valid exported data", () => {
    const backup = JSON.stringify({
      sessions: { "1": [solve(12345)] },
      settings: { theme: "dark", timerSize: 22 },
    });
    const parsed = parseBackup(backup);
    expect(parsed?.sessions["1"]?.[0]?.timeMs).toBe(12345);
    expect(parsed?.settings.theme).toBe("dark");
    expect(parsed?.settings.timerSize).toBe(22);
    expect(parsed?.settings.useMouse).toBe(true);
  });

  it("rejects malformed imported data", () => {
    expect(parseBackup("not json")).toBeNull();
    expect(parseBackup('{"sessions":{"1":[{"timeMs":-1}]}}')).toBeNull();
  });
});
