import { getRegionAtWorld, getVisibleRegionCenters } from "./regions.js";

const ATLAS_TILE = 380;

function hash2d(tx, ty, i) {
  let n = Math.imul(tx, 374761393) + Math.imul(ty, 668265263) + Math.imul(i, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function getInkColor(themeName, alpha) {
  if (themeName === "light") return `rgba(30, 58, 95, ${alpha.toFixed(3)})`;
  if (themeName === "ocean") return `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
  return `rgba(148, 184, 224, ${alpha.toFixed(3)})`;
}

function getAccentInk(themeName, alpha) {
  if (themeName === "light") return `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
  if (themeName === "ocean") return `rgba(45, 212, 191, ${alpha.toFixed(3)})`;
  return `rgba(96, 165, 250, ${alpha.toFixed(3)})`;
}

function drawMountains(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;

  // Back ridge
  ctx.beginPath();
  ctx.moveTo(-s * 0.9, s * 0.45);
  ctx.lineTo(-s * 0.35, -s * 0.45);
  ctx.lineTo(s * 0.1, s * 0.15);
  ctx.lineTo(s * 0.5, -s * 0.3);
  ctx.lineTo(s * 0.95, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center peak highlight
  ctx.beginPath();
  ctx.moveTo(-s * 0.48, s * 0.45);
  ctx.lineTo(0, -s * 0.72);
  ctx.lineTo(s * 0.48, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Snowline crease
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, -s * 0.2);
  ctx.lineTo(0, -s * 0.72);
  ctx.lineTo(s * 0.1, -s * 0.05);
  ctx.stroke();
  ctx.restore();
}

function drawRuinsTower(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.3;

  // Stepped tower silhouette
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, s * 0.65);
  ctx.lineTo(-s * 0.28, -s * 0.15);
  ctx.lineTo(-s * 0.18, -s * 0.15);
  ctx.lineTo(-s * 0.18, -s * 0.62);
  ctx.lineTo(0, -s * 0.85);
  ctx.lineTo(s * 0.18, -s * 0.62);
  ctx.lineTo(s * 0.18, -s * 0.1);
  ctx.lineTo(s * 0.28, -s * 0.1);
  ctx.lineTo(s * 0.36, s * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Broken side arch
  ctx.beginPath();
  ctx.moveTo(s * 0.36, s * 0.65);
  ctx.lineTo(s * 0.64, s * 0.65);
  ctx.lineTo(s * 0.56, s * 0.18);
  ctx.lineTo(s * 0.34, s * 0.28);
  ctx.stroke();
  ctx.restore();
}

function drawCompassRose(ctx, x, y, s, stroke, accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;

  ctx.beginPath();
  ctx.arc(0, 0, s * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // 4 major + 4 minor points
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? s * 0.92 : s * 0.52;
    const w = i % 2 === 0 ? s * 0.14 : s * 0.08;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? accent : stroke;
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, len * 0.12);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawDragonSerpent(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill;
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";

  // Curved S-shaped sea serpent / dragon body
  ctx.beginPath();
  ctx.moveTo(-s * 0.95, s * 0.25);
  ctx.bezierCurveTo(-s * 0.55, -s * 0.65, -s * 0.1, s * 0.75, s * 0.4, -s * 0.25);
  ctx.bezierCurveTo(s * 0.62, -s * 0.65, s * 0.9, -s * 0.35, s * 0.98, -s * 0.1);
  ctx.stroke();

  // Dorsal fin crests
  for (let i = -2; i <= 2; i++) {
    const fx = i * s * 0.28;
    const fy = Math.sin(i * 1.1) * s * 0.22 - s * 0.08;
    ctx.beginPath();
    ctx.moveTo(fx - 4, fy);
    ctx.lineTo(fx + 2, fy - s * 0.18);
    ctx.lineTo(fx + 8, fy + 2);
    ctx.closePath();
    ctx.fill();
  }

  // Head crest
  ctx.beginPath();
  ctx.arc(s * 0.94, -s * 0.12, s * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFloatingIsland(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.3;

  // Flat top plateau + tapered rocky underside
  ctx.beginPath();
  ctx.moveTo(-s * 0.78, -s * 0.12);
  ctx.quadraticCurveTo(0, -s * 0.32, s * 0.78, -s * 0.12);
  ctx.lineTo(s * 0.42, s * 0.22);
  ctx.lineTo(s * 0.08, s * 0.66);
  ctx.lineTo(-s * 0.26, s * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny drifting rock shards below
  ctx.beginPath();
  ctx.arc(-s * 0.28, s * 0.56, s * 0.08, 0, Math.PI * 2);
  ctx.arc(s * 0.26, s * 0.48, s * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDashedRoute(ctx, tx, ty, stroke) {
  if (hash2d(tx, ty, 77) < 0.48) return;
  const x1 = (tx + 0.15 + hash2d(tx, ty, 11) * 0.3) * ATLAS_TILE;
  const y1 = (ty + 0.2 + hash2d(tx, ty, 12) * 0.6) * ATLAS_TILE;
  const x2 = x1 + (0.65 + hash2d(tx, ty, 13) * 0.45) * ATLAS_TILE;
  const y2 = y1 + (-0.4 + hash2d(tx, ty, 14) * 0.8) * ATLAS_TILE;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2 + (hash2d(tx, ty, 15) - 0.5) * 140;

  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 8]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tiny 'x' waypoint marker at destination
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x2 - 5, y2 - 5);
  ctx.lineTo(x2 + 5, y2 + 5);
  ctx.moveTo(x2 + 5, y2 - 5);
  ctx.lineTo(x2 - 5, y2 + 5);
  ctx.stroke();
  ctx.restore();
}

function drawLightning(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(s * 0.12, -s * 0.85);
  ctx.lineTo(-s * 0.35, -s * 0.05);
  ctx.lineTo(s * 0.04, -s * 0.05);
  ctx.lineTo(-s * 0.18, s * 0.85);
  ctx.lineTo(s * 0.38, -s * 0.2);
  ctx.lineTo(-s * 0.02, -s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFlame(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.82);
  ctx.bezierCurveTo(s * 0.55, -s * 0.25, s * 0.58, s * 0.55, 0, s * 0.72);
  ctx.bezierCurveTo(-s * 0.58, s * 0.55, -s * 0.55, -s * 0.25, 0, -s * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawWave(ctx, x, y, s, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  for (let row = -1; row <= 1; row++) {
    const oy = row * s * 0.32;
    ctx.beginPath();
    ctx.moveTo(-s * 0.85, oy);
    ctx.quadraticCurveTo(-s * 0.42, oy - s * 0.24, 0, oy);
    ctx.quadraticCurveTo(s * 0.42, oy + s * 0.24, s * 0.85, oy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawForest(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.3;
  for (const [ox, sc] of [[-s * 0.42, 0.75], [0, 1], [s * 0.42, 0.8]]) {
    ctx.beginPath();
    ctx.moveTo(ox, -s * 0.65 * sc);
    ctx.lineTo(ox + s * 0.32 * sc, s * 0.4 * sc);
    ctx.lineTo(ox - s * 0.32 * sc, s * 0.4 * sc);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawPyramid(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.68);
  ctx.lineTo(s * 0.78, s * 0.48);
  ctx.lineTo(-s * 0.78, s * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.28, -s * 0.26);
  ctx.lineTo(s * 0.28, -s * 0.26);
  ctx.moveTo(-s * 0.52, s * 0.1);
  ctx.lineTo(s * 0.52, s * 0.1);
  ctx.stroke();
  ctx.restore();
}

function drawCrystal(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.82);
  ctx.lineTo(s * 0.42, -s * 0.1);
  ctx.lineTo(s * 0.24, s * 0.72);
  ctx.lineTo(-s * 0.24, s * 0.72);
  ctx.lineTo(-s * 0.42, -s * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPortal(ctx, x, y, s, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawTrident(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill;
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";

  // Ocean vortex rings behind trident
  ctx.save();
  ctx.globalAlpha *= 0.6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, s * 0.08, s * 0.85, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, s * 0.08, s * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Central shaft & 3 prongs
  ctx.beginPath();
  ctx.moveTo(0, s * 0.85);
  ctx.lineTo(0, -s * 0.82);
  ctx.moveTo(-s * 0.42, -s * 0.58);
  ctx.quadraticCurveTo(-s * 0.36, -s * 0.05, 0, -s * 0.02);
  ctx.quadraticCurveTo(s * 0.36, -s * 0.05, s * 0.42, -s * 0.58);
  ctx.stroke();

  // Prong spear tips
  for (const [px, py] of [[0, -s * 0.88], [-s * 0.42, -s * 0.62], [s * 0.42, -s * 0.62]]) {
    ctx.beginPath();
    ctx.moveTo(px, py - s * 0.1);
    ctx.lineTo(px + s * 0.09, py + s * 0.1);
    ctx.lineTo(px - s * 0.09, py + s * 0.1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawMoon(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.72, 0.4, Math.PI * 2 - 0.4);
  ctx.quadraticCurveTo(-s * 0.15, 0, Math.cos(0.4) * s * 0.72, Math.sin(0.4) * s * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGate(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;
  // Ancient torii / portal gate
  ctx.beginPath();
  ctx.moveTo(-s * 0.78, -s * 0.48);
  ctx.quadraticCurveTo(0, -s * 0.72, s * 0.78, -s * 0.48);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.56, -s * 0.24);
  ctx.lineTo(s * 0.56, -s * 0.24);
  ctx.moveTo(-s * 0.42, -s * 0.48);
  ctx.lineTo(-s * 0.42, s * 0.68);
  ctx.moveTo(s * 0.42, -s * 0.48);
  ctx.lineTo(s * 0.42, s * 0.68);
  ctx.stroke();
  ctx.restore();
}

function drawWing(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.1);
    ctx.quadraticCurveTo(dir * s * 0.55, -s * 0.75, dir * s * 0.92, -s * 0.35);
    ctx.lineTo(dir * s * 0.62, s * 0.02);
    ctx.lineTo(dir * s * 0.42, s * 0.24);
    ctx.lineTo(dir * s * 0.16, s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpiral(ctx, x, y, s, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 5.2; a += 0.18) {
    const r = (a / (Math.PI * 5.2)) * s * 0.85;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (a === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawSun(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5);
    ctx.lineTo(Math.cos(a) * s * 0.82, Math.sin(a) * s * 0.82);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCloudBank(ctx, x, y, s, stroke, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(-s * 0.36, s * 0.08, s * 0.28, 0, Math.PI * 2);
  ctx.arc(0, -s * 0.12, s * 0.38, 0, Math.PI * 2);
  ctx.arc(s * 0.38, s * 0.08, s * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCenterpieceByType(ctx, kind, x, y, s, stroke, fill, accent) {
  if (kind === "lightning") {
    // Ancient temple columns flanking Zeus's lightning bolt
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    for (const ox of [-s * 0.65, -s * 0.42, s * 0.42, s * 0.65]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + s * 0.65);
      ctx.lineTo(x + ox, y - s * 0.25);
      ctx.stroke();
    }
    ctx.restore();
    drawLightning(ctx, x, y - s * 0.08, s * 0.9, stroke, fill);
  } else if (kind === "flame") {
    // Volcanic ridge + glowing flame
    drawMountains(ctx, x, y + s * 0.22, s * 0.85, stroke, fill);
    drawFlame(ctx, x, y - s * 0.15, s * 0.78, stroke, fill);
  } else if (kind === "trident") drawTrident(ctx, x, y, s, stroke, fill);
  else if (kind === "moon") drawMoon(ctx, x, y, s, stroke, fill);
  else if (kind === "gate") drawGate(ctx, x, y, s, stroke, fill);
  else if (kind === "wing") drawWing(ctx, x, y, s, stroke, fill);
  else if (kind === "spiral") drawSpiral(ctx, x, y, s, stroke);
  else if (kind === "sun") drawSun(ctx, x, y, s, stroke, fill);
  else if (kind === "cloud") drawCloudBank(ctx, x, y, s, stroke, fill);
  else if (kind === "wave") drawWave(ctx, x, y, s * 0.95, stroke);
  else if (kind === "tree" || kind === "forest") drawForest(ctx, x, y, s * 0.95, stroke, fill);
  else if (kind === "pyramid") drawPyramid(ctx, x, y, s * 0.95, stroke, fill);
  else if (kind === "crystal") drawCrystal(ctx, x, y, s * 0.9, stroke, fill);
  else if (kind === "portal") drawPortal(ctx, x, y, s * 0.9, stroke);
  else if (kind === "mountain" || kind === "dune" || kind === "crater") drawMountains(ctx, x, y, s, stroke, fill);
  else if (kind === "tower") drawRuinsTower(ctx, x, y, s, stroke, fill);
  else if (kind === "compass") drawCompassRose(ctx, x, y, s * 0.85, stroke, accent);
  else if (kind === "dragon") drawDragonSerpent(ctx, x, y, s * 0.95, stroke, fill);
  else drawFloatingIsland(ctx, x, y, s * 0.85, stroke, fill);
}

/**
 * Draws deterministic biome-matched fantasy cartography silhouettes onto the fog mask
 * BEFORE destination-out cutouts so open chunks cleanly reveal through them.
 */
export function drawAtlasLandmarks(fctx, bounds, themeName) {
  const minTX = Math.floor(bounds.minX / ATLAS_TILE) - 1;
  const maxTX = Math.floor(bounds.maxX / ATLAS_TILE) + 1;
  const minTY = Math.floor(bounds.minY / ATLAS_TILE) - 1;
  const maxTY = Math.floor(bounds.maxY / ATLAS_TILE) + 1;

  for (let tx = minTX; tx <= maxTX; tx++) {
    for (let ty = minTY; ty <= maxTY; ty++) {
      const presence = hash2d(tx, ty, 1);
      drawDashedRoute(fctx, tx, ty, getInkColor(themeName, 0.16));
      if (presence < 0.36) continue;

      const x = (tx + 0.18 + hash2d(tx, ty, 2) * 0.64) * ATLAS_TILE;
      const y = (ty + 0.18 + hash2d(tx, ty, 3) * 0.64) * ATLAS_TILE;
      const s = 42 + hash2d(tx, ty, 4) * 34;
      const alpha = 0.18 + hash2d(tx, ty, 5) * 0.12;
      const region = getRegionAtWorld(x, y);
      const stroke = themeName === "light" ? getInkColor(themeName, alpha) : region.accentColor;
      const fill = getInkColor(themeName, alpha * 0.3);
      const accent = getAccentInk(themeName, alpha * 0.9);

      fctx.save();
      fctx.globalAlpha = themeName === "light" ? 1 : alpha;
      drawCenterpieceByType(fctx, region.silhouetteType, x, y, s, stroke, fill, accent);
      fctx.restore();
    }
  }

  // Draw bold iconic centerpiece illustrations at each Voronoi biome center
  const centers = getVisibleRegionCenters(bounds, 320);
  for (const site of centers) {
    const { wx, wy, region } = site;
    const stroke = themeName === "light" ? getInkColor(themeName, 0.32) : region.accentColor;
    const fill = themeName === "light" ? getInkColor(themeName, 0.12) : "rgba(15, 23, 42, 0.38)";
    fctx.save();
    fctx.globalAlpha = themeName === "light" ? 0.85 : 0.42;
    drawCenterpieceByType(fctx, region.silhouetteType, wx, wy - 10, 86, stroke, fill, stroke);
    fctx.restore();
  }
}

/**
 * Draws crisp biome name / icon / lock distance pills above the fog layer
 * (skipped whenever an active chunk overlaps the center so boards stay unobstructed).
 */
export function drawRegionLabels(ctx, bounds, chunks, discoveredSet, zoom, themeName) {
  if (zoom < 0.24) return;
  const isLight = themeName === "light";
  const centers = getVisibleRegionCenters(bounds, 220);
  const discovered = discoveredSet instanceof Set ? discoveredSet : new Set(discoveredSet || []);

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const site of centers) {
    // Skip label if close to an already-opened chunk to avoid overlapping boards
    let covered = false;
    for (const c of chunks.values()) {
      if (Math.hypot(site.cx - c.cx, site.cy - c.cy) < 1.9) {
        covered = true;
        break;
      }
    }
    if (covered) continue;

    const isFound = discovered.has(site.region.id);
    const label = isFound
      ? `${site.region.icon} ${site.region.name}`
      : site.dist <= 6
        ? `${site.region.icon} ${site.region.name}`
        : `🔒 Uzaklık: ${site.dist}`;

    const scale = Math.max(0.85, Math.min(1.65, 1 / Math.max(0.45, zoom)));
    const fontSize = Math.round(13 * scale);
    ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const metrics = ctx.measureText(label);
    const pw = metrics.width + 20 * scale;
    const ph = 26 * scale;
    const px = site.wx - pw / 2;
    const py = site.wy + 68 - ph / 2;

    ctx.fillStyle = isLight ? "rgba(255, 255, 255, 0.86)" : "rgba(10, 15, 26, 0.74)";
    ctx.strokeStyle = isFound
      ? site.region.accentColor
      : isLight
        ? "rgba(71, 85, 105, 0.32)"
        : "rgba(148, 163, 184, 0.42)";
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFound
      ? (isLight ? "#0f172a" : site.region.accentColor)
      : (isLight ? "#334155" : "#cbd5e1");
    ctx.fillText(label, site.wx, py + ph / 2 + 0.5);
  }
  ctx.restore();
}

/**
 * Tier-specific decorative corner seals/runes for opened chunks and '+' slots.
 */
export function drawTierFrameDecorations(ctx, wx0, wy0, size, tier, isBoss, color, now, reduceMotion) {
  ctx.save();
  const corners = [
    [wx0, wy0, 1, 1],
    [wx0 + size, wy0, -1, 1],
    [wx0, wy0 + size, 1, -1],
    [wx0 + size, wy0 + size, -1, -1],
  ];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (tier === "secret") {
    const pulse = reduceMotion ? 0.72 : 0.52 + Math.sin(now / 520) * 0.28;
    ctx.strokeStyle = `rgba(34, 211, 238, ${(0.35 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(wx0 - 6, wy0 - 6, size + 12, size + 12);

    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2.4;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 22, cy - sy * 6);
      ctx.lineTo(cx - sx * 6, cy - sy * 6);
      ctx.lineTo(cx - sx * 6, cy + sy * 22);
      ctx.stroke();
      // 4-point star pip at outer corner
      const px = cx - sx * 6;
      const py = cy - sy * 6;
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.moveTo(px, py - 5);
      ctx.lineTo(px + 2, py - 2);
      ctx.lineTo(px + 5, py);
      ctx.lineTo(px + 2, py + 2);
      ctx.lineTo(px, py + 5);
      ctx.lineTo(px - 2, py + 2);
      ctx.lineTo(px - 5, py);
      ctx.lineTo(px - 2, py - 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tier === "mythic") {
    const pulse = reduceMotion ? 0.55 : 0.38 + Math.sin(now / 620) * 0.28;
    ctx.strokeStyle = `rgba(192, 132, 252, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(wx0 - 5, wy0 - 5, size + 10, size + 10);

    for (const [cx, cy, sx, sy] of corners) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx + sx * 20, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * 20);
      ctx.stroke();
      const px = cx - sx * 5;
      const py = cy - sy * 5;
      ctx.fillStyle = "#c084fc";
      ctx.beginPath();
      ctx.moveTo(px, py - 4);
      ctx.lineTo(px + 4, py);
      ctx.lineTo(px, py + 4);
      ctx.lineTo(px - 4, py);
      ctx.closePath();
      ctx.fill();
    }
  } else if (isBoss) {
    const pulse = reduceMotion ? 0.55 : 0.45 + Math.sin(now / 650) * 0.35;
    ctx.strokeStyle = `rgba(244, 63, 94, ${(0.35 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(wx0 - 6, wy0 - 6, size + 12, size + 12);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 22, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * 22);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx + sx * 6, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * 6);
      ctx.closePath();
      ctx.fill();
    }
  } else if (tier === "elite") {
    const pulse = reduceMotion ? 0.4 : 0.3 + Math.sin(now / 900) * 0.25;
    ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(wx0 - 5, wy0 - 5, size + 10, size + 10);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx - sx * 5, cy + sy * 16);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx + sx * 16, cy - sy * 5);
      ctx.stroke();
    }
  } else if (tier === "risky") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx - sx * 5, cy + sy * 15);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx + sx * 15, cy - sy * 5);
      ctx.stroke();
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(cx + sx * 9, cy - sy * 9);
      ctx.lineTo(cx - sx * 9, cy + sy * 9);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } else if (tier === "medium") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.9;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 14, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * 14);
      ctx.stroke();
    }
  } else {
    // Standard: crisp delicate compass tick corners sitting cleanly outside border
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 11, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy - sy * 5);
      ctx.lineTo(cx - sx * 5, cy + sy * 11);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const AMBIENT_COUNT = 26;
const AMBIENT_SEEDS = Array.from({ length: AMBIENT_COUNT }, (_, i) => ({
  x: hash2d(i, 7, 1),
  y: hash2d(i, 13, 2),
  speed: 0.004 + hash2d(i, 19, 3) * 0.009,
  phase: hash2d(i, 23, 4) * Math.PI * 2,
  size: 1.1 + hash2d(i, 29, 5) * 1.9,
  warm: i % 5 === 0,
}));

/**
 * Screen-space subtle ambient dust/ember/star motes + edge vignette.
 */
export function drawScreenAtmosphere(ctx, width, height, themeName, now, reduceMotion) {
  ctx.save();

  // Ambient slowly drifting motes
  if (!reduceMotion && themeName !== "light") {
    const t = now * 0.001;
    for (const p of AMBIENT_SEEDS) {
      const px = ((p.x + t * p.speed * 0.3) % 1) * width;
      const py = ((p.y - t * p.speed + 10) % 1) * height;
      const twinkle = 0.14 + (0.5 + 0.5 * Math.sin(t * 1.4 + p.phase)) * 0.24;
      ctx.fillStyle = p.warm
        ? `rgba(251, 191, 36, ${twinkle.toFixed(3)})`
        : `rgba(148, 197, 255, ${(twinkle * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle warm/cool atmospheric depth behind the center table (no blur)
  if (themeName !== "light") {
    const glow = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.04,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.46
    );
    glow.addColorStop(0, themeName === "ocean" ? "rgba(45, 212, 191, 0.07)" : "rgba(56, 189, 248, 0.06)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Soft vignette framing the atlas table
  const edgeAlpha = themeName === "light" ? 0.09 : 0.44;
  const grad = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.32,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.74
  );
  grad.addColorStop(0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(1, `rgba(2, 6, 14, ${edgeAlpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}
