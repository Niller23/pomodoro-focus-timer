export type Penalty = "ok" | "plus2" | "dnf";
export type ThemeName = "default" | "dark" | "blue";

export interface Solve {
  id: string;
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  date: string;
}

export interface TimerSettings {
  hideWhenTiming: boolean;
  useMilliseconds: boolean;
  showAverages: boolean;
  useMouse: boolean;
  timerSize: number;
  scrambleSize: number;
  theme: ThemeName;
}

export type SettingsLevel = "basic" | "advanced";

export const SETTINGS_OPTIONS = [
  {
    key: "useMouse",
    level: "basic",
    label: "Use mouse timer",
    description: "Měření myší nebo dotykem.",
    keywords: "mys dotyk ovladani",
  },
  {
    key: "showAverages",
    level: "basic",
    label: "show average label",
    description: "Zobrazit průměry ao5 a ao12 pod časovačem.",
    keywords: "statistiky prumer",
  },
  {
    key: "timerSize",
    level: "basic",
    label: "Timer size",
    description: "Velikost číslic časovače.",
    keywords: "displej velikost",
  },
  {
    key: "theme",
    level: "basic",
    label: "Select color theme",
    description: "Barevný motiv aplikace.",
    keywords: "barva vzhled tmavy dark blue",
  },
  {
    key: "hideWhenTiming",
    level: "advanced",
    label: "Hide all elements when timing",
    description: "Skrýt ostatní panely během měření.",
    keywords: "skryt soustredeni",
  },
  {
    key: "useMilliseconds",
    level: "advanced",
    label: "Use milliseconds",
    description: "Zobrazovat čas s přesností na milisekundy.",
    keywords: "presnost desetinna mista",
  },
  {
    key: "scrambleSize",
    level: "advanced",
    label: "Scramble size",
    description: "Velikost textu tahů pro zamíchání kostky.",
    keywords: "velikost scramble michani",
  },
] as const;

export function searchSettings(query: string, level: SettingsLevel) {
  const normalize = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return SETTINGS_OPTIONS.filter((option) =>
    words.length === 0
      ? option.level === level
      : words.every((word) =>
          normalize(`${option.label} ${option.description} ${option.keywords}`).includes(word),
        ),
  );
}

export interface BackupData {
  sessions: Record<string, Solve[]>;
  settings: TimerSettings;
}

export function backupSnapshot(data: BackupData): string {
  const sessions = Object.fromEntries(
    Object.keys(data.sessions)
      .sort()
      .map((name) => [name, data.sessions[name]]),
  );
  return JSON.stringify({ sessions, settings: data.settings });
}

export function backupStatus(current: string, copied: string | null) {
  return copied === null ? "none" : copied === current ? "current" : "changed";
}

export function ao5GoalProgress(solves: Solve[], targetMs: number) {
  const average = averageOf(solves, 5);
  const target = Number.isFinite(targetMs) && targetMs > 0 ? targetMs : 20000;
  return {
    average,
    percent:
      typeof average === "number"
        ? Math.min(100, Math.round((target / Math.max(1, average)) * 100))
        : 0,
    achieved: typeof average === "number" && average <= target,
    gap: typeof average === "number" ? Math.max(0, average - target) : null,
  };
}

export interface DeletedTimes {
  kind: "solve" | "session" | "clear";
  sessionName: string;
  solves: Solve[];
  index: number;
}

/** Restore only deleted data, preserving any results recorded afterwards. */
export function restoreDeletedTimes(
  sessions: Record<string, Solve[]>,
  deletion: DeletedTimes,
): Record<string, Solve[]> {
  const current = sessions[deletion.sessionName] ?? [];
  const ids = new Set(current.map((solve) => solve.id));
  const missing = deletion.solves.filter((solve) => !ids.has(solve.id));
  const restored = [...current];
  restored.splice(Math.min(deletion.index, restored.length), 0, ...missing);
  return { ...sessions, [deletion.sessionName]: restored };
}

export const INITIAL_SCRAMBLE = "L2 B2 U F2 D L2 D R2 U2 F2 R2 D F L' B L2 B2 L' R2 F' R";

export const DEFAULT_SETTINGS: TimerSettings = {
  hideWhenTiming: true,
  useMilliseconds: false,
  showAverages: true,
  useMouse: true,
  timerSize: 20,
  scrambleSize: 2.14286,
  theme: "default",
};

