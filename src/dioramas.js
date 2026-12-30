import { CELL_SIZE } from "./constants.js";

const spriteCache = new Map();
const MAX_CACHE_ENTRIES = 96;

function hashInt(x, y, salt = 0) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function parseHexRgb(hex, fallback = [56, 189, 248]) {
  const clean = String(hex || "").replace("#", "").trim();
  if (clean.length !== 6) return fallback;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return fallback;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgbStr(rgb, a = 1) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
}

function hexToRgba(hex, a) {
  return rgbStr(parseHexRgb(hex), a);
}

/**
 * Maps every region silhouetteType / biomeId in regions.js to a cohesive diorama family.
 * Avoids dumping unrelated biomes into a generic rock fallback.
 */
function getDioramaFamily(motif, biomeId = "") {
  const id = String(biomeId || "").toLowerCase();
  const m = String(motif || "").toLowerCase();

  if (m === "compass") return id.includes("astral") ? "astral" : "meadow";
  if (m === "tree") return "forest";
  if (m === "mountain") return "mountain";
  if (m === "dune" || m === "pyramid") return "desert";
  if (m === "wave" || m === "trident") return "sea";
  if (m === "crater" || m === "flame") return "volcanic";
  if (m === "cloud" || m === "wing") return "cloud";
  if (m === "lightning") return "zeus";
  if (m === "crystal") return "crystal";
  if (m === "moon") return "moon";
  if (m === "tower") return "tower";
  if (m === "gate") return "gate";
  if (m === "dragon") return "dragon";
  if (m === "spiral") return "spiral";
  if (m === "portal") return "portal";
  if (m === "sun") return "solar";

  if (id.includes("astral")) return "astral";
  if (id.includes("zeus") || id.includes("storm") || id.includes("olympus")) return "zeus";
  if (id.includes("cloud") || id.includes("nebula")) return "cloud";
  return "meadow";
}

function buildBiomePalette(region, family, themeName) {
  const isLight = themeName === "light";
  const baseRgb = Array.isArray(region.cloudRgb) ? region.cloudRgb : [30, 41, 59];
  const accentRgb = parseHexRgb(region.accentColor || "#38bdf8");
  const id = String(region.biomeId || "").toLowerCase();

  const stoneDark = isLight ? [100, 116, 139] : mixRgb(baseRgb, [15, 23, 42], 0.58);
  const stoneMid = isLight ? [148, 163, 184] : mixRgb(baseRgb, [148, 163, 184], 0.42);
  const stoneLight = isLight ? [203, 213, 225] : mixRgb(baseRgb, [226, 232, 240], 0.6);

  // Harmonized foliage palette for forest / meadow / marsh accents
  let foliageDark = [24, 62, 46];
  let foliageMid = [38, 96, 66];
  let foliageRim = [74, 152, 104];
  if (family === "forest") {
    if (id.includes("pine")) {
      foliageDark = [20, 52, 44];
      foliageMid = [32, 82, 64];
      foliageRim = [82, 158, 112];
    } else if (id.includes("bamboo")) {
      foliageDark = [20, 68, 54];
      foliageMid = [36, 118, 86];
      foliageRim = [96, 196, 146];
    } else if (id.includes("world_tree")) {
      foliageDark = [20, 66, 48];
      foliageMid = [42, 128, 78];
      foliageRim = [134, 214, 138];
    }
  } else if (family === "meadow") {
    // Calm blue-sage tones harmonized with the real meadow biome palette
    foliageDark = mixRgb(baseRgb, [28, 68, 62], 0.55);
    foliageMid = mixRgb(baseRgb, [56, 122, 106], 0.55);
    foliageRim = mixRgb(accentRgb, [152, 214, 198], 0.5);
  }

  return {
    isLight,
    baseRgb,
    accentRgb,
    accentHex: region.accentColor || "#38bdf8",
    id,
    stoneDark: rgbStr(stoneDark, isLight ? 0.85 : 0.96),
    stoneMid: rgbStr(stoneMid, isLight ? 0.88 : 0.96),
    stoneLight: rgbStr(stoneLight, isLight ? 0.9 : 0.96),
    accentDark: rgbStr(mixRgb(accentRgb, [15, 23, 42], 0.45), 0.88),
    accentMid: rgbStr(accentRgb, 0.82),
    accentSoft: rgbStr(accentRgb, isLight ? 0.34 : 0.3),
    accentRim: rgbStr(mixRgb(accentRgb, [248, 250, 252], 0.45), 0.85),
    foliageDark: rgbStr(foliageDark, 0.96),
    foliageMid: rgbStr(foliageMid, 0.96),
    foliageRim: rgbStr(foliageRim, 0.92),
    shadow: isLight ? "rgba(30, 41, 59, 0.2)" : "rgba(0, 0, 0, 0.34)",
  };
}

// ---------- Low-level clean layered helpers (single top-left light, ZERO eye-like dots) ----------

function drawGroundShadow(ctx, pal, x, y, rx, ry) {
  ctx.fillStyle = pal.shadow;
  ctx.beginPath();
  ctx.ellipse(x + 1.5, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBushProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.36, s * 0.12);
  ctx.fillStyle = pal.foliageDark;
  ctx.beginPath();
  ctx.arc(-s * 0.19, s * 0.1, s * 0.19, 0, Math.PI * 2);
  ctx.arc(s * 0.19, s * 0.12, s * 0.17, 0, Math.PI * 2);
  ctx.arc(0, s * 0.08, s * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.foliageMid;
  ctx.beginPath();
  ctx.arc(-s * 0.15, s * 0.02, s * 0.15, 0, Math.PI * 2);
  ctx.arc(s * 0.12, s * 0.05, s * 0.14, 0, Math.PI * 2);
  ctx.arc(-s * 0.02, -s * 0.05, s * 0.19, 0, Math.PI * 2);
  ctx.fill();
  // Clean single-direction top-left curved rim light (no pairs of circular dots)
  ctx.strokeStyle = pal.foliageRim;
  ctx.lineWidth = Math.max(1.8, s * 0.048);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-s * 0.02, -s * 0.05, s * 0.165, Math.PI * 1.08, Math.PI * 1.66);
  ctx.stroke();
}

function drawTreeCanopyProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 1, s * 0.23, s * 0.33, s * 0.12);
  ctx.fillStyle = "#3f2d21";
  ctx.fillRect(-s * 0.06, s * 0.06, s * 0.12, s * 0.22);
  if (pal.id.includes("pine")) {
    // Layered conifer silhouette
    const tiers = [
      { y: -0.02, w: 0.31, h: 0.24, c: pal.foliageDark },
      { y: -0.14, w: 0.25, h: 0.22, c: pal.foliageMid },
      { y: -0.26, w: 0.18, h: 0.19, c: pal.foliageMid },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.moveTo(0, s * (t.y - t.h * 0.7));
      ctx.lineTo(s * t.w, s * (t.y + t.h * 0.6));
      ctx.lineTo(-s * t.w, s * (t.y + t.h * 0.6));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.foliageRim;
      ctx.beginPath();
      ctx.moveTo(0, s * (t.y - t.h * 0.7));
      ctx.lineTo(-s * t.w * 0.12, s * (t.y + t.h * 0.56));
      ctx.lineTo(-s * t.w * 0.86, s * (t.y + t.h * 0.56));
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  if (pal.id.includes("bamboo")) {
    const stalks = [
      { x: -0.15, h: 0.52, lean: -0.04 },
      { x: 0, h: 0.62, lean: 0.02 },
      { x: 0.14, h: 0.46, lean: 0.06 },
    ];
    for (const st of stalks) {
      const bx = s * st.x;
      const by = s * 0.24;
      const tx = s * (st.x + st.lean);
      const ty = by - s * st.h;
      ctx.strokeStyle = pal.foliageDark;
      ctx.lineWidth = Math.max(3, s * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.strokeStyle = pal.foliageMid;
      ctx.lineWidth = Math.max(1.8, s * 0.052);
      ctx.beginPath();
      ctx.moveTo(bx - s * 0.015, by);
      ctx.lineTo(tx - s * 0.015, ty);
      ctx.stroke();
      // Jointed bamboo culm segments
      ctx.strokeStyle = pal.foliageDark;
      ctx.lineWidth = Math.max(1.2, s * 0.026);
      for (let seg = 1; seg <= 3; seg++) {
        const t = seg / 4;
        const sx = bx + (tx - bx) * t;
        const sy = by + (ty - by) * t;
        ctx.beginPath();
        ctx.moveTo(sx - s * 0.048, sy);
        ctx.lineTo(sx + s * 0.048, sy);
        ctx.stroke();
      }
      // Single tilted leaf blade near top
      ctx.strokeStyle = pal.foliageRim;
      ctx.lineWidth = Math.max(1.6, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(tx, ty + s * 0.08);
      ctx.quadraticCurveTo(tx + s * 0.14, ty - s * 0.02, tx + s * 0.18, ty + s * 0.05);
      ctx.stroke();
    }
    return;
  }
  ctx.fillStyle = pal.foliageDark;
  ctx.beginPath();
  ctx.arc(-s * 0.16, 0, s * 0.18, 0, Math.PI * 2);
  ctx.arc(s * 0.16, s * 0.02, s * 0.16, 0, Math.PI * 2);
  ctx.arc(0, -s * 0.12, s * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.foliageMid;
  ctx.beginPath();
  ctx.arc(-s * 0.11, -s * 0.07, s * 0.14, 0, Math.PI * 2);
  ctx.arc(s * 0.1, -s * 0.04, s * 0.13, 0, Math.PI * 2);
  ctx.arc(-s * 0.02, -s * 0.17, s * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.foliageRim;
  ctx.lineWidth = Math.max(1.8, s * 0.05);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-s * 0.02, -s * 0.17, s * 0.155, Math.PI * 1.08, Math.PI * 1.66);
  ctx.stroke();
}

function drawRockProp(ctx, s, pal, capDark = null, capLight = null) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.34, s * 0.11);
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, s * 0.21);
  ctx.lineTo(-s * 0.21, -s * 0.12);
  ctx.lineTo(s * 0.03, -s * 0.22);
  ctx.lineTo(s * 0.27, -s * 0.04);
  ctx.lineTo(s * 0.31, s * 0.21);
  ctx.closePath();
  ctx.fill();
  // Sunlit top-left facet
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.28, s * 0.19);
  ctx.lineTo(-s * 0.2, -s * 0.11);
  ctx.lineTo(s * 0.03, -s * 0.2);
  ctx.lineTo(s * 0.08, s * 0.19);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.19, -s * 0.1);
  ctx.lineTo(s * 0.03, -s * 0.2);
  ctx.lineTo(-s * 0.04, -s * 0.04);
  ctx.closePath();
  ctx.fill();
  if (capDark && capLight) {
    ctx.fillStyle = capDark;
    ctx.beginPath();
    ctx.ellipse(-s * 0.04, -s * 0.12, s * 0.19, s * 0.085, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = capLight;
    ctx.beginPath();
    ctx.ellipse(-s * 0.09, -s * 0.15, s * 0.11, s * 0.045, -0.18, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGrassTuftProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.23, s * 0.24, s * 0.075);
  ctx.lineCap = "round";
  const blades = [
    { x: -0.16, h: 0.28, tilt: -0.1, c: pal.foliageDark, w: 0.06 },
    { x: -0.06, h: 0.4, tilt: -0.04, c: pal.foliageMid, w: 0.064 },
    { x: 0.05, h: 0.34, tilt: 0.07, c: pal.foliageMid, w: 0.058 },
    { x: 0.14, h: 0.24, tilt: 0.13, c: pal.foliageRim, w: 0.05 },
  ];
  for (const b of blades) {
    ctx.strokeStyle = b.c;
    ctx.lineWidth = Math.max(1.6, s * b.w);
    ctx.beginPath();
    ctx.moveTo(s * b.x, s * 0.23);
    ctx.quadraticCurveTo(s * (b.x + b.tilt * 0.4), s * (0.23 - b.h * 0.6), s * (b.x + b.tilt), s * (0.23 - b.h));
    ctx.stroke();
  }
}

function drawSteppingStones(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.2, s * 0.3, s * 0.11);
  const stones = [
    { x: -0.16, y: 0.12, rx: 0.14, ry: 0.075 },
    { x: 0.14, y: 0.02, rx: 0.13, ry: 0.07 },
    { x: -0.02, y: -0.1, rx: 0.11, ry: 0.06 },
  ];
  for (const st of stones) {
    ctx.fillStyle = pal.stoneDark;
    ctx.beginPath();
    ctx.ellipse(s * st.x, s * (st.y + 0.025), s * st.rx, s * st.ry, -0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.stoneMid;
    ctx.beginPath();
    ctx.ellipse(s * st.x, s * st.y, s * st.rx, s * st.ry, -0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.stoneLight;
    ctx.lineWidth = Math.max(1.1, s * 0.026);
    ctx.beginPath();
    ctx.ellipse(s * (st.x - 0.015), s * (st.y - 0.01), s * st.rx * 0.62, s * st.ry * 0.45, -0.12, Math.PI, Math.PI * 1.8);
    ctx.stroke();
  }
}

function drawPebbleAccent(ctx, s, pal) {
  ctx.fillStyle = pal.shadow;
  ctx.beginPath();
  ctx.ellipse(s * 0.02, s * 0.13, s * 0.22, s * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  const pebbles = [
    { x: -0.1, y: 0.08, rx: 0.1, ry: 0.065, c: pal.stoneMid },
    { x: 0.1, y: 0.1, rx: 0.085, ry: 0.055, c: pal.stoneDark },
    { x: 0.0, y: 0.01, rx: 0.075, ry: 0.05, c: pal.stoneLight },
  ];
  for (const p of pebbles) {
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.ellipse(s * p.x, s * p.y, s * p.rx, s * p.ry, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCompassWaystone(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.34, s * 0.11);
  // Low stone plinth + engraved compass ring
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.16, s * 0.3, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.12, s * 0.28, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // Standing obelisk / compass needle stone
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, s * 0.1);
  ctx.lineTo(0, -s * 0.26);
  ctx.lineTo(s * 0.1, s * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, s * 0.1);
  ctx.lineTo(0, -s * 0.26);
  ctx.lineTo(0, s * 0.1);
  ctx.closePath();
  ctx.fill();
  // Engraved accent band
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(1.4, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(-s * 0.06, -s * 0.02);
  ctx.lineTo(0, -s * 0.12);
  ctx.lineTo(s * 0.06, -s * 0.02);
  ctx.stroke();
}

function drawFlutedColumn(ctx, s, pal, tall = true) {
  drawGroundShadow(ctx, pal, 0, s * 0.26, s * 0.31, s * 0.11);
  ctx.fillStyle = pal.stoneDark;
  ctx.fillRect(-s * 0.23, s * 0.16, s * 0.46, s * 0.09);
  ctx.fillStyle = pal.stoneMid;
  ctx.fillRect(-s * 0.19, s * 0.1, s * 0.38, s * 0.06);
  const topY = tall ? -s * 0.25 : -s * 0.13;
  ctx.fillStyle = pal.stoneMid;
  ctx.fillRect(-s * 0.13, topY, s * 0.26, s * 0.1 - topY);
  // Left sunlit facet
  ctx.fillStyle = pal.stoneLight;
  ctx.fillRect(-s * 0.13, topY, s * 0.09, s * 0.1 - topY);
  // Subtle flutes
  ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
  ctx.fillRect(-s * 0.01, topY + 2, s * 0.03, s * 0.08 - topY);
  ctx.fillRect(s * 0.06, topY + 2, s * 0.03, s * 0.08 - topY);
  // Broken angled marble crown
  ctx.fillStyle = pal.stoneLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.13, topY);
  ctx.lineTo(-s * 0.01, topY - s * 0.07);
  ctx.lineTo(s * 0.13, topY + s * 0.03);
  ctx.closePath();
  ctx.fill();
  // Accent inlay strip
  ctx.fillStyle = pal.accentSoft;
  ctx.fillRect(-s * 0.13, s * 0.03, s * 0.26, s * 0.035);
}

function drawEnergyPedestal(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.25, s * 0.33, s * 0.11);
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.roundRect(-s * 0.26, -s * 0.14, s * 0.52, s * 0.38, Math.max(2, s * 0.07));
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.fillRect(-s * 0.26, -s * 0.14, s * 0.52, s * 0.09);
  ctx.fillStyle = pal.stoneLight;
  ctx.fillRect(-s * 0.26, -s * 0.14, s * 0.22, s * 0.09);
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.4, s * 0.034);
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, -s * 0.08);
  ctx.lineTo(s * 0.05, s * 0.03);
  ctx.lineTo(-s * 0.04, s * 0.09);
  ctx.lineTo(s * 0.04, s * 0.19);
  ctx.stroke();
}

function drawStormCloudProp(ctx, s, pal, withBolt = false) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.36, s * 0.09);
  const darkCol = pal.isLight
    ? "rgba(100, 116, 139, 0.36)"
    : rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.22), 0.78);
  const midCol = pal.isLight
    ? "rgba(186, 204, 224, 0.64)"
    : rgbStr(mixRgb(mixRgb(pal.baseRgb, pal.accentRgb, 0.38), [226, 232, 240], 0.34), 0.74);
  const topCol = pal.isLight
    ? "rgba(248, 250, 252, 0.78)"
    : rgbStr(mixRgb(pal.accentRgb, [248, 250, 252], 0.56), 0.68);
  ctx.fillStyle = darkCol;
  ctx.beginPath();
  ctx.arc(-s * 0.17, s * 0.08, s * 0.19, 0, Math.PI * 2);
  ctx.arc(s * 0.17, s * 0.1, s * 0.17, 0, Math.PI * 2);
  ctx.arc(0, s * 0.06, s * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = midCol;
  ctx.beginPath();
  ctx.arc(-s * 0.14, 0, s * 0.16, 0, Math.PI * 2);
  ctx.arc(s * 0.13, s * 0.02, s * 0.14, 0, Math.PI * 2);
  ctx.arc(-s * 0.01, -s * 0.08, s * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Soft continuous top-left crest arc (no pair of eye dots)
  ctx.strokeStyle = topCol;
  ctx.lineWidth = Math.max(2, s * 0.056);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-s * 0.01, -s * 0.08, s * 0.16, Math.PI * 1.06, Math.PI * 1.66);
  ctx.stroke();
  if (withBolt) {
    ctx.strokeStyle = pal.accentRim;
    ctx.lineWidth = Math.max(1.5, s * 0.04);
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s * 0.03, s * 0.04);
    ctx.lineTo(-s * 0.05, s * 0.16);
    ctx.lineTo(s * 0.04, s * 0.16);
    ctx.lineTo(-s * 0.03, s * 0.28);
    ctx.stroke();
  }
}

function drawFloatingIsletProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.3, s * 0.24, s * 0.065);
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.27, -s * 0.06);
  ctx.lineTo(s * 0.27, -s * 0.08);
  ctx.lineTo(s * 0.14, s * 0.15);
  ctx.lineTo(0, s * 0.25);
  ctx.lineTo(-s * 0.16, s * 0.13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.25, -s * 0.06);
  ctx.lineTo(0, -s * 0.08);
  ctx.lineTo(0, s * 0.23);
  ctx.lineTo(-s * 0.15, s * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.accentMid;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.08, s * 0.27, s * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.accentRim;
  ctx.beginPath();
  ctx.ellipse(-s * 0.07, -s * 0.1, s * 0.14, s * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawMountainPeakProp(ctx, s, pal, twin = true) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.36, s * 0.1);
  if (twin) {
    // Back secondary peak
    ctx.fillStyle = pal.stoneDark;
    ctx.beginPath();
    ctx.moveTo(-s * 0.04, s * 0.22);
    ctx.lineTo(s * 0.19, -s * 0.16);
    ctx.lineTo(s * 0.38, s * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.stoneMid;
    ctx.beginPath();
    ctx.moveTo(-s * 0.04, s * 0.22);
    ctx.lineTo(s * 0.19, -s * 0.16);
    ctx.lineTo(s * 0.16, s * 0.22);
    ctx.closePath();
    ctx.fill();
  }
  // Primary peak
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, s * 0.23);
  ctx.lineTo(-s * 0.06, -s * 0.28);
  ctx.lineTo(s * 0.26, s * 0.23);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, s * 0.23);
  ctx.lineTo(-s * 0.06, -s * 0.28);
  ctx.lineTo(-s * 0.04, s * 0.23);
  ctx.closePath();
  ctx.fill();
  // Sunlit ridge cap
  ctx.fillStyle = pal.stoneLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.17, -s * 0.08);
  ctx.lineTo(-s * 0.06, -s * 0.28);
  ctx.lineTo(s * 0.02, -s * 0.14);
  ctx.lineTo(-s * 0.07, -s * 0.12);
  ctx.closePath();
  ctx.fill();
  // Faint accent mineral vein on ridge
  ctx.strokeStyle = pal.accentSoft;
  ctx.lineWidth = Math.max(1.2, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(-s * 0.08, -s * 0.04);
  ctx.lineTo(-s * 0.18, s * 0.18);
  ctx.stroke();
}

function drawCairnProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.26, s * 0.09);
  const stack = [
    { y: 0.15, rx: 0.2, ry: 0.08 },
    { y: 0.03, rx: 0.14, ry: 0.065 },
    { y: -0.08, rx: 0.095, ry: 0.05 },
  ];
  for (const st of stack) {
    ctx.fillStyle = pal.stoneDark;
    ctx.beginPath();
    ctx.ellipse(0, s * (st.y + 0.02), s * st.rx, s * st.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.stoneMid;
    ctx.beginPath();
    ctx.ellipse(-s * 0.015, s * st.y, s * st.rx * 0.92, s * st.ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = pal.accentMid;
  ctx.beginPath();
  ctx.ellipse(-s * 0.02, -s * 0.16, s * 0.05, s * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPyramidProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.36, s * 0.1);
  const sandDark = rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.28), 0.96);
  const sandMid = rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.56), 0.96);
  const sandLight = rgbStr(mixRgb(pal.accentRgb, [254, 243, 199], 0.42), 0.95);
  // Shadowed right slope
  ctx.fillStyle = sandDark;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.26);
  ctx.lineTo(s * 0.33, s * 0.22);
  ctx.lineTo(-s * 0.02, s * 0.25);
  ctx.closePath();
  ctx.fill();
  // Sunlit left slope
  ctx.fillStyle = sandMid;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.26);
  ctx.lineTo(-s * 0.02, s * 0.25);
  ctx.lineTo(-s * 0.33, s * 0.2);
  ctx.closePath();
  ctx.fill();
  // Capstone highlight
  ctx.fillStyle = sandLight;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.26);
  ctx.lineTo(s * 0.08, -s * 0.12);
  ctx.lineTo(-s * 0.09, -s * 0.11);
  ctx.closePath();
  ctx.fill();
  // Subtle horizontal step lines
  ctx.strokeStyle = "rgba(15, 23, 42, 0.18)";
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, s * 0.02);
  ctx.lineTo(s * 0.19, s * 0.02);
  ctx.moveTo(-s * 0.25, s * 0.12);
  ctx.lineTo(s * 0.26, s * 0.12);
  ctx.stroke();
}

function drawDuneProp(ctx, s, pal) {
  const sandDark = rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.26), 0.85);
  const sandLight = rgbStr(mixRgb(pal.accentRgb, [254, 243, 199], 0.3), 0.72);
  ctx.fillStyle = sandDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.38, s * 0.18);
  ctx.quadraticCurveTo(-s * 0.08, -s * 0.16, s * 0.38, s * 0.16);
  ctx.lineTo(s * 0.38, s * 0.24);
  ctx.lineTo(-s * 0.38, s * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = sandLight;
  ctx.lineWidth = Math.max(1.8, s * 0.044);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.32, s * 0.15);
  ctx.quadraticCurveTo(-s * 0.08, -s * 0.13, s * 0.22, s * 0.05);
  ctx.stroke();
}

function drawObeliskProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.25, s * 0.26, s * 0.09);
  ctx.fillStyle = pal.stoneDark;
  ctx.fillRect(-s * 0.16, s * 0.17, s * 0.32, s * 0.08);
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.11, s * 0.17);
  ctx.lineTo(-s * 0.075, -s * 0.19);
  ctx.lineTo(0, -s * 0.3);
  ctx.lineTo(s * 0.075, -s * 0.19);
  ctx.lineTo(s * 0.11, s * 0.17);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneLight;
  ctx.beginPath();
  ctx.moveTo(-s * 0.11, s * 0.17);
  ctx.lineTo(-s * 0.075, -s * 0.19);
  ctx.lineTo(0, -s * 0.3);
  ctx.lineTo(0, s * 0.17);
  ctx.closePath();
  ctx.fill();
  // Engraved vertical accent glyph
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.4, s * 0.032);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.12);
  ctx.lineTo(0, s * 0.08);
  ctx.stroke();
}

function drawCrystalProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.31, s * 0.1);
  const shards = [
    { x: -0.15, h: 0.33, w: 0.09, tilt: -0.06, c: pal.accentDark },
    { x: 0.16, h: 0.28, w: 0.08, tilt: 0.06, c: pal.accentDark },
    { x: 0.01, h: 0.5, w: 0.12, tilt: 0.0, c: pal.accentMid },
  ];
  for (const sh of shards) {
    const bx = s * sh.x;
    const by = s * 0.22;
    const tx = bx + s * sh.tilt;
    const ty = by - s * sh.h;
    ctx.fillStyle = sh.c;
    ctx.beginPath();
    ctx.moveTo(bx - s * sh.w, by);
    ctx.lineTo(tx - s * sh.w * 0.55, ty + s * 0.09);
    ctx.lineTo(tx, ty);
    ctx.lineTo(tx + s * sh.w * 0.55, ty + s * 0.09);
    ctx.lineTo(bx + s * sh.w, by);
    ctx.closePath();
    ctx.fill();
    // Sunlit left crystal facet
    ctx.fillStyle = pal.accentRim;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.moveTo(bx - s * sh.w, by);
    ctx.lineTo(tx - s * sh.w * 0.55, ty + s * 0.09);
    ctx.lineTo(tx, ty);
    ctx.lineTo(bx - s * sh.w * 0.08, by);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawRippleProp(ctx, s, pal) {
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = i === 0 ? pal.accentRim : pal.accentSoft;
    ctx.lineWidth = Math.max(1.4, s * 0.036);
    ctx.beginPath();
    ctx.ellipse(0, s * 0.12, s * (0.16 + i * 0.095), s * (0.055 + i * 0.032), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.08, s * 0.11, s * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.ellipse(-s * 0.02, s * 0.055, s * 0.07, s * 0.045, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCoralFanProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.28, s * 0.09);
  ctx.strokeStyle = pal.accentDark;
  ctx.lineWidth = Math.max(2.6, s * 0.068);
  ctx.lineCap = "round";
  const branches = [
    [-0.18, -0.06],
    [-0.08, -0.22],
    [0.05, -0.2],
    [0.18, -0.04],
  ];
  for (const [bx, by] of branches) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.2);
    ctx.quadraticCurveTo(s * bx * 0.55, s * 0.04, s * bx, s * by);
    ctx.stroke();
  }
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(1.5, s * 0.036);
  for (const [bx, by] of branches) {
    ctx.beginPath();
    ctx.moveTo(-s * 0.01, s * 0.18);
    ctx.quadraticCurveTo(s * (bx * 0.55 - 0.01), s * 0.04, s * bx, s * by);
    ctx.stroke();
  }
}

function drawWindCrestProp(ctx, s, pal) {
  ctx.lineCap = "round";
  ctx.strokeStyle = pal.accentSoft;
  ctx.lineWidth = Math.max(2.6, s * 0.068);
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, s * 0.08);
  ctx.quadraticCurveTo(-s * 0.04, -s * 0.14, s * 0.22, -s * 0.02);
  ctx.stroke();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.8, s * 0.042);
  ctx.beginPath();
  ctx.moveTo(-s * 0.22, s * 0.16);
  ctx.quadraticCurveTo(s * 0.04, s * 0.02, s * 0.28, s * 0.1);
  ctx.stroke();
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(1.6, s * 0.036);
  ctx.beginPath();
  ctx.arc(s * 0.2, -s * 0.07, s * 0.075, Math.PI * 0.3, Math.PI * 1.45);
  ctx.stroke();
}

function drawRuneTileAccent(ctx, s, pal) {
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.roundRect(-s * 0.26, -s * 0.14, s * 0.52, s * 0.32, Math.max(2, s * 0.06));
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.roundRect(-s * 0.24, -s * 0.16, s * 0.48, s * 0.28, Math.max(2, s * 0.06));
  ctx.fill();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.3, s * 0.032);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.1);
  ctx.lineTo(s * 0.1, -s * 0.02);
  ctx.lineTo(0, s * 0.06);
  ctx.lineTo(-s * 0.1, -s * 0.02);
  ctx.closePath();
  ctx.stroke();
}

function drawLilyPadAccent(ctx, s, pal) {
  ctx.strokeStyle = pal.accentSoft;
  ctx.lineWidth = Math.max(1.3, s * 0.032);
  ctx.beginPath();
  ctx.ellipse(0, s * 0.08, s * 0.32, s * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = pal.accentDark;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.06);
  ctx.ellipse(0, s * 0.06, s * 0.2, s * 0.11, 0, 0.25, Math.PI * 1.9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.3, s * 0.03);
  ctx.beginPath();
  ctx.ellipse(0, s * 0.06, s * 0.14, s * 0.075, 0, Math.PI * 1.05, Math.PI * 1.65);
  ctx.stroke();
}

function drawEmberVentAccent(ctx, s, pal) {
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.08, s * 0.26, s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.accentDark;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.07, s * 0.16, s * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.accentRim;
  ctx.beginPath();
  ctx.ellipse(-s * 0.02, s * 0.06, s * 0.08, s * 0.032, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawAstrolabeProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.26, s * 0.3, s * 0.09);
  ctx.fillStyle = pal.accentSoft;
  ctx.beginPath();
  ctx.arc(0, -s * 0.04, s * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(1.6, s * 0.04);
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.04, s * 0.29, s * 0.11, -0.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = pal.stoneLight;
  ctx.lineWidth = Math.max(1.9, s * 0.045);
  ctx.beginPath();
  ctx.arc(0, -s * 0.04, s * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.3, s * 0.03);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.14, -s * 0.04 + Math.sin(a) * s * 0.14);
    ctx.lineTo(Math.cos(a) * s * 0.26, -s * 0.04 + Math.sin(a) * s * 0.26);
    ctx.stroke();
  }
  ctx.fillStyle = pal.accentRim;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.11);
  ctx.lineTo(s * 0.06, -s * 0.04);
  ctx.lineTo(0, s * 0.03);
  ctx.lineTo(-s * 0.06, -s * 0.04);
  ctx.closePath();
  ctx.fill();
}

function drawCraterProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.21, s * 0.37, s * 0.12);
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, s * 0.18);
  ctx.lineTo(-s * 0.22, -s * 0.06);
  ctx.lineTo(s * 0.22, -s * 0.06);
  ctx.lineTo(s * 0.36, s * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.35, s * 0.17);
  ctx.lineTo(-s * 0.22, -s * 0.06);
  ctx.lineTo(0, -s * 0.04);
  ctx.lineTo(-s * 0.04, s * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.05, s * 0.24, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.stoneLight;
  ctx.lineWidth = Math.max(1.3, s * 0.032);
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.05, s * 0.22, s * 0.095, 0, Math.PI * 1.05, Math.PI * 1.72);
  ctx.stroke();
  ctx.fillStyle = pal.accentDark;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.04, s * 0.17, s * 0.072, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.accentMid;
  ctx.beginPath();
  ctx.ellipse(-s * 0.015, -s * 0.045, s * 0.1, s * 0.038, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawMagmaCrackProp(ctx, s, pal) {
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.28, s * 0.2);
  ctx.lineTo(-s * 0.2, -s * 0.08);
  ctx.lineTo(s * 0.06, -s * 0.16);
  ctx.lineTo(s * 0.28, s * 0.04);
  ctx.lineTo(s * 0.24, s * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(2.2, s * 0.052);
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.14, s * 0.14);
  ctx.lineTo(-s * 0.02, s * 0.02);
  ctx.lineTo(s * 0.08, s * 0.06);
  ctx.lineTo(s * 0.16, -s * 0.04);
  ctx.stroke();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.1, s * 0.024);
  ctx.stroke();
}

