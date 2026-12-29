import { CELL_SIZE, STEP } from "./constants.js";

const MACRO_CELL_CHUNKS = 4; // Each Voronoi biome spans ~4 chunk-steps across

export const REGION_RARITIES = {
  common: { id: "common", label: "Sıradan", color: "#94a3b8", rewardMeta: 15 },
  rare: { id: "rare", label: "Nadir", color: "#38bdf8", rewardMeta: 25 },
  epic: { id: "epic", label: "Epik", color: "#c084fc", rewardMeta: 40 },
  legendary: { id: "legendary", label: "Efsanevi", color: "#fbbf24", rewardMeta: 65 },
};

const SILHOUETTE_ICONS = {
  compass: "🧭",
  tree: "🌲",
  mountain: "⛰",
  dune: "〰",
  wave: "🌊",
  crater: "☄",
  cloud: "☁",
  lightning: "⚡",
  pyramid: "△",
  crystal: "💎",
  trident: "🔱",
  moon: "☾",
  tower: "🗼",
  gate: "⛩",
  flame: "🔥",
  dragon: "🐉",
  wing: "🪽",
  spiral: "🌀",
  portal: "✦",
  sun: "☀",
};

function hexToRgb(hex) {
  const clean = String(hex || "#1e293b").replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

const RAW_REGIONS = [
  // Common (minDist: 0–3)
  ["meadow_origin", "Başlangıç Çayırı", "common", 0, "#2b3a4a", "#64b5f6", "compass"],
  ["moss_grove", "Yosun Korusu", "common", 1, "#1f3b36", "#4db6ac", "tree"],
  ["mist_valley", "Sis Vadisi", "common", 1, "#2c3742", "#90a4ae", "mountain"],
  ["slate_ridge", "Arduvaz Sırtı", "common", 1, "#29313d", "#78909c", "mountain"],
  ["amber_steppe", "Kehribar Bozkırı", "common", 2, "#3d3221", "#ffb74d", "dune"],
  ["pine_hollow", "Çam Çukuru", "common", 2, "#1e332b", "#66bb6a", "tree"],
  ["quiet_marsh", "Sessiz Sazlık", "common", 2, "#253835", "#80cbc4", "wave"],
  ["pebble_coast", "Çakıl Kıyısı", "common", 2, "#213747", "#4fc3f7", "wave"],
  ["ash_plains", "Kül Ovası", "common", 3, "#332f2e", "#a1887f", "crater"],
  ["copper_hills", "Bakır Tepeleri", "common", 3, "#3b2a22", "#d4885a", "mountain"],
  ["cloud_terrace", "Bulut Sekisi", "common", 3, "#2e3b4e", "#b0bec5", "cloud"],
  ["silver_brook", "Gümüş Dere", "common", 3, "#223645", "#81d4fa", "wave"],

  // Rare (minDist: 4–7)
  ["zeus_peak", "Zeus Zirvesi", "rare", 4, "#1d3557", "#38bdf8", "lightning"],
  ["emerald_wilds", "Zümrüt Orman", "rare", 4, "#123d2e", "#10b981", "tree"],
  ["crimson_dunes", "Kızıl Çöl", "rare", 4, "#4a251c", "#f97316", "pyramid"],
  ["frost_fang", "Ayaz Dişi", "rare", 4, "#1b384d", "#7dd3fc", "crystal"],
  ["poseidon_trench", "Poseidon Uçurumu", "rare", 5, "#0f3247", "#06b6d4", "trident"],
  ["sun_pyramid", "Güneş Piramidi", "rare", 5, "#473517", "#fbbf24", "pyramid"],
  ["moon_shrine", "Ay Tapınağı", "rare", 5, "#282b4f", "#a5b4fc", "moon"],
  ["storm_gorge", "Fırtına Vadisi", "rare", 5, "#1e2d40", "#60a5fa", "lightning"],
  ["jade_bamboo", "Yeşim Bambu", "rare", 6, "#163a31", "#34d399", "tree"],
  ["obsidian_quarry", "Obsidyen Ocağı", "rare", 6, "#241f31", "#94a3b8", "crystal"],
  ["coral_abyss", "Mercan Dibi", "rare", 6, "#163847", "#fb7185", "wave"],
  ["gale_spires", "Rüzgar Kuleleri", "rare", 6, "#243447", "#67e8f9", "tower"],
  ["basalt_gate", "Bazalt Kapısı", "rare", 7, "#2c2930", "#cbd5e1", "gate"],
  ["amber_canyon", "Kehribar Kanyon", "rare", 7, "#422818", "#f59e0b", "mountain"],

  // Epic (minDist: 8–12)
  ["hades_pit", "Hades Çukuru", "epic", 8, "#3d141b", "#ef4444", "flame"],
  ["dragon_roost", "Ejderha Yuvası", "epic", 8, "#421a1a", "#f97316", "dragon"],
  ["obsidian_tower", "Obsidyen Kule", "epic", 8, "#231938", "#a855f7", "tower"],
  ["valkyrie_glacier", "Valkür Buzulu", "epic", 9, "#182c4d", "#93c5fd", "wing"],
  ["anubis_sands", "Anubis Kumları", "epic", 9, "#382819", "#d97706", "pyramid"],
  ["aurora_crown", "Aurora Tacı", "epic", 9, "#123440", "#2dd4bf", "crystal"],
  ["blood_citadel", "Kızıl Hisar", "epic", 10, "#401222", "#f43f5e", "tower"],
  ["titan_anvil", "Titan Örsü", "epic", 10, "#362118", "#fb923c", "crater"],
  ["echo_labyrinth", "Yankı Labirenti", "epic", 10, "#291e42", "#c084fc", "gate"],
  ["tempest_eye", "Kasırga Gözü", "epic", 11, "#152847", "#38bdf8", "spiral"],
  ["sunken_atlantis", "Batık Atlantis", "epic", 11, "#0c2f3d", "#22d3ee", "trident"],
  ["pheonix_crater", "Anka Krateri", "epic", 11, "#4a1c12", "#facc15", "flame"],
  ["shadow_sanctum", "Gölge Mabedi", "epic", 12, "#1d1633", "#818cf8", "gate"],
  ["prism_cavern", "Prizma Mağarası", "epic", 12, "#241c45", "#e879f9", "crystal"],

  // Legendary (minDist: 13+)
  ["star_gate", "Yıldız Geçidi", "legendary", 13, "#17193b", "#38bdf8", "portal"],
  ["olympus_throne", "Olimpos Tahtı", "legendary", 13, "#26294a", "#fde047", "lightning"],
  ["void_horizon", "Hiçlik Ufku", "legendary", 14, "#140f24", "#c084fc", "spiral"],
  ["solar_forge", "Güneş Ocağı", "legendary", 14, "#4a250e", "#fbbf24", "sun"],
  ["abyss_leviathan", "Leviathan Çukuru", "legendary", 15, "#081e30", "#00e5ff", "dragon"],
  ["chronos_spire", "Kronos Kulesi", "legendary", 15, "#211a3d", "#f59e0b", "tower"],
  ["nebula_sea", "Bulutsu Denizi", "legendary", 16, "#29123b", "#f472b6", "cloud"],
  ["astral_library", "Astral Kütüphane", "legendary", 17, "#1a1d47", "#60a5fa", "compass"],
  ["world_tree", "Dünya Ağacı", "legendary", 18, "#0f3326", "#4ade80", "tree"],
  ["origin_nexus", "Kök Çekirdek", "legendary", 20, "#1f1030", "#fef08a", "portal"],
];

export const REGIONS = RAW_REGIONS.map(([id, name, rarity, minDist, themeColor, accentColor, silhouetteType]) => {
  const rarityInfo = REGION_RARITIES[rarity] || REGION_RARITIES.common;
  return {
    id,
    name,
    rarity,
    minDist,
    themeColor,
    accentColor,
    silhouetteType,
    cloudRgb: hexToRgb(themeColor),
    icon: SILHOUETTE_ICONS[silhouetteType] || "◈",
    rewardMeta: id === "meadow_origin" ? 0 : rarityInfo.rewardMeta,
    desc: `${rarityInfo.label} bölge · Min. mesafe ${minDist}`,
  };
});

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

export function getRegionById(id) {
  return REGION_BY_ID[id] || REGIONS[0];
}

function hash2d(tx, ty, i) {
  let n = Math.imul(tx, 374761393) + Math.imul(ty, 668265263) + Math.imul(i, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function getMacroSeed(mx, my) {
  if (mx === 0 && my === 0) {
    return { x: 0, y: 0, region: REGIONS[0] };
  }
  const x = (mx + (hash2d(mx, my, 1) - 0.5) * 0.65) * MACRO_CELL_CHUNKS;
  const y = (my + (hash2d(mx, my, 2) - 0.5) * 0.65) * MACRO_CELL_CHUNKS;
  const chunkDist = Math.hypot(x, y);

  // Choose highest rarity band unlocked by distance while still keeping variety
  const eligible = REGIONS.filter((r, idx) => idx > 0 && r.minDist <= Math.max(1, Math.floor(chunkDist)));
  const pool = eligible.length > 0 ? eligible : REGIONS.slice(1, 12);

  // Slightly weight rarer biomes higher the further out you go
  const weighted = pool.map((region) => {
    let w = 1;
    if (region.rarity === "legendary" && chunkDist >= 13) w = 4;
    else if (region.rarity === "epic" && chunkDist >= 8) w = 3;
    else if (region.rarity === "rare" && chunkDist >= 4) w = 2;
    return { region, w };
  });
  const total = weighted.reduce((sum, item) => sum + item.w, 0);
  let roll = hash2d(mx, my, 3) * total;
  let chosen = weighted[weighted.length - 1].region;
  for (const item of weighted) {
    roll -= item.w;
    if (roll <= 0) {
      chosen = item.region;
      break;
    }
  }
  return { x, y, region: chosen };
}

/**
 * Deterministic Voronoi lookup returning the themed region at chunk coords (cx, cy).
 */
export function getRegionAtChunk(cx, cy) {
  if (Math.abs(cx) <= 1 && Math.abs(cy) <= 1) return REGIONS[0];
  const mx0 = Math.round(cx / MACRO_CELL_CHUNKS);
  const my0 = Math.round(cy / MACRO_CELL_CHUNKS);

  let best = REGIONS[0];
  let bestDistSq = Infinity;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const seed = getMacroSeed(mx0 + dx, my0 + dy);
      const ddx = cx - seed.x;
      const ddy = cy - seed.y;
      const dSq = ddx * ddx + ddy * ddy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = seed.region;
      }
    }
  }
  return best;
}

