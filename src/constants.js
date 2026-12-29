export const CHUNK_SIZE = 9;
export const BOX_SIZE = 3;
export const STEP = 6; // 9 - 3: adjacent diagonal chunks share a 3x3 corner box
export const CELL_SIZE = 48; // Base world-space pixels per cell

// 4 diagonal directions where a 6-cell step produces an exact 3x3 corner overlap
export const NEIGHBOR_DIRS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export const TAP_THRESHOLD = 6; // px
export const MIN_ZOOM = 0.28;
export const MAX_ZOOM = 2.6;
export const DEFAULT_CLUES_TO_REMOVE = 42;
export const BOSS_CLUES_TO_REMOVE = 50;
export const BOSS_EVERY = 5;
export const TRANSITION_FAILSAFE_MS = 800;
export const DEFAULT_MAX_HP = 3;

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
    selectedBg: "rgba(56, 189, 248, 0.28)",
    relatedBg: "rgba(56, 189, 248, 0.09)",
    sameDigitBg: "rgba(129, 140, 248, 0.22)",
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
    selectedBg: "rgba(45, 212, 191, 0.28)",
    relatedBg: "rgba(56, 189, 248, 0.09)",
    sameDigitBg: "rgba(34, 211, 238, 0.2)",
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
    relatedBg: "#eff6ff",
    sameDigitBg: "#dbeafe",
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