function drawArchGateProp(ctx, s, pal, crescent = false) {
  drawGroundShadow(ctx, pal, 0, s * 0.26, s * 0.35, s * 0.1);
  // Twin pillars
  ctx.fillStyle = pal.stoneDark;
  ctx.fillRect(-s * 0.25, -s * 0.12, s * 0.12, s * 0.36);
  ctx.fillRect(s * 0.13, -s * 0.12, s * 0.12, s * 0.36);
  ctx.fillStyle = pal.stoneLight;
  ctx.fillRect(-s * 0.25, -s * 0.12, s * 0.045, s * 0.36);
  ctx.fillRect(s * 0.13, -s * 0.12, s * 0.04, s * 0.36);
  // Top lintel / arch
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.roundRect(-s * 0.32, -s * 0.2, s * 0.64, s * 0.1, Math.max(2, s * 0.03));
  ctx.fill();
  ctx.fillStyle = pal.stoneLight;
  ctx.fillRect(-s * 0.32, -s * 0.2, s * 0.64, s * 0.035);
  // Inner glow or crescent crest
  if (crescent) {
    ctx.strokeStyle = pal.accentRim;
    ctx.lineWidth = Math.max(2, s * 0.048);
    ctx.beginPath();
    ctx.arc(0, -s * 0.28, s * 0.09, Math.PI * 0.2, Math.PI * 1.35);
    ctx.stroke();
  } else {
    ctx.fillStyle = pal.accentSoft;
    ctx.fillRect(-s * 0.11, -s * 0.08, s * 0.22, s * 0.3);
    ctx.strokeStyle = pal.accentMid;
    ctx.lineWidth = Math.max(1.2, s * 0.028);
    ctx.beginPath();
    ctx.moveTo(-s * 0.11, -s * 0.08);
    ctx.lineTo(s * 0.11, -s * 0.08);
    ctx.stroke();
  }
}

function drawTowerProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.26, s * 0.3, s * 0.1);
  // Tapered tower body
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, s * 0.24);
  ctx.lineTo(-s * 0.14, -s * 0.16);
  ctx.lineTo(s * 0.14, -s * 0.16);
  ctx.lineTo(s * 0.2, s * 0.24);
  ctx.closePath();
  ctx.fill();
  // Sunlit left face
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, s * 0.24);
  ctx.lineTo(-s * 0.14, -s * 0.16);
  ctx.lineTo(0, -s * 0.16);
  ctx.lineTo(0, s * 0.24);
  ctx.closePath();
  ctx.fill();
  // Battlement crown
  ctx.fillStyle = pal.stoneLight;
  ctx.fillRect(-s * 0.18, -s * 0.22, s * 0.09, s * 0.08);
  ctx.fillRect(-s * 0.045, -s * 0.22, s * 0.09, s * 0.08);
  ctx.fillRect(s * 0.09, -s * 0.22, s * 0.09, s * 0.08);
  // Narrow slit window tinted with biome accent
  ctx.fillStyle = pal.accentRim;
  ctx.fillRect(-s * 0.028, -s * 0.04, s * 0.056, s * 0.14);
}

function drawRingPortalProp(ctx, s, pal, vortex = false) {
  drawGroundShadow(ctx, pal, 0, s * 0.25, s * 0.32, s * 0.095);
  ctx.fillStyle = pal.accentSoft;
  ctx.beginPath();
  ctx.arc(0, -s * 0.02, s * 0.24, 0, Math.PI * 2);
  ctx.fill();
  if (vortex) {
    ctx.strokeStyle = pal.accentMid;
    ctx.lineWidth = Math.max(1.8, s * 0.044);
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const r = s * (0.09 + i * 0.075);
      ctx.beginPath();
      ctx.arc(0, -s * 0.02, r, i * 1.1, i * 1.1 + Math.PI * 1.35);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = pal.stoneLight;
    ctx.lineWidth = Math.max(2.6, s * 0.07);
    ctx.beginPath();
    ctx.arc(0, -s * 0.02, s * 0.23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = pal.accentRim;
    ctx.lineWidth = Math.max(1.4, s * 0.032);
    ctx.beginPath();
    ctx.arc(0, -s * 0.02, s * 0.16, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
    // Diamond conduit core
    ctx.fillStyle = pal.accentRim;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.11);
    ctx.lineTo(s * 0.08, -s * 0.02);
    ctx.lineTo(0, s * 0.07);
    ctx.lineTo(-s * 0.08, -s * 0.02);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSolarDiskProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.25, s * 0.3, s * 0.1);
  // Base plinth
  ctx.fillStyle = pal.stoneDark;
  ctx.fillRect(-s * 0.22, s * 0.16, s * 0.44, s * 0.09);
  ctx.fillStyle = pal.stoneMid;
  ctx.fillRect(-s * 0.16, s * 0.08, s * 0.32, s * 0.08);
  // Sun-dial ring & golden arc rays
  ctx.strokeStyle = pal.accentMid;
  ctx.lineWidth = Math.max(2, s * 0.048);
  ctx.beginPath();
  ctx.arc(0, -s * 0.08, s * 0.18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = pal.accentRim;
  ctx.beginPath();
  ctx.arc(0, -s * 0.08, s * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.4, s * 0.032);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI + (i * Math.PI) / 5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.22, -s * 0.08 + Math.sin(a) * s * 0.22);
    ctx.lineTo(Math.cos(a) * s * 0.29, -s * 0.08 + Math.sin(a) * s * 0.29);
    ctx.stroke();
  }
}

