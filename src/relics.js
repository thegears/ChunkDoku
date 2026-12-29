import { BOX_SIZE, CHUNK_SIZE } from "./constants.js";

export const MAX_RELIC_SLOTS = 3;

export const RELICS = [
  {
    id: "shield",
    name: "Kalkan",
    icon: "🛡",
    desc: "Her yeni parçadaki ilk yanlış hamlede can gitmez. Yeni parçada yenilenir.",
  },
  {
    id: "radar",
    name: "Radar",
    icon: "📡",
    desc: "Yeni bir parça açıldığında 3×3 köşe dışındaki 2 boş kareyi otomatik doldurur.",
  },
  {
    id: "combo_master",
    name: "Kombo Ustası",
    icon: "🔥",
    desc: "Arka arkaya her 5 doğru hamlede +1 ekstra enerji/altın verir.",
  },
  {
    id: "xray",
    name: "X-Ray",
    icon: "👁",
    desc: "Seçili boş karenin tüm geçerli aday sayılarını küçük notlar halinde parlatır.",
  },
  {
    id: "extra_life",
    name: "Yedek Can",
    icon: "💗",
    desc: "Alındığında mevcut cana ve maksimum cana +1 ekler.",
  },
];

export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));

export function getRelicById(id) {
  return RELIC_BY_ID[id] || null;
}

/**
 * Picks up to `count` random distinct relic choices, preferring unowned ones.
 */
export function pickRelicChoices(ownedIds = [], count = 3) {
  const ownedSet = new Set(ownedIds);
  const unowned = RELICS.filter((r) => !ownedSet.has(r.id));
  const owned = RELICS.filter((r) => ownedSet.has(r.id));

  const shuffle = (arr) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const pool = [...shuffle(unowned), ...shuffle(owned)];
  return pool.slice(0, count);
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
