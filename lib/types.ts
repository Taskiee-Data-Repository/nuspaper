import type { Dropped, Sentence } from './check';

export const QUESTIONS = [
  ['happened', 'What happened?'], ['why', 'Why did it happen?'], ['matters', 'Why does it matter?'], ['affected', 'Who is affected?'],
  ['benefits', 'Who benefits?'], ['loses', 'Who loses?'], ['next', 'What happens next?'], ['watch', 'What should I watch?'],
] as const;
export const LEVELS = [['beginner', 'Beginner'], ['student', 'Student'], ['mba', 'MBA'], ['finance', 'Finance'], ['data', 'Data']] as const;
export type QuestionKey = (typeof QUESTIONS)[number][0];
export type LevelKey = (typeof LEVELS)[number][0];
export const MAP_LEVELS: LevelKey[] = ['beginner', 'student', 'mba'];

export type Effect = { id: number; parent: number; title: string; detail: string; kind: 'stated' | 'possible'; sources: number[] };
export type PassageRef = { id: number; articleId: string; publisher: string; text: string };
export type Section = { heading: string; sentences: Sentence[] };
export type Analysis = {
  v: 2;
  points: Sentence[];
  article: Section[];
  answers: Record<QuestionKey, Sentence[]>;
  levels: Record<LevelKey, Sentence[]>;
  change: { what: string; before: string; after: string } | null;
  map: { root: string; fromPublisher: boolean; effects: Effect[] } | null;
  passages: PassageRef[];
  dropped: Dropped[];
  thin: boolean;
};
export type Comparison = {
  rows: { kind: 'match' | 'softer' | 'stronger' | 'unsupported'; publisher: string; newsly: string; why: string }[];
  leftOut: { publisher: string; why: string }[];
};
export type Answer = { found: boolean; sentences: Sentence[]; passages: (PassageRef & { storyId: string; headline: string })[]; note?: string };
export type AnalysisRow = {
  id: string; story_id: string; status: 'working' | 'unreviewed' | 'approved' | 'removed'; provider: string | null; model: string | null;
  payload: Analysis; comparison: Comparison | null; source_fingerprint: string; started_at: string;
};
