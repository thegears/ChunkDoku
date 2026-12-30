import { getChunkSpec } from "./constants.js";

export const MAX_RELIC_SLOTS = 3;
export const MAX_RELIC_LEVEL = 3;

export const RARITY_TIERS = {
  common: { id: "common", label: "Sıradan", color: "#94a3b8" },
  rare: { id: "rare", label: "Nadir", color: "#38bdf8" },
  epic: { id: "epic", label: "Epik", color: "#c084fc" },
  legendary: { id: "legendary", label: "Efsanevi", color: "#fbbf24" },
};

export const RARITY_WEIGHTS = {
  standard: { common: 56, rare: 32, epic: 10, legendary: 2 },
  medium: { common: 40, rare: 40, epic: 15, legendary: 5 },
  risky: { common: 18, rare: 42, epic: 29, legendary: 11 },
  elite: { common: 5, rare: 22, epic: 41, legendary: 32 },
  mythic: { common: 0, rare: 15, epic: 42, legendary: 43 },
  secret: { common: 0, rare: 0, epic: 25, legendary: 75 },
  boss: { common: 4, rare: 20, epic: 42, legendary: 34 },
};

export const RELICS = [
  {
    id: "radar",
    name: "Radar",
    icon: "📡",
    rarity: "common",
    desc: "Yeni parça açıldığında 3×3 köşe dışındaki boş kareleri otomatik doldurur (ilerledikçe güçlenir).",
  },
  {
    id: "combo_master",
    name: "Kombo Ustası",
    icon: "🔥",
    rarity: "rare",
    desc: "Arka arkaya her 3 doğru hamlede +8 ekstra enerji/altın verir.",
  },
  {
    id: "xray",
    name: "X-Ray",
    icon: "👁",
    rarity: "rare",
    desc: "Seçili boş karenin tüm geçerli aday sayılarını küçük notlar halinde parlatır.",
  },
  {
    id: "hint_charge",
    name: "İpucu Şarjı",
    icon: "🔋",
    rarity: "rare",
    desc: "Her yeni parça açıldığında +1 ücretsiz ipucu hakkı kazandırır.",
  },
  {
    id: "shield",
    name: "Kalkan",
    icon: "🛡",
    rarity: "epic",
    desc: "Her yeni parçadaki ilk yanlış hamlede can gitmez. Yeni parçada yenilenir.",
  },
  {
    id: "auto_single",
    name: "Oto-Tek",
    icon: "⚡",
    rarity: "epic",
    desc: "Her 3'lü komboda tahtadaki 1 tek aday hücresini otomatik doldurur.",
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

// Single-chunk temporary rewards (non-relic buffs).
// Active ONLY for the next chunk, automatically consumed when that chunk is solved.
export const TEMP_BUFFS = [
  {
    id: "temp_shield",
    name: "Geçici Kalkan",
    icon: "🛡",
    rarity: "rare",
    isTempBuff: true,
    desc: "İlk yanlış hamlede can gitmez.",
  },
  {
    id: "temp_hint",
    name: "İpucu Desteği",
    icon: "💡",
    rarity: "common",
    isTempBuff: true,
    desc: "+2 ücretsiz ipucu verir.",
  },
  {
    id: "temp_auto",
    name: "Oto-Başlangıç",
    icon: "⚡",
    rarity: "epic",
    isTempBuff: true,
    desc: "Açıldığında 3 boş kareyi doldurur.",
  },
  {
    id: "temp_combo",
    name: "Altın Akışı",
    icon: "◆",
    rarity: "rare",
    isTempBuff: true,
    desc: "Doğru hamle enerjisini 2× yapar.",
  },
];

export const TEMP_BUFF_BY_ID = Object.fromEntries(TEMP_BUFFS.map((b) => [b.id, b]));

export function getTempBuffById(id) {
  return TEMP_BUFF_BY_ID[id] || null;
}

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
 * Picks reward cards for the reward choice modal:
 * - Relics ONLY appear when allowRelics is true (8x8 / 10x10) AND fewer than 3 slots are filled.
 * - For 6x6 chunks or when 3/3 relic slots are full, ONLY single-chunk TEMP_BUFFS appear.
 */
export function pickRewardChoices(
  ownedIds = [],
  count = 3,
  sourceTier = "standard",
  { allowRelics = true, relicLevels = {} } = {}
) {
  const weights = RARITY_WEIGHTS[sourceTier] || RARITY_WEIGHTS.standard;
  const chosen = [];

  if (allowRelics) {
    const ownedSet = new Set(ownedIds);
    const pool = [];
    if (ownedIds.length < MAX_RELIC_SLOTS) {
      for (const r of RELICS) {
        if (!ownedSet.has(r.id)) pool.push(r);
      }
    }
    for (const id of ownedIds) {
      const r = RELIC_BY_ID[id];
      if (!r) continue;
      const curLvl = Math.max(1, relicLevels[id] || 1);
      if (curLvl < MAX_RELIC_LEVEL) {
        pool.push({ ...r, isUpgrade: true, nextLevel: curLvl + 1 });
      }
    }
    const remaining = pool.slice();
    while (chosen.length < count && remaining.length > 0) {
      const picked = pickWeighted(remaining, weights);
      chosen.push(picked);
      const idx = remaining.indexOf(picked);
      if (idx !== -1) remaining.splice(idx, 1);
    }
  }

  // Fill with single-chunk temporary buffs (always used for 6x6 or when 3/3 relic slots are full & maxed)
  if (chosen.length < count) {
    const buffPool = TEMP_BUFFS.slice();
    while (chosen.length < count && buffPool.length > 0) {
      const picked = pickWeighted(buffPool, weights);
      chosen.push(picked);
      const idx = buffPool.indexOf(picked);
      if (idx !== -1) buffPool.splice(idx, 1);
    }
  }
  return chosen;
}

/**
 * Picks up to `count` distinct reward choices weighted by zone tier / boss status.
 */
export function pickRelicChoices(ownedIds = [], count = 3, sourceTier = "standard", options = {}) {
  return pickRewardChoices(ownedIds, count, sourceTier, options);
}

/**
 * Computes valid candidate digits (1–N) for a cell using all owning chunks' constraints.
 */
export function getCellCandidates(game, gx, gy) {
  const cell = game.getCell(gx, gy);
  if (!cell || cell.value !== 0) return [];

  const chunks = game.getChunksContainingCell(gx, gy);
  if (chunks.length === 0) return [];

  // Maximum valid digit is constrained by the smallest owning chunk
  const maxDigit = chunks.reduce((min, c) => Math.min(min, c.size || 8), 10);
  const used = new Uint8Array(maxDigit + 1);

  for (const chunk of chunks) {
    const size = chunk.size || 8;
    const { boxRows, boxCols } = getChunkSpec(size);
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    const col = gx - x0;
    const row = gy - y0;
    const br = Math.floor(row / boxRows) * boxRows;
    const bc = Math.floor(col / boxCols) * boxCols;

    for (let i = 0; i < size; i++) {
      const rv = game.getCell(x0 + i, gy)?.value || 0;
      const cv = game.getCell(gx, y0 + i)?.value || 0;
      if (rv && rv <= maxDigit) used[rv] = 1;
      if (cv && cv <= maxDigit) used[cv] = 1;
    }
    for (let r = br; r < br + boxRows; r++) {
      for (let c = bc; c < bc + boxCols; c++) {
        const bv = game.getCell(x0 + c, y0 + r)?.value || 0;
        if (bv && bv <= maxDigit) used[bv] = 1;
      }
    }
  }

  const result = [];
  for (let d = 1; d <= maxDigit; d++) {
    if (!used[d]) result.push(d);
  }
  return result;
}
