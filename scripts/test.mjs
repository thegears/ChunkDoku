import { execFileSync } from "node:child_process";
import fs from "node:fs";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, v),
  removeItem: (k) => mem.delete(k),
};
globalThis.performance = globalThis.performance || { now: () => Date.now() };

const bugs = [];
const assert = (name, cond, detail = "") => {
  if (!cond) bugs.push(`FAIL [${name}] ${detail}`);
};

// 1. Syntax check across sw.js and src/*.js
const srcFiles = fs.readdirSync("src").filter((f) => f.endsWith(".js")).sort();
for (const f of ["sw.js", ...srcFiles.map((x) => `src/${x}`)]) {
  execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
}

// 2. Generator tests (2x2..10x10)
const { createEmptyGrid, generateChunkPuzzle, validateBoard } = await import("../src/generator.js");
for (const sz of [2, 4, 6, 8, 10]) {
  const res = generateChunkPuzzle(createEmptyGrid(sz), Math.floor(sz * sz * 0.4), { size: sz });
  assert(`gen_${sz}`, Boolean(res && validateBoard(res.solution, sz)), `size=${sz}`);
}

// 3. Daily 9x9 + Share text + Isolation
const { formatDailyShareText, generateDailyPuzzle, getTodayKey } = await import("../src/modes.js");
const daily = generateDailyPuzzle(getTodayKey());
assert("daily_9x9_valid", daily.puzzle.length === 9 && validateBoard(daily.solution, 9));
const shareTxt = formatDailyShareText({ dateKey: getTodayKey(), region: daily.region, elapsedSeconds: 95, streak: 3, lang: "tr" });
assert("daily_share_text", shareTxt.includes("01:35") && shareTxt.includes("Seri: 3"));

const { createGameState } = await import("../src/state.js");
const { getBridgeSize, CELL_SIZE } = await import("../src/constants.js");
const g = createGameState();
g.resetNewGame();
const savedNormal = mem.get("chunkdoku_save_v1");

g.startDailyMode();
const dc = g.getActiveChunk();
assert("daily_chunk_rect", dc.x0 === 0 && dc.y0 === 0 && dc.size === 9 && dc.boxRows === 3 && dc.boxCols === 3);
const dHint = g.requestSmartHint();
assert("daily_hint", dHint.ok && dHint.hint.value >= 1 && dHint.hint.value <= 9);
g.applyActiveHint();
let dailyRes = null;
for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
  const cell = g.getCell(c, r);
  if (!cell.fixed && cell.value !== cell.solution) dailyRes = g.setValue(c, r, cell.solution);
}
assert("daily_solved", Boolean(dailyRes && dailyRes.newlySolved.length === 1 && dailyRes.dailySolvedReward === 50));
assert("daily_isolated", mem.get("chunkdoku_save_v1") === savedNormal);

// 4. Free mode notes/undo isolation
g.startFreeExploreMode();
const fc = g.getActiveChunk();
let fCell = null;
for (let r = 0; r < fc.size && !fCell; r++) for (let c = 0; c < fc.size && !fCell; c++) {
  const cell = g.getCell(fc.x0 + c, fc.y0 + r);
  if (!cell.fixed) fCell = { gx: fc.x0 + c, gy: fc.y0 + r, sol: cell.solution };
}
g.toggleQuickNote(fCell.gx, fCell.gy, fCell.sol);
g.undo();
assert("free_isolated", mem.get("chunkdoku_save_v1") === savedNormal);

// 5. Relic leveling, Achievements & init() save parity
const { pickRewardChoices, MAX_RELIC_LEVEL } = await import("../src/relics.js");
g.switchToNormalMode();
g.resetNewGame();
const r1 = g.addRelic("shield");
assert("relic_add_lv1", r1.ok && g.getRelicLevel("shield") === 1 && g.state.shieldCharges === 1);
const r2 = g.addRelic("shield");
assert("relic_upgrade_lv2", r2.ok && r2.upgraded && g.getRelicLevel("shield") === 2 && g.state.shieldCharges === 2);
assert("ach_relic_lv2", g.state.flags.unlockedAchievements.includes("relic_lv2"));
const choices = pickRewardChoices(["shield"], 3, "elite", { allowRelics: true, relicLevels: g.state.relicLevels });
assert("reward_choices_include_upgrade_or_relic", choices.length === 3 && MAX_RELIC_LEVEL === 3);

