export const ACHIEVEMENTS = [
  {
    id: "first_chunk",
    icon: "🌱",
    rewardMeta: 10,
    check: (state, flags) => (flags.totalSolvedChunks || 0) >= 1,
  },
  {
    id: "boards_10",
    icon: "🧱",
    rewardMeta: 25,
    check: (state, flags) => (flags.totalSolvedChunks || 0) >= 10,
  },
  {
    id: "boards_25",
    icon: "🏰",
    rewardMeta: 50,
    check: (state, flags) => (flags.totalSolvedChunks || 0) >= 25,
  },
  {
    id: "combo_10",
    icon: "⚡",
    rewardMeta: 20,
    check: (state) => (state.maxCombo || 0) >= 10,
  },
  {
    id: "combo_20",
    icon: "🔥",
    rewardMeta: 45,
    check: (state) => (state.maxCombo || 0) >= 20,
  },
  {
    id: "flawless_5",
    icon: "🛡",
    rewardMeta: 40,
    check: (state) => (state.runFlawlessStreak || 0) >= 5,
  },
  {
    id: "secret_10x10",
    icon: "✦",
    rewardMeta: 75,
    check: (state) => {
      for (const c of state.chunks.values()) {
        if (!c.superseded && c.size === 10 && c.solved) return true;
      }
      return false;
    },
  },
  {
    id: "regions_10",
    icon: "🧭",
    rewardMeta: 30,
    check: (state, flags) => (flags.discoveredRegions || []).length >= 10,
  },
  {
    id: "regions_25",
    icon: "🗺",
    rewardMeta: 65,
    check: (state, flags) => (flags.discoveredRegions || []).length >= 25,
  },
  {
    id: "daily_first",
    icon: "📅",
    rewardMeta: 25,
    check: (state, flags) => Boolean(flags.dailyState?.lastCompletedDate),
  },
  {
    id: "daily_streak_7",
    icon: "👑",
    rewardMeta: 80,
    check: (state, flags) => (flags.dailyState?.streak || 0) >= 7,
  },
  {
    id: "relic_lv2",
    icon: "◈",
    rewardMeta: 35,
    check: (state) => Object.values(state.relicLevels || {}).some((lvl) => lvl >= 2),
  },
];

export const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

export function evaluateAchievements(state, flags) {
  const unlockedSet = new Set(Array.isArray(flags.unlockedAchievements) ? flags.unlockedAchievements : []);
  const newlyUnlocked = [];
  for (const ach of ACHIEVEMENTS) {
    if (unlockedSet.has(ach.id)) continue;
    if (ach.check(state, flags)) {
      unlockedSet.add(ach.id);
      newlyUnlocked.push(ach);
    }
  }
  return newlyUnlocked;
}
