import { STORAGE_KEYS } from "./constants.js";
import { detectDefaultLanguage } from "./i18n.js";
import { createDefaultMetaUpgrades, normalizeMetaUpgrades } from "./meta.js";
import { REGION_BY_ID } from "./regions.js";

const SETTINGS_KEY = "chunkdoku_settings";
const FREE_EXPLORE_KEY = "chunkdoku_free_v1";

function createDefaultDailyState() {
  return {
    dateKey: "",
    completed: false,
    elapsedSeconds: 0,
    streak: 0,
    lastCompletedDate: "",
    rewardClaimedDate: "",
  };
}

function normalizeDailyState(raw) {
  const d = createDefaultDailyState();
  if (!raw || typeof raw !== "object") return d;
  return {
    dateKey: typeof raw.dateKey === "string" ? raw.dateKey : "",
    completed: Boolean(raw.completed),
    elapsedSeconds: Number.isFinite(raw.elapsedSeconds) ? Math.max(0, Math.floor(raw.elapsedSeconds)) : 0,
    streak: Number.isFinite(raw.streak) ? Math.max(0, Math.floor(raw.streak)) : 0,
    lastCompletedDate: typeof raw.lastCompletedDate === "string" ? raw.lastCompletedDate : "",
    rewardClaimedDate: typeof raw.rewardClaimedDate === "string" ? raw.rewardClaimedDate : "",
  };
}

function getDefaultSettings() {
  return {
    language: detectDefaultLanguage(),
    theme: "slate",
    soundEnabled: true,
    ambientEnabled: false,
    volume: 70,
    hapticsEnabled: true,
    autoDimDigits: true,
    showTimer: true,
    showErrors: true,
    bgEffects: true,
  };
}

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
  unlockedAchievements: [],
  dailyState: createDefaultDailyState(),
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