// Test no_notes modifier blocking
const c0 = g.state.chunks.get("0,0");
c0.modifier = "no_notes";
let modCell = null;
for (let r = 0; r < c0.size && !modCell; r++) for (let c = 0; c < c0.size && !modCell; c++) {
  const cell = g.getCell(c0.x0 + c, c0.y0 + r);
  if (!cell.fixed && cell.value === 0) modCell = { gx: c0.x0 + c, gy: c0.y0 + r };
}
const qn = g.toggleQuickNote(modCell.gx, modCell.gy, 1);
assert("modifier_no_notes_blocks", qn.blockedByModifier === "no_notes");
c0.modifier = null;

// Save/Load parity via init()
g.persist();
const gReload = createGameState();
assert("init_relic_level_restored", gReload.getRelicLevel("shield") === 2);
assert("init_frameColor_restored", Boolean(gReload.state.chunks.get("0,0").frameColor));

// 6. Expansion stress test (15 runs x 30 steps)
const rectsOverlap = (a, b) =>
  Math.min(a.x0 + a.size, b.x0 + b.size) > Math.max(a.x0, b.x0) &&
  Math.min(a.y0 + a.size, b.y0 + b.size) > Math.max(a.y0, b.y0);
let slotOverlaps = 0, badChunkOverlaps = 0, minUnlockedSeen = Infinity, failedOpens = 0, uiOccluded = 0;
for (let trial = 0; trial < 15; trial++) {
  const gs = createGameState();
  gs.resetNewGame();
  for (let step = 0; step < 30; step++) {
    for (const ch of gs.state.chunks.values()) {
      if (ch.superseded || ch.solved) continue;
      for (let r = 0; r < ch.size; r++) for (let c = 0; c < ch.size; c++) {
        const cell = gs.getCell(ch.x0 + c, ch.y0 + r);
        if (!cell.fixed) gs.setValue(ch.x0 + c, ch.y0 + r, cell.solution);
      }
    }
    const allSlots = gs.getNeighborPreviewSlots();
    const unlocked = allSlots.filter((s) => s.unlocked);
    if (unlocked.length < minUnlockedSeen) minUnlockedSeen = unlocked.length;
    for (let i = 0; i < allSlots.length; i++) for (let j = i + 1; j < allSlots.length; j++) {
      if (rectsOverlap(allSlots[i], allSlots[j])) slotOverlaps++;
    }
    const active = [...gs.state.chunks.values()].filter((c) => !c.superseded);
    for (const s of unlocked) {
      const cy = s.uiY - (s.size <= 2 ? 0 : s.size === 4 ? 10 : 6);
      const rad = s.size <= 2 ? 15 : s.size === 4 ? 21 : 26;
      for (const c of active) {
        const cx0 = c.x0 * CELL_SIZE, cy0 = c.y0 * CELL_SIZE, cSz = c.size * CELL_SIZE;
        const nx = Math.max(cx0, Math.min(s.uiX, cx0 + cSz));
        const ny = Math.max(cy0, Math.min(cy, cy0 + cSz));
        if (Math.hypot(s.uiX - nx, cy - ny) < rad - 1) uiOccluded++;
      }
    }
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
      const a = active[i], b = active[j];
      const ow = Math.min(a.x0 + a.size, b.x0 + b.size) - Math.max(a.x0, b.x0);
      const oh = Math.min(a.y0 + a.size, b.y0 + b.size) - Math.max(a.y0, b.y0);
      if (ow > 0 && oh > 0) {
        const exp = getBridgeSize(a.size, b.size);
        if (ow !== exp || oh !== exp) badChunkOverlaps++;
      }
    }
    const pick = unlocked[(step * 7 + trial * 3) % unlocked.length];
    if (!gs.addChunk(pick.cx, pick.cy, pick).ok) failedOpens++;
  }
}
assert("stress_slotOverlaps", slotOverlaps === 0, `slotOverlaps=${slotOverlaps}`);
assert("stress_badChunkOverlaps", badChunkOverlaps === 0, `badChunkOverlaps=${badChunkOverlaps}`);
assert("stress_minUnlocked", minUnlockedSeen >= 3, `minUnlockedSeen=${minUnlockedSeen}`);
assert("stress_failedOpens", failedOpens === 0, `failedOpens=${failedOpens}`);
assert("stress_uiOccluded", uiOccluded === 0, `uiOccluded=${uiOccluded}`);

