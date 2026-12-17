import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type ReactElement,
} from "react";

import {
  DEFAULT_SETTINGS,
  INITIAL_SCRAMBLE,
  SCRAMBLE_TYPES,
  averageOf,
  backupSnapshot,
  backupStatus,
  ao5GoalProgress,
  bestTime,
  effectiveTime,
  formatStatistic,
  formatTime,
  generateScramble,
  parseBackup,
  restoreDeletedTimes,
  sessionMean,
  searchSettings,
  type SettingsLevel,
  solveDisplayTime,
  type Penalty,
  type Solve,
  type DeletedTimes,
  type TimerSettings,
} from "@/lib/cstimer";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const HELP = {
  ao5: "ao5 — průměr posledních 5 řešení. Nejlepší a nejhorší výsledek se vyřadí; zbývající 3 se zprůměrují. Jeden DNF se vyřadí jako nejhorší, dva nebo více znamenají DNF.",
  ao12: "ao12 — průměr posledních 12 řešení po vyřazení nejlepšího a nejhoršího výsledku. Jeden DNF se vyřadí, dva nebo více znamenají DNF.",
  DNF: "DNF (Did Not Finish) — nedokončené nebo neplatné řešení. Nepočítá se mezi úspěšná řešení.",
  plus2:
    "+2 — penalizace, která k naměřenému času přičte 2 sekundy. Například 12,34 s se změní na 14,34 s.",
};

function Hint({ text, children }: { text: string; children: ReactElement }) {
  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent className="cs-help-bubble" sideOffset={8}>
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function HelpTerm({ term, text }: { term: string; text: string }) {
  return (
    <Popover>
      <Hint text={text}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="help-term"
            aria-label={`Vysvětlit ${term}`}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {term}
          </button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent
        className="cs-help-bubble"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {text}
      </PopoverContent>
    </Popover>
  );
}

function Glossary() {
  return (
    <section className="help-glossary" aria-label="Vysvětlivky zkratek">
      <h3>Vysvětlivky zkratek</h3>
      <p>{HELP.ao5}</p>
      <p>{HELP.ao12}</p>
      <p>{HELP.DNF}</p>
      <p>{HELP.plus2}</p>
    </section>
  );
}

const NAV_HELP: Record<string, string> = {
  OPTION: "Nastavení — vzhled, velikost časovače a způsob měření.",
  EXPORT: "Záloha — export nebo import časů a nastavení.",
  SCRAMBLE: "Scramble — zobrazit nebo skrýt tahy pro zamíchání kostky.",
  "LIST TIMES": "Výsledky — zobrazit nebo skrýt historii a statistiky řešení.",
  DONATE: "Podpořit původní csTimer — informace o podpoře projektu.",
  TOOLS: "Nástroje — generátor scramblů a rozložení časů.",
};

type TimerPhase = "idle" | "holding" | "ready" | "running";
type DialogName = "guide" | "options" | "export" | "about" | "donate" | "solve" | null;
type SortColumn = "index" | "time" | "ao5" | "ao12";

const GUIDE_STORAGE_KEY = "cstimer.quick-start.completed";
const GUIDE_STEPS = [
  {
    title: "Time your first solve",
    visual: "HOLD SPACE → RELEASE",
    description: "The large display is your timer. It works with a keyboard, mouse, or touch.",
    points: [
      "Hold Space for 0.3 seconds until the timer turns green.",
      "Release Space and solve the cube.",
      "Press any key to stop and save your time.",
    ],
  },
  {
    title: "Prepare your scramble",
    visual: "R U R′ U′",
    description:
      "Use the scramble above the timer to put your cube into a random starting position.",
    points: [
      "Choose your puzzle from the scramble selectors.",
      "Click last or next to move between scrambles.",
      "Click the scramble itself to copy it.",
    ],
  },
  {
    title: "Review your results",
    visual: "ao5  12.34",
    description: "Every completed solve appears in the times list with your current averages.",
    points: [
      "Click any time to add +2, mark it DNF, or delete it.",
      "Use ao5 and ao12 to track your recent performance.",
      "Click the column headings to sort your times.",
    ],
  },
  {
    title: "Make csTimer yours",
    visual: "SESSION 1",
    description: "Keep different practice sessions apart and adjust the timer to suit you.",
    points: [
      "Use the Session selector to create or switch sessions.",
      "Open OPTION to change the display, theme, and timer behavior.",
      "Use EXPORT to back up or restore your times.",
    ],
  },
] as const;

const CATEGORY_OPTIONS = [
  ["wca", "WCA"],
  ["input", "Input"],
  ["333", "3x3x3"],
  ["222so", "2x2x2"],
  ["444wca", "4x4x4"],
  ["555wca", "5x5x5"],
  ["666wca", "6x6x6"],
  ["777wca", "7x7x7"],
  ["clkwca", "Clock"],
  ["mgmp", "Megaminx"],
  ["pyrso", "Pyraminx"],
  ["skbso", "Skewb"],
  ["ftoso", "FTO (Face-Turning Octahedron)"],
  ["sqrs", "Square-1"],
] as const;

function activateOnKeyboard(event: ReactKeyboardEvent<HTMLElement>, action: () => void) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  action();
}

interface NavButtonProps {
  className: string;
  label: ReactNode;
  icon: string;
  ariaLabel: string;
  active?: boolean;
  onClick: () => void;
}

