import { describe, expect, it } from "vitest";

import {
  GLOSSARY,
  OPTION_DEFINITIONS,
  TOUR_STEPS,
  filterOptions,
  normalizeSearch,
  solveCountLabel,
} from "@/lib/ux";

describe("settings search and levels", () => {
  it("shows only basic options when the search is empty", () => {
    const result = filterOptions(OPTION_DEFINITIONS, "", "basic");
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((option) => option.level === "basic")).toBe(true);
  });

  it("shows only advanced options on the advanced tab", () => {
    const result = filterOptions(OPTION_DEFINITIONS, "  ", "advanced");
    expect(result.map((option) => option.id)).toEqual([
      "hideWhenTiming",
      "useMouse",
      "useMilliseconds",
    ]);
  });

  it("searches across both levels and ignores diacritics", () => {
    const result = filterOptions(OPTION_DEFINITIONS, "zamichani", "advanced");
    expect(result.map((option) => option.id)).toContain("scrambleSize");
  });

  it("finds an option by keyword", () => {
    expect(filterOptions(OPTION_DEFINITIONS, "tmavý", "basic").map((o) => o.id)).toEqual(["theme"]);
    expect(filterOptions(OPTION_DEFINITIONS, "dotyk", "basic").map((o) => o.id)).toEqual([
      "useMouse",
    ]);
  });

  it("returns nothing for an unknown word", () => {
    expect(filterOptions(OPTION_DEFINITIONS, "xyzzy", "basic")).toEqual([]);
  });

  it("normalizes Czech diacritics and case", () => {
    expect(normalizeSearch("  Zamíchání ")).toBe("zamichani");
  });
});

describe("glossary and onboarding", () => {
  it("explains every abbreviation used in the statistics", () => {
    for (const key of ["ao5", "ao12", "dnf", "plus2"] as const) {
      expect(GLOSSARY[key].explanation.length).toBeGreaterThan(20);
    }
  });

  it("has a four-step tour with a target for each step", () => {
    expect(TOUR_STEPS).toHaveLength(4);
    for (const step of TOUR_STEPS) expect(step.target.startsWith("#")).toBe(true);
  });
});

describe("Czech plural of solves", () => {
  it("uses the correct form", () => {
    expect(solveCountLabel(1)).toBe("1 pokus");
    expect(solveCountLabel(3)).toBe("3 pokusy");
    expect(solveCountLabel(5)).toBe("5 pokusů");
    expect(solveCountLabel(0)).toBe("0 pokusů");
  });
});
