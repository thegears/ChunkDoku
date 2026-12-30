export const CHUNK_SIZE = 10; // Default/max chunk dimension (Gizli Easter egg is 10x10)
export const BOX_SIZE = 2;
export const STEP = 6; // Legacy spacing used only by background region Voronoi scale
export const CELL_SIZE = 48; // Base world-space pixels per cell

// Variable even-dimension Sudoku specs (2x2, 4x4, 6x6, 8x8, and secret 10x10)
export const CHUNK_SPECS = {
  2: { size: 2, boxRows: 1, boxCols: 2, bridge: 1 },
  4: { size: 4, boxRows: 2, boxCols: 2, bridge: 2 },
  6: { size: 6, boxRows: 2, boxCols: 3, bridge: 2 },
  8: { size: 8, boxRows: 2, boxCols: 4, bridge: 2 },
  9: { size: 9, boxRows: 3, boxCols: 3, bridge: 3 },
  10: { size: 10, boxRows: 2, boxCols: 5, bridge: 2 },
};

export function getChunkSpec(size) {
  return CHUNK_SPECS[size] || CHUNK_SPECS[8];
}

export function getBridgeSize(sizeA, sizeB) {
  return Math.min(2, Math.floor(Math.min(sizeA, sizeB) / 2));
}

export function getChunkSizeForIndex(index, cx = 0, cy = 0) {
  const dist = Math.hypot(cx, cy);
  if (index <= 1) return 2;
  if (index <= 3 && dist < 2.5) return 4;
  if (index <= 6 && dist < 4) return 6;
  return 8;
}

// 4 diagonal directions where neighbor chunks share a corner bridge (1x1 for 2x2, 2x2 for 4/6/8)
export const NEIGHBOR_DIRS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export const TAP_THRESHOLD = 6; // px
export const MIN_ZOOM = 0.28;
export const MAX_ZOOM = 2.6;
export const STARTER_CLUES_TO_REMOVE = 14; // Fast, breezy (0,0) starter chunk
export const DEFAULT_CLUES_TO_REMOVE = 38;
export const BOSS_CLUES_TO_REMOVE = 50;
export const MAX_CLUES_TO_REMOVE = 58;
export const BOSS_EVERY = 5;
export const TRANSITION_FAILSAFE_MS = 800;
export const DEFAULT_MAX_HP = 3;

// High-contrast outer frame palette so adjacent chunks never share the same border color
export const CHUNK_FRAME_PALETTE = [
  "#38bdf8", // cyan
  "#f59e0b", // amber
  "#c084fc", // violet
  "#34d399", // emerald
  "#fb7185", // coral
  "#a3e635", // lime
  "#22d3ee", // aqua
  "#f97316", // orange
];

export const ZONE_TIERS = {
  standard: {
    id: "standard",
    label: "Sıradan",
    rarity: "common",
    size: 2,
    badge: "2×2 · Sıradan",
    cluesToRemove: 2,
    reward: 30,
    metaReward: 10,
    relicChance: 0.45,
    border: "#94a3b8",
    glow: "rgba(148, 163, 184, 0.24)",
    ghostBg: "rgba(148, 163, 184, 0.08)",
    ghostBgHover: "rgba(148, 163, 184, 0.18)",
    badgeText: "#0d1117",
  },
  medium: {
    id: "medium",
    label: "Sıradışı",
    rarity: "uncommon",
    size: 4,
    badge: "4×4 · Sıradışı",
    cluesToRemove: 6,
    reward: 60,
    metaReward: 18,
    relicChance: 0.65,
    border: "#34d399",
    glow: "rgba(52, 211, 153, 0.26)",
    ghostBg: "rgba(52, 211, 153, 0.08)",
    ghostBgHover: "rgba(52, 211, 153, 0.18)",
    badgeText: "#0d1117",
  },
  risky: {
    id: "risky",
    label: "Nadir",
    rarity: "rare",
    size: 6,
    badge: "6×6 · Nadir",
    cluesToRemove: 19,
    reward: 110,
    metaReward: 30,
    relicChance: 0.85,
    border: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.30)",
    ghostBg: "rgba(56, 189, 248, 0.09)",
    ghostBgHover: "rgba(56, 189, 248, 0.20)",
    badgeText: "#0d1117",
  },
  elite: {
    id: "elite",
    label: "Efsanevi",
    rarity: "legendary",
    size: 8,
    badge: "8×8 · Efsanevi",
    cluesToRemove: 34,
    reward: 190,
    metaReward: 50,
    relicChance: 1.0,
    border: "#fbbf24",
    accentBorder: "#f59e0b",
    glow: "rgba(251, 191, 36, 0.34)",
    ghostBg: "rgba(251, 191, 36, 0.10)",
    ghostBgHover: "rgba(251, 191, 36, 0.22)",
    badgeText: "#0d1117",
  },
  mythic: {
    id: "mythic",
    label: "Mitik",
    rarity: "mythic",
    size: 8,
    badge: "8×8 · Mitik",
    cluesToRemove: 42,
    reward: 320,
    metaReward: 80,
    relicChance: 1.0,
    border: "#f43f5e",
    accentBorder: "#c084fc",
    glow: "rgba(244, 63, 94, 0.38)",
    ghostBg: "rgba(244, 63, 94, 0.12)",
    ghostBgHover: "rgba(244, 63, 94, 0.24)",
    badgeText: "#ffffff",
  },
  secret: {
    id: "secret",
    label: "Gizli",
    rarity: "secret",
    size: 10,
    badge: "✦ 10×10 · Gizli",
    cluesToRemove: 54,
    reward: 500,
    metaReward: 120,
    relicChance: 1.0,
    border: "#22d3ee",
    accentBorder: "#fde047",
    glow: "rgba(34, 211, 238, 0.44)",
    ghostBg: "rgba(34, 211, 238, 0.12)",
    ghostBgHover: "rgba(253, 224, 71, 0.22)",
    badgeText: "#0d1117",
  },
};