export const SCRAMBLE_TYPES = [
  { value: "333", label: "3x3x3" },
  { value: "222so", label: "2x2x2" },
  { value: "444wca", label: "4x4x4" },
  { value: "555wca", label: "5x5x5" },
  { value: "666wca", label: "6x6x6" },
  { value: "777wca", label: "7x7x7" },
  { value: "333ni", label: "3x3 bld" },
  { value: "333fm", label: "3x3 fm" },
  { value: "333oh", label: "3x3 oh" },
  { value: "clkwca", label: "clock" },
  { value: "mgmp", label: "megaminx" },
  { value: "pyrso", label: "pyraminx" },
  { value: "skbso", label: "skewb" },
  { value: "ftoso", label: "FTO" },
  { value: "sqrs", label: "sq1" },
  { value: "444bld", label: "4x4 bld" },
  { value: "555bld", label: "5x5 bld" },
  { value: "r3ni", label: "3x3 mbld" },
] as const;

const CUBE_FACES = ["U", "D", "R", "L", "F", "B"] as const;
const TURN_SUFFIXES = ["", "'", "2"] as const;

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] ?? items[0]!;
}

export function generateScramble(type = "333"): string {
  if (type === "clkwca") {
    return Array.from(
      { length: 14 },
      () => `${randomItem(["U", "R", "D", "L", "ALL"])}${Math.floor(Math.random() * 6)}+`,
    ).join(" ");
  }

  if (type === "mgmp") {
    return Array.from(
      { length: 7 },
      () =>
        Array.from(
          { length: 10 },
          () => `${randomItem(["R", "D"])}${randomItem(["++", "--"])}`,
        ).join(" ") +
        " U" +
        randomItem(["", "'"]),
    ).join("\n");
  }

  const isTwoByTwo = type === "222so";
  const isFourByFour = type === "444wca" || type === "444bld";
  const isFiveByFive = type === "555wca" || type === "555bld";
  const isBigCube = type === "666wca" || type === "777wca";
  const isPyraminx = type === "pyrso";
  const isSkewb = type === "skbso";
  const length = isTwoByTwo
    ? 11
    : isFourByFour
      ? 26
      : isFiveByFive
        ? 30
        : isBigCube
          ? 40
          : isPyraminx || isSkewb
            ? 11
            : 20;
  const faces =
    isTwoByTwo || isPyraminx
      ? (["R", "U", "F"] as const)
      : isSkewb
        ? (["R", "U", "L", "B"] as const)
        : CUBE_FACES;
  const moves: string[] = [];
  let previousFace = "";
  let previousAxis = "";

  while (moves.length < length) {
    const face = randomItem(faces);
    const axis = ["R", "L", "F", "B"].includes(face) ? "x" : "y";
    if (face === previousFace || (axis === previousAxis && Math.random() < 0.65)) continue;
    const wide = (isFourByFour || isFiveByFive || isBigCube) && Math.random() < 0.35 ? "w" : "";
    const layer = isBigCube && wide && Math.random() < 0.4 ? "3" : "";
    moves.push(`${layer}${face}${wide}${randomItem(TURN_SUFFIXES)}`);
    previousFace = face;
    previousAxis = axis;
  }

  return moves.join(" ");
}

export function effectiveTime(solve: Solve): number {
  if (solve.penalty === "dnf") return Number.POSITIVE_INFINITY;
  return solve.timeMs + (solve.penalty === "plus2" ? 2000 : 0);
}

export function averageOf(solves: Solve[], count: number): number | "DNF" | null {
  if (solves.length < count || count < 3) return null;
  const recent = solves.slice(-count).map(effectiveTime);
  const dnfCount = recent.filter((time) => !Number.isFinite(time)).length;
  if (dnfCount > 1) return "DNF";
  const sorted = [...recent].sort((a, b) => a - b);
  const middle = sorted.slice(1, -1);
  const total = middle.reduce((sum, time) => sum + time, 0);
  const average = total / middle.length;
  return Number.isFinite(average) ? average : "DNF";
}

export function sessionMean(solves: Solve[]): number | null {
  const times = solves.map(effectiveTime).filter(Number.isFinite);
  if (times.length === 0) return null;
  return times.reduce((sum, time) => sum + time, 0) / times.length;
}