function drawDragonHornProp(ctx, s, pal) {
  drawGroundShadow(ctx, pal, 0, s * 0.24, s * 0.36, s * 0.11);
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(s * 0.02, s * 0.22);
  ctx.quadraticCurveTo(s * 0.14, -s * 0.1, s * 0.3, -s * 0.16);
  ctx.quadraticCurveTo(s * 0.22, s * 0.06, s * 0.26, s * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.moveTo(-s * 0.32, s * 0.22);
  ctx.quadraticCurveTo(-s * 0.18, -s * 0.24, s * 0.16, -s * 0.29);
  ctx.quadraticCurveTo(-s * 0.02, -s * 0.04, s * 0.08, s * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.stoneMid;
  ctx.beginPath();
  ctx.moveTo(-s * 0.32, s * 0.22);
  ctx.quadraticCurveTo(-s * 0.18, -s * 0.24, s * 0.16, -s * 0.29);
  ctx.quadraticCurveTo(-s * 0.1, -s * 0.08, -s * 0.1, s * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.accentDark;
  ctx.beginPath();
  ctx.ellipse(-s * 0.04, s * 0.2, s * 0.24, s * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.7, s * 0.038);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-s * 0.22, s * 0.12);
  ctx.quadraticCurveTo(-s * 0.12, -s * 0.14, s * 0.1, -s * 0.25);
  ctx.stroke();
}

function drawLunarPoolProp(ctx, s, pal) {
  ctx.fillStyle = pal.stoneDark;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.08, s * 0.32, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.accentSoft;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.07, s * 0.26, s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accentRim;
  ctx.lineWidth = Math.max(1.5, s * 0.036);
  ctx.beginPath();
  ctx.arc(0, s * 0.06, s * 0.1, Math.PI * 0.25, Math.PI * 1.45);
  ctx.stroke();
}

function drawBiomeProp(ctx, family, variant, isAccent, s, pal) {
  if (isAccent) {
    const a = variant % 3;
    switch (family) {
      case "forest":
        if (a === 0) drawGrassTuftProp(ctx, s, pal);
        else if (a === 1) drawSteppingStones(ctx, s, pal);
        else drawBushProp(ctx, s * 0.88, pal);
        break;
      case "meadow":
        if (a === 0) drawGrassTuftProp(ctx, s, pal);
        else if (a === 1) drawSteppingStones(ctx, s, pal);
        else drawBushProp(ctx, s * 0.84, pal);
        break;
      case "sea":
        if (a === 0) drawRippleProp(ctx, s, pal);
        else if (a === 1) drawLilyPadAccent(ctx, s, pal);
        else drawPebbleAccent(ctx, s, pal);
        break;
      case "desert":
        if (a === 0) drawDuneProp(ctx, s * 1.05, pal);
        else if (a === 1) drawPebbleAccent(ctx, s, pal);
        else drawRuneTileAccent(ctx, s * 0.9, pal);
        break;
      case "mountain":
        if (a === 0) drawCairnProp(ctx, s * 0.92, pal);
        else if (a === 1) drawPebbleAccent(ctx, s, pal);
        else drawSteppingStones(ctx, s, pal);
        break;
      case "cloud":
        if (a === 0) drawWindCrestProp(ctx, s * 1.05, pal);
        else if (a === 1) drawFloatingIsletProp(ctx, s * 0.82, pal);
        else drawStormCloudProp(ctx, s * 0.84, pal, false);
        break;
      case "volcanic":
        if (a === 0) drawMagmaCrackProp(ctx, s, pal);
        else if (a === 1) drawEmberVentAccent(ctx, s, pal);
        else drawPebbleAccent(ctx, s, pal);
        break;
      case "zeus":
        if (a === 0) drawRuneTileAccent(ctx, s, pal);
        else if (a === 1) drawWindCrestProp(ctx, s, pal);
        else drawPebbleAccent(ctx, s, pal);
        break;
      case "crystal":
        if (a === 0) drawCrystalProp(ctx, s * 0.82, pal);
        else if (a === 1) drawRuneTileAccent(ctx, s * 0.9, pal);
        else drawPebbleAccent(ctx, s, pal);
        break;
      case "moon":
        if (a === 0) drawLunarPoolProp(ctx, s * 0.88, pal);
        else if (a === 1) drawRuneTileAccent(ctx, s, pal);
        else drawCairnProp(ctx, s * 0.86, pal);
        break;
      case "tower":
      case "gate":
        if (a === 0) drawRuneTileAccent(ctx, s, pal);
        else if (a === 1) drawSteppingStones(ctx, s, pal);
        else drawCairnProp(ctx, s * 0.84, pal);
        break;
      case "dragon":
        if (a === 0) drawMagmaCrackProp(ctx, s, pal);
        else if (a === 1) drawEmberVentAccent(ctx, s, pal);
        else drawCrystalProp(ctx, s * 0.78, pal);
        break;
      case "spiral":
        if (a === 0) drawWindCrestProp(ctx, s, pal);
        else if (a === 1) drawRuneTileAccent(ctx, s, pal);
        else drawRippleProp(ctx, s * 0.88, pal);
        break;
      case "portal":
      case "astral":
        if (a === 0) drawRuneTileAccent(ctx, s, pal);
        else if (a === 1) drawCrystalProp(ctx, s * 0.78, pal);
        else drawSteppingStones(ctx, s, pal);
        break;
      case "solar":
        if (a === 0) drawEmberVentAccent(ctx, s, pal);
        else if (a === 1) drawRuneTileAccent(ctx, s, pal);
        else drawDuneProp(ctx, s * 0.95, pal);
        break;
      default:
        if (a === 0) drawSteppingStones(ctx, s, pal);
        else if (a === 1) drawRuneTileAccent(ctx, s, pal);
        else drawPebbleAccent(ctx, s, pal);
        break;
    }
    return;
  }

  switch (family) {
    case "forest":
      if (variant === 0) drawTreeCanopyProp(ctx, s, pal);
      else if (variant === 1) drawBushProp(ctx, s, pal);
      else if (variant === 2) drawRockProp(ctx, s, pal, pal.foliageMid, pal.foliageRim);
      else drawGrassTuftProp(ctx, s, pal);
      break;
    case "meadow":
      if (variant === 0) drawCompassWaystone(ctx, s, pal);
      else if (variant === 1) drawBushProp(ctx, s, pal);
      else if (variant === 2) drawSteppingStones(ctx, s, pal);
      else drawGrassTuftProp(ctx, s, pal);
      break;
    case "zeus":
      if (variant === 0) drawFlutedColumn(ctx, s, pal, true);
      else if (variant === 1) drawEnergyPedestal(ctx, s, pal);
      else if (variant === 2) drawStormCloudProp(ctx, s, pal, true);
      else drawFlutedColumn(ctx, s, pal, false);
      break;
    case "cloud":
      if (variant === 0) drawFloatingIsletProp(ctx, s, pal);
      else if (variant === 1) drawStormCloudProp(ctx, s, pal, false);
      else if (variant === 2) drawFlutedColumn(ctx, s, pal, false);
      else drawWindCrestProp(ctx, s, pal);
      break;
    case "mountain":
      if (variant === 0) drawMountainPeakProp(ctx, s, pal, true);
      else if (variant === 1) drawRockProp(ctx, s, pal);
      else if (variant === 2) drawCairnProp(ctx, s, pal);
      else drawMountainPeakProp(ctx, s, pal, false);
      break;
    case "desert":
      if (variant === 0) drawPyramidProp(ctx, s, pal);
      else if (variant === 1) drawDuneProp(ctx, s, pal);
      else if (variant === 2) drawObeliskProp(ctx, s, pal);
      else drawRockProp(ctx, s, pal, rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.4), 0.9), pal.accentRim);
      break;
    case "sea":
      if (pal.id.includes("marsh")) {
        if (variant === 0) drawGrassTuftProp(ctx, s, { ...pal, foliageDark: rgbStr(mixRgb(pal.baseRgb, [22, 66, 56], 0.55), 0.96), foliageMid: pal.accentDark, foliageRim: pal.accentRim });
        else if (variant === 1) drawLilyPadAccent(ctx, s, pal);
        else if (variant === 2) drawRockProp(ctx, s, pal, pal.accentDark, pal.accentRim);
        else drawRippleProp(ctx, s, pal);
      } else if (variant === 0) {
        drawRippleProp(ctx, s, pal);
      } else if (variant === 1) {
        drawCoralFanProp(ctx, s, pal);
      } else if (variant === 2) {
        drawFlutedColumn(ctx, s, pal, false);
      } else {
        drawRockProp(ctx, s, pal, pal.accentDark, pal.accentRim);
      }
      break;
    case "volcanic":
      if (variant === 0) drawCraterProp(ctx, s, pal);
      else if (variant === 1) drawMagmaCrackProp(ctx, s, pal);
      else if (variant === 2) drawMountainPeakProp(ctx, s, pal, false);
      else drawRockProp(ctx, s, pal, pal.accentDark, pal.accentMid);
      break;
    case "crystal":
      if (variant === 0) drawCrystalProp(ctx, s, pal);
      else if (variant === 1) drawMountainPeakProp(ctx, s, pal, false);
      else if (variant === 2) drawRockProp(ctx, s, pal, pal.accentDark, pal.accentRim);
      else drawObeliskProp(ctx, s, pal);
      break;
    case "moon":
      if (variant === 0) drawArchGateProp(ctx, s, pal, true);
      else if (variant === 1) drawLunarPoolProp(ctx, s, pal);
      else if (variant === 2) drawObeliskProp(ctx, s, pal);
      else drawCairnProp(ctx, s, pal);
      break;
    case "tower":
      if (variant === 0) drawTowerProp(ctx, s, pal);
      else if (variant === 1) drawFlutedColumn(ctx, s, pal, false);
      else if (variant === 2) drawObeliskProp(ctx, s, pal);
      else drawEnergyPedestal(ctx, s, pal);
      break;
    case "gate":
      if (variant === 0) drawArchGateProp(ctx, s, pal, false);
      else if (variant === 1) drawObeliskProp(ctx, s, pal);
      else if (variant === 2) drawSteppingStones(ctx, s, pal);
      else drawEnergyPedestal(ctx, s, pal);
      break;
    case "dragon":
      if (variant === 0) drawDragonHornProp(ctx, s, pal);
      else if (variant === 1) drawMountainPeakProp(ctx, s, pal, true);
      else if (variant === 2) drawMagmaCrackProp(ctx, s, pal);
      else drawCrystalProp(ctx, s, pal);
      break;
    case "spiral":
      if (variant === 0) drawRingPortalProp(ctx, s, pal, true);
      else if (variant === 1) drawObeliskProp(ctx, s, pal);
      else if (variant === 2) drawWindCrestProp(ctx, s, pal);
      else drawCrystalProp(ctx, s, pal);
      break;
    case "portal":
      if (variant === 0) drawRingPortalProp(ctx, s, pal, false);
      else if (variant === 1) drawObeliskProp(ctx, s, pal);
      else if (variant === 2) drawCrystalProp(ctx, s, pal);
      else drawEnergyPedestal(ctx, s, pal);
      break;
    case "solar":
      if (variant === 0) drawSolarDiskProp(ctx, s, pal);
      else if (variant === 1) drawObeliskProp(ctx, s, pal);
      else if (variant === 2) drawPyramidProp(ctx, s, pal);
      else drawEnergyPedestal(ctx, s, pal);
      break;
    case "astral":
      if (variant === 0) drawAstrolabeProp(ctx, s, pal);
      else if (variant === 1) drawCompassWaystone(ctx, s, pal);
      else if (variant === 2) drawCrystalProp(ctx, s, pal);
      else drawObeliskProp(ctx, s, pal);
      break;
    default:
      if (variant === 0) drawCompassWaystone(ctx, s, pal);
      else if (variant === 1) drawSteppingStones(ctx, s, pal);
      else if (variant === 2) drawRockProp(ctx, s, pal);
      else drawCairnProp(ctx, s, pal);
      break;
  }
}

