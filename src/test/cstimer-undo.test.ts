import { describe, expect, it } from "vitest";

import { restoreDeletedTimes, type DeletedTimes, type Solve } from "@/lib/cstimer";

const solve = (id: string, penalty: Solve["penalty"] = "ok"): Solve => ({
  id,
  timeMs: 12340,
  penalty,
  scramble: "R U R'",
  date: "2026-12-17T00:00:00.000Z",
});

describe("undo deletion", () => {
  it("restores a deleted solve in its original position with all details", () => {
    const deleted = solve("b", "plus2");
    expect(
      restoreDeletedTimes(
        { "1": [solve("a"), solve("c")] },
        {
          kind: "solve",
          sessionName: "1",
          solves: [deleted],
          index: 1,
        },
      )["1"],
    ).toEqual([solve("a"), deleted, solve("c")]);
  });

  it("restores a deleted session without affecting other sessions", () => {
    const sessions = { "2": [solve("other")] };
    const restored = restoreDeletedTimes(sessions, {
      kind: "session",
      sessionName: "1",
      solves: [solve("dnf", "dnf")],
      index: 0,
    });
    expect(restored).toEqual({ ...sessions, "1": [solve("dnf", "dnf")] });
  });

  it("restores an empty deleted session", () => {
    expect(
      restoreDeletedTimes(
        { "1": [] },
        {
          kind: "session",
          sessionName: "2",
          solves: [],
          index: 0,
        },
      ),
    ).toEqual({ "1": [], "2": [] });
  });

  it("keeps newer times when undoing a clear or a reused session name", () => {
    for (const kind of ["clear", "session"] as const) {
      expect(
        restoreDeletedTimes(
          { "1": [solve("new")] },
          {
            kind,
            sessionName: "1",
            solves: [solve("old")],
            index: 0,
          },
        )["1"],
      ).toEqual([solve("old"), solve("new")]);
    }
  });

  it("does not duplicate restored solves or overwrite updated penalties", () => {
    expect(
      restoreDeletedTimes(
        { "1": [solve("a", "dnf")] },
        {
          kind: "solve",
          sessionName: "1",
          solves: [solve("a")],
          index: 0,
        },
      )["1"],
    ).toEqual([solve("a", "dnf")]);
  });

  it("can undo a session deletion then an earlier solve deletion", () => {
    const actions: DeletedTimes[] = [
      { kind: "solve", sessionName: "1", solves: [solve("a")], index: 0 },
      { kind: "session", sessionName: "1", solves: [solve("b")], index: 0 },
    ];
    let sessions: Record<string, Solve[]> = { "1": [] };
    for (const action of actions.reverse()) sessions = restoreDeletedTimes(sessions, action);
    expect(sessions["1"]).toEqual([solve("a"), solve("b")]);
  });
});
