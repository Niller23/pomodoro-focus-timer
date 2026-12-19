// Usability improvements from the heuristic evaluation (doporučení 1–5):
// glossary of csTimer terms, settings metadata with basic/advanced levels and search,
// and the steps of the first-visit guided tour.

export interface GlossaryEntry {
  term: string;
  explanation: string;
}

export const GLOSSARY = {
  ao5: {
    term: "ao5",
    explanation:
      "Průměr z posledních 5 pokusů. Nejlepší a nejhorší čas se nezapočítá (pravidla WCA).",
  },
  ao12: {
    term: "ao12",
    explanation:
      "Průměr z posledních 12 pokusů. Nejlepší a nejhorší čas se nezapočítá (pravidla WCA).",
  },
  mean: {
    term: "průměr",
    explanation: "Aritmetický průměr všech platných pokusů v této session.",
  },
  best: {
    term: "nejlepší",
    explanation: "Nejrychlejší platný čas v této session.",
  },
  dnf: {
    term: "DNF",
    explanation:
      "Did Not Finish – pokus nebyl dokončen. Nezapočítává se jako platný čas a zhoršuje průměr.",
  },
  plus2: {
    term: "+2",
    explanation:
      "Penalizace +2 sekundy, např. když kostka po zastavení času nebyla úplně dotočená.",
  },
  session: {
    term: "session",
    explanation: "Samostatná sada pokusů se vlastními statistikami, např. zvlášť pro 3x3 a 2x2.",
  },
  scramble: {
    term: "zamíchání",
    explanation:
      "Posloupnost tahů ve standardní notaci WCA (R, U', F2…), podle které kostku před pokusem zamícháte.",
  },
  wca: {
    term: "WCA",
    explanation: "World Cube Association – organizace, která pořádá oficiální soutěže.",
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY;

export type OptionLevel = "basic" | "advanced";

export type OptionId =
  | "showAverages"
  | "timerSize"
  | "scrambleSize"
  | "theme"
  | "hideWhenTiming"
  | "useMouse"
  | "useMilliseconds";

export interface OptionDefinition {
  id: OptionId;
  label: string;
  description: string;
  section: string;
  level: OptionLevel;
  keywords: string[];
}

export const OPTION_DEFINITIONS: OptionDefinition[] = [
  {
    id: "showAverages",
    label: "Zobrazovat průměry ao5 a ao12 pod časem",
    description: "Pod velkým časem se ukazuje průměr posledních 5 a 12 pokusů.",
    section: "Zobrazení",
    level: "basic",
    keywords: ["statistiky", "average"],
  },
  {
    id: "timerSize",
    label: "Velikost času",
    description: "Jak velký je čas uprostřed obrazovky.",
    section: "Zobrazení",
    level: "basic",
    keywords: ["písmo", "font", "časovač"],
  },
  {
    id: "theme",
    label: "Barevné téma",
    description: "Barvy celé aplikace (výchozí, tmavé nebo modré).",
    section: "Zobrazení",
    level: "basic",
    keywords: ["barva", "vzhled", "tmavý", "dark", "color"],
  },
  {
    id: "scrambleSize",
    label: "Velikost zamíchání",
    description: "Velikost písma tahů zamíchání nahoře.",
    section: "Zamíchání",
    level: "basic",
    keywords: ["scramble", "písmo", "font"],
  },
  {
    id: "hideWhenTiming",
    label: "Při měření skrýt ostatní prvky",
    description: "Během měření zůstane na obrazovce jen čas, aby vás nic nerozptylovalo.",
    section: "Časovač",
    level: "advanced",
    keywords: ["skrýt", "soustředění"],
  },
  {
    id: "useMouse",
    label: "Spouštět časovač myší nebo dotykem",
    description: "Časovač lze ovládat i podržením kliknutí nebo prstu na čase, nejen mezerníkem.",
    section: "Časovač",
    level: "advanced",
    keywords: ["myš", "dotyk", "mobil", "touch", "ovládání"],
  },
  {
    id: "useMilliseconds",
    label: "Zobrazovat milisekundy",
    description: "Časy se zobrazí na tisíciny sekundy místo setin.",
    section: "Časovač",
    level: "advanced",
    keywords: ["přesnost", "tisíciny", "desetinná místa"],
  },
];

export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * With an empty query, returns the options of the chosen level.
 * With a query, searches all options (both levels) by label, description, section and keywords,
 * ignoring diacritics, so „zamichani“ also finds „Zamíchání“.
 */
export function filterOptions(
  options: OptionDefinition[],
  query: string,
  level: OptionLevel,
): OptionDefinition[] {
  const needle = normalizeSearch(query);
  if (!needle) return options.filter((option) => option.level === level);
  return options.filter((option) =>
    normalizeSearch(
      [option.label, option.description, option.section, ...option.keywords].join(" "),
    ).includes(needle),
  );
}

export interface TourStep {
  target: string;
  title: string;
  text: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    target: "#lcd",
    title: "1/4 Časovač",
    text: "Podržte mezerník (na mobilu prst na čase). Až čas zezelená, pusťte – měření začne. Libovolnou klávesou ho zastavíte.",
  },
  {
    target: "#scrambleDiv",
    title: "2/4 Zamíchání",
    text: "Podle těchto tahů kostku před pokusem zamíchejte. Typ hlavolamu vyberete v rozbalovacím seznamu.",
  },
  {
    target: "#stats",
    title: "3/4 Seznam časů a statistiky",
    text: "Tady jsou všechny pokusy a průměry. Kliknutím na čas přidáte penalizaci +2 nebo DNF. Najetím na podtrženou zkratku zobrazíte její vysvětlení.",
  },
  {
    target: "#leftbar",
    title: "4/4 Menu",
    text: "Nastavení, záloha dat, nástroje a nápověda. Průvodce můžete kdykoli spustit znovu v Nápovědě (logo csTimer).",
  },
];

export const ONBOARDING_STORAGE_KEY = "cstimer-onboarding-done";

export function solveCountLabel(count: number): string {
  if (count === 1) return "1 pokus";
  if (count >= 2 && count <= 4) return `${count} pokusy`;
  return `${count} pokusů`;
}
