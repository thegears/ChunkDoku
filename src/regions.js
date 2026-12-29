import { CELL_SIZE, STEP } from "./constants.js";

const MACRO_CELL_CHUNKS = 5; // Each Voronoi biome region spans ~5 chunk-steps across

export const REGIONS = [
  { id: "origin_haven", name: "Merkez Limanı", icon: "⚓", cloudRgb: [30, 44, 66], accentColor: "#38bdf8", silhouetteType: "compass", minDist: 0, rewardMeta: 0, desc: "Tüm keşif yollarının kesiştiği güvenli başlangıç sığınağı." },
  { id: "zeus_peak", name: "Zeus Zirvesi", icon: "⚡", cloudRgb: [28, 72, 138], accentColor: "#60a5fa", silhouetteType: "lightning", minDist: 1, rewardMeta: 25, desc: "Elektrik yüklü bulutların arasında yükselen antik sütunlar." },
  { id: "hades_pit", name: "Hades Çukuru", icon: "🔥", cloudRgb: [92, 22, 34], accentColor: "#f43f5e", silhouetteType: "flame", minDist: 1, rewardMeta: 30, desc: "Kül ve korların yükseldiği yeraltı geçidi." },
  { id: "poseidon_abyss", name: "Poseidon Uçurumu", icon: "🌊", cloudRgb: [14, 78, 98], accentColor: "#2dd4bf", silhouetteType: "wave", minDist: 1, rewardMeta: 25, desc: "Turkuaz derinliklerden yükselen kadim dalga mühürleri." },
  { id: "emerald_forest", name: "Zümrüt Orman", icon: "🌲", cloudRgb: [18, 72, 54], accentColor: "#34d399", silhouetteType: "forest", minDist: 1, rewardMeta: 20, desc: "Zümrüt sislerle örtülü asırlık ulu ağaçlar." },
  { id: "frost_throne", name: "Buzul Tahtı", icon: "❄", cloudRgb: [44, 76, 112], accentColor: "#93c5fd", silhouetteType: "crystal", minDist: 2, rewardMeta: 25, desc: "Zamanı donmuş kristal dağların sessiz tacı." },
  { id: "crimson_desert", name: "Kızıl Çöl", icon: "🏜", cloudRgb: [108, 56, 30], accentColor: "#fb923c", silhouetteType: "pyramid", minDist: 1, rewardMeta: 20, desc: "Kızıl kum fırtınalarının gizlediği eski dikilitaşlar." },
  { id: "star_gate", name: "Yıldız Geçidi", icon: "✦", cloudRgb: [54, 34, 108], accentColor: "#c084fc", silhouetteType: "portal", minDist: 2, rewardMeta: 35, desc: "Kozmik enerjinin büküldüğü kadim yıldız kemeri." },
  { id: "obsidian_tower", name: "Obsidyen Kule", icon: "🗼", cloudRgb: [38, 32, 54], accentColor: "#a78bfa", silhouetteType: "tower", minDist: 2, rewardMeta: 30, desc: "Volkanik camdan yontulmuş gözcü hisarı." },
  { id: "storm_valley", name: "Fırtına Vadisi", icon: "🌩", cloudRgb: [32, 58, 96], accentColor: "#38bdf8", silhouetteType: "lightning", minDist: 2, rewardMeta: 25, desc: "Hiç dinmeyen şimşeklerin aydınlattığı derin kanyon." },
  { id: "moon_temple", name: "Ay Tapınağı", icon: "☾", cloudRgb: [48, 42, 92], accentColor: "#c4b5fd", silhouetteType: "tower", minDist: 2, rewardMeta: 30, desc: "Gümüş ışığın mermer sütunlarda dans ettiği mabet." },
  { id: "dragon_lair", name: "Ejderha Yuvası", icon: "🐉", cloudRgb: [96, 30, 26], accentColor: "#f97316", silhouetteType: "dragon", minDist: 2, rewardMeta: 40, desc: "Alevli kanatların gölgesindeki kayalık krater." },
  { id: "sun_pyramid", name: "Güneş Piramidi", icon: "△", cloudRgb: [112, 82, 24], accentColor: "#fbbf24", silhouetteType: "pyramid", minDist: 1, rewardMeta: 25, desc: "Altın ışınları toplayan devasa basamaklı piramit." },
  { id: "ash_peaks", name: "Kül Dağları", icon: "⛰", cloudRgb: [72, 42, 42], accentColor: "#fb7185", silhouetteType: "mountain", minDist: 2, rewardMeta: 25, desc: "Gri kül örtüsünün altındaki sıcak zirveler." },
  { id: "coral_reef", name: "Mercan Resifi", icon: "🐚", cloudRgb: [22, 86, 88], accentColor: "#5eead4", silhouetteType: "wave", minDist: 1, rewardMeta: 20, desc: "Işıltılı suların altındaki batık geçitler." },
  { id: "rune_cavern", name: "Rün Mağarası", icon: "◈", cloudRgb: [44, 52, 86], accentColor: "#818cf8", silhouetteType: "crystal", minDist: 1, rewardMeta: 25, desc: "Duvarlarında eski sayısal rünler parlayan mağara." },
  { id: "golden_oasis", name: "Altın Vaha", icon: "🌴", cloudRgb: [92, 76, 32], accentColor: "#facc15", silhouetteType: "forest", minDist: 1, rewardMeta: 20, desc: "Uçsuz bucaksız çölün ortasındaki bereketli durak." },
  { id: "mist_marsh", name: "Sis Bataklığı", icon: "🌫", cloudRgb: [36, 62, 58], accentColor: "#6ee7b7", silhouetteType: "forest", minDist: 1, rewardMeta: 20, desc: "Yolcuları şaşırtan yoğun yeşil pus denizi." },
  { id: "sky_bridge", name: "Gökyüzü Köprüsü", icon: "☁", cloudRgb: [44, 68, 102], accentColor: "#7dd3fc", silhouetteType: "island", minDist: 2, rewardMeta: 30, desc: "Bulutların üzerinde asılı kalan taş köprüler." },
  { id: "crystal_basin", name: "Kristal Çukur", icon: "💎", cloudRgb: [34, 62, 108], accentColor: "#38bdf8", silhouetteType: "crystal", minDist: 2, rewardMeta: 30, desc: "Yankılanan ışık prizmalarıyla dolu krater." },
  { id: "iron_citadel", name: "Demir Kale", icon: "🛡", cloudRgb: [48, 56, 68], accentColor: "#94a3b8", silhouetteType: "tower", minDist: 2, rewardMeta: 25, desc: "Aşılmaz burçları olan eski savunma kalesi." },
  { id: "aurora_reach", name: "Kuzey Işıkları", icon: "✧", cloudRgb: [22, 74, 88], accentColor: "#34d399", silhouetteType: "portal", minDist: 3, rewardMeta: 35, desc: "Yeşil ve cyan ışık perdelerinin örttüğü ufuk." },
  { id: "chrono_wheel", name: "Zaman Çarkı", icon: "⌛", cloudRgb: [78, 56, 92], accentColor: "#e879f9", silhouetteType: "compass", minDist: 3, rewardMeta: 40, desc: "Kayıp çağların tik taklarıyla dönen devasa düzenek." },
  { id: "dark_gorge", name: "Karanlık Boğaz", icon: "⟁", cloudRgb: [28, 28, 44], accentColor: "#818cf8", silhouetteType: "mountain", minDist: 2, rewardMeta: 25, desc: "Güneşin hiç değmediği dar yarık." },
  { id: "jade_valley", name: "Yeşim Vadi", icon: "🍃", cloudRgb: [22, 82, 62], accentColor: "#4ade80", silhouetteType: "mountain", minDist: 1, rewardMeta: 20, desc: "Yeşim taşından tapınakların gizlendiği vadi." },
  { id: "meteor_crater", name: "Göktaşı Krateri", icon: "☄", cloudRgb: [86, 44, 58], accentColor: "#fb7185", silhouetteType: "portal", minDist: 3, rewardMeta: 35, desc: "Yıldızlardan düşen taşın açtığı parlayan çukur." },
  { id: "marble_acropolis", name: "Mermer Akropolis", icon: "🏛", cloudRgb: [58, 72, 92], accentColor: "#e2e8f0", silhouetteType: "tower", minDist: 2, rewardMeta: 30, desc: "Bilginlerin sayıları taşlara kazıdığı tepe." },
  { id: "crimson_woods", name: "Kızıl Orman", icon: "🍁", cloudRgb: [92, 38, 34], accentColor: "#f87171", silhouetteType: "forest", minDist: 2, rewardMeta: 25, desc: "Kırmızı yaprakların rüzgârda savrulduğu koru." },
  { id: "ice_cathedral", name: "Buz Katedrali", icon: "❖", cloudRgb: [36, 70, 118], accentColor: "#67e8f9", silhouetteType: "crystal", minDist: 3, rewardMeta: 35, desc: "Kuzey fırtınasının oyduğu dev buz kemerleri." },
  { id: "ancient_library", name: "Eski Kütüphane", icon: "📜", cloudRgb: [78, 62, 42], accentColor: "#fbbf24", silhouetteType: "tower", minDist: 2, rewardMeta: 30, desc: "Unutulmuş haritaların saklandığı sessiz salon." },
  { id: "amethyst_spire", name: "Ametist Zirve", icon: "🔮", cloudRgb: [76, 36, 108], accentColor: "#d8b4fe", silhouetteType: "mountain", minDist: 2, rewardMeta: 30, desc: "Mor kristallerle taçlanmış yüksek kaya iğnesi." },
  { id: "copper_mine", name: "Bakır Madeni", icon: "⚒", cloudRgb: [96, 54, 36], accentColor: "#f59e0b", silhouetteType: "mountain", minDist: 1, rewardMeta: 20, desc: "Derin tünellerin yankılandığı kızıl maden." },
  { id: "wind_pass", name: "Rüzgâr Geçidi", icon: "🌀", cloudRgb: [40, 74, 86], accentColor: "#7dd3fc", silhouetteType: "island", minDist: 2, rewardMeta: 25, desc: "Yüksek bulut akıntılarının geçtiği uçurum." },
  { id: "shadow_sanctum", name: "Gölge Sığınağı", icon: "☾", cloudRgb: [32, 26, 48], accentColor: "#a855f7", silhouetteType: "flame", minDist: 3, rewardMeta: 40, desc: "Gizemli muhafızların beklediği sessiz alan." },
  { id: "sapphire_lake", name: "Safir Göl", icon: "💧", cloudRgb: [22, 62, 112], accentColor: "#60a5fa", silhouetteType: "wave", minDist: 2, rewardMeta: 25, desc: "Ayna gibi durgun, derin mavi sular." },
  { id: "endless_dune", name: "Sonsuz Kumul", icon: "〰", cloudRgb: [104, 72, 34], accentColor: "#fcd34d", silhouetteType: "pyramid", minDist: 3, rewardMeta: 35, desc: "Ufkun ötesine uzanan altın kum dalgaları." },
];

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
  const distSteps = Math.hypot(mx, my);
  const eligible = REGIONS.filter((r, idx) => idx > 0 && r.minDist <= Math.max(1, Math.floor(distSteps)));
  const pool = eligible.length > 0 ? eligible : REGIONS.slice(1);
  const pickIdx = Math.floor(hash2d(mx, my, 3) * pool.length);
  return { x, y, region: pool[pickIdx] };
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
