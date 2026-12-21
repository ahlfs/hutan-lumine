export interface ScoreEntry {
  name: string;
  score: number;
  level: string;
  at: number;
}

export const RECORDS_KEY = 'hutan-lumina.records.v1';

export type RecordsMap = Record<string, ScoreEntry[]>;

const MAX_PER_LEVEL = 10;
const MAX_NAME_LEN = 12;
const DEFAULT_NAME = 'ANON';

function normalizeName(name: string): string {
  const trimmed = String(name ?? '').trim().slice(0, MAX_NAME_LEN).trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_NAME;
}

function isEntry(v: unknown): v is ScoreEntry {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Partial<ScoreEntry>;
  return typeof e.name === 'string' && typeof e.score === 'number' && Number.isFinite(e.score) && typeof e.level === 'string';
}

function byScoreDesc(a: ScoreEntry, b: ScoreEntry): number {
  return b.score - a.score;
}

function sanitize(raw: unknown): RecordsMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: RecordsMap = {};
  for (const [level, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const entries = value
      .filter(isEntry)
      .map((e) => ({ ...e, at: typeof e.at === 'number' ? e.at : 0 }))
      .sort(byScoreDesc)
      .slice(0, MAX_PER_LEVEL);
    if (entries.length > 0) out[level] = entries;
  }
  return out;
}

export function loadRecords(storage: Storage): RecordsMap {
  let raw: string | null = null;
  try {
    raw = storage.getItem(RECORDS_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    return sanitize(JSON.parse(raw));
  } catch {
    return {};
  }
}

function persist(storage: Storage, records: RecordsMap): void {
  try {
    storage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // storage penuh / tidak tersedia: riwayat hanya gagal tersimpan, bukan crash
  }
}

export function saveScore(storage: Storage, level: string, name: string, score: number): ScoreEntry[] {
  const records = loadRecords(storage);
  const entry: ScoreEntry = {
    name: normalizeName(name),
    score: Number.isFinite(score) ? score : 0,
    level,
    at: Date.now(),
  };
  const list = [...(records[level] ?? []), entry].sort(byScoreDesc).slice(0, MAX_PER_LEVEL);
  records[level] = list;
  persist(storage, records);
  return list;
}

export function bestScore(storage: Storage, level: string): number {
  const list = loadRecords(storage)[level] ?? [];
  return list.reduce((best, e) => Math.max(best, e.score), 0);
}