// ---------- Continuous biome terrain pattern across the whole pocket ----------

function drawTerrainPattern(ctx, region, family, pal, pxW, pxH) {
  ctx.save();
  // Soft organic base gradient derived from real biome cloudRgb + accentColor
  const bg = ctx.createLinearGradient(0, 0, 0, pxH);
  if (pal.isLight) {
    bg.addColorStop(0, hexToRgba(pal.accentHex, 0.14));
    bg.addColorStop(1, hexToRgba(pal.accentHex, 0.24));
  } else {
    bg.addColorStop(0, rgbStr(mixRgb(pal.baseRgb, [15, 23, 42], 0.18), 0.62));
    bg.addColorStop(1, rgbStr(mixRgb(pal.baseRgb, [10, 15, 28], 0.34), 0.68));
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, pxW, pxH);

  // Subtle flowing contour layer so neighboring cells read as ONE unified landscape
  const contourColor = pal.isLight
    ? hexToRgba(pal.accentHex, 0.11)
    : rgbStr(mixRgb(pal.baseRgb, pal.accentRgb, 0.32), 0.18);
  ctx.strokeStyle = contourColor;
  ctx.fillStyle = contourColor;

  if (family === "desert" || family === "sea" || family === "cloud") {
    ctx.lineWidth = 2;
    const spacing = family === "cloud" ? 28 : 22;
    for (let y = -8; y <= pxH + 16; y += spacing) {
      ctx.beginPath();
      for (let x = 0; x <= pxW + 12; x += 12) {
        const wave = Math.sin((x + region.minX * 19 + y * 0.45) * 0.065) * 5;
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
  } else if (family === "tower" || family === "gate" || family === "zeus" || family === "astral" || family === "portal") {
    // Dressed stone paving seams aligned to world grid
    ctx.lineWidth = 1;
    for (const c of region.cells) {
      const x = (c.gx - region.minX) * CELL_SIZE;
      const y = (c.gy - region.minY) * CELL_SIZE;
      ctx.strokeRect(x + 3.5, y + 3.5, CELL_SIZE - 7, CELL_SIZE - 7);
    }
  } else if (family === "crystal" || family === "mountain" || family === "dragon") {
    // Angled strata / mineral facets
    ctx.lineWidth = 1.4;
    for (let i = -pxH; i < pxW + pxH; i += 28) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - pxH * 0.5, pxH);
      ctx.stroke();
    }
  } else if (family === "volcanic") {
    // Subtle dark scorch bands + warm fissure glow
    ctx.lineWidth = 1.5;
    for (const c of region.cells) {
      if ((hashInt(c.gx, c.gy, 17) & 1) === 0) continue;
      const x = (c.gx - region.minX + 0.2) * CELL_SIZE;
      const y = (c.gy - region.minY + 0.78) * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + CELL_SIZE * 0.35, y - CELL_SIZE * 0.28);
      ctx.lineTo(x + CELL_SIZE * 0.62, y - CELL_SIZE * 0.14);
      ctx.stroke();
    }
  } else if (family === "moon" || family === "spiral" || family === "solar") {
    ctx.lineWidth = 1.3;
    const cx = pxW / 2;
    const cy = pxH / 2;
    const maxR = Math.hypot(pxW, pxH) * 0.55;
    for (let r = 18; r < maxR; r += 22) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Organic meadow/forest ground patches so empty gaps feel like soft mossy turf
    for (const c of region.cells) {
      const h = hashInt(c.gx, c.gy, 29);
      const px = (c.gx - region.minX + 0.25 + ((h % 50) / 100)) * CELL_SIZE;
      const py = (c.gy - region.minY + 0.25 + (((h >>> 8) % 50) / 100)) * CELL_SIZE;
      const rx = 14 + (h % 9);
      ctx.beginPath();
      ctx.ellipse(px, py, rx, rx * 0.58, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Single-direction soft light wash from top-left across the entire pocket
  const light = ctx.createLinearGradient(0, 0, pxW, pxH);
  light.addColorStop(0, pal.isLight ? "rgba(255, 255, 255, 0.2)" : hexToRgba(pal.accentHex, 0.13));
  light.addColorStop(0.58, hexToRgba(pal.accentHex, 0));
  light.addColorStop(1, "rgba(0, 0, 0, 0.14)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, pxW, pxH);
  ctx.restore();
}

// ---------- Pocket-aware non-empty smart distribution planner ----------

function findBest2x2Block(region, cellSet) {
  const candidates = [];
  for (const c of region.cells) {
    if (
      cellSet.has(`${c.gx + 1},${c.gy}`) &&
      cellSet.has(`${c.gx},${c.gy + 1}`) &&
      cellSet.has(`${c.gx + 1},${c.gy + 1}`)
    ) {
      candidates.push(c);
    }
  }
  if (candidates.length === 0) return null;
  const cx = (region.minX + region.maxX + 1) / 2;
  const cy = (region.minY + region.maxY + 1) / 2;
  candidates.sort((a, b) => {
    const da = Math.hypot(a.gx + 1 - cx, a.gy + 1 - cy);
    const db = Math.hypot(b.gx + 1 - cx, b.gy + 1 - cy);
    if (Math.abs(da - db) > 0.25) return da - db;
    return hashInt(a.gx, a.gy, 61) - hashInt(b.gx, b.gy, 61);
  });
  return candidates[0];
}

function pickDiverseVariant(gx, gy, usedByCoord, counts, poolSize, salt = 41) {
  let bestV = 0;
  let bestScore = Infinity;
  const seedBase = hashInt(gx, gy, salt);

  for (let v = 0; v < poolSize; v++) {
    let score = (counts[v] || 0) * 18;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const nv = usedByCoord.get(`${gx + dx},${gy + dy}`);
        if (nv === v) {
          score += dx === 0 || dy === 0 ? 100 : 48;
        }
      }
    }
    score += ((seedBase + v * 2654435761) >>> 0) % 7;
    if (score < bestScore) {
      bestScore = score;
      bestV = v;
    }
  }
  return bestV;
}

/**
 * Guarantees NO wall is ever empty and distributes props evenly with hierarchy:
 *  - Optional 2×2 focal landmark centerpiece (plus 3 distinct corner companions) on >= 4-cell pockets with a 2×2 block
 *  - Pocket-wide least-used, ortho+diagonal anti-repeat focal props (~55%) + biome-matched calm accents (~45%)
 */
function buildPlacementPlan(region, cellSet) {
  const placements = [];
  const covered = new Set();
  const focalByCoord = new Map();
  const accentByCoord = new Map();
  const focalCounts = [0, 0, 0, 0];
  const accentCounts = [0, 0, 0];
  const sorted = region.cells.slice().sort((a, b) => a.gy - b.gy || a.gx - b.gx);

  // 1) Give 2×2+ pockets with a contiguous 2×2 block a rich centerpiece landmark
  if (region.cells.length >= 4) {
    const block = findBest2x2Block(region, cellSet);
    const wantCenterpiece = block && (region.cells.length >= 6 || (hashInt(block.gx, block.gy, 97) % 100) < 62);
    if (wantCenterpiece) {
      const bx = (block.gx - region.minX + 1) * CELL_SIZE;
      const by = (block.gy - region.minY + 1) * CELL_SIZE;
      placements.push({
        x: bx,
        y: by - CELL_SIZE * 0.04,
        scale: 1.56,
        variant: 0,
        isAccent: false,
        sortY: by,
      });
      focalCounts[0] += 1;
      const companions = [
        { ox: -0.58, oy: 0.46, v: 0, s: 0.72 },
        { ox: 0.58, oy: 0.46, v: 1, s: 0.7 },
        { ox: 0.56, oy: -0.48, v: 2, s: 0.64 },
        { ox: -0.56, oy: -0.48, v: 0, s: 0.62 },
      ];
      for (const comp of companions) {
        const py = by + comp.oy * CELL_SIZE;
        placements.push({
          x: bx + comp.ox * CELL_SIZE,
          y: py,
          scale: comp.s,
          variant: comp.v,
          isAccent: true,
          sortY: py,
        });
        accentCounts[comp.v] += 1;
      }
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const ck = `${block.gx + dx},${block.gy + dy}`;
        covered.add(ck);
        focalByCoord.set(ck, 0);
      }
    }
  }

  // 2) Populate EVERY remaining cell (zero empty cells) with anti-repeat rhythm & scale hierarchy
  let focalCount = placements.length > 0 ? 1 : 0;
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    const key = `${c.gx},${c.gy}`;
    if (covered.has(key)) continue;

    const checker = Math.abs(c.gx + c.gy) & 1;
    const isSingle = sorted.length === 1;
    const isTiny = sorted.length <= 3;
    const roll = hashInt(c.gx, c.gy, 73) % 100;

    let isAccent;
    if (isSingle) {
      isAccent = false;
    } else if (isTiny) {
      isAccent = i > 0 && focalCount > 0 && checker === 1 && roll < 60;
    } else {
      isAccent = checker === 1 ? roll < 75 : roll < 22;
      if (i === sorted.length - 1 && focalCount === 0) isAccent = false;
    }

    let variant;
    if (isSingle) {
      variant = 0;
    } else if (isAccent) {
      variant = pickDiverseVariant(c.gx, c.gy, accentByCoord, accentCounts, 3, 53);
      accentByCoord.set(key, variant);
      accentCounts[variant] += 1;
    } else {
      variant = pickDiverseVariant(c.gx, c.gy, focalByCoord, focalCounts, 4, 41);
      focalByCoord.set(key, variant);
      focalCounts[variant] += 1;
      focalCount++;
    }

    const jx = isSingle ? 0 : ((hashInt(c.gx, c.gy, 3) % 7) - 3) * 1.1;
    const jy = isSingle ? 0 : ((hashInt(c.gx, c.gy, 5) % 5) - 2) * 0.9;
    const scale = isSingle
      ? 1.02
      : isAccent
        ? 0.72 + ((hashInt(c.gx, c.gy, 19) % 14) / 100)
        : 0.88 + ((hashInt(c.gx, c.gy, 19) % 18) / 100);

    const cx = (c.gx - region.minX + 0.5) * CELL_SIZE + jx;
    const cy = (c.gy - region.minY + 0.52) * CELL_SIZE + jy;
    placements.push({
      x: cx,
      y: cy,
      scale,
      variant,
      isAccent,
      sortY: cy,
    });
  }

  placements.sort((a, b) => a.sortY - b.sortY || a.x - b.x);
  return placements;
}