export function bestTime(solves: Solve[]): number | null {
  const times = solves.map(effectiveTime).filter(Number.isFinite);
  return times.length > 0 ? Math.min(...times) : null;
}

export function formatTime(milliseconds: number, precision = 2): string {
  if (!Number.isFinite(milliseconds)) return "DNF";
  const safeMs = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(safeMs / 3_600_000);
  const minutes = Math.floor((safeMs % 3_600_000) / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1000);
  const fractionBase = precision === 3 ? 1000 : precision === 1 ? 10 : 100;
  const fraction = Math.floor((safeMs % 1000) / (1000 / fractionBase));
  const fractionText = fraction.toString().padStart(precision, "0");
  const secondText = seconds.toString().padStart(hours > 0 || minutes > 0 ? 2 : 1, "0");
  const base =
    hours > 0
      ? `${hours}:${minutes.toString().padStart(2, "0")}:${secondText}`
      : minutes > 0
        ? `${minutes}:${secondText}`
        : secondText;
  return `${base}.${fractionText}`;
}

export function formatStatistic(value: number | "DNF" | null, precision = 2): string {
  if (value === null) return "-";
  if (value === "DNF") return "DNF";
  return formatTime(value, precision);
}

export function solveDisplayTime(solve: Solve, precision = 2): string {
  if (solve.penalty === "dnf") return "DNF";
  const base = formatTime(solve.timeMs, precision);
  return solve.penalty === "plus2" ? `${base}+` : base;
}

function isPenalty(value: unknown): value is Penalty {
  return value === "ok" || value === "plus2" || value === "dnf";
}

function isTheme(value: unknown): value is ThemeName {
  return value === "default" || value === "dark" || value === "blue";
}

export function parseBackup(text: string): BackupData | null {
  try {
    const value = JSON.parse(text) as { sessions?: unknown; settings?: unknown };
    if (!value.sessions || typeof value.sessions !== "object" || Array.isArray(value.sessions))
      return null;
    const sessions: Record<string, Solve[]> = {};
    for (const [name, candidate] of Object.entries(value.sessions)) {
      if (!Array.isArray(candidate)) return null;
      const solves: Solve[] = [];
      for (const item of candidate) {
        if (!item || typeof item !== "object") return null;
        const solve = item as Record<string, unknown>;
        if (
          typeof solve["id"] !== "string" ||
          typeof solve["timeMs"] !== "number" ||
          !Number.isFinite(solve["timeMs"]) ||
          solve["timeMs"] < 0 ||
          !isPenalty(solve["penalty"]) ||
          typeof solve["scramble"] !== "string" ||
          typeof solve["date"] !== "string"
        )
          return null;
        solves.push({
          id: solve["id"],
          timeMs: solve["timeMs"],
          penalty: solve["penalty"],
          scramble: solve["scramble"],
          date: solve["date"],
        });
      }
      sessions[name] = solves;
    }

    const source =
      value.settings && typeof value.settings === "object"
        ? (value.settings as Record<string, unknown>)
        : {};
    const settings: TimerSettings = {
      hideWhenTiming:
        typeof source["hideWhenTiming"] === "boolean"
          ? source["hideWhenTiming"]
          : DEFAULT_SETTINGS.hideWhenTiming,
      useMilliseconds:
        typeof source["useMilliseconds"] === "boolean"
          ? source["useMilliseconds"]
          : DEFAULT_SETTINGS.useMilliseconds,
      showAverages:
        typeof source["showAverages"] === "boolean"
          ? source["showAverages"]
          : DEFAULT_SETTINGS.showAverages,
      useMouse:
        typeof source["useMouse"] === "boolean" ? source["useMouse"] : DEFAULT_SETTINGS.useMouse,
      timerSize:
        typeof source["timerSize"] === "number"
          ? Math.min(28, Math.max(14, source["timerSize"]))
          : DEFAULT_SETTINGS.timerSize,
      scrambleSize:
        typeof source["scrambleSize"] === "number"
          ? Math.min(3.5, Math.max(1.2, source["scrambleSize"]))
          : DEFAULT_SETTINGS.scrambleSize,
      theme: isTheme(source["theme"]) ? source["theme"] : DEFAULT_SETTINGS.theme,
    };
    return { sessions, settings };
  } catch {
    return null;
  }
}
