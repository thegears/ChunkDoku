import { STORAGE_KEYS } from "./constants.js";
import { createDefaultMetaUpgrades, normalizeMetaUpgrades } from "./meta.js";
import { REGION_BY_ID } from "./regions.js";

const DEFAULT_SETTINGS = {
  theme: "slate",
  showErrors: true,
};

const DEFAULT_FLAGS = {
  tutorialSeen: false,
  bestChunks: 0,
  bestSolvedChunks: 0,
  bestMaxDist: 0,
  bestScore: 0,
  totalSolvedChunks: 0,
  metaCurrency: 0,
  metaUpgrades: createDefaultMetaUpgrades(),
  discoveredRegions: ["meadow_origin"],
};

function readJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn(`ChunkDoku okuma hatası (${key}):`, err);
    return null;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`ChunkDoku kayıt hatası (${key}):`, err);
  }
}

/* ---- Run Progress (cleared on New Game) ---- */
export function saveGameState(state) {
  const chunks = Array.from(state.chunks.values()).map((c) => ({
    cx: c.cx,
    cy: c.cy,
    index: c.index || 1,
    tier: c.tier || "standard",
    isBoss: Boolean(c.isBoss),
    solved: Boolean(c.solved),
    solvedAt: c.solvedAt || 0,
  }));

  const cells = [];
  for (const [key, cell] of state.cells.entries()) {
    cells.push([
      key,
      cell.value,
      cell.solution,
      cell.fixed ? 1 : 0,
      cell.notes ? Array.from(cell.notes) : [],
    ]);
  }

  writeJson(STORAGE_KEYS.progress, {
    version: 1,
    chunks,
    cells,
    selected: state.selected,
    hp: state.hp,
    maxHp: state.maxHp,
    energy: state.energy,
    combo: state.combo,
    maxCombo: state.maxCombo,
    maxDist: state.maxDist || 0,
    runNewRecord: Boolean(state.runNewRecord),
    runMetaEarned: state.runMetaEarned || 0,
    runDiscoveredRegions: Array.isArray(state.runDiscoveredRegions)
      ? state.runDiscoveredRegions
      : [],
    relics: Array.isArray(state.relics) ? state.relics.slice(0, 3) : [],
    shieldReady: Boolean(state.shieldReady),
    gameOver: Boolean(state.gameOver),
  });
}

export function loadGameState() {
  const data = readJson(STORAGE_KEYS.progress);
  if (!data || data.version !== 1 || !Array.isArray(data.chunks) || !Array.isArray(data.cells)) {
    return null;
  }
  return data;
}

export function clearGameState() {
  try {
    localStorage.removeItem(STORAGE_KEYS.progress);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function hasSavedRun() {
  const data = loadGameState();
  return Boolean(data && !data.gameOver && data.chunks.length > 0);
}

/* ---- Persistent Settings (preserved across New Game) ---- */
export function loadSettings() {
  const saved = readJson(STORAGE_KEYS.settings);
  if (!saved || typeof saved !== "object") return { ...DEFAULT_SETTINGS };
  return {
    theme: ["slate", "ocean", "light"].includes(saved.theme) ? saved.theme : "slate",
    showErrors: typeof saved.showErrors === "boolean" ? saved.showErrors : true,
  };
}

export function saveSettings(settings) {
  writeJson(STORAGE_KEYS.settings, {
    theme: settings.theme,
    showErrors: Boolean(settings.showErrors),
  });
}

/* ---- Persistent Flags, Records & Meta Progression (preserved across New Game) ---- */
export function loadFlags() {
  const saved = readJson(STORAGE_KEYS.flags);
  if (!saved || typeof saved !== "object") {
    return { ...DEFAULT_FLAGS, metaUpgrades: createDefaultMetaUpgrades() };
  }
  const rawRegions = Array.isArray(saved.discoveredRegions)
    ? saved.discoveredRegions
        .map((id) => (id === "origin_haven" ? "meadow_origin" : id))
        .filter((id) => REGION_BY_ID[id])
    : [];
  if (!rawRegions.includes("meadow_origin")) rawRegions.unshift("meadow_origin");

  return {
    tutorialSeen: Boolean(saved.tutorialSeen),
    bestChunks: Number.isFinite(saved.bestChunks)
      ? saved.bestChunks
      : Number.isFinite(saved.bestSolvedChunks)
        ? saved.bestSolvedChunks
        : 0,
    bestSolvedChunks: Number.isFinite(saved.bestSolvedChunks) ? saved.bestSolvedChunks : 0,
    bestMaxDist: Number.isFinite(saved.bestMaxDist) ? saved.bestMaxDist : 0,
    bestScore: Number.isFinite(saved.bestScore) ? saved.bestScore : 0,
    totalSolvedChunks: Number.isFinite(saved.totalSolvedChunks) ? saved.totalSolvedChunks : 0,
    metaCurrency: Number.isFinite(saved.metaCurrency) ? Math.max(0, Math.floor(saved.metaCurrency)) : 0,
    metaUpgrades: normalizeMetaUpgrades(saved.metaUpgrades),
    discoveredRegions: Array.from(new Set(rawRegions)),
  };
}

export function saveFlags(flags) {
  const safeRegions = Array.isArray(flags.discoveredRegions)
    ? Array.from(
        new Set(
          flags.discoveredRegions
            .map((id) => (id === "origin_haven" ? "meadow_origin" : id))
            .filter((id) => REGION_BY_ID[id])
        )
      )
    : ["meadow_origin"];
  if (!safeRegions.includes("meadow_origin")) safeRegions.unshift("meadow_origin");

  writeJson(STORAGE_KEYS.flags, {
    tutorialSeen: Boolean(flags.tutorialSeen),
    bestChunks: Math.max(0, Math.floor(flags.bestChunks || 0)),
    bestSolvedChunks: Math.max(0, Math.floor(flags.bestSolvedChunks || 0)),
    bestMaxDist: Math.max(0, Math.floor(flags.bestMaxDist || 0)),
    bestScore: Math.max(0, Math.floor(flags.bestScore || 0)),
    totalSolvedChunks: Math.max(0, Math.floor(flags.totalSolvedChunks || 0)),
    metaCurrency: Math.max(0, Math.floor(flags.metaCurrency || 0)),
    metaUpgrades: normalizeMetaUpgrades(flags.metaUpgrades),
    discoveredRegions: safeRegions,
  });
}
