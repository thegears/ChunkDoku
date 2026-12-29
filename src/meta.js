export const META_UPGRADES = [
  {
    id: "vitality",
    name: "Dayanıklılık",
    icon: "❤",
    maxLevel: 2,
    baseCost: 40,
    costStep: 45,
    effectLabel: (lvl) => `+${lvl} Maks. Can`,
    desc: "Başlangıç ve maksimum canını +1 artırır.",
  },
  {
    id: "sharp_eye",
    name: "Keskin Göz",
    icon: "👁",
    maxLevel: 3,
    baseCost: 35,
    costStep: 35,
    effectLabel: (lvl) => `+${lvl} İpucu`,
    desc: "Her yeni parçada +1 ekstra başlangıç ipucu sağlar.",
  },
  {
    id: "treasure_hunter",
    name: "Hazine Avcısı",
    icon: "◆",
    maxLevel: 3,
    baseCost: 30,
    costStep: 35,
    effectLabel: (lvl) => `+%${lvl * 20} Ödül`,
    desc: "Parça sonu altın ve enerji ödülünü artırır (+%20 / seviye).",
  },
  {
    id: "first_shield",
    name: "İlk Kalkan",
    icon: "🛡",
    maxLevel: 1,
    baseCost: 50,
    costStep: 0,
    effectLabel: (lvl) => (lvl > 0 ? "Açık" : "Kilitli"),
    desc: "Her yeni sefere 1 ücretsiz Kalkan yüküyle başla.",
  },
];

export const META_UPGRADE_BY_ID = Object.fromEntries(META_UPGRADES.map((u) => [u.id, u]));

export function createDefaultMetaUpgrades() {
  return {
    vitality: 0,
    sharp_eye: 0,
    treasure_hunter: 0,
    first_shield: 0,
  };
}

export function normalizeMetaUpgrades(raw) {
  const defaults = createDefaultMetaUpgrades();
  if (!raw || typeof raw !== "object") return defaults;
  for (const up of META_UPGRADES) {
    const val = Number(raw[up.id]);
    defaults[up.id] = Number.isFinite(val)
      ? Math.max(0, Math.min(up.maxLevel, Math.floor(val)))
      : 0;
  }
  return defaults;
}

export function getUpgradeCost(upgrade, currentLevel) {
  if (!upgrade || currentLevel >= upgrade.maxLevel) return null;
  return upgrade.baseCost + currentLevel * upgrade.costStep;
}

export function getMetaBonuses(metaUpgrades) {
  const levels = normalizeMetaUpgrades(metaUpgrades);
  return {
    bonusMaxHp: levels.vitality,
    bonusClues: levels.sharp_eye,
    rewardMult: 1 + levels.treasure_hunter * 0.2,
    startsWithShield: levels.first_shield > 0,
  };
}