/**
 * Deterministic Voronoi lookup at world-space pixel coords (wx, wy).
 */
export function getRegionAtWorld(wx, wy) {
  const stepPx = STEP * CELL_SIZE;
  return getRegionAtChunk(wx / stepPx, wy / stepPx);
}

/**
 * Returns frustum-culled region centerpiece sites inside world `bounds`.
 */
export function getVisibleRegionCenters(bounds, padPx = 280) {
  const stepPx = STEP * CELL_SIZE;
  const minMX = Math.floor((bounds.minX - padPx) / (stepPx * MACRO_CELL_CHUNKS)) - 1;
  const maxMX = Math.floor((bounds.maxX + padPx) / (stepPx * MACRO_CELL_CHUNKS)) + 1;
  const minMY = Math.floor((bounds.minY - padPx) / (stepPx * MACRO_CELL_CHUNKS)) - 1;
  const maxMY = Math.floor((bounds.maxY + padPx) / (stepPx * MACRO_CELL_CHUNKS)) + 1;

  const centers = [];
  for (let mx = minMX; mx <= maxMX; mx++) {
    for (let my = minMY; my <= maxMY; my++) {
      if (mx === 0 && my === 0) continue; // Keep starting (0,0) clean for the initial board
      const seed = getMacroSeed(mx, my);
      const wx = seed.x * stepPx;
      const wy = seed.y * stepPx;
      if (
        wx < bounds.minX - padPx ||
        wx > bounds.maxX + padPx ||
        wy < bounds.minY - padPx ||
        wy > bounds.maxY + padPx
      ) {
        continue;
      }
      centers.push({
        mx,
        my,
        cx: seed.x,
        cy: seed.y,
        wx,
        wy,
        dist: Math.round(Math.hypot(seed.x, seed.y)),
        region: seed.region,
      });
    }
  }
  return centers;
}