function serializeRun(state) {
  const chunks = Array.from(state.chunks.values()).map((c) => ({
    cx: c.cx,
    cy: c.cy,
    x0: c.x0,
    y0: c.y0,
    size: c.size,
    boxRows: c.boxRows,
    boxCols: c.boxCols,
    frameColor: c.frameColor || null,
    modifier: c.modifier || null,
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

  return {
    version: 2,
    chunks,
    cells,
    selected: state.selected,
    hp: state.hp,
    maxHp: state.maxHp,
    energy: state.energy,
    combo: state.combo,
    maxCombo: state.maxCombo,
    maxDist: state.maxDist || 0,
    elapsedSeconds: state.elapsedSeconds || 0,
    runNewRecord: Boolean(state.runNewRecord),
    runMetaEarned: state.runMetaEarned || 0,
    runDiscoveredRegions: Array.isArray(state.runDiscoveredRegions)
      ? state.runDiscoveredRegions
      : [],
    canExpand: Boolean(state.canExpand),
    discoveredSlots: state.discoveredSlots ? Array.from(state.discoveredSlots) : [],
    freeHintsRemaining: Number.isFinite(state.freeHintsRemaining)
      ? Math.max(0, Math.floor(state.freeHintsRemaining))
      : 1,
    hintsUsed: Number.isFinite(state.hintsUsed) ? Math.max(0, Math.floor(state.hintsUsed)) : 0,
    relics: Array.isArray(state.relics) ? state.relics.slice(0, 3) : [],
    relicLevels: state.relicLevels && typeof state.relicLevels === "object" ? { ...state.relicLevels } : {},
    shieldCharges: Number.isFinite(state.shieldCharges) ? Math.max(0, Math.floor(state.shieldCharges)) : 0,
    runFlawlessStreak: Number.isFinite(state.runFlawlessStreak) ? Math.max(0, Math.floor(state.runFlawlessStreak)) : 0,
    tempBuffs: Array.isArray(state.tempBuffs) ? state.tempBuffs.slice() : [],
    tempShieldReady: Boolean(state.tempShieldReady),
    tempFreeHints: Number.isFinite(state.tempFreeHints) ? Math.max(0, Math.floor(state.tempFreeHints)) : 0,
    tempEnergyMult: state.tempEnergyMult === 2 ? 2 : 1,
    shieldReady: Boolean(state.shieldReady),
    gameOver: Boolean(state.gameOver),
  };
}

/* ---- Run Progress (cleared on New Game) ---- */
export function saveGameState(state) {
  writeJson(STORAGE_KEYS.progress, serializeRun(state));
}

export function saveFreeExploreState(state) {
  writeJson(FREE_EXPLORE_KEY, serializeRun(state));
}

export function loadFreeExploreState() {
  const data = readJson(FREE_EXPLORE_KEY);
  if (!data || data.version !== 2 || !Array.isArray(data.chunks) || !Array.isArray(data.cells)) {
    return null;
  }
  return data;
}

export function clearFreeExploreState() {
  try {
    localStorage.removeItem(FREE_EXPLORE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadGameState() {
  const data = readJson(STORAGE_KEYS.progress);
  if (!data || data.version !== 2 || !Array.isArray(data.chunks) || !Array.isArray(data.cells)) {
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

/* ---- Persistent Settings (stored separately under `chunkdoku_settings`) ---- */
export function loadSettings() {
  const defaults = getDefaultSettings();
  const saved = readJson(SETTINGS_KEY) || readJson(STORAGE_KEYS.settings);
  if (!saved || typeof saved !== "object") return defaults;
  return {
    language: saved.language === "en" || saved.language === "tr" ? saved.language : defaults.language,
    theme: ["slate", "ocean", "light"].includes(saved.theme) ? saved.theme : defaults.theme,
    soundEnabled: typeof saved.soundEnabled === "boolean" ? saved.soundEnabled : defaults.soundEnabled,
    ambientEnabled: typeof saved.ambientEnabled === "boolean" ? saved.ambientEnabled : defaults.ambientEnabled,
    volume: Number.isFinite(saved.volume) ? Math.max(0, Math.min(100, Math.round(saved.volume))) : defaults.volume,
    hapticsEnabled: typeof saved.hapticsEnabled === "boolean" ? saved.hapticsEnabled : defaults.hapticsEnabled,
    autoDimDigits: typeof saved.autoDimDigits === "boolean" ? saved.autoDimDigits : defaults.autoDimDigits,
    showTimer: typeof saved.showTimer === "boolean" ? saved.showTimer : defaults.showTimer,
    showErrors: typeof saved.showErrors === "boolean" ? saved.showErrors : defaults.showErrors,
    bgEffects: typeof saved.bgEffects === "boolean" ? saved.bgEffects : defaults.bgEffects,
  };
}

export function saveSettings(settings) {
  const payload = {
    language: settings.language === "en" ? "en" : "tr",
    theme: ["slate", "ocean", "light"].includes(settings.theme) ? settings.theme : "slate",
    soundEnabled: Boolean(settings.soundEnabled),
    ambientEnabled: Boolean(settings.ambientEnabled),
    volume: Number.isFinite(settings.volume) ? Math.max(0, Math.min(100, Math.round(settings.volume))) : 70,
    hapticsEnabled: Boolean(settings.hapticsEnabled),
    autoDimDigits: Boolean(settings.autoDimDigits),
    showTimer: Boolean(settings.showTimer),
    showErrors: Boolean(settings.showErrors),
    bgEffects: Boolean(settings.bgEffects),
  };
  writeJson(SETTINGS_KEY, payload);
  writeJson(STORAGE_KEYS.settings, payload);
}

export function clearAllStorage() {
  try {
    localStorage.removeItem(STORAGE_KEYS.progress);
    localStorage.removeItem(FREE_EXPLORE_KEY);
    localStorage.removeItem(STORAGE_KEYS.settings);
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(STORAGE_KEYS.flags);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

/* ---- Persistent Flags, Records & Meta Progression (preserved across New Game) ---- */
export function loadFlags() {
  const saved = readJson(STORAGE_KEYS.flags);
  if (!saved || typeof saved !== "object") {
    return {
      ...DEFAULT_FLAGS,
      metaUpgrades: createDefaultMetaUpgrades(),
      dailyState: createDefaultDailyState(),
    };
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
    unlockedAchievements: Array.isArray(saved.unlockedAchievements)
      ? Array.from(new Set(saved.unlockedAchievements.filter((id) => typeof id === "string")))
      : [],
    dailyState: normalizeDailyState(saved.dailyState),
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
    unlockedAchievements: Array.isArray(flags.unlockedAchievements)
      ? Array.from(new Set(flags.unlockedAchievements.filter((id) => typeof id === "string")))
      : [],
    dailyState: normalizeDailyState(flags.dailyState),
  });
}
