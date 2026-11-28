export interface ImportElement {
  id: string;
  kind: 'driver' | 'constructor';
  /** 3-letter code (drivers). */
  code?: string;
  name: string;
}

export interface ImportResult {
  salaries: Record<string, number>;
  /** Lines with a salary but no recognised name, or a name and no salary. */
  unmatched: string[];
}

// Common names GridRival and the press use that differ from the Jolpica constructor names.
const ALIASES: Record<string, string[]> = {
  rb: ['racing bulls', 'visa cash app', 'vcarb'],
  red_bull: ['red bull racing'],
  sauber: ['kick sauber', 'stake'],
  audi: ['audi f1'],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** £ amounts like "£23.4M", "23.4m", "23.4" between 0 and 40; a £ or M marker beats a bare number on the same line. */
function salaryIn(line: string): number | undefined {
  const marked = /£\s*(\d{1,2}(?:[.,]\d{1,2})?)|(\d{1,2}(?:[.,]\d{1,2})?)\s*m\b/i.exec(line);
  const bare = /(?<![\w.])(\d{1,2}[.,]\d{1,2})(?![\w.])/.exec(line);
  const raw = marked ? (marked[1] ?? marked[2]) : bare?.[1];
  if (!raw) return undefined;
  const value = Number(raw.replace(',', '.'));
  return value > 0 && value <= 40 ? value : undefined;
}

/**
 * Parse salaries pasted from the GridRival site/app. Each line is matched to a driver (full name, surname or code)
 * or a constructor (name or alias); drivers win when a line names both. The salary may sit on the same line or the
 * next line(s), as when a card layout is copied.
 */
export function parseSalaries(text: string, elements: ImportElement[]): ImportResult {
  const keys: { re: RegExp; id: string; driver: boolean; len: number; exactCase?: boolean }[] = [];
  for (const e of elements) {
    const words = new Set<string>([norm(e.name), norm(e.id.replace(/_/g, ' '))]);
    if (e.kind === 'driver') words.add(norm(e.name.split(' ').at(-1)!));
    else {
      words.add(norm(e.name.replace(/\bf1 team\b/i, '').trim()));
      for (const a of ALIASES[e.id] ?? []) words.add(a);
    }
    for (const w of words) if (w.length >= 3) keys.push({ re: new RegExp(`\\b${escape(w)}\\b`), id: e.id, driver: e.kind === 'driver', len: w.length });
    if (e.code) keys.push({ re: new RegExp(`\\b${escape(e.code)}\\b`), id: e.id, driver: true, len: 3, exactCase: true });
  }

  const find = (line: string) => {
    const lower = norm(line);
    // Codes match case-sensitively so "ALO" in a line counts but the word "also" does not.
    const hits = keys.filter((k) => k.re.test(k.exactCase ? line : lower));
    hits.sort((a, b) => Number(b.driver) - Number(a.driver) || b.len - a.len);
    return hits[0];
  };

  const salaries: Record<string, number> = {};
  const unmatched: string[] = [];
  let pending: { id: string; line: string; driver: boolean } | undefined;
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const hit = find(line);
    const id = hit?.id;
    const salary = salaryIn(line);
    // A bare team line under a driver card is context, not a new element.
    if (hit && !hit.driver && salary === undefined && pending?.driver) continue;
    if (id) {
      if (pending) unmatched.push(pending.line);
      pending = undefined;
      if (salary !== undefined) salaries[id] = salary;
      else pending = { id, line, driver: hit.driver };
    } else if (salary !== undefined) {
      if (pending) salaries[pending.id] = salary;
      else unmatched.push(line);
      pending = undefined;
    }
  }
  if (pending) unmatched.push(pending.line);
  return { salaries, unmatched };
}
