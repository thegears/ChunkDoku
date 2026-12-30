import { DEFAULT_CLUES_TO_REMOVE } from "./constants.js";
import { REGIONS } from "./regions.js";

const DAILY_SIZE = 9;

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getYesterdayKey(date = new Date()) {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() - 1);
  return getTodayKey(copy);
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyRegion(dateKey = getTodayKey()) {
  const h = hashString(`daily-region:${dateKey}`);
  return REGIONS[h % REGIONS.length] || REGIONS[0];
}

function seededShuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a deterministic 9x9 Sudoku puzzle for a given YYYY-MM-DD date key.
 * Every player receives the exact same board on the same day.
 */
export function generateDailyPuzzle(dateKey = getTodayKey(), cluesToRemove = DEFAULT_CLUES_TO_REMOVE) {
  const rng = createSeededRng(hashString(`chunkdoku-daily:${dateKey}`));

  // Start from a valid base Latin-Sudoku pattern and apply deterministic band/stack/digit permutations
  const base = (r, c) => (r * 3 + Math.floor(r / 3) + c) % 9;
  const digits = seededShuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);

  const rowOrder = [];
  for (const band of seededShuffle([0, 1, 2], rng)) {
    for (const r of seededShuffle([0, 1, 2], rng)) {
      rowOrder.push(band * 3 + r);
    }
  }
  const colOrder = [];
  for (const stack of seededShuffle([0, 1, 2], rng)) {
    for (const c of seededShuffle([0, 1, 2], rng)) {
      colOrder.push(stack * 3 + c);
    }
  }

  const solution = Array.from({ length: DAILY_SIZE }, (_, r) =>
    Array.from({ length: DAILY_SIZE }, (_, c) => digits[base(rowOrder[r], colOrder[c])])
  );

  const puzzle = solution.map((row) => row.slice());
  const positions = [];
  for (let r = 0; r < DAILY_SIZE; r++) {
    for (let c = 0; c < DAILY_SIZE; c++) {
      positions.push([r, c]);
    }
  }
  seededShuffle(positions, rng);

  const targetRemovals = Math.min(cluesToRemove, 54);
  for (let i = 0; i < targetRemovals; i++) {
    const [r, c] = positions[i];
    puzzle[r][c] = 0;
  }

  return { solution, puzzle, region: getDailyRegion(dateKey) };
}

export function formatDailyShareText({ dateKey, region, elapsedSeconds = 0, streak = 1, lang = "tr" }) {
  const s = Math.max(0, Math.floor(elapsedSeconds || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  const rName = region ? `${region.icon || "◈"} ${region.name}` : "◈ ChunkDoku";
  const label = lang === "en" ? "Streak" : "Seri";
  return `ChunkDoku ${dateKey}\n${rName}\n⏱ ${mm}:${ss} · 🔥 ${label}: ${streak}\n🟩🟩🟩\n🟩🟩🟩\n🟩🟩🟩`;
}