function getOrBuildDioramaCanvas(region, themeName) {
  const family = getDioramaFamily(region.motif || "compass", region.biomeId || "");
  const shapeKey = region.cells.map((c) => `${c.gx - region.minX},${c.gy - region.minY}`).join(";");
  const rgbKey = Array.isArray(region.cloudRgb) ? region.cloudRgb.join(",") : "";
  const key = `v45:${family}:${region.biomeId || ""}:${region.accentColor || ""}:${rgbKey}:${region.minX},${region.minY}:${region.w}x${region.h}:${themeName}:${shapeKey}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  if (typeof document === "undefined") return null;
  const pxW = region.w * CELL_SIZE;
  const pxH = region.h * CELL_SIZE;
  const off = document.createElement("canvas");
  off.width = pxW;
  off.height = pxH;
  const octx = off.getContext("2d");
  if (!octx) return null;

  const pal = buildBiomePalette(region, family, themeName);
  const cellSet = new Set(region.cells.map((c) => `${c.gx},${c.gy}`));

  // 1) Seamless full-cell clip so neighboring wall cells have zero corner pinholes
  octx.save();
  octx.beginPath();
  for (const c of region.cells) {
    octx.rect((c.gx - region.minX) * CELL_SIZE, (c.gy - region.minY) * CELL_SIZE, CELL_SIZE, CELL_SIZE);
  }
  octx.clip();

  drawTerrainPattern(octx, region, family, pal, pxW, pxH);

  // 2) Full, balanced, non-empty prop distribution
  const placements = buildPlacementPlan(region, cellSet);
  for (const p of placements) {
    octx.save();
    octx.translate(p.x, p.y);
    drawBiomeProp(octx, family, p.variant, p.isAccent, CELL_SIZE * p.scale, pal);
    octx.restore();
  }

  // 2.5) Subtle recessed inner bevel along exposed perimeter edges (depth between raised boards)
  octx.strokeStyle = pal.isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(0, 0, 0, 0.36)";
  octx.lineWidth = 4;
  octx.beginPath();
  for (const c of region.cells) {
    const x = (c.gx - region.minX) * CELL_SIZE;
    const y = (c.gy - region.minY) * CELL_SIZE;
    if (!cellSet.has(`${c.gx},${c.gy - 1}`)) { octx.moveTo(x, y + 1); octx.lineTo(x + CELL_SIZE, y + 1); }
    if (!cellSet.has(`${c.gx - 1},${c.gy}`)) { octx.moveTo(x + 1, y); octx.lineTo(x + 1, y + CELL_SIZE); }
  }
  octx.stroke();

  octx.strokeStyle = pal.isLight ? "rgba(255, 255, 255, 0.38)" : hexToRgba(pal.accentHex, 0.16);
  octx.lineWidth = 2;
  octx.beginPath();
  for (const c of region.cells) {
    const x = (c.gx - region.minX) * CELL_SIZE;
    const y = (c.gy - region.minY) * CELL_SIZE;
    if (!cellSet.has(`${c.gx},${c.gy + 1}`)) { octx.moveTo(x, y + CELL_SIZE - 1); octx.lineTo(x + CELL_SIZE, y + CELL_SIZE - 1); }
    if (!cellSet.has(`${c.gx + 1},${c.gy}`)) { octx.moveTo(x + CELL_SIZE - 1, y); octx.lineTo(x + CELL_SIZE - 1, y + CELL_SIZE); }
  }
  octx.stroke();
  octx.restore();

  // 3) Crisp carved perimeter border with subtle accent tint
  octx.strokeStyle = pal.isLight ? "rgba(71, 85, 105, 0.26)" : hexToRgba(pal.accentHex, 0.24);
  octx.lineWidth = 1.25;
  octx.beginPath();
  for (const c of region.cells) {
    const x = (c.gx - region.minX) * CELL_SIZE;
    const y = (c.gy - region.minY) * CELL_SIZE;
    if (!cellSet.has(`${c.gx},${c.gy - 1}`)) {
      octx.moveTo(x, y + 0.65);
      octx.lineTo(x + CELL_SIZE, y + 0.65);
    }
    if (!cellSet.has(`${c.gx},${c.gy + 1}`)) {
      octx.moveTo(x, y + CELL_SIZE - 0.65);
      octx.lineTo(x + CELL_SIZE, y + CELL_SIZE - 0.65);
    }
    if (!cellSet.has(`${c.gx - 1},${c.gy}`)) {
      octx.moveTo(x + 0.65, y);
      octx.lineTo(x + 0.65, y + CELL_SIZE);
    }
    if (!cellSet.has(`${c.gx + 1},${c.gy}`)) {
      octx.moveTo(x + CELL_SIZE - 0.65, y);
      octx.lineTo(x + CELL_SIZE - 0.65, y + CELL_SIZE);
    }
  }
  octx.stroke();

  if (spriteCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = spriteCache.keys().next().value;
    spriteCache.delete(firstKey);
  }
  spriteCache.set(key, off);
  return off;
}

/**
 * Draws a cached offscreen-canvas layered biome diorama filling EVERY cell
 * of an enclosed void pocket. Zero shadowBlur, non-interactive.
 */
export function drawVoidDiorama(ctx, region, themeName) {
  const sprite = getOrBuildDioramaCanvas(region, themeName);
  if (!sprite) return;
  ctx.drawImage(
    sprite,
    region.minX * CELL_SIZE,
    region.minY * CELL_SIZE,
    region.w * CELL_SIZE,
    region.h * CELL_SIZE
  );
}