// 6b. Wall-formation test: actively closing loops must form enclosed void pockets reliably
const { computeEnclosedVoidCells } = await import("../src/expansion.js");
let runsWithWall = 0;
for (let trial = 0; trial < 10; trial++) {
  const gw = createGameState();
  gw.resetNewGame();
  let maxVoid = 0;
  for (let step = 0; step < 25; step++) {
    for (const ch of gw.state.chunks.values()) {
      if (ch.superseded || ch.solved) continue;
      for (let r = 0; r < ch.size; r++) for (let c = 0; c < ch.size; c++) {
        const cell = gw.getCell(ch.x0 + c, ch.y0 + r);
        if (!cell.fixed) gw.setValue(ch.x0 + c, ch.y0 + r, cell.solution);
      }
    }
    const unlocked = gw.getUnlockedSlots();
    if (!unlocked.length) break;
    const active = [...gw.state.chunks.values()].filter((c) => !c.superseded);
    let best = unlocked[0];
    let bestScore = -1;
    for (const s of unlocked) {
      const vc = computeEnclosedVoidCells([...active, { x0: s.x0, y0: s.y0, size: s.size }]).size;
      let touches = 0;
      for (const c of active) {
        const ow = Math.min(s.x0 + s.size, c.x0 + c.size) - Math.max(s.x0, c.x0);
        const oh = Math.min(s.y0 + s.size, c.y0 + c.size) - Math.max(s.y0, c.y0);
        if ((ow > 0 && oh > 0) || (ow === 0 && oh > 0) || (oh === 0 && ow > 0)) touches++;
      }
      const score = vc * 100 + s.size * 5 - Math.hypot(s.x0, s.y0) * 0.1;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    gw.addChunk(best.cx, best.cy, best);
    const curVoid = computeEnclosedVoidCells([...gw.state.chunks.values()].filter((c) => !c.superseded)).size;
    if (curVoid > maxVoid) maxVoid = curVoid;
  }
  if (maxVoid > 0) runsWithWall++;
}
assert("wall_formation_reliable", runsWithWall >= 8, `runsWithWall=${runsWithWall}/10`);

// 6c. Deterministic 1..4 cell gap bridging test between two solved chunks
const { hasBridgeContact } = await import("../src/expansion.js");
for (const gap of [1, 2, 3, 4]) {
  const gg = createGameState();
  gg.resetNewGame();
  gg.state.chunks.clear();
  gg.state.cells.clear();
  gg.state.chunks.set("0,0", { cx: 0, cy: 0, x0: 0, y0: 0, size: 6, boxRows: 2, boxCols: 3, index: 1, tier: "risky", isBoss: false, solved: true, solvedAt: 1 });
  gg.state.chunks.set("2,0", { cx: 2, cy: 0, x0: 6 + gap, y0: 0, size: 6, boxRows: 2, boxCols: 3, index: 2, tier: "risky", isBoss: false, solved: true, solvedAt: 2 });
  for (const ch of gg.state.chunks.values()) {
    const res = generateChunkPuzzle(createEmptyGrid(6), 0, { size: 6 });
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
      gg.state.cells.set(`${ch.x0 + c},${ch.y0 + r}`, { value: res.solution[r][c], solution: res.solution[r][c], fixed: true, notes: new Set() });
    }
  }
  gg.state.canExpand = true;
  const slots = gg.getUnlockedSlots();
  const bridgeSlot = slots.find((s) =>
    hasBridgeContact(s.x0, s.y0, s.size, 0, 0, 6) &&
    hasBridgeContact(s.x0, s.y0, s.size, 6 + gap, 0, 6)
  );
  assert(`gap_bridge_${gap}`, Boolean(bridgeSlot), `no slot bridges gap=${gap}`);
  if (bridgeSlot) {
    assert(`gap_bridge_open_${gap}`, gg.addChunk(bridgeSlot.cx, bridgeSlot.cy, bridgeSlot).ok, `failed to open gap=${gap}`);
  }
}

