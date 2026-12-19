import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { Grid3x3, HeartHandshake, List, Settings, Upload, Wrench } from "lucide-react";

import {
  DEFAULT_SETTINGS,
  INITIAL_SCRAMBLE,
  SCRAMBLE_TYPES,
  averageOf,
  bestTime,
  effectiveTime,
  formatStatistic,
  formatTime,
  generateScramble,
  parseBackup,
  sessionMean,
  solveDisplayTime,
  type Penalty,
  type Solve,
  type TimerSettings,
} from "@/lib/cstimer";
import {
  GLOSSARY,
  ONBOARDING_STORAGE_KEY,
  OPTION_DEFINITIONS,
  TOUR_STEPS,
  filterOptions,
  solveCountLabel,
  type GlossaryKey,
  type OptionDefinition,
  type OptionLevel,
} from "@/lib/ux";

type TimerPhase = "idle" | "holding" | "ready" | "running";
type DialogName = "options" | "export" | "help" | "donate" | "solve" | "welcome" | null;
type SortColumn = "index" | "time" | "ao5" | "ao12";

interface UndoAction {
  message: string;
  restore: () => void;
}

const UNDO_TIMEOUT_MS = 6000;

const CATEGORY_OPTIONS = [
  ["wca", "WCA"],
  ["input", "Vlastní zamíchání…"],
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
  ["ftoso", "FTO (osmistěn)"],
  ["sqrs", "Square-1"],
] as const;

function activateOnKeyboard(event: ReactKeyboardEvent<HTMLElement>, action: () => void) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  action();
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); the app still works without it.
  }
}

/** Explanation bubble shown on hover or keyboard focus (doporučení 1 a 2). */
function Tip({
  text,
  children,
  below = false,
  alignRight = false,
}: {
  text: string;
  children: ReactNode;
  below?: boolean;
  alignRight?: boolean;
}) {
  const id = useId();
  return (
    <span className="cs-tip" tabIndex={0} aria-describedby={id}>
      {children}
      <span
        id={id}
        role="tooltip"
        className={`cs-tip-bubble${below ? " is-below" : ""}${alignRight ? " is-right" : ""}`}
      >
        {text}
      </span>
    </span>
  );
}

function Term({
  name,
  below = false,
  alignRight = false,
}: {
  name: GlossaryKey;
  below?: boolean;
  alignRight?: boolean;
}) {
  const entry = GLOSSARY[name];
  return (
    <Tip text={entry.explanation} below={below} alignRight={alignRight}>
      {entry.term}
    </Tip>
  );
}

interface NavButtonProps {
  className: string;
  label: ReactNode;
  icon: ReactNode;
  ariaLabel: string;
  hint: string;
  active?: boolean;
  onClick: () => void;
}

