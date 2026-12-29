import { BOX_SIZE, CHUNK_SIZE } from "./constants.js";

export const MAX_RELIC_SLOTS = 3;

export const RARITY_TIERS = {
  common: { id: "common", label: "Sıradan", color: "#94a3b8" },
  rare: { id: "rare", label: "Nadir", color: "#38bdf8" },
  epic: { id: "epic", label: "Epik", color: "#c084fc" },
  legendary: { id: "legendary", label: "Efsanevi", color: "#fbbf24" },
};

export const RARITY_WEIGHTS = {
  standard: { common: 50, rare: 36, epic: 11, legendary: 3 },
  risky: { common: 20, rare: 42, epic: 28, legendary: 10 },
  elite: { common: 6, rare: 24, epic: 40, legendary: 30 },
  boss: { common: 4, rare: 20, epic: 42, legendary: 34 },
};

export const RELICS = [
  {
    id: "radar",
    name: "Radar",
    icon: "📡",
    rarity: "common",
    desc: "Yeni bir parça açıldığında 3×3 köşe dışındaki 2 boş kareyi otomatik doldurur.",
  },
  {
    id: "combo_master",
    name: "Kombo Ustası",
    icon: "🔥",
    rarity: "rare",
    desc: "Arka arkaya her 5 doğru hamlede +1 ekstra enerji/altın verir.",
  },
  {
    id: "xray",
    name: "X-Ray",
    icon: "👁",
    rarity: "rare",
    desc: "Seçili boş karenin tüm geçerli aday sayılarını küçük notlar halinde parlatır.",
  },
  {
    id: "shield",
    name: "Kalkan",
    icon: "🛡",
    rarity: "epic",
    desc: "Her yeni parçadaki ilk yanlış hamlede can gitmez. Yeni parçada yenilenir.",
  },
  {
    id: "sage_lens",
    name: "Bilge Merceği",
    icon: "🔍",
    rarity: "legendary",
    desc: "İpucu maliyetlerini %30 düşürür ve parça ödüllerini %25 artırır.",
  },
];

export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));

export function getRelicById(id) {
  return RELIC_BY_ID[id] || null;
}

export function getRarityInfo(rarityId) {
  return RARITY_TIERS[rarityId] || RARITY_TIERS.common;
}

function pickWeighted(candidates, weights) {
  const weighted = candidates.map((relic) => ({
    relic,
    weight: Math.max(1, weights[relic.rarity] || 1),
  }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.relic;
  }
  return weighted[weighted.length - 1].relic;
}

/**
 * Picks up to `count` distinct relic choices weighted by zone tier / boss status.
 * Prefers unowned relics first so choices stay rewarding.
 */
export function pickRelicChoices(ownedIds = [], count = 3, sourceTier = "standard") {
  const weights = RARITY_WEIGHTS[sourceTier] || RARITY_WEIGHTS.standard;
  const ownedSet = new Set(ownedIds);
  const unowned = RELICS.filter((r) => !ownedSet.has(r.id));
  const owned = RELICS.filter((r) => ownedSet.has(r.id));

  const chosen = [];
  const takeFromPool = (pool) => {
    const remaining = pool.slice();
    while (chosen.length < count && remaining.length > 0) {
      const picked = pickWeighted(remaining, weights);
      chosen.push(picked);
      const idx = remaining.indexOf(picked);
      if (idx !== -1) remaining.splice(idx, 1);
    }
  };

  takeFromPool(unowned);
  if (chosen.length < count) takeFromPool(owned);
  return chosen;
}

/**
 * Computes valid candidate digits (1–9) for a cell using all owning chunks' constraints.
 */
export function getCellCandidates(game, gx, gy) {
  const cell = game.getCell(gx, gy);
  if (!cell || cell.value !== 0) return [];

  const used = new Uint8Array(10);
  const chunks = game.getChunksContainingCell(gx, gy);

  for (const chunk of chunks) {
    const x0 = chunk.cx * 6;
    const y0 = chunk.cy * 6;
    const col = gx - x0;
    const row = gy - y0;
    const br = Math.floor(row / BOX_SIZE) * BOX_SIZE;
    const bc = Math.floor(col / BOX_SIZE) * BOX_SIZE;

    for (let i = 0; i < CHUNK_SIZE; i++) {
      const rv = game.getCell(x0 + i, gy)?.value || 0;
      const cv = game.getCell(gx, y0 + i)?.value || 0;
      if (rv) used[rv] = 1;
      if (cv) used[cv] = 1;
    }
    for (let r = br; r < br + BOX_SIZE; r++) {
      for (let c = bc; c < bc + BOX_SIZE; c++) {
        const bv = game.getCell(x0 + c, y0 + r)?.value || 0;
        if (bv) used[bv] = 1;
      }
    }
  }

  const result = [];
  for (let d = 1; d <= 9; d++) {
    if (!used[d]) result.push(d);
  }
  return result;
}