export const STORAGE_KEYS = {
  progress: "chunkdoku_save_v1",
  settings: "chunkdoku_settings_v1",
  flags: "chunkdoku_flags_v1",
};

export const THEMES = {
  slate: {
    bg: "#0d1117",
    bgMid: "#131922",
    gridLine: "rgba(148, 163, 184, 0.06)",
    gridMajor: "rgba(56, 189, 248, 0.11)",
    gridDot: "rgba(148, 163, 184, 0.22)",
    chunkBg: "#161d29",
    chunkSolvedBg: "#102420",
    overlapBg: "#1c2636",
    bridgeBorder: "rgba(56, 189, 248, 0.55)",
    bridgeSolvedBorder: "rgba(52, 211, 153, 0.85)",
    bridgeSolvedBg: "rgba(16, 185, 129, 0.12)",
    selectedBg: "rgba(56, 189, 248, 0.34)",
    selectedBorder: "rgba(56, 189, 248, 0.92)",
    relatedBg: "rgba(56, 189, 248, 0.09)",
    sameDigitBg: "rgba(34, 211, 238, 0.28)",
    sameDigitBorder: "rgba(103, 232, 249, 0.92)",
    sameDigitText: "#ffffff",
    errorBg: "rgba(239, 68, 68, 0.24)",
    errorText: "#fca5a5",
    fixedText: "#f1f5f9",
    userText: "#38bdf8",
    noteText: "#94a3b8",
    thinLine: "rgba(148, 163, 184, 0.16)",
    thickLine: "rgba(203, 213, 225, 0.45)",
    chunkBorder: "#475569",
    chunkGlow: "rgba(56, 189, 248, 0.18)",
    solvedBorder: "#34d399",
    solvedGlow: "rgba(52, 211, 153, 0.28)",
    bossBorder: "#f59e0b",
    bossGlow: "rgba(245, 158, 11, 0.34)",
    bossBadgeText: "#0d1117",
    lockedBg: "rgba(15, 23, 42, 0.42)",
    lockedBorder: "rgba(100, 116, 139, 0.34)",
    lockedText: "rgba(148, 163, 184, 0.75)",
    ghostBg: "rgba(56, 189, 248, 0.08)",
    ghostBgHover: "rgba(56, 189, 248, 0.18)",
    ghostBorder: "rgba(56, 189, 248, 0.75)",
    ghostText: "#7dd3fc",
  },
  ocean: {
    bg: "#0b1922",
    bgMid: "#102533",
    gridLine: "rgba(125, 211, 252, 0.07)",
    gridMajor: "rgba(45, 212, 191, 0.12)",
    gridDot: "rgba(125, 211, 252, 0.22)",
    chunkBg: "#122634",
    chunkSolvedBg: "#0f2b29",
    overlapBg: "#183344",
    bridgeBorder: "rgba(45, 212, 191, 0.58)",
    bridgeSolvedBorder: "rgba(52, 211, 153, 0.88)",
    bridgeSolvedBg: "rgba(45, 212, 191, 0.14)",
    selectedBg: "rgba(45, 212, 191, 0.34)",
    selectedBorder: "rgba(45, 212, 191, 0.92)",
    relatedBg: "rgba(56, 189, 248, 0.09)",
    sameDigitBg: "rgba(34, 211, 238, 0.28)",
    sameDigitBorder: "rgba(94, 234, 212, 0.92)",
    sameDigitText: "#ffffff",
    errorBg: "rgba(244, 63, 94, 0.24)",
    errorText: "#fda4af",
    fixedText: "#ecfeff",
    userText: "#5eead4",
    noteText: "#7dd3fc",
    thinLine: "rgba(125, 211, 252, 0.16)",
    thickLine: "rgba(186, 230, 253, 0.44)",
    chunkBorder: "#3b6b80",
    chunkGlow: "rgba(45, 212, 191, 0.2)",
    solvedBorder: "#2dd4bf",
    solvedGlow: "rgba(45, 212, 191, 0.3)",
    bossBorder: "#fbbf24",
    bossGlow: "rgba(251, 191, 36, 0.32)",
    bossBadgeText: "#0b1922",
    lockedBg: "rgba(11, 25, 34, 0.48)",
    lockedBorder: "rgba(94, 234, 212, 0.22)",
    lockedText: "rgba(148, 197, 214, 0.72)",
    ghostBg: "rgba(45, 212, 191, 0.09)",
    ghostBgHover: "rgba(45, 212, 191, 0.18)",
    ghostBorder: "rgba(45, 212, 191, 0.75)",
    ghostText: "#5eead4",
  },
  light: {
    bg: "#e6ecf3",
    bgMid: "#eef2f6",
    gridLine: "rgba(51, 65, 85, 0.06)",
    gridMajor: "rgba(37, 99, 235, 0.1)",
    gridDot: "rgba(71, 85, 105, 0.2)",
    chunkBg: "#ffffff",
    chunkSolvedBg: "#ecfdf5",
    overlapBg: "#eef4ff",
    bridgeBorder: "rgba(37, 99, 235, 0.42)",
    bridgeSolvedBorder: "rgba(16, 185, 129, 0.75)",
    bridgeSolvedBg: "rgba(16, 185, 129, 0.12)",
    selectedBg: "#bfdbfe",
    selectedBorder: "#2563eb",
    relatedBg: "#eff6ff",
    sameDigitBg: "#bae6fd",
    sameDigitBorder: "#0284c7",
    sameDigitText: "#0c4a6e",
    errorBg: "#fee2e2",
    errorText: "#dc2626",
    fixedText: "#0f172a",
    userText: "#1d4ed8",
    noteText: "#64748b",
    thinLine: "#cbd5e1",
    thickLine: "#334155",
    chunkBorder: "#1e293b",
    chunkGlow: "rgba(15, 23, 42, 0.12)",
    solvedBorder: "#16a34a",
    solvedGlow: "rgba(22, 163, 74, 0.22)",
    bossBorder: "#d97706",
    bossGlow: "rgba(217, 119, 6, 0.28)",
    bossBadgeText: "#ffffff",
    lockedBg: "rgba(148, 163, 184, 0.12)",
    lockedBorder: "rgba(100, 116, 139, 0.35)",
    lockedText: "rgba(71, 85, 105, 0.7)",
    ghostBg: "rgba(37, 99, 235, 0.08)",
    ghostBgHover: "rgba(37, 99, 235, 0.16)",
    ghostBorder: "rgba(37, 99, 235, 0.65)",
    ghostText: "#2563eb",
  },
};

export const COLORS = THEMES.slate;

export const CHUNK_MODIFIERS = {
  no_notes: { id: "no_notes", icon: "🚫", rewardMult: 1.35 },
  double_energy: { id: "double_energy", icon: "⚡", energyMult: 2 },
  speed_bonus: { id: "speed_bonus", icon: "⏱", bonusEnergy: 60, timeLimitMs: 90000 },
};

const MODIFIER_KEYS = Object.keys(CHUNK_MODIFIERS);

export function pickChunkModifier(cx, cy, tier = "standard", isBoss = false) {
  if (tier === "standard" || tier === "medium") return null;
  let h = Math.imul(cx, 19349663) ^ Math.imul(cy, 83492791) ^ Math.imul(tier.length, 2654435761);
  h = ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  const chance =
    tier === "secret" ? 1 : isBoss || tier === "elite" || tier === "mythic" ? 0.65 : 0.35;
  if (h > chance) return null;
  const idx = Math.floor((((h / chance) * 97) % 1) * MODIFIER_KEYS.length);
  return MODIFIER_KEYS[idx] || MODIFIER_KEYS[0];
}