function NavButton({
  className,
  label,
  icon,
  ariaLabel,
  hint,
  active = false,
  onClick,
}: NavButtonProps) {
  return (
    <div
      className={`mybutton nav-labeled ${className}${active ? " enable" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      title={hint}
      onClick={onClick}
      onKeyDown={(event) => activateOnKeyboard(event, onClick)}
    >
      <div>
        <span className="nav-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="nav-label">{label}</span>
      </div>
    </div>
  );
}

function HideButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <span
      className="chide"
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      onClick={onClick}
      onKeyDown={(event) => activateOnKeyboard(event, onClick)}
    />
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
}: StatsPanelProps) {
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
      <HideButton label="Skrýt seznam časů" onClick={onHide} />
      <div className="session-row">
        <span>
          <Term name="session" below />
        </span>
        <select
          aria-label="Session"
          title="Vybrat, přidat nebo smazat session"
          value={sessionName}
          onChange={(event) => onSessionChange(event.target.value)}
        >
          {sessionOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value="new">Nová session…</option>
          <option value="del">Smazat session…</option>
        </select>
        <input
          type="button"
          value="Vymazat"
          aria-label="Vymazat všechny časy v této session"
          title="Vymazat všechny časy v této session"
          onClick={onClear}
        />
      </div>
      <div className="statc">
        <table className="sumtable table">
          <tbody>
            <tr>
              <th />
              <th>aktuální</th>
              <th>
                <Term name="best" below alignRight />
              </th>
            </tr>
            <tr>
              <th className="time-label">čas</th>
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
                  {solves.length === 0 ? (
                    "Zatím žádné pokusy"
                  ) : (
                    <>
                      platné pokusy: {validCount}/{solves.length}
                      <br />
                      <Term name="mean" below />:{" "}
                      {mean === null ? "DNF" : formatStatistic(mean, precision)}
                    </>
                  )}
                </th>
              </tr>
              <tr>
                <th>
                  <button
                    className="table-sort"
                    aria-label="Řadit podle pořadí pokusu"
                    title="Řadit podle pořadí pokusu"
                    onClick={() => sortBy("index")}
                  >
                    #
                  </button>
                </th>
                <th>
                  <button
                    className="table-sort"
                    title="Řadit podle času"
                    onClick={() => sortBy("time")}
                  >
                    čas
                  </button>
                </th>
                <th>
                  <button
                    className="table-sort"
                    title="Řadit podle ao5"
                    onClick={() => sortBy("ao5")}
                  >
                    <Term name="ao5" below />
                  </button>
                </th>
                <th>
                  <button
                    className="table-sort"
                    title="Řadit podle ao12"
                    onClick={() => sortBy("ao12")}
                  >
                    <Term name="ao12" below alignRight />
                  </button>
                </th>
              </tr>
              {sortedSolves.map(({ solve, index }) => (
                <tr
                  key={solve.id}
                  className="click solve-row"
                  role="button"
                  tabIndex={0}
                  title="Kliknutím přidáte +2, DNF nebo pokus smažete"
                  aria-label={`Pokus ${index + 1}: ${solveDisplayTime(solve, precision)}`}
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

/** Settings with search and basic/advanced split (doporučení 5). */
function OptionsDialog({
  settings,
  initialQuery,
  onChange,
  onReset,
  onExport,
  onClose,
}: {
  settings: TimerSettings;
  initialQuery: string;
  onChange: (update: Partial<TimerSettings>) => void;
  onReset: () => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [level, setLevel] = useState<OptionLevel>("basic");
  const searching = query.trim().length > 0;
  const visible = filterOptions(OPTION_DEFINITIONS, query, level);
  const sections = Array.from(new Set(visible.map((option) => option.section)));

  const renderControl = (option: OptionDefinition) => {
    switch (option.id) {
      case "showAverages":
      case "hideWhenTiming":
      case "useMouse":
      case "useMilliseconds":
        return (
          <input
            type="checkbox"
            checked={settings[option.id]}
            onChange={(event) =>
              onChange({ [option.id]: event.target.checked } as Partial<TimerSettings>)
            }
          />
        );
      case "timerSize":
        return (
          <select
            value={settings.timerSize}
            onChange={(event) => onChange({ timerSize: Number(event.target.value) })}
          >
            <option value={16}>Malá</option>
            <option value={20}>Normální</option>
            <option value={24}>Velká</option>
          </select>
        );
      case "scrambleSize":
        return (
          <select
            value={settings.scrambleSize}
            onChange={(event) => onChange({ scrambleSize: Number(event.target.value) })}
          >
            <option value={1.6}>Malá</option>
            <option value={2.14286}>Normální</option>
            <option value={3}>Velká</option>
          </select>
        );
      case "theme":
        return (
          <select
            value={settings.theme}
            onChange={(event) => onChange({ theme: event.target.value as TimerSettings["theme"] })}
          >
            <option value="default">csTimer (výchozí)</option>
            <option value="dark">Tmavé</option>
            <option value="blue">Modré</option>
          </select>
        );
    }
  };

  return (
    <Dialog
      title="NASTAVENÍ"
      className="dialogoption"
      onClose={onClose}
      buttons={
        <>
          <input type="button" className="buttonOK" value="OK" onClick={onClose} />
          <input
            type="button"
            className="buttonOK"
            value="Obnovit výchozí"
            title="Vrátit všechna nastavení na výchozí hodnoty"
            onClick={onReset}
          />
          <input
            type="button"
            className="buttonOK"
            value="Záloha dat"
            title="Export a import časů a nastavení"
            onClick={onExport}
          />
        </>
      }
    >
      <div className="option-toolbar">
        <input
          type="search"
          className="option-search"
          placeholder="Hledat v nastavení…"
          aria-label="Hledat v nastavení"
          value={query}
          autoFocus
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="option-tabs" role="tablist" aria-label="Úroveň nastavení">
          {(
            [
              ["basic", "Základní"],
              ["advanced", "Pokročilé"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={!searching && level === value}
              className={`option-tab${!searching && level === value ? " is-active" : ""}`}
              onClick={() => {
                setQuery("");
                setLevel(value);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {searching && (
        <p className="option-hint">Výsledky hledání ve všech nastaveních ({visible.length}).</p>
      )}
      {visible.length === 0 && (
        <p className="option-hint">
          Nic nenalezeno. Zkuste jiné slovo, např. „čas“, „barva“ nebo „zamíchání“.
        </p>
      )}
      {sections.map((section) => (
        <section key={section} className="option-section">
          <h2>{section}</h2>
          {visible
            .filter((option) => option.section === section)
            .map((option) => (
              <label key={option.id} className="option-row">
                {renderControl(option)} <span>{option.label}</span>
                {searching && (
                  <span className="option-level">
                    {option.level === "basic" ? "Základní" : "Pokročilé"}
                  </span>
                )}
                <Tip text={option.description}>
                  <span className="help-link">[?]</span>
                </Tip>
              </label>
            ))}
        </section>
      ))}
      {!searching && level === "basic" && (
        <p className="option-hint">
          Další volby (skrytí prvků při měření, ovládání myší, milisekundy) najdete v záložce
          Pokročilé.
        </p>
      )}
    </Dialog>
  );
}

/** First-visit guided tour (doporučení 3). */
function Tour({
  step,
  onNext,
  onBack,
  onClose,
}: {
  step: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const current = TOUR_STEPS[step]!;
  const [rect, setRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const element = document.querySelector(current.target);
      setRect(element ? element.getBoundingClientRect() : null);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [current.target]);

  const isLast = step === TOUR_STEPS.length - 1;
  const cardBelow = rect ? rect.top + rect.height / 2 < window.innerHeight / 2 : true;
  const cardStyle = rect
    ? {
        top: cardBelow ? Math.min(rect.bottom + 12, window.innerHeight - 220) : undefined,
        bottom: cardBelow ? undefined : Math.max(window.innerHeight - rect.top + 12, 12),
        left: Math.min(Math.max(rect.left, 12), Math.max(12, window.innerWidth - 352)),
      }
    : { top: "30%", left: "50%", transform: "translateX(-50%)" };

  return (
    <div className="tour-layer" role="dialog" aria-modal="true" aria-label="Průvodce csTimerem">
      {rect ? (
        <div
          className="tour-highlight"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      ) : (
        <div className="tour-backdrop" />
      )}
      <div className="tour-card" style={cardStyle}>
        <strong>{current.title}</strong>
        <p>{current.text}</p>
        <div className="tour-buttons">
          <button type="button" className="tour-skip" onClick={onClose}>
            Ukončit průvodce
          </button>
          {step > 0 && (
            <button type="button" onClick={onBack}>
              Zpět
            </button>
          )}
          <button
            type="button"
            className="tour-primary"
            autoFocus
            onClick={isLast ? onClose : onNext}
          >
            {isLast ? "Hotovo" : "Další"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CsTimerApp() {
  const [sessions, setSessions] = useState<Record<string, Solve[]>>({ "1": [] });
  const [currentSession, setCurrentSession] = useState("1");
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
  const [optionsQuery, setOptionsQuery] = useState("");
  const [selectedSolveId, setSelectedSolveId] = useState<string | null>(null);
  const [backupText, setBackupText] = useState("");
  const [importError, setImportError] = useState("");
  const [exportCopied, setExportCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toolFunction, setToolFunction] = useState("scrgen");
  const [toolCount, setToolCount] = useState(5);
  const [toolScrambles, setToolScrambles] = useState<string[]>([]);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [undo, setUndo] = useState<UndoAction | null>(null);
  const startTimeRef = useRef(0);
  const holdTimeoutRef = useRef<number | null>(null);
  const undoTimeoutRef = useRef<number | null>(null);

  const solves = sessions[currentSession] ?? [];
  const currentScramble = scrambleState.items[scrambleState.index] ?? INITIAL_SCRAMBLE;
  const precision = settings.useMilliseconds ? 3 : 2;
  const selectedSolve = solves.find((solve) => solve.id === selectedSolveId) ?? null;
  const hidePanels = phase === "running" && settings.hideWhenTiming;
  const overlayOpen = dialog !== null || tourStep !== null;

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
    if (phase !== "idle" || overlayOpen) return;
    clearHoldTimeout();
    setElapsed(0);
    setPhase("holding");
    holdTimeoutRef.current = window.setTimeout(() => {
      setPhase((current) => (current === "holding" ? "ready" : current));
      holdTimeoutRef.current = null;
    }, 300);
  }, [overlayOpen, phase]);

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
      if (overlayOpen) return;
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
      if (overlayOpen || event.code !== "Space") return;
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
  }, [overlayOpen, phase, releaseHold, startHold, stopTimer]);

  useEffect(() => {
    const updateLayout = () => {
      document.documentElement.classList.toggle("m", window.innerHeight > window.innerWidth);
      document.documentElement.classList.add("p100");
    };
    updateLayout();
    window.addEventListener("resize", updateLayout);
    return () => window.removeEventListener("resize", updateLayout);
  }, []);

  // Welcome dialog on the first visit (doporučení 3).
  useEffect(() => {
    if (readStorage(ONBOARDING_STORAGE_KEY) !== "1") setDialog("welcome");
  }, []);

  useEffect(
    () => () => {
      clearHoldTimeout();
      if (undoTimeoutRef.current !== null) window.clearTimeout(undoTimeoutRef.current);
    },
    [],
  );

  const showUndo = (action: UndoAction) => {
    if (undoTimeoutRef.current !== null) window.clearTimeout(undoTimeoutRef.current);
    setUndo(action);
    undoTimeoutRef.current = window.setTimeout(() => {
      setUndo(null);
      undoTimeoutRef.current = null;
    }, UNDO_TIMEOUT_MS);
  };

  const runUndo = () => {
    if (!undo) return;
    undo.restore();
    setUndo(null);
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
  };

  const finishOnboarding = () => {
    writeStorage(ONBOARDING_STORAGE_KEY, "1");
    setTourStep(null);
    setDialog(null);
  };

  const startTour = () => {
    writeStorage(ONBOARDING_STORAGE_KEY, "1");
    setScrambleVisible(true);
    setStatsVisible(true);
    setDialog(null);
    setTourStep(0);
  };

  const openDialog = (name: Exclude<DialogName, null>) => {
    if (name === "export") {
      setBackupText(JSON.stringify({ sessions, settings }, null, 2));
      setImportError("");
      setExportCopied(false);
    }
    if (name === "options") setOptionsQuery("");
    setDialog(name);
  };

  const openScrambleOptions = () => {
    setOptionsQuery("zamíchání");
    setDialog("options");
  };

  const changeCategory = (value: string) => {
    setCategory(value);
    if (value === "input") {
      const entered = window.prompt(
        "Zadejte vlastní zamíchání (tahy oddělené mezerou):",
        currentScramble,
      );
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
    try {
      await navigator.clipboard.writeText(currentScramble);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard can be blocked by the browser; nothing to do.
    }
  };

  const changeSession = (value: string) => {
    if (value === "new") {
      const next = Math.max(0, ...Object.keys(sessions).map(Number)) + 1;
      setSessions((previous) => ({ ...previous, [`${next}`]: [] }));
      setCurrentSession(`${next}`);
      return;
    }
    if (value === "del") {
      const count = solves.length;
      if (
        !window.confirm(
          `Smazat session ${currentSession}? Smaže se ${solveCountLabel(count)}.\nSmazání půjde hned potom vrátit tlačítkem „Zpět“.`,
        )
      )
        return;
      const snapshot = sessions;
      const deletedName = currentSession;
      setSessions((previous) => {
        const next = { ...previous };
        delete next[deletedName];
        return Object.keys(next).length > 0 ? next : { "1": [] };
      });
      const remaining = Object.keys(sessions)
        .filter((name) => name !== deletedName)
        .sort((a, b) => Number(a) - Number(b));
      setCurrentSession(remaining[0] ?? "1");
      showUndo({
        message: `Session ${deletedName} (${solveCountLabel(count)}) byla smazána.`,
        restore: () => {
          setSessions(snapshot);
          setCurrentSession(deletedName);
        },
      });
      return;
    }
    setCurrentSession(value);
  };

  const clearSession = () => {
    const count = solves.length;
    if (
      count === 0 ||
      !window.confirm(
        `Vymazat všechny časy v session ${currentSession}? Smaže se ${solveCountLabel(count)}.\nSmazání půjde hned potom vrátit tlačítkem „Zpět“.`,
      )
    )
      return;
    const sessionName = currentSession;
    const previousSolves = solves;
    setSessions((previous) => ({ ...previous, [sessionName]: [] }));
    showUndo({
      message: `Vymazáno: ${solveCountLabel(count)}.`,
      restore: () => setSessions((previous) => ({ ...previous, [sessionName]: previousSolves })),
    });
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

  // Delete immediately and offer „Zpět“ instead of a blocking confirmation (doporučení 4).
  const deleteSelectedSolve = () => {
    if (!selectedSolveId) return;
    const sessionName = currentSession;
    const previousSolves = solves;
    const index = previousSolves.findIndex((solve) => solve.id === selectedSolveId);
    setSessions((previous) => ({
      ...previous,
      [sessionName]: (previous[sessionName] ?? []).filter((solve) => solve.id !== selectedSolveId),
    }));
    setDialog(null);
    setSelectedSolveId(null);
    showUndo({
      message: `Pokus ${index + 1} byl smazán.`,
      restore: () => setSessions((previous) => ({ ...previous, [sessionName]: previousSolves })),
    });
  };

  const importBackup = () => {
    const parsed = parseBackup(backupText);
    if (!parsed || Object.keys(parsed.sessions).length === 0) {
      setImportError(
        "Kód neobsahuje platná data csTimeru. Zkontrolujte, že jste vložili celý zkopírovaný text, a zkuste to znovu.",
      );
      return;
    }
    const snapshot = { sessions, settings, currentSession };
    setSessions(parsed.sessions);
    setSettings(parsed.settings);
    setCurrentSession(Object.keys(parsed.sessions).sort((a, b) => Number(a) - Number(b))[0] ?? "1");
    setDialog(null);
    showUndo({
      message: "Data byla importována.",
      restore: () => {
        setSessions(snapshot.sessions);
        setSettings(snapshot.settings);
        setCurrentSession(snapshot.currentSession);
      },
    });
  };

  const copyBackup = async () => {
    try {
      await navigator.clipboard.writeText(backupText);
      setExportCopied(true);
    } catch {
      setImportError("Kopírování se nepovedlo. Označte text ručně a zkopírujte ho (Ctrl+C).");
    }
  };

  const timerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!settings.useMouse || overlayOpen) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    if (phase === "running") stopTimer();
    else startHold();
  };

  const timerPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!settings.useMouse || overlayOpen) return;
    event.preventDefault();
    releaseHold();
  };

  const distribution = [
    ["< 5 s", solves.filter((solve) => effectiveTime(solve) < 5000).length],
    [
      "5–10 s",
      solves.filter((solve) => effectiveTime(solve) >= 5000 && effectiveTime(solve) < 10000).length,
    ],
    [
      "10–15 s",
      solves.filter((solve) => effectiveTime(solve) >= 10000 && effectiveTime(solve) < 15000)
        .length,
    ],
    [
      "15–20 s",
      solves.filter((solve) => effectiveTime(solve) >= 15000 && effectiveTime(solve) < 20000)
        .length,
    ],
    [
      "20–30 s",
      solves.filter((solve) => effectiveTime(solve) >= 20000 && effectiveTime(solve) < 30000)
        .length,
    ],
    [
      "> 30 s",
      solves.filter((solve) => solve.penalty !== "dnf" && effectiveTime(solve) >= 30000).length,
    ],
    ["DNF", solves.filter((solve) => solve.penalty === "dnf").length],
  ] as const;

  return (
    <div id="cstimer-app" data-theme={settings.theme} className={hidePanels ? "is-timing" : ""}>
      <table id="timer" border={0} aria-label="Časovač pro Rubikovu kostku">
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
                aria-label="Časovač. Podržte mezerník, až čas zezelená, pusťte. Libovolnou klávesou měření zastavíte."
                onPointerDown={timerPointerDown}
                onPointerUp={timerPointerUp}
                onPointerCancel={cancelHold}
              >
                <LcdTime elapsed={elapsed} running={phase === "running"} precision={precision} />
              </div>
              {phase === "idle" && solves.length === 0 && !hidePanels && (
                <div className="timer-hint">
                  Podržte <kbd>mezerník</kbd>, až čas zezelená, pusťte. Zastavíte libovolnou
                  klávesou.
                </div>
              )}
              {settings.showAverages && !hidePanels && (
                <div id="avgstr">
                  <span>
                    <Term name="ao5" />: {formatStatistic(averageOf(solves, 5), precision)}
                  </span>
                  <br />
                  <span>
                    <Term name="ao12" />: {formatStatistic(averageOf(solves, 12), precision)}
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
            label={
              <>
                NASTA-
                <br />
                VENÍ
              </>
            }
            icon={<Settings size={26} />}
            ariaLabel="Nastavení"
            hint="Nastavení – vzhled, velikost času, ovládání časovače"
            onClick={() => openDialog("options")}
          />
          <NavButton
            className="c2"
            label="ZÁLOHA"
            icon={<Upload size={26} />}
            ariaLabel="Záloha dat"
            hint="Záloha dat – export a import časů a nastavení"
            onClick={() => openDialog("export")}
          />
          <NavButton
            className="c3"
            label={
              <>
                ZAMÍ-
                <br />
                CHÁNÍ
              </>
            }
            icon={<Grid3x3 size={26} />}
            ariaLabel="Zamíchání"
            hint="Zobrazit nebo skrýt panel se zamícháním"
            active={scrambleVisible}
            onClick={() => setScrambleVisible((value) => !value)}
          />
          <div
            id="logo"
            className="mybutton"
            role="button"
            tabIndex={0}
            aria-label="Nápověda"
            title="Nápověda, slovníček pojmů a průvodce"
            onClick={() => openDialog("help")}
            onKeyDown={(event) => activateOnKeyboard(event, () => openDialog("help"))}
          >
            <div>
              <span>
                csTimer
                <br />
                <small className="logo-help">? nápověda</small>
              </span>
            </div>
          </div>
          <NavButton
            className="c4"
            label={
              <>
                SEZNAM
                <br />
                ČASŮ
              </>
            }
            icon={<List size={26} />}
            ariaLabel="Seznam časů"
            hint="Zobrazit nebo skrýt seznam časů a statistiky"
            active={statsVisible}
            onClick={() => setStatsVisible((value) => !value)}
          />
          <NavButton
            className="c5"
            label="PODPOŘIT"
            icon={<HeartHandshake size={26} />}
            ariaLabel="Podpořit projekt"
            hint="Podpořit původní projekt csTimer"
            onClick={() => openDialog("donate")}
          />
          <NavButton
            className="c6"
            label="NÁSTROJE"
            icon={<Wrench size={26} />}
            ariaLabel="Nástroje"
            hint="Nástroje – generátor zamíchání a rozložení časů"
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
            <HideButton label="Skrýt zamíchání" onClick={() => setScrambleVisible(false)} />
            <div className="title">
              <span className="scramble-controls">
                <select
                  aria-label="Kategorie zamíchání"
                  title="Kategorie zamíchání"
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
                  aria-label="Typ hlavolamu"
                  title="Typ hlavolamu"
                  value={scrambleType}
                  onChange={(event) => changeScrambleType(event.target.value)}
                >
                  {SCRAMBLE_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>{" "}
                <button
                  type="button"
                  className="scramble-settings"
                  aria-label="Nastavení zamíchání"
                  title="Nastavení zamíchání"
                  onClick={openScrambleOptions}
                >
                  <Settings size={14} aria-hidden="true" />
                </button>
              </span>{" "}
              <span className="scramble-navigation">
                <span
                  className="click"
                  role="button"
                  tabIndex={0}
                  title="Předchozí zamíchání"
                  onClick={previousScramble}
                  onKeyDown={(event) => activateOnKeyboard(event, previousScramble)}
                >
                  předchozí
                </span>
                {" / "}
                <span
                  className="click"
                  role="button"
                  tabIndex={0}
                  title="Další zamíchání"
                  onClick={nextScramble}
                  onKeyDown={(event) => activateOnKeyboard(event, nextScramble)}
                >
                  další
                </span>{" "}
                <Term name="scramble" below />
              </span>
            </div>
            <div
              id="scrambleTxt"
              className="noselect"
              role="button"
              tabIndex={0}
              title={copied ? "Zkopírováno!" : "Kliknutím zkopírujete zamíchání"}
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
          />
        )}

        {toolsVisible && (
          <div id="toolsDiv" className="mywindow">
            <HideButton label="Skrýt nástroje" onClick={() => setToolsVisible(false)} />
            <div className="tools-content">
              <span>Nástroj</span>
              <select
                aria-label="Nástroj"
                value={toolFunction}
                onChange={(event) => setToolFunction(event.target.value)}
              >
                <option value="scrgen">Generátor zamíchání</option>
                <option value="distribution">Rozložení časů</option>
              </select>
              {toolFunction === "scrgen" ? (
                <div className="tool-generator">
                  <label>
                    Počet zamíchání{" "}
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
                    value="Vygenerovat"
                    onClick={() =>
                      setToolScrambles(
                        Array.from({ length: toolCount }, () => generateScramble(scrambleType)),
                      )
                    }
                  />
                  <textarea
                    aria-label="Vygenerovaná zamíchání"
                    readOnly
                    rows={6}
                    value={toolScrambles.join("\n")}
                  />
                </div>
              ) : (
                <table className="table distribution-table">
                  <tbody>
                    <tr>
                      <th>čas</th>
                      <th>pokusy</th>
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

      {dialog === "welcome" && (
        <Dialog
          title="Vítejte v csTimeru"
          className="dialoglogo dialog-welcome"
          onClose={finishOnboarding}
          buttons={
            <>
              <input
                type="button"
                className="buttonOK"
                value="Spustit průvodce"
                autoFocus
                onClick={startTour}
              />
              <input
                type="button"
                className="buttonOK"
                value="Přeskočit"
                onClick={finishOnboarding}
              />
            </>
          }
        >
          <p>
            csTimer měří, jak rychle složíte Rubikovu kostku, a počítá vaše průměry podle pravidel{" "}
            <Term name="wca" below />.
          </p>
          <p>Chcete krátkého průvodce (4 kroky, asi 30 sekund)?</p>
          <p className="option-hint">Průvodce můžete kdykoli spustit znovu v Nápovědě.</p>
        </Dialog>
      )}

      {dialog === "options" && (
        <OptionsDialog
          settings={settings}
          initialQuery={optionsQuery}
          onChange={(update) => setSettings((value) => ({ ...value, ...update }))}
          onReset={() => setSettings(DEFAULT_SETTINGS)}
          onExport={() => openDialog("export")}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === "export" && (
        <Dialog
          title="Záloha dat (export / import)"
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
                value={exportCopied ? "Zkopírováno ✓" : "Kopírovat"}
                onClick={() => void copyBackup()}
              />
              <input type="button" className="buttonOK" value="Importovat" onClick={importBackup} />
            </>
          }
        >
          <label className="export-label" htmlFor="backup-code">
            Export: zkopírujte tento kód a uložte si ho. Import: vložte sem dříve uložený kód a
            klikněte na Importovat.
          </label>
          <textarea
            id="backup-code"
            value={backupText}
            onChange={(event) => {
              setBackupText(event.target.value);
              setImportError("");
            }}
            spellCheck={false}
          />
          {importError && (
            <p role="alert" className="import-error">
              {importError}
            </p>
          )}
        </Dialog>
      )}

      {dialog === "help" && (
        <Dialog
          title="Nápověda"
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
              <input
                type="button"
                className="buttonOK"
                value="Spustit průvodce znovu"
                onClick={startTour}
              />
            </>
          }
        >
          <h2>Jak začít</h2>
          <ol className="help-steps">
            <li>Zamíchejte kostku podle tahů v panelu Zamíchání.</li>
            <li>Podržte mezerník (na mobilu prst na čase). Čas zčervená a po chvíli zezelená.</li>
            <li>Pusťte mezerník – měření začne. Po složení stiskněte libovolnou klávesu.</li>
            <li>Čas se uloží do seznamu. Kliknutím na něj přidáte +2, DNF nebo ho smažete.</li>
          </ol>
          <h2>Slovníček pojmů</h2>
          <dl className="glossary">
            {Object.values(GLOSSARY).map((entry) => (
              <div key={entry.term} className="glossary-row">
                <dt>{entry.term}</dt>
                <dd>{entry.explanation}</dd>
              </div>
            ))}
          </dl>
          <p className="option-hint">
            Prototyp vychází z csTimeru verze 2026.11.01 –{" "}
            <a className="click" href="https://cstimer.net/" target="_blank" rel="noreferrer">
              původní web csTimer
            </a>
            .
          </p>
        </Dialog>
      )}

      {dialog === "donate" && (
        <Dialog
          title="PODPOŘIT"
          className="dialogdonate"
          onClose={() => setDialog(null)}
          buttons={
            <input type="button" className="buttonOK" value="OK" onClick={() => setDialog(null)} />
          }
        >
          <h2>Podpořte původní projekt csTimer</h2>
          <p>Vývoj csTimeru můžete podpořit na jeho původním webu.</p>
          <p>
            <a className="click" href="https://cstimer.net/" target="_blank" rel="noreferrer">
              Otevřít csTimer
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
              <input
                type="button"
                className="buttonOK"
                value="+2"
                title={GLOSSARY.plus2.explanation}
                onClick={() => updateSelectedPenalty("plus2")}
              />
              <input
                type="button"
                className="buttonOK"
                value="DNF"
                title={GLOSSARY.dnf.explanation}
                onClick={() => updateSelectedPenalty("dnf")}
              />
              <input
                type="button"
                className="buttonOK"
                value="Smazat"
                title="Smazat pokus (půjde vrátit tlačítkem Zpět)"
                onClick={deleteSelectedSolve}
              />
            </>
          }
        >
          <dl className="solve-details">
            <dt>Čas</dt>
            <dd>{solveDisplayTime(selectedSolve, precision)}</dd>
            <dt>Zamíchání</dt>
            <dd>{selectedSolve.scramble}</dd>
            <dt>Datum</dt>
            <dd>{new Date(selectedSolve.date).toLocaleString("cs-CZ")}</dd>
          </dl>
          <p className="option-hint">
            <strong>+2</strong> = penalizace 2 sekundy, <strong>DNF</strong> = nedokončený pokus.
            Opětovným kliknutím penalizaci zrušíte.
          </p>
        </Dialog>
      )}

      {tourStep !== null && (
        <Tour
          step={tourStep}
          onNext={() => setTourStep((step) => Math.min((step ?? 0) + 1, TOUR_STEPS.length - 1))}
          onBack={() => setTourStep((step) => Math.max((step ?? 0) - 1, 0))}
          onClose={finishOnboarding}
        />
      )}

      {undo && (
        <div className="undo-snackbar" role="status" aria-live="polite">
          <span>{undo.message}</span>
          <button type="button" onClick={runUndo}>
            Zpět
          </button>
        </div>
      )}
    </div>
  );
}
