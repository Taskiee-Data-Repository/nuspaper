// Accuracy checks done by ordinary code. AI is not trusted to check its own figures.

export type Label = 'fact' | 'analysis' | 'forecast';
export type Sentence = { text: string; label: Label; sources: number[] };
export type Passage = { id: number; articleId: string; publisher: string; text: string };
export type Dropped = { text: string; reason: string };

const UNITS: [RegExp, string][] = [
  [/^(lakh crore|trillion|tn)\b/i, 'trillion'], [/^(crores?|cr)\b/i, 'crore'], [/^(lakhs?|lacs?)\b/i, 'lakh'],
  [/^(billion|bn)\b/i, 'billion'], [/^(million|mn|m)\b/i, 'million'], [/^(%|per ?cent\b|percentage points?\b)/i, '%'],
  [/^(basis points?|bps)\b/i, 'bps'],
];
const WORD_NUMBERS: Record<string, string> = {
  two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  second: '2', third: '3', fourth: '4', fifth: '5', twice: '2', double: '2', doubled: '2', half: '0.5', halved: '0.5',
};

/** "open" marks a bare figure, such as a table cell, whose unit is given somewhere else. */
export function findNumbers(s: string): { value: string; unit: string; text: string; open?: boolean }[] {
  const out: { value: string; unit: string; text: string; open?: boolean }[] = [];
  const clean = s.replace(/(\d),(?=\d)/g, '$1');
  // Letters glued to a digit (Q3, G20, 5G) are names, not quantities.
  for (const m of clean.matchAll(/(?<![A-Za-z\d.])(\d+(?:\.\d+)?)(?![\d])/g)) {
    const rest = clean.slice(m.index! + m[0].length).replace(/^[\s-]+/, '');
    // In "5 to 6 per cent" the unit belongs to both figures.
    const after = rest.replace(/^(?:(?:to|and|or|from|against|–|—|,)\s*(?:[₹$]|Rs\.?)?\s*\d+(?:\.\d+)?[\s-]*)+/i, '');
    const unit = UNITS.find(([re]) => re.test(rest) || re.test(after))?.[1] ?? '';
    const open = !unit && /^(\s*$|[ \t]*\n|[ \t]{2,})/.test(clean.slice(m.index! + m[0].length));
    if (!unit && /^[A-Za-z]/.test(clean[m.index! + m[0].length] ?? '') && !/^(st|nd|rd|th)\b/.test(clean.slice(m.index! + m[0].length))) continue;
    out.push({ value: String(parseFloat(m[1])), unit, text: m[0] + (unit ? ` ${unit}` : ''), open });
  }
  for (const m of clean.toLowerCase().matchAll(/\b[a-z]+\b/g)) if (WORD_NUMBERS[m[0]]) out.push({ value: WORD_NUMBERS[m[0]], unit: '', text: m[0] });
  return out;
}

const MONTH = /\b(january|february|march|april|june|july|august|september|october|november|december)\b/gi;
const DAY = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi;
const ORDINARY = new Set('The This That These Those It Its A An In On At By For From With As If But And Or While When Where Which Who What Why How After Before Because Since Although However Meanwhile India Indian Nuspaper They He She We You Their His Her No Not One Under Over Also According Any Some Many Most More Both Each Such There Here Other Another New Rs INR CEO CFO'.split(' '));

/** Returns a plain reason when a sentence is not backed by its passages, or null when it passes. */
export function findProblem(s: Sentence, passages: Passage[]): string | null {
  const cited = passages.filter((p) => s.sources.includes(p.id));
  if (s.label === 'fact' && !cited.length) return 'No source passage was given for this fact';
  const source = (s.label === 'fact' ? cited : passages).map((p) => p.text).join('\n');
  const have = findNumbers(source);
  for (const n of findNumbers(s.text)) {
    const same = have.filter((h) => h.value === n.value);
    if (!same.length) {
      // Loose number words ("half of buyers", "second") only matter in facts.
      if (s.label !== 'fact' && WORD_NUMBERS[n.text]) continue;
      return `"${n.text}" is not in the source`;
    }
    if (n.unit && !same.some((h) => h.unit === n.unit || h.open)) return `The source uses a different unit for ${n.value}`;
  }
  const low = source.toLowerCase();
  for (const re of [MONTH, DAY]) for (const m of s.text.matchAll(re)) {
    if (!low.includes(m[0].toLowerCase()) && !new RegExp(`\\b${m[0].slice(0, 3).toLowerCase()}\\b`).test(low)) return `"${m[0]}" is not in the source`;
  }
  if (s.label === 'fact') {
    const known = new Set(low.split(/[^\p{L}\p{N}]+/u));
    const words = [...s.text.matchAll(/(?<=[^.!?:]\s)([A-Z][\p{L}\p{N}]+)/gu)].map((m) => m[1]);
    const strange = words.find((w) => !ORDINARY.has(w) && !known.has(w.toLowerCase()) && !known.has(w.toLowerCase().replace(/s$/, '')));
    if (strange) return `The name "${strange}" is not in the source`;
  }
  return null;
}

export function keepSupported(list: Sentence[], passages: Passage[], dropped: Dropped[]): Sentence[] {
  return list.filter((s) => {
    const reason = findProblem(s, passages);
    if (reason && !dropped.some((d) => d.text === s.text)) dropped.push({ text: s.text, reason });
    return !reason;
  });
}

const ABBR = /\b(?:Mr|Mrs|Ms|Dr|Rs|No|Ltd|Inc|Co|Corp|St|vs|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|U\.S|U\.K|i\.e|e\.g)\.$/;
export function splitSentences(body: string): string[] {
  const out: string[] = [];
  for (const para of body.split(/\n+/)) {
    let start = 0;
    for (const m of para.matchAll(/[.!?]["”’)]*\s+(?=["“‘(₹]?[A-Z0-9])/g)) {
      const end = m.index! + m[0].length;
      if (ABBR.test(para.slice(start, m.index! + 1))) continue;
      out.push(para.slice(start, end).trim());
      start = end;
    }
    const last = para.slice(start).trim();
    if (last) out.push(last);
  }
  return out.filter((x) => x.length > 2);
}

export const ADVICE = /\b(should|shall|must|can)\s+(i|we)\s+(buy|sell|invest|hold|exit|book profits?|subscribe|apply)\b|\b(which|what|best|good)\b[^?.]{0,40}\b(stocks?|shares?|funds?|ipos?)\b[^?.]{0,25}\b(buy|sell|invest|pick)|\b(target price|price target|multibagger)\b|\bis it (a )?(good|right|safe)( time| idea)? to (buy|sell|invest)\b/i;