function NavButton({ className, label, icon, ariaLabel, active = false, onClick }: NavButtonProps) {
  return (
    <Hint text={NAV_HELP[ariaLabel] ?? ariaLabel}>
      <div
        title={NAV_HELP[ariaLabel] ?? ariaLabel}
        className={`mybutton ${className}${active ? " enable" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        onClick={onClick}
        onKeyDown={(event) => activateOnKeyboard(event, onClick)}
      >
        <div>
          <span>{label}</span>
          <span className="icon" aria-hidden="true">
            {icon}
          </span>
        </div>
      </div>
    </Hint>
  );
}

interface DialogProps {
  title: string;
  className: string;
  children: ReactNode;
  buttons: ReactNode;
  onClose: () => void;
}

function Dialog({ title, className, children, buttons, onClose }: DialogProps) {
  return (
    <>
      <div id="gray" aria-hidden="true" />
      <div
        className={`dialog ${className} is-open`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <table>
          <tbody>
            <tr className="dialog-title-row">
              <td>
                <div className="title">{title}</div>
              </td>
            </tr>
            <tr className="dialog-value-row">
              <td>
                <div className="value">
                  <div className="dialog-scroll">{children}</div>
                </div>
              </td>
            </tr>
            <tr className="dialog-button-row">
              <td>
                <div className="button">{buttons}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

function LcdTime({
  elapsed,
  running,
  precision,
}: {
  elapsed: number;
  running: boolean;
  precision: number;
}) {
  const text = formatTime(elapsed, running ? 1 : precision);
  const decimalIndex = text.lastIndexOf(".");
  const whole = decimalIndex >= 0 ? text.slice(0, decimalIndex) : text;
  const fraction = decimalIndex >= 0 ? text.slice(decimalIndex) : "";
  return (
    <>
      {whole}
      {fraction && <span className="lcd-fraction">{fraction}</span>}
    </>
  );
}

interface StatsPanelProps {
  solves: Solve[];
  sessionName: string;
  sessionNames: string[];
  precision: number;
  onSessionChange: (value: string) => void;
  onClear: () => void;
  onHide: () => void;
  onSelectSolve: (id: string) => void;
  backupLabel: string;
  backupTime: string | null;
  onBackup: () => void;
  goal: number;
  onGoalChange: (value: number) => void;
}

function StatsPanel({
  solves,
  sessionName,
  sessionNames,
  precision,
  onSessionChange,
  onClear,
  onHide,
  onSelectSolve,
  backupLabel,
  backupTime,
  onBackup,
  goal,
  onGoalChange,
}: StatsPanelProps) {
  const progress = ao5GoalProgress(solves, goal * 1000);
  const [sortColumn, setSortColumn] = useState<SortColumn>("index");
  const [descending, setDescending] = useState(true);
  const current = solves.length > 0 ? effectiveTime(solves[solves.length - 1]!) : null;
  const best = bestTime(solves);
  const mean = sessionMean(solves);
  const validCount = solves.filter((solve) => solve.penalty !== "dnf").length;
  const sessionOptions = Array.from(
    new Set([...Array.from({ length: 15 }, (_, index) => `${index + 1}`), ...sessionNames]),
  ).sort((a, b) => Number(a) - Number(b));

  const sortedSolves = useMemo(() => {
    const rows = solves.map((solve, index) => ({ solve, index }));
    const statistic = (index: number, count: number) =>
      averageOf(solves.slice(0, index + 1), count);
    const valueFor = ({ solve, index }: { solve: Solve; index: number }) => {
      if (sortColumn === "index") return index;
      if (sortColumn === "time") return effectiveTime(solve);
      const value = statistic(index, sortColumn === "ao5" ? 5 : 12);
      return value === null || value === "DNF" ? Number.POSITIVE_INFINITY : value;
    };
    return rows.sort((a, b) => (valueFor(a) - valueFor(b)) * (descending ? -1 : 1));
  }, [descending, solves, sortColumn]);

  const sortBy = (column: SortColumn) => {
    if (sortColumn === column) setDescending((value) => !value);
    else {
      setSortColumn(column);
      setDescending(column !== "index");
    }
  };

  return (
    <div id="stats" className="mywindow">
      <Hint text="Skrýt historii a statistiky řešení.">
        <span
          className="chide"
          role="button"
          tabIndex={0}
          aria-label="Hide times"
          title="Skrýt historii a statistiky řešení."
          onClick={onHide}
          onKeyDown={(event) => activateOnKeyboard(event, onHide)}
        />
      </Hint>
      <div className="session-row">
        <span className="click">Session</span>
        <select
          aria-label="Session"
          value={sessionName}
          onChange={(event) => onSessionChange(event.target.value)}
        >
          {sessionOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value="new">New..</option>
          <option value="del">Delete..</option>
        </select>
        <Hint text="Vymazat všechny časy v aktuální relaci (po potvrzení).">
          <input
            type="button"
            value="X"
            aria-label="Clear session"
            title="Vymazat aktuální relaci"
            onClick={onClear}
          />
        </Hint>
      </div>
      <div className="statc">
        <div className="stats-health">
          <section aria-label="Stav zálohy">
            <strong>Záloha</strong>
            <p role="status">{backupLabel}</p>
            {backupTime && <small>Poslední kopie: {backupTime}</small>}
            <button type="button" onClick={onBackup}>
              Otevřít zálohu
            </button>
          </section>
          <section aria-label="Pokrok k cíli">
            <label>
              Cílové ao5 (s){" "}
              <input
                type="number"
                min={0.01}
                max={3600}
                step={0.01}
                value={goal}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value) && value >= 0.01 && value <= 3600) onGoalChange(value);
                }}
              />
            </label>
            <progress aria-label="Pokrok k cíli ao5" max={100} value={progress.percent} />
            <p>
              ao5: {formatStatistic(progress.average, precision)} · cíl:{" "}
              {formatTime(goal * 1000, precision)} s
            </p>
            <small>
              {progress.average === null
                ? `Pro ao5 zbývá ${Math.max(0, 5 - solves.length)} pokusů.`
                : progress.average === "DNF"
                  ? "ao5 je DNF — k cíli je potřeba platný průměr."
                  : progress.achieved
                    ? "Cíl splněn!"
                    : `Do cíle zbývá zlepšit ao5 o ${formatTime(progress.gap ?? 0, precision)} s.`}
            </small>
            <Hint text="Ukazatel = cílový čas / aktuální ao5, nejvýše 100 %. Cíl je splněn při ao5 menším nebo rovném cíli.">
              <button type="button" className="goal-explanation">
                Jak se počítá pokrok?
              </button>
            </Hint>
          </section>
        </div>
        <table className="sumtable table">
          <tbody>
            <tr>
              <th />
              <th>current</th>
              <th>best</th>
            </tr>
            <tr>
              <th className="time-label">time</th>
              <td>{formatStatistic(current, precision)}</td>
              <td>{formatStatistic(best, precision)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="stattl">
        <div className="myscroll">
          <table className="table">
            <tbody>
              <tr className="session-summary">
                <th colSpan={4}>
                  solve: {validCount}/{solves.length}
                  <br />
                  mean: {mean === null ? "DNF" : formatStatistic(mean, precision)}
                </th>
              </tr>
              <tr>
                <th>
                  <Hint text="Seřadit výsledky podle pořadí řešení.">
                    <button
                      className="table-sort"
                      aria-label="Sort by solve number"
                      title="Seřadit výsledky podle pořadí řešení."
                      onClick={() => sortBy("index")}
                    >
                      ⌕
                    </button>
                  </Hint>
                </th>
                <th>
                  <button className="table-sort" onClick={() => sortBy("time")}>
                    time
                  </button>
                </th>
                <th>
                  <Hint text={HELP.ao5 + " Kliknutím seřadíte výsledky."}>
                    <button className="table-sort" onClick={() => sortBy("ao5")}>
                      ao5
                    </button>
                  </Hint>
                </th>
                <th>
                  <Hint text={HELP.ao12 + " Kliknutím seřadíte výsledky."}>
                    <button className="table-sort" onClick={() => sortBy("ao12")}>
                      ao12
                    </button>
                  </Hint>
                </th>
              </tr>
              {sortedSolves.map(({ solve, index }) => (
                <tr
                  key={solve.id}
                  className="click solve-row"
                  role="button"
                  tabIndex={0}
                  aria-label={`Solve ${index + 1}: ${solveDisplayTime(solve, precision)}`}
                  onClick={() => onSelectSolve(solve.id)}
                  onKeyDown={(event) => activateOnKeyboard(event, () => onSelectSolve(solve.id))}
                >
                  <td>{index + 1}</td>
                  <td>{solveDisplayTime(solve, precision)}</td>
                  <td>{formatStatistic(averageOf(solves.slice(0, index + 1), 5), precision)}</td>
                  <td>{formatStatistic(averageOf(solves.slice(0, index + 1), 12), precision)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SettingsOptions({
  settings,
  onChange,
}: {
  settings: TimerSettings;
  onChange: (settings: TimerSettings) => void;
}) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<SettingsLevel>("basic");
  const options = searchSettings(query, level);
  const searching = query.trim().length > 0;
  return (
    <div className="settings-content">
      <label className="settings-search" htmlFor="settings-search">
        Vyhledat v nastavení
      </label>
      <div className="settings-search-row">
        <input
          id="settings-search"
          type="search"
          value={query}
          placeholder="Např. barva, milisekundy, scramble…"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button type="button" onClick={() => setQuery("")}>
            Vymazat hledání
          </button>
        )}
      </div>
      <div className="settings-levels" role="group" aria-label="Úroveň nastavení">
        <button
          type="button"
          aria-pressed={!searching && level === "basic"}
          onClick={() => {
            setLevel("basic");
            setQuery("");
          }}
        >
          Základní
        </button>
        <button
          type="button"
          aria-pressed={!searching && level === "advanced"}
          onClick={() => {
            setLevel("advanced");
            setQuery("");
          }}
        >
          Pokročilé
        </button>
      </div>
      <p className="settings-summary" role="status">
        {searching
          ? `Nalezené volby: ${options.length}. Hledání prochází základní i pokročilá nastavení.`
          : level === "basic"
            ? "Běžné volby pro každodenní měření."
            : "Podrobnější nastavení zobrazení a soustředění."}
      </p>
      {options.length === 0 && <p>Nenalezena žádná volba. Zkus jiný výraz nebo vymaž hledání.</p>}
      {(["basic", "advanced"] as const).map((group) => {
        const rows = options.filter((option) => option.level === group);
        if (!rows.length) return null;
        return (
          <section
            key={group}
            className="option-section"
            aria-label={group === "basic" ? "Základní nastavení" : "Pokročilá nastavení"}
          >
            <h2>{group === "basic" ? "Základní" : "Pokročilé"}</h2>
            {rows.map((option) => (
              <div className="settings-item" key={option.key}>
                <label className="option-row" htmlFor={`setting-${option.key}`}>
                  {typeof settings[option.key] === "boolean" ? (
                    <input
                      id={`setting-${option.key}`}
                      type="checkbox"
                      checked={Boolean(settings[option.key])}
                      aria-describedby={`setting-help-${option.key}`}
                      onChange={(event) =>
                        onChange({ ...settings, [option.key]: event.target.checked })
                      }
                    />
                  ) : null}
                  <span>{option.label}</span>
                  {option.key === "theme" ? (
                    <select
                      id={`setting-${option.key}`}
                      value={settings.theme}
                      aria-describedby={`setting-help-${option.key}`}
                      onChange={(event) =>
                        onChange({
                          ...settings,
                          theme: event.target.value as TimerSettings["theme"],
                        })
                      }
                    >
                      <option value="default">csTimer</option>
                      <option value="dark">Dark</option>
                      <option value="blue">Blue</option>
                    </select>
                  ) : null}
                  {option.key === "timerSize" || option.key === "scrambleSize" ? (
                    <select
                      id={`setting-${option.key}`}
                      value={settings[option.key]}
                      aria-describedby={`setting-help-${option.key}`}
                      onChange={(event) =>
                        onChange({ ...settings, [option.key]: Number(event.target.value) })
                      }
                    >
                      {(option.key === "timerSize" ? [16, 20, 24] : [1.6, 2.14286, 3]).map(
                        (value, index) => (
                          <option key={value} value={value}>
                            {["Small", "Normal", "Large"][index]}
                          </option>
                        ),
                      )}
                    </select>
                  ) : null}
                </label>
                <p id={`setting-help-${option.key}`}>{option.description}</p>
              </div>
            ))}
          </section>
        );
      })}
      {!searching && level === "basic" && (
        <p className="settings-summary">
          Podrž mezerník 0,3 sekundy do zezelenání časovače. Uvolněním spustíš měření; libovolnou
          klávesou ho zastavíš.
        </p>
      )}
    </div>
  );
}

export default function CsTimerApp() {
  const [sessions, setSessions] = useState<Record<string, Solve[]>>({ "1": [] });
  const [currentSession, setCurrentSession] = useState("1");
  const [deletions, setDeletions] = useState<DeletedTimes[]>([]);
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const [scrambleType, setScrambleType] = useState("333");
  const [category, setCategory] = useState("wca");
  const [scrambleState, setScrambleState] = useState({ items: [INITIAL_SCRAMBLE], index: 0 });
  const [phase, setPhase] = useState<TimerPhase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [scrambleVisible, setScrambleVisible] = useState(true);
  const [statsVisible, setStatsVisible] = useState(true);
  const [toolsVisible, setToolsVisible] = useState(false);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [selectedSolveId, setSelectedSolveId] = useState<string | null>(null);
  const [backupText, setBackupText] = useState("");
  const [copiedBackup, setCopiedBackup] = useState<string | null>(null);
  const [backupTime, setBackupTime] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState("");
  const [goal, setGoal] = useState(20);
  const [importError, setImportError] = useState("");
  const [copied, setCopied] = useState(false);
  const [toolFunction, setToolFunction] = useState("scrgen");
  const [toolCount, setToolCount] = useState(5);
  const [toolScrambles, setToolScrambles] = useState<string[]>([]);
  const [guideStep, setGuideStep] = useState(0);
  const startTimeRef = useRef(0);
  const holdTimeoutRef = useRef<number | null>(null);

  const solves = sessions[currentSession] ?? [];
  const currentScramble = scrambleState.items[scrambleState.index] ?? INITIAL_SCRAMBLE;
  const precision = settings.useMilliseconds ? 3 : 2;
  const selectedSolve = solves.find((solve) => solve.id === selectedSolveId) ?? null;
  const currentGuideStep = GUIDE_STEPS[guideStep] ?? GUIDE_STEPS[0]!;
  const hidePanels = phase === "running" && settings.hideWhenTiming;
  const latestDeletion = deletions[deletions.length - 1];
  const currentBackup = backupSnapshot({ sessions, settings });
  const backupState = backupStatus(currentBackup, copiedBackup);
  const backupLabel =
    backupState === "none"
      ? "Export zatím nebyl zkopírován."
      : backupState === "changed"
        ? "Změny od poslední kopie exportu."
        : "Aktuální export zkopírován.";

  const nextScramble = useCallback(() => {
    setScrambleState((previous) => {
      if (previous.index < previous.items.length - 1) {
        return { ...previous, index: previous.index + 1 };
      }
      return {
        items: [...previous.items, generateScramble(scrambleType)],
        index: previous.items.length,
      };
    });
  }, [scrambleType]);

  const previousScramble = useCallback(() => {
    setScrambleState((previous) => ({ ...previous, index: Math.max(0, previous.index - 1) }));
  }, []);

  const clearHoldTimeout = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
  };

  const startHold = useCallback(() => {
    if (phase !== "idle" || dialog) return;
    clearHoldTimeout();
    setElapsed(0);
    setPhase("holding");
    holdTimeoutRef.current = window.setTimeout(() => {
      setPhase((current) => (current === "holding" ? "ready" : current));
      holdTimeoutRef.current = null;
    }, 300);
  }, [dialog, phase]);

  const releaseHold = useCallback(() => {
    if (phase !== "holding" && phase !== "ready") return;
    clearHoldTimeout();
    if (phase === "holding") {
      setPhase("idle");
      return;
    }
    startTimeRef.current = performance.now();
    setElapsed(0);
    setPhase("running");
  }, [phase]);

  const cancelHold = useCallback(() => {
    if (phase !== "holding" && phase !== "ready") return;
    clearHoldTimeout();
    setPhase("idle");
  }, [phase]);

  const stopTimer = useCallback(() => {
    if (phase !== "running") return;
    const finalTime = Math.max(1, performance.now() - startTimeRef.current);
    const solve: Solve = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timeMs: finalTime,
      penalty: "ok",
      scramble: currentScramble,
      date: new Date().toISOString(),
    };
    setSessions((previous) => ({
      ...previous,
      [currentSession]: [...(previous[currentSession] ?? []), solve],
    }));
    setElapsed(finalTime);
    setPhase("idle");
    nextScramble();
  }, [currentScramble, currentSession, nextScramble, phase]);

  useEffect(() => {
    if (phase !== "running") return;
    const update = () => setElapsed(performance.now() - startTimeRef.current);
    update();
    const interval = window.setInterval(update, 100);
    return () => window.clearInterval(interval);
  }, [phase]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialog) return;
      if (phase === "running") {
        event.preventDefault();
        stopTimer();
        return;
      }
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target?.closest("input, select, textarea, button, [role='button']") &&
        target.id !== "lcd"
      )
        return;
      event.preventDefault();
      startHold();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (dialog || event.code !== "Space") return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target?.closest("input, select, textarea, button, [role='button']") &&
        target.id !== "lcd"
      )
        return;
      event.preventDefault();
      releaseHold();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [dialog, phase, releaseHold, startHold, stopTimer]);

  useEffect(() => {
    const updateLayout = () => {
      document.documentElement.classList.toggle("m", window.innerHeight > window.innerWidth);
      document.documentElement.classList.add("p100");
    };
    updateLayout();
    window.addEventListener("resize", updateLayout);
    return () => window.removeEventListener("resize", updateLayout);
  }, []);

  useEffect(() => () => clearHoldTimeout(), []);

  useEffect(() => {
    let guideCompleted = false;
    try {
      guideCompleted = window.localStorage.getItem(GUIDE_STORAGE_KEY) === "completed";
    } catch {
      // If storage is unavailable, the guide simply appears again on the next visit.
    }
    if (!guideCompleted) setDialog("guide");
  }, []);

  const openDialog = (name: Exclude<DialogName, null>) => {
    if (name === "export") {
      setBackupText(JSON.stringify({ sessions, settings }, null, 2));
      setImportError("");
      setBackupFeedback("");
    }
    setDialog(name);
  };

  const openGuide = () => {
    setGuideStep(0);
    setDialog("guide");
  };

  const closeGuide = () => {
    try {
      window.localStorage.setItem(GUIDE_STORAGE_KEY, "completed");
    } catch {
      // Closing the guide still works when browser storage is unavailable.
    }
    setDialog(null);
  };

  const changeCategory = (value: string) => {
    setCategory(value);
    if (value === "input") {
      const entered = window.prompt("Input Scramble(s)", currentScramble);
      if (entered?.trim()) setScrambleState({ items: [entered.trim()], index: 0 });
      return;
    }
    const nextType = value === "wca" ? "333" : value;
    setScrambleType(nextType);
    setScrambleState({ items: [generateScramble(nextType)], index: 0 });
  };

  const changeScrambleType = (value: string) => {
    setScrambleType(value);
    setCategory("wca");
    setScrambleState({ items: [generateScramble(value)], index: 0 });
  };

  const copyScramble = async () => {
    await navigator.clipboard.writeText(currentScramble);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const changeSession = (value: string) => {
    if (value === "new") {
      const next = Math.max(0, ...Object.keys(sessions).map(Number)) + 1;
      setSessions((previous) => ({ ...previous, [`${next}`]: [] }));
      setCurrentSession(`${next}`);
      return;
    }
    if (value === "del") {
      if (!window.confirm(`delete session [${currentSession}]?`)) return;
      setDeletions((previous) => [
        ...previous,
        { kind: "session", sessionName: currentSession, solves: [...solves], index: 0 },
      ]);
      setSessions((previous) => {
        const next = { ...previous };
        delete next[currentSession];
        return Object.keys(next).length > 0 ? next : { "1": [] };
      });
      const remaining = Object.keys(sessions)
        .filter((name) => name !== currentSession)
        .sort((a, b) => Number(a) - Number(b));
      setCurrentSession(remaining[0] ?? "1");
      return;
    }
    setCurrentSession(value);
  };

  const clearSession = () => {
    if (solves.length === 0 || !window.confirm("reset all times in this session?")) return;
    setDeletions((previous) => [
      ...previous,
      { kind: "clear", sessionName: currentSession, solves: [...solves], index: 0 },
    ]);
    setSessions((previous) => ({ ...previous, [currentSession]: [] }));
  };

  const undoDeletion = () => {
    if (!latestDeletion || phase !== "idle") return;
    setSessions((previous) => restoreDeletedTimes(previous, latestDeletion));
    setCurrentSession(latestDeletion.sessionName);
    setStatsVisible(true);
    setDeletions((previous) => previous.slice(0, -1));
  };

  const selectSolve = (id: string) => {
    setSelectedSolveId(id);
    setDialog("solve");
  };

  const updateSelectedPenalty = (penalty: Penalty) => {
    if (!selectedSolveId) return;
    setSessions((previous) => ({
      ...previous,
      [currentSession]: (previous[currentSession] ?? []).map((solve) =>
        solve.id === selectedSolveId
          ? { ...solve, penalty: solve.penalty === penalty ? "ok" : penalty }
          : solve,
      ),
    }));
  };

  const deleteSelectedSolve = () => {
    if (!selectedSolve || !window.confirm("delete this time?")) return;
    setDeletions((previous) => [
      ...previous,
      {
        kind: "solve",
        sessionName: currentSession,
        solves: [{ ...selectedSolve }],
        index: solves.findIndex((solve) => solve.id === selectedSolve.id),
      },
    ]);
    setSessions((previous) => ({
      ...previous,
      [currentSession]: (previous[currentSession] ?? []).filter(
        (solve) => solve.id !== selectedSolveId,
      ),
    }));
    setDialog(null);
    setSelectedSolveId(null);
  };

  const importBackup = () => {
    const parsed = parseBackup(backupText);
    if (!parsed || Object.keys(parsed.sessions).length === 0) {
      setImportError("No valid csTimer data found.");
      return;
    }
    setSessions(parsed.sessions);
    setDeletions([]);
    setSettings(parsed.settings);
    setCurrentSession(Object.keys(parsed.sessions).sort((a, b) => Number(a) - Number(b))[0] ?? "1");
    setDialog(null);
  };

  const copyBackup = async () => {
    try {
      await navigator.clipboard.writeText(backupText);
      const parsed = parseBackup(backupText);
      if (parsed) {
        setCopiedBackup(backupSnapshot(parsed));
        setBackupTime(new Date().toLocaleTimeString("cs-CZ"));
      }
      setBackupFeedback(
        "Export zkopírován. Vlož ho do souboru a ulož mimo aplikaci; samotná schránka není trvalá záloha.",
      );
    } catch {
      setBackupFeedback(
        "Kopírování se nepodařilo. Označ a zkopíruj export ručně; stav zálohy se nezměnil.",
      );
    }
  };

  const timerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!settings.useMouse || dialog) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    if (phase === "running") stopTimer();
    else startHold();
  };

  const timerPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!settings.useMouse || dialog) return;
    event.preventDefault();
    releaseHold();
  };

  const distribution = [
    ["< 5s", solves.filter((solve) => effectiveTime(solve) < 5000).length],
    [
      "5–10s",
      solves.filter((solve) => effectiveTime(solve) >= 5000 && effectiveTime(solve) < 10000).length,
    ],
    [
      "10–15s",
      solves.filter((solve) => effectiveTime(solve) >= 10000 && effectiveTime(solve) < 15000)
        .length,
    ],
    [
      "15–20s",
      solves.filter((solve) => effectiveTime(solve) >= 15000 && effectiveTime(solve) < 20000)
        .length,
    ],
    [
      "20–30s",
      solves.filter((solve) => effectiveTime(solve) >= 20000 && effectiveTime(solve) < 30000)
        .length,
    ],
    [
      "> 30s",
      solves.filter((solve) => solve.penalty !== "dnf" && effectiveTime(solve) >= 30000).length,
    ],
    ["DNF", solves.filter((solve) => solve.penalty === "dnf").length],
  ] as const;

  return (
    <div id="cstimer-app" data-theme={settings.theme} className={hidePanels ? "is-timing" : ""}>
      {latestDeletion && !hidePanels && !dialog && (
        <div className="undo-notice" role="status" aria-live="polite">
          <span>
            {latestDeletion.kind === "solve"
              ? "Pokus byl smazán."
              : latestDeletion.kind === "session"
                ? `Relace ${latestDeletion.sessionName} byla smazána.`
                : `Časy v relaci ${latestDeletion.sessionName} byly vymazány.`}
          </span>
          <button type="button" onClick={undoDeletion} disabled={phase !== "idle"}>
            Vrátit smazání
          </button>
          <small>Lze vracet postupně, dokud stránku neobnovíš nebo neimportuješ data.</small>
        </div>
      )}
      <table id="timer" border={0} aria-label="Rubik's cube timer">
        <tbody>
          <tr>
            <td id="container" style={{ fontFamily: "lcd", fontSize: `${settings.timerSize}em` }}>
              <div
                id="lcd"
                className="activetimer"
                data-testid="timer-display"
                data-phase={phase}
                role="button"
                tabIndex={0}
                aria-label="Timer. Hold Space to start and press any key to stop."
                onPointerDown={timerPointerDown}
                onPointerUp={timerPointerUp}
                onPointerCancel={cancelHold}
              >
                <LcdTime elapsed={elapsed} running={phase === "running"} precision={precision} />
              </div>
              {settings.showAverages && !hidePanels && (
                <div id="avgstr">
                  <span>
                    <HelpTerm term="ao5" text={HELP.ao5} />:{" "}
                    {formatStatistic(averageOf(solves, 5), precision)}
                  </span>
                  <br />
                  <span>
                    <HelpTerm term="ao12" text={HELP.ao12} />:{" "}
                    {formatStatistic(averageOf(solves, 12), precision)}
                  </span>
                </div>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      <div id="wndctn">
        <div id="leftbar">
          <NavButton
            className="c1"
            label="OPTION"
            icon=""
            ariaLabel="OPTION"
            onClick={() => openDialog("options")}
          />
          <NavButton
            className="c2"
            label="EXPORT"
            icon=""
            ariaLabel="EXPORT"
            onClick={() => openDialog("export")}
          />
          <NavButton
            className="c3"
            label={
              <>
                SCRA-
                <br />
                MBLE
              </>
            }
            icon=""
            ariaLabel="SCRAMBLE"
            active={scrambleVisible}
            onClick={() => setScrambleVisible((value) => !value)}
          />
          <Hint text="O aplikaci — úvodní průvodce a vysvětlivky zkratek.">
            <div
              id="logo"
              className="mybutton"
              role="button"
              tabIndex={0}
              aria-label="About csTimer"
              title="O aplikaci — úvodní průvodce a vysvětlivky zkratek."
              onClick={() => openDialog("about")}
              onKeyDown={(event) => activateOnKeyboard(event, () => openDialog("about"))}
            >
              <div>
                <span>csTimer</span>
              </div>
            </div>
          </Hint>
          <NavButton
            className="c4"
            label={
              <>
                LIST
                <br />
                TIMES
              </>
            }
            icon=""
            ariaLabel="LIST TIMES"
            active={statsVisible}
            onClick={() => setStatsVisible((value) => !value)}
          />
          <NavButton
            className="c5"
            label="DONATE"
            icon=""
            ariaLabel="DONATE"
            onClick={() => openDialog("donate")}
          />
          <NavButton
            className="c6"
            label="TOOLS"
            icon=""
            ariaLabel="TOOLS"
            active={toolsVisible}
            onClick={() => setToolsVisible((value) => !value)}
          />
        </div>

        {scrambleVisible && (
          <div
            id="scrambleDiv"
            className="mywindow"
            style={{ fontFamily: "monospace", textAlign: "center" }}
          >
            <Hint text="Skrýt tahy pro zamíchání kostky.">
              <span
                className="chide"
                role="button"
                tabIndex={0}
                aria-label="Hide scramble"
                title="Skrýt tahy pro zamíchání kostky."
                onClick={() => setScrambleVisible(false)}
                onKeyDown={(event) => activateOnKeyboard(event, () => setScrambleVisible(false))}
              />
            </Hint>
            <div className="title">
              <span className="scramble-controls">
                <select
                  aria-label="Scramble category"
                  value={category}
                  onChange={(event) => changeCategory(event.target.value)}
                >
                  {CATEGORY_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>{" "}
                <select
                  aria-label="Scramble type"
                  value={scrambleType}
                  onChange={(event) => changeScrambleType(event.target.value)}
                >
                  {SCRAMBLE_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>{" "}
                <Hint text="Nastavení scramblu a časovače.">
                  <input
                    type="button"
                    className="icon"
                    value=""
                    aria-label="Scramble options"
                    title="Nastavení scramblu a časovače."
                    onClick={() => openDialog("options")}
                  />
                </Hint>
              </span>{" "}
              <span className="scramble-navigation">
                <span
                  className="click"
                  role="button"
                  tabIndex={0}
                  onClick={previousScramble}
                  onKeyDown={(event) => activateOnKeyboard(event, previousScramble)}
                >
                  last
                </span>
                /
                <span
                  className="click"
                  role="button"
                  tabIndex={0}
                  onClick={nextScramble}
                  onKeyDown={(event) => activateOnKeyboard(event, nextScramble)}
                >
                  next
                </span>{" "}
                scramble
              </span>
            </div>
            <div
              id="scrambleTxt"
              className="noselect"
              role="button"
              tabIndex={0}
              title={copied ? "Copied!" : "Copy scramble"}
              style={{ fontSize: `${settings.scrambleSize}em`, cursor: "copy" }}
              onClick={copyScramble}
              onKeyDown={(event) => activateOnKeyboard(event, () => void copyScramble())}
            >
              <div className="scramble-inner">{currentScramble}</div>
            </div>
          </div>
        )}

        {statsVisible && (
          <StatsPanel
            solves={solves}
            sessionName={currentSession}
            sessionNames={Object.keys(sessions)}
            precision={precision}
            onSessionChange={changeSession}
            onClear={clearSession}
            onHide={() => setStatsVisible(false)}
            onSelectSolve={selectSolve}
            backupLabel={backupLabel}
            backupTime={backupTime}
            onBackup={() => openDialog("export")}
            goal={goal}
            onGoalChange={setGoal}
          />
        )}

        {toolsVisible && (
          <div id="toolsDiv" className="mywindow">
            <Hint text="Skrýt panel nástrojů.">
              <span
                className="chide"
                role="button"
                tabIndex={0}
                aria-label="Hide tools"
                title="Skrýt panel nástrojů."
                onClick={() => setToolsVisible(false)}
                onKeyDown={(event) => activateOnKeyboard(event, () => setToolsVisible(false))}
              />
            </Hint>
            <div className="tools-content">
              <span>Function</span>
              <select
                aria-label="Tool function"
                value={toolFunction}
                onChange={(event) => setToolFunction(event.target.value)}
              >
                <option value="scrgen">Scramble Generator</option>
                <option value="distribution">time distribution</option>
              </select>
              {toolFunction === "scrgen" ? (
                <div className="tool-generator">
                  <label>
                    Number of scrambles{" "}
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={toolCount}
                      onChange={(event) =>
                        setToolCount(Math.max(1, Math.min(50, Number(event.target.value) || 1)))
                      }
                    />
                  </label>
                  <input
                    type="button"
                    className="buttonOK"
                    value="Generate Scrambles!"
                    onClick={() =>
                      setToolScrambles(
                        Array.from({ length: toolCount }, () => generateScramble(scrambleType)),
                      )
                    }
                  />
                  <textarea
                    aria-label="Generated scrambles"
                    readOnly
                    rows={6}
                    value={toolScrambles.join("\n")}
                  />
                </div>
              ) : (
                <table className="table distribution-table">
                  <tbody>
                    <tr>
                      <th>time</th>
                      <th>solves</th>
                    </tr>
                    {distribution.map(([label, count]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td>{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {dialog === "guide" && (
        <Dialog
          title="Welcome to csTimer"
          className="dialogoption guide-dialog"
          onClose={closeGuide}
          buttons={
            <div className="guide-actions">
              <input type="button" className="buttonOK" value="Skip guide" onClick={closeGuide} />
              <div className="guide-step-actions">
                <input
                  type="button"
                  className="buttonOK"
                  value="Back"
                  disabled={guideStep === 0}
                  onClick={() => setGuideStep((step) => Math.max(0, step - 1))}
                />
                <input
                  type="button"
                  className="buttonOK"
                  value={guideStep === GUIDE_STEPS.length - 1 ? "Start timing" : "Next"}
                  onClick={() => {
                    if (guideStep === GUIDE_STEPS.length - 1) closeGuide();
                    else setGuideStep((step) => Math.min(GUIDE_STEPS.length - 1, step + 1));
                  }}
                />
              </div>
            </div>
          }
        >
          <div className="guide-content">
            <div className="guide-step-meta">
              <span>QUICK START</span>
              <span>
                {guideStep + 1} / {GUIDE_STEPS.length}
              </span>
            </div>
            <div className="guide-visual" aria-hidden="true">
              {currentGuideStep.visual}
            </div>
            <h2>{currentGuideStep.title}</h2>
            <p>{currentGuideStep.description}</p>
            <ul className="guide-points">
              {currentGuideStep.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <div
              className="guide-progress"
              role="img"
              aria-label={`Guide step ${guideStep + 1} of ${GUIDE_STEPS.length}`}
            >
              {GUIDE_STEPS.map((step, index) => (
                <span
                  key={step.title}
                  className={`guide-dot${index === guideStep ? " active" : ""}`}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        </Dialog>
      )}

      {dialog === "options" && (
        <Dialog
          title="OPTION"
          className="dialogoption"
          onClose={() => setDialog(null)}
          buttons={
            <>
              <input
                type="button"
                className="buttonOK"
                value="OK"
                onClick={() => setDialog(null)}
              />
              <input
                type="button"
                className="buttonOK"
                value="Reset"
                onClick={() => setSettings(DEFAULT_SETTINGS)}
              />
              <input
                type="button"
                className="buttonOK"
                value="EXPORT"
                onClick={() => openDialog("export")}
              />
            </>
          }
        >
          <SettingsOptions settings={settings} onChange={setSettings} />
        </Dialog>
      )}

      {dialog === "export" && (
        <Dialog
          title="Data Import/Export"
          className="dialogexport"
          onClose={() => setDialog(null)}
          buttons={
            <>
              <input
                type="button"
                className="buttonOK"
                value="OK"
                onClick={() => setDialog(null)}
              />
              <input
                type="button"
                className="buttonOK"
                value="Copy"
                onClick={() => void copyBackup()}
              />
              <input type="button" className="buttonOK" value="Import" onClick={importBackup} />
            </>
          }
        >
          <label className="export-label" htmlFor="backup-code">
            Save this code, or type the saved code to import
          </label>
          <textarea
            id="backup-code"
            value={backupText}
            onChange={(event) => setBackupText(event.target.value)}
            spellCheck={false}
          />
          <p className="backup-warning">
            Zkopírovaný export ulož mimo aplikaci. Stav kopie a cíl se sledují jen do obnovení
            stránky.
          </p>
          {backupFeedback && <p role="status">{backupFeedback}</p>}
          {importError && (
            <p role="alert" className="import-error">
              {importError}
            </p>
          )}
        </Dialog>
      )}

      {dialog === "about" && (
        <Dialog
          title="csTimer"
          className="dialoglogo"
          onClose={() => setDialog(null)}
          buttons={
            <>
              <input
                type="button"
                className="buttonOK"
                value="OK"
                onClick={() => setDialog(null)}
              />
              <input type="button" className="buttonOK" value="Quick start" onClick={openGuide} />
            </>
          }
        >
          <h2>csTimer version 2026.11.01</h2>
          <p>Professional Speedcubing/Training Timer</p>
          <Glossary />
          <h3>Basic functions</h3>
          <ul>
            <li>Hold Space to ready the timer, release to start, and press any key to stop.</li>
            <li>Click last/next scramble to navigate generated scrambles.</li>
            <li>Click a recorded time to set +2, DNF, or delete it.</li>
          </ul>
          <p>
            <a className="click" href="https://cstimer.net/" target="_blank" rel="noreferrer">
              Original csTimer website
            </a>
          </p>
        </Dialog>
      )}

      {dialog === "donate" && (
        <Dialog
          title="DONATE"
          className="dialogdonate"
          onClose={() => setDialog(null)}
          buttons={
            <input type="button" className="buttonOK" value="OK" onClick={() => setDialog(null)} />
          }
        >
          <h2>Support the original csTimer project</h2>
          <p>Visit the original website to support its development.</p>
          <p>
            <a className="click" href="https://cstimer.net/" target="_blank" rel="noreferrer">
              Open csTimer
            </a>
          </p>
        </Dialog>
      )}

      {dialog === "solve" && selectedSolve && (
        <Dialog
          title={solveDisplayTime(selectedSolve, precision)}
          className="dialogcfm"
          onClose={() => setDialog(null)}
          buttons={
            <>
              <input
                type="button"
                className="buttonOK"
                value="OK"
                onClick={() => setDialog(null)}
              />
              <Hint text={HELP.plus2}>
                <input
                  type="button"
                  className="buttonOK"
                  value="+2"
                  onClick={() => updateSelectedPenalty("plus2")}
                />
              </Hint>
              <Hint text={HELP.DNF}>
                <input
                  type="button"
                  className="buttonOK"
                  value="DNF"
                  onClick={() => updateSelectedPenalty("dnf")}
                />
              </Hint>
              <input
                type="button"
                className="buttonOK"
                value="Delete"
                onClick={deleteSelectedSolve}
              />
            </>
          }
        >
          <dl className="solve-details">
            <dt>Time</dt>
            <dd>{solveDisplayTime(selectedSolve, precision)}</dd>
            <dt>Scramble</dt>
            <dd>{selectedSolve.scramble}</dd>
            <dt>Date</dt>
            <dd>{new Date(selectedSolve.date).toLocaleString()}</dd>
          </dl>
          <p className="penalty-help">{HELP.plus2}</p>
          <p className="penalty-help">{HELP.DNF}</p>
        </Dialog>
      )}
    </div>
  );
}
