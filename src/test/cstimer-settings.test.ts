import { describe, expect, it } from "vitest";

import { searchSettings } from "@/lib/cstimer";

describe("settings search", () => {
  it("splits the options into basic and advanced without losing any", () => {
    expect(searchSettings("", "basic").map((option) => option.key)).toEqual([
      "useMouse",
      "showAverages",
      "timerSize",
      "theme",
    ]);
    expect(searchSettings("", "advanced").map((option) => option.key)).toEqual([
      "hideWhenTiming",
      "useMilliseconds",
      "scrambleSize",
    ]);
  });

  it("searches both levels regardless of the selected group", () => {
    expect(searchSettings("milisekundy", "basic").map((option) => option.key)).toEqual([
      "useMilliseconds",
    ]);
    expect(searchSettings("theme", "advanced").map((option) => option.key)).toEqual(["theme"]);
  });

  it("accepts Czech without accents, mixed case and extra spaces", () => {
    expect(searchSettings("  PRESNOST  ", "basic").map((option) => option.key)).toEqual([
      "useMilliseconds",
    ]);
  });

  it("requires all search words and returns no results for unknown terms", () => {
    expect(searchSettings("velikost scramble", "basic").map((option) => option.key)).toEqual([
      "scrambleSize",
    ]);
    expect(searchSettings("xyzzy", "basic")).toEqual([]);
  });
});