// 7. Dioramas, Minimap, Silhouette, Ambient audio safety, i18n, DOM IDs, CSS, sw.js
const { REGIONS } = await import("../src/regions.js");
const { drawVoidDiorama } = await import("../src/dioramas.js");
const { createMinimap, renderMapSilhouette } = await import("../src/minimap.js");
const { syncAmbientAudio, stopAmbientAudio, playSfx } = await import("../src/audio.js");
playSfx("correct", { soundEnabled: true, volume: 60 }, { combo: 5 });
playSfx("achievement", { soundEnabled: true, volume: 60 });
const { t } = await import("../src/i18n.js");
const { createCamera } = await import("../src/camera.js");
const { createRenderer } = await import("../src/renderer.js");

const noop = () => {};
const mockGrad = { addColorStop: noop };
const mockCtx = {
  save: noop, restore: noop, translate: noop, scale: noop, rotate: noop, setTransform: noop,
  clearRect: noop, fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop,
  moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
  rect: noop, roundRect: noop, clip: noop, fill: noop, stroke: noop, setLineDash: noop,
  fillText: noop, strokeText: noop, drawImage: noop,
  measureText: (s) => ({ width: String(s || "").length * 7 }),
  createRadialGradient: () => mockGrad,
  createLinearGradient: () => mockGrad,
};
globalThis.window = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };
globalThis.document = { hidden: false, createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => mockCtx }) };

for (const reg of REGIONS) {
  for (const theme of ["slate", "ocean", "light"]) {
    drawVoidDiorama(mockCtx, { cells: [{ gx: 0, gy: 0 }], minX: 0, minY: 0, maxX: 0, maxY: 0, w: 1, h: 1, cx: 24, cy: 24, biomeId: reg.id, motif: reg.silhouetteType, accentColor: reg.accentColor, cloudRgb: reg.cloudRgb }, theme);
  }
}

const cam = createCamera();
const mockCanvas = { width: 156, height: 118, style: {}, getContext: () => mockCtx, getBoundingClientRect: () => ({ width: 156, height: 118, left: 0, top: 0 }) };
const mm = createMinimap(mockCanvas, cam, gReload);
mm.setVisible(true);
mm.draw();
renderMapSilhouette(mockCanvas, gReload);
syncAmbientAudio({ soundEnabled: true, ambientEnabled: true, volume: 50 }, REGIONS[0]);
stopAmbientAudio();

const rend = createRenderer({ width: 1280, height: 800, style: {}, getContext: () => mockCtx }, cam, gReload);
rend.resize();
cam.centerOnChunk(0, 0, true, gReload.getActiveChunk());
for (const theme of ["slate", "ocean", "light"]) {
  gReload.updateSettings({ theme, bgEffects: true });
  rend.render();
}

const html = fs.readFileSync("index.html", "utf8");
const i18nKeys = new Set();
for (const m of html.matchAll(/data-i18n(?:-(?:aria|title|placeholder))?="([^"]+)"/g)) i18nKeys.add(m[1]);
for (const f of srcFiles) {
  const txt = fs.readFileSync(`src/${f}`, "utf8");
  for (const m of txt.matchAll(/\bt\(\s*[a-zA-Z_$][\w$]*\s*,\s*"([^"]+)"/g)) i18nKeys.add(m[1]);
}
for (const k of i18nKeys) {
  assert(`i18n_tr_${k}`, t("tr", k) !== k);
  assert(`i18n_en_${k}`, t("en", k) !== k);
}
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const f of ["src/main.js", "src/modals.js"]) {
  const txt = fs.readFileSync(f, "utf8");
  for (const m of txt.matchAll(/getElementById\(\s*"([^"]+)"\s*\)/g)) {
    assert(`dom_id_${m[1]}`, htmlIds.has(m[1]), f);
  }
}
const swTxt = fs.readFileSync("sw.js", "utf8");
for (const f of srcFiles) {
  assert(`sw_${f}`, swTxt.includes(`./src/${f}`), `missing ./src/${f}`);
}
const css = fs.readFileSync("style.css", "utf8");
assert("css_braces", (css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length);

console.log({
  status: bugs.length === 0 ? "ALL_PASS" : "FAILED",
  bugsCount: bugs.length,
  srcFilesChecked: srcFiles.length,
  regionsTested: REGIONS.length,
  i18nKeysChecked: i18nKeys.size,
  domIdsChecked: htmlIds.size,
  slotOverlaps,
  badChunkOverlaps,
  minUnlockedSeen,
  failedOpens,
  uiOccluded,
});
if (bugs.length > 0) {
  for (const b of bugs) console.error(b);
  process.exit(1);
}
