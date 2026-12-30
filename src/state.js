import { evaluateAchievements } from "./achievements.js";
import {
  BOSS_EVERY,
  CHUNK_FRAME_PALETTE,
  CHUNK_MODIFIERS,
  CHUNK_SIZE,
  DEFAULT_MAX_HP,
  NEIGHBOR_DIRS,
  ZONE_TIERS,
  getBridgeSize,
  getChunkSizeForIndex,
  getChunkSpec,
  pickChunkModifier,
} from "./constants.js";
import {
  computeEnclosedVoidCells,
  computeNeighborPlacement,
  computeSlotUiAnchor,
  hasBadOverlap,
  hasBridgeContact,
  isConnectedToChunks,
  isSlotCollidingWithChunks,
  overlapsAnyChunk,
  overlapsAnySlot,
  recomputeSuperseded,
} from "./expansion.js";
import { createEmptyGrid, generateChunkPuzzle, isInitialGridValid, validateBoard } from "./generator.js";
import { findSmartHint } from "./hints.js";
import { META_UPGRADE_BY_ID, getMetaBonuses, getUpgradeCost } from "./meta.js";
import { generateDailyPuzzle, getDailyRegion, getTodayKey, getYesterdayKey } from "./modes.js";
import { getRegionAtChunk } from "./regions.js";
import {
  MAX_RELIC_LEVEL,
  MAX_RELIC_SLOTS,
  RELIC_BY_ID,
  TEMP_BUFF_BY_ID,
  getCellCandidates,
} from "./relics.js";
import {
  clearFreeExploreState,
  clearGameState,
  loadFlags,
  loadFreeExploreState,
  loadGameState,
  loadSettings,
  saveFlags,
  saveFreeExploreState,
  saveGameState,
  saveSettings,
} from "./storage.js";

export const chunkKey = (cx, cy) => `${cx},${cy}`;
export const cellKey = (gx, gy) => `${gx},${gy}`;

export function getSlotTier(cx, cy, nextIndexHint = 0) {
  if (cx === 0 && cy === 0) return "standard";
  if (nextIndexHint > 0 && nextIndexHint % BOSS_EVERY === 0) return "elite";
  let h = Math.imul(cx, 374761393) + Math.imul(cy, 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  const r = ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  // 6-tier weighted rarity table (independent of distance from origin):
  // 35% Sıradan (2x2), 32% Sıradışı (4x4), 19% Nadir (6x6),
  // 9% Efsanevi (8x8), 4% Mitik (8x8), 1% Gizli (10x10)
  if (r < 0.35) return "standard";
  if (r < 0.67) return "medium";
  if (r < 0.86) return "risky";
  if (r < 0.95) return "elite";
  if (r < 0.99) return "mythic";
  return "secret";
}

export function createGameState() {
  const state = {
    mode: "normal", // "normal" | "daily" | "free"
    dailyRegion: null,
    chunks: new Map(),
    cells: new Map(),
    selected: null, // { gx, gy } | null
    hoveredSlot: null, // { cx, cy } | null
    lastActiveChunk: { cx: 0, cy: 0 },
    noteMode: false,
    undoStack: [],
    hp: DEFAULT_MAX_HP,
    maxHp: DEFAULT_MAX_HP,
    energy: 0,
    combo: 0,
    maxCombo: 0,
    maxDist: 0,
    elapsedSeconds: 0,
    runNewRecord: false,
    runMetaEarned: 0,
    runDiscoveredRegions: [],
    canExpand: false, // 1 expansion token granted per solved board
    discoveredSlots: new Set(), // "cx,cy" neighbor keys revealed only after solving an adjacent chunk
    freeHintsRemaining: 1, // 1 free hint per run
    hintsUsed: 0,
    activeHint: null, // Smart guided hint currently displayed
    relics: [], // equipped permanent relic IDs (max 3)
    relicLevels: {}, // relicId -> 1..3
    shieldCharges: 0,
    runFlawlessStreak: 0,
    tempBuffs: [], // single-chunk temporary buff IDs (expire after next solved chunk)
    tempShieldReady: false,
    tempFreeHints: 0,
    tempEnergyMult: 1,
    shieldReady: false,
    gameOver: false,
    lastErrorFlash: null, // { gx, gy, at }
    settings: loadSettings(),
    flags: loadFlags(),
    devPreviewGhosts: false,
    devPreviewTheme: null,
  };

  function getCell(gx, gy) {
    return state.cells.get(cellKey(gx, gy)) || null;
  }

  function getChunkOverlap(a, b) {
    const aSz = a.size || CHUNK_SIZE;
    const bSz = b.size || CHUNK_SIZE;
    const ow = Math.min(a.x0 + aSz, b.x0 + bSz) - Math.max(a.x0, b.x0);
    const oh = Math.min(a.y0 + aSz, b.y0 + bSz) - Math.max(a.y0, b.y0);
    if (ow <= 0 || oh <= 0) return { ow: 0, oh: 0, area: 0 };
    return { ow, oh, area: ow * oh };
  }

  function isSlotCollidingWithOpenChunks(x0, y0, size) {
    return isSlotCollidingWithChunks(x0, y0, size, state.chunks.values());
  }

  function overlapsAnyOpenChunk(x0, y0, size) {
    return overlapsAnyChunk(x0, y0, size, state.chunks.values());
  }

  function overlapsAnyPlacedSlot(x0, y0, size, slotsIterable) {
    return overlapsAnySlot(x0, y0, size, slotsIterable);
  }

  let cachedEnclosedVoidKey = "";
  let cachedEnclosedVoidCells = new Set();

  function refreshEnclosedVoidCells(activeChunks) {
    let hash = 0;
    for (const c of activeChunks) {
      hash = (hash + Math.imul(c.x0, 73) + Math.imul(c.y0, 151) + Math.imul(c.size || CHUNK_SIZE, 31)) | 0;
    }
    const key = `${activeChunks.length}:${hash}`;
    if (key === cachedEnclosedVoidKey) return cachedEnclosedVoidCells;
    cachedEnclosedVoidKey = key;
    cachedEnclosedVoidCells = computeEnclosedVoidCells(activeChunks);
    return cachedEnclosedVoidCells;
  }

  function overlapsEnclosedVoid(x0, y0, size) {
    if (cachedEnclosedVoidCells.size === 0) return false;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (cachedEnclosedVoidCells.has(cellKey(x0 + c, y0 + r))) return true;
      }
    }
    return false;
  }

  function isPhysicalCornerOccupied(chunk, dx, dy) {
    const cSz = chunk.size || CHUNK_SIZE;
    const cornerGx = dx > 0 ? chunk.x0 + cSz - 1 : chunk.x0;
    const cornerGy = dy > 0 ? chunk.y0 + cSz - 1 : chunk.y0;
    return getChunksContainingCell(cornerGx, cornerGy).length > 1;
  }

  function computeSlotAnchor(x0, y0, size) {
    return computeSlotUiAnchor(x0, y0, size, (gx, gy) => getChunksContainingCell(gx, gy).length > 0);
  }

  function isConnectedToAnyActiveChunk(x0, y0, size) {
    return isConnectedToChunks(x0, y0, size, state.chunks.values());
  }

  function pickChunkFrameColor(x0, y0, size, index = 1) {
    const used = new Set();
    for (const other of state.chunks.values()) {
      if (other.superseded || !other.frameColor) continue;
      if (hasBridgeContact(x0, y0, size, other.x0, other.y0, other.size || CHUNK_SIZE)) {
        used.add(other.frameColor);
      }
    }
    const len = CHUNK_FRAME_PALETTE.length;
    const start = Math.max(0, (index - 1) % len);
    for (let i = 0; i < len; i++) {
      const candidate = CHUNK_FRAME_PALETTE[(start + i) % len];
      if (!used.has(candidate)) return candidate;
    }
    return CHUNK_FRAME_PALETTE[start];
  }

  function assignMissingFrameColors() {
    for (const chunk of state.chunks.values()) {
      if (!chunk.frameColor) {
        chunk.frameColor = pickChunkFrameColor(chunk.x0, chunk.y0, chunk.size || CHUNK_SIZE, chunk.index || 1);
      }
    }
  }

  function recomputeSupersededChunks() {
    const remainingActive = recomputeSuperseded(state.chunks);
    if (remainingActive.length > 0 && remainingActive.every((c) => c.solved) && state.mode !== "daily") {
      state.canExpand = true;
    }
  }

  function getChunksContainingCell(gx, gy) {
    const result = [];
    for (const chunk of state.chunks.values()) {
      if (chunk.superseded) continue;
      const sz = chunk.size || CHUNK_SIZE;
      if (gx >= chunk.x0 && gx < chunk.x0 + sz && gy >= chunk.y0 && gy < chunk.y0 + sz) {
        result.push(chunk);
      }
    }
    return result;
  }

  function getCluesToRemoveForSize(size, tier, isBoss, index, bonusClues = 0) {
    const total = size * size;
    let base;
    if (size === 2) base = 2; // Sıradan 2x2: 2 clues, 2 empty
    else if (size === 4) base = 6; // Sıradışı 4x4
    else if (size === 6) base = 19; // Nadir 6x6
    else if (size === 10) base = 54; // Gizli 10x10 Easter egg
    else if (tier === "mythic") base = 42; // Mitik 8x8 extra hard
    else {
      const prog = Math.min(6, Math.max(0, Math.floor((index - 6) * 0.8)));
      base = (isBoss || tier === "elite" ? 34 : 30) + prog;
    }
    return Math.max(1, Math.min(total - size, base - bonusClues));
  }

  function persistActiveMode() {
    if (state.mode === "normal") {
      saveGameState(state);
    } else if (state.mode === "free") {
      saveFreeExploreState(state);
    }
  }

  function getActiveRegionInfo() {
    if (state.mode === "daily" && state.dailyRegion) return state.dailyRegion;
    const active = getActiveChunk();
    return getRegionAtChunk(active.cx, active.cy);
  }

  function isCellInOverlap(gx, gy) {
    return getChunksContainingCell(gx, gy).length > 1;
  }

  function hasRelic(id) {
    return state.relics.includes(id);
  }

  function getRelicLevel(id) {
    if (!state.relics.includes(id)) return 0;
    return Math.max(1, Math.min(MAX_RELIC_LEVEL, state.relicLevels?.[id] || 1));
  }

  function checkAchievements() {
    const newly = evaluateAchievements(state, state.flags);
    if (newly.length === 0) return [];
    if (!Array.isArray(state.flags.unlockedAchievements)) {
      state.flags.unlockedAchievements = [];
    }
    for (const ach of newly) {
      if (!state.flags.unlockedAchievements.includes(ach.id)) {
        state.flags.unlockedAchievements.push(ach.id);
      }
      if (ach.rewardMeta > 0) {
        state.flags.metaCurrency += ach.rewardMeta;
        state.runMetaEarned += ach.rewardMeta;
      }
    }
    saveFlags(state.flags);
    return newly;
  }

  function addRelic(id) {
    if (!RELIC_BY_ID[id]) return { ok: false, reason: "invalid" };
    if (state.relics.includes(id)) {
      const cur = getRelicLevel(id);
      if (cur >= MAX_RELIC_LEVEL) return { ok: false, reason: "max_level" };
      const next = cur + 1;
      state.relicLevels[id] = next;
      if (id === "shield") {
        state.shieldCharges = next;
        state.shieldReady = true;
      }
      const unlockedAchievements = checkAchievements();
      persistActiveMode();
      return { ok: true, id, upgraded: true, level: next, unlockedAchievements };
    }
    if (state.relics.length >= MAX_RELIC_SLOTS) {
      return { ok: false, reason: "full" };
    }

    state.relics.push(id);
    state.relicLevels[id] = 1;
    if (id === "shield") {
      state.shieldCharges = 1;
      state.shieldReady = true;
    }

    const unlockedAchievements = checkAchievements();
    persistActiveMode();
    return { ok: true, id, replaced: null, stacked: false, level: 1, unlockedAchievements };
  }

  function applyTempBuffsToChunk(chunk) {
    if (!chunk || !state.tempBuffs.length) return 0;
    let autoRevealed = 0;
    if (state.tempBuffs.includes("temp_shield")) state.tempShieldReady = true;
    if (state.tempBuffs.includes("temp_hint")) state.tempFreeHints = Math.max(state.tempFreeHints, 2);
    if (state.tempBuffs.includes("temp_combo")) state.tempEnergyMult = 2;
    if (state.tempBuffs.includes("temp_auto")) {
      const sz = chunk.size || CHUNK_SIZE;
      const empties = [];
      for (let r = 0; r < sz; r++) {
        for (let c = 0; c < sz; c++) {
          const gx = chunk.x0 + c;
          const gy = chunk.y0 + r;
          const cell = getCell(gx, gy);
          if (cell && !cell.fixed && cell.value === 0 && !isCellInOverlap(gx, gy)) {
            empties.push(cell);
          }
        }
      }
      for (let i = empties.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [empties[i], empties[j]] = [empties[j], empties[i]];
      }
      // Always leave at least 1 empty playable cell so Oto-Başlangıç never silently softlocks a chunk
      const n = Math.min(3, Math.max(0, empties.length - 1));
      for (let i = 0; i < n; i++) {
        empties[i].value = empties[i].solution;
        empties[i].fixed = true;
        empties[i].notes.clear();
        autoRevealed++;
      }
    }
    return autoRevealed;
  }

  function addTempBuff(id) {
    if (!TEMP_BUFF_BY_ID[id]) return { ok: false, reason: "invalid" };
    if (!state.tempBuffs.includes(id)) {
      state.tempBuffs.push(id);
    }
    // Immediate flags are ready for the next chunk the player opens
    if (id === "temp_shield") state.tempShieldReady = true;
    if (id === "temp_hint") state.tempFreeHints += 2;
    if (id === "temp_combo") state.tempEnergyMult = 2;
    persistActiveMode();
    return { ok: true, id, buff: TEMP_BUFF_BY_ID[id] };
  }

  function consumeTempBuffs() {
    if (
      state.tempBuffs.length === 0 &&
      !state.tempShieldReady &&
      state.tempFreeHints === 0 &&
      state.tempEnergyMult === 1
    ) {
      return false;
    }
    state.tempBuffs = [];
    state.tempShieldReady = false;
    state.tempFreeHints = 0;
    state.tempEnergyMult = 1;
    return true;
  }

  function getHintCost() {
    if (state.tempFreeHints > 0 || state.freeHintsRemaining > 0) return 0;
    let chunksCleared = 0;
    for (const c of state.chunks.values()) if (c.solved) chunksCleared++;
    const raw = Math.round((25 + state.hintsUsed * 15) * (1 + chunksCleared * 0.12));
    if (!hasRelic("sage_lens")) return raw;
    const lvl = getRelicLevel("sage_lens");
    const mult = lvl === 3 ? 0.5 : lvl === 2 ? 0.6 : 0.7;
    return Math.round(raw * mult);
  }

  function requestSmartHint() {
    if (state.gameOver) return { ok: false, reason: "gameover" };

    // Re-opening the same unpaid? No — if a hint card is already open, don't charge again!
    if (state.activeHint) {
      return { ok: true, reused: true, hint: state.activeHint, cost: 0, usedFree: false };
    }

    const active = getActiveChunk();
    const hint = findSmartHint(api, active);
    if (!hint) return { ok: false, reason: "none" };

    const usedTempFree = state.tempFreeHints > 0;
    const usedFree = usedTempFree || state.freeHintsRemaining > 0;
    const cost = getHintCost();
    if (!usedFree && state.energy < cost) {
      return { ok: false, reason: "funds", cost };
    }

    if (usedTempFree) state.tempFreeHints -= 1;
    else if (usedFree) state.freeHintsRemaining -= 1;
    else state.energy -= cost;
    state.hintsUsed += 1;

    state.selected = { gx: hint.gx, gy: hint.gy };
    state.activeHint = hint;
    persistActiveMode();
    return { ok: true, reused: false, usedFree, cost, hint };
  }

  function applyActiveHint() {
    const hint = state.activeHint;
    if (!hint) return null;
    state.activeHint = null;
    state.selected = { gx: hint.gx, gy: hint.gy };
    const moveResult = setValue(hint.gx, hint.gy, hint.value);
    return { hint, moveResult };
  }

  function dismissActiveHint() {
    state.activeHint = null;
  }

  function useHint() {
    const req = requestSmartHint();
    if (!req.ok) return req;
    const applied = applyActiveHint();
    return {
      ok: true,
      usedFree: req.usedFree,
      cost: req.cost,
      gx: req.hint.gx,
      gy: req.hint.gy,
      moveResult: applied?.moveResult || null,
    };
  }

  function applyRadarToChunk(chunk) {
    if (!hasRelic("radar")) return 0;
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    const candidates = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const gx = x0 + c;
        const gy = y0 + r;
        const cell = getCell(gx, gy);
        if (cell && !cell.fixed && cell.value === 0 && !isCellInOverlap(gx, gy)) {
          candidates.push(cell);
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    let solvedCount = 0;
    for (const c of state.chunks.values()) if (c.solved) solvedCount++;
    const radarLvl = getRelicLevel("radar");
    const maxForSize = Math.max(1, Math.floor(size / 2)) + Math.max(0, radarLvl - 1);
    // Always leave at least 1 empty playable cell so Radar never silently softlocks a 2x2 chunk
    const maxSafe = Math.max(0, candidates.length - 1);
    const count = Math.min(maxForSize, 2 + Math.floor(solvedCount / 3) + Math.max(0, radarLvl - 1), maxSafe);
    for (let i = 0; i < count; i++) {
      candidates[i].value = candidates[i].solution;
      candidates[i].fixed = true;
      candidates[i].notes.clear();
    }
    return count;
  }

  function clearPeerNotes(gx, gy, digit) {
    if (!(digit >= 1 && digit <= 10)) return;
    for (const chunk of getChunksContainingCell(gx, gy)) {
      const size = chunk.size || CHUNK_SIZE;
      const { boxRows, boxCols } = getChunkSpec(size);
      const x0 = chunk.x0;
      const y0 = chunk.y0;
      const col = gx - x0;
      const row = gy - y0;
      const br = Math.floor(row / boxRows) * boxRows;
      const bc = Math.floor(col / boxCols) * boxCols;
      for (let i = 0; i < size; i++) {
        getCell(x0 + i, gy)?.notes.delete(digit);
        getCell(gx, y0 + i)?.notes.delete(digit);
      }
      for (let r = br; r < br + boxRows; r++) {
        for (let c = bc; c < bc + boxCols; c++) {
          getCell(x0 + c, y0 + r)?.notes.delete(digit);
        }
      }
    }
  }

  function countDigitInChunk(chunk, digit) {
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    let count = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (cell && cell.value === digit && cell.value === cell.solution) count++;
      }
    }
    return count;
  }

  function tryAutoFillNakedSingle(chunk) {
    if (!chunk) return null;
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const gx = x0 + c;
        const gy = y0 + r;
        const cell = getCell(gx, gy);
        if (!cell || cell.fixed || cell.value !== 0) continue;
        const cands = getCellCandidates(api, gx, gy);
        if (cands.length === 1 && cands[0] === cell.solution) {
          cell.value = cell.solution;
          cell.notes.clear();
          clearPeerNotes(gx, gy, cell.value);
          return { gx, gy, value: cell.value };
        }
      }
    }
    return null;
  }

  function isChunkCorrect(chunk) {
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (!cell || cell.value === 0 || cell.value !== cell.solution) {
          return false;
        }
      }
    }
    return true;
  }

  function isCellError(gx, gy) {
    if (!state.settings.showErrors) return false;
    const cell = getCell(gx, gy);
    if (!cell || cell.value === 0 || cell.fixed) return false;
    if (cell.value !== cell.solution) return true;

    const val = cell.value;
    for (const chunk of getChunksContainingCell(gx, gy)) {
      const size = chunk.size || CHUNK_SIZE;
      const { boxRows, boxCols } = getChunkSpec(size);
      const x0 = chunk.x0;
      const y0 = chunk.y0;
      const col = gx - x0;
      const row = gy - y0;
      const br = Math.floor(row / boxRows) * boxRows;
      const bc = Math.floor(col / boxCols) * boxCols;

      for (let i = 0; i < size; i++) {
        if (i !== col && getCell(x0 + i, gy)?.value === val) return true;
        if (i !== row && getCell(gx, y0 + i)?.value === val) return true;
      }
      for (let r = br; r < br + boxRows; r++) {
        for (let c = bc; c < bc + boxCols; c++) {
          const ogx = x0 + c;
          const ogy = y0 + r;
          if ((ogx !== gx || ogy !== gy) && getCell(ogx, ogy)?.value === val) return true;
        }
      }
    }
    return false;
  }

  function buildFutureBridgeConstraints(x0, y0, size) {
    // Only constrain facing corner bridge cells (never the entire row/col of `other`,
    // which used to forbid ALL digits 1..size and cause the strict solver pass to fail).
    const forbiddenCells = new Uint16Array(size * size);
    let hasAny = false;

    for (const other of state.chunks.values()) {
      if (other.superseded) continue;
      const oSize = other.size || CHUNK_SIZE;
      const ox0 = other.x0;
      const oy0 = other.y0;
      const oBridge = getBridgeSize(oSize, size);
      const myBridge = getBridgeSize(size, oSize);

      const rowOverlapStart = Math.max(y0, oy0);
      const rowOverlapEnd = Math.min(y0 + size, oy0 + oSize);
      const colOverlapStart = Math.max(x0, ox0);
      const colOverlapEnd = Math.min(x0 + size, ox0 + oSize);

      if (rowOverlapStart < rowOverlapEnd && (ox0 + oSize <= x0 || ox0 >= x0 + size)) {
        const horizGap = ox0 >= x0 + size ? ox0 - (x0 + size) : x0 - (ox0 + oSize);
        if (horizGap <= 4) {
          const otherColStart = ox0 >= x0 + size ? ox0 : ox0 + oSize - oBridge;
          const myColStart = ox0 >= x0 + size ? size - myBridge : 0;
          for (let gy = rowOverlapStart; gy < rowOverlapEnd; gy++) {
            const r = gy - y0;
            if (r >= myBridge && r < size - myBridge) continue;
            let mask = 0;
            for (let gx = otherColStart; gx < otherColStart + oBridge; gx++) {
              const v = getCell(gx, gy)?.value || getCell(gx, gy)?.solution || 0;
              if (v >= 1 && v <= size) mask |= 1 << v;
            }
            if (mask) {
              hasAny = true;
              for (let dc = 0; dc < myBridge; dc++) {
                forbiddenCells[r * size + (myColStart + dc)] |= mask;
              }
            }
          }
        }
      }

      if (colOverlapStart < colOverlapEnd && (oy0 + oSize <= y0 || oy0 >= y0 + size)) {
        const vertGap = oy0 >= y0 + size ? oy0 - (y0 + size) : y0 - (oy0 + oSize);
        if (vertGap <= 4) {
          const otherRowStart = oy0 >= y0 + size ? oy0 : oy0 + oSize - oBridge;
          const myRowStart = oy0 >= y0 + size ? size - myBridge : 0;
          for (let gx = colOverlapStart; gx < colOverlapEnd; gx++) {
            const c = gx - x0;
            if (c >= myBridge && c < size - myBridge) continue;
            let mask = 0;
            for (let gy = otherRowStart; gy < otherRowStart + oBridge; gy++) {
              const v = getCell(gx, gy)?.value || getCell(gx, gy)?.solution || 0;
              if (v >= 1 && v <= size) mask |= 1 << v;
            }
            if (mask) {
              hasAny = true;
              for (let dr = 0; dr < myBridge; dr++) {
                forbiddenCells[(myRowStart + dr) * size + c] |= mask;
              }
            }
          }
        }
      }
    }

    return hasAny ? forbiddenCells : null;
  }

  function findConflictingCoords(grid, size = grid.length) {
    const conflicts = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const v = grid[r][c];
        if (!v) continue;
        if (v < 1 || v > size) {
          conflicts.push([r, c]);
          continue;
        }
        let dup = false;
        for (let i = 0; i < size; i++) {
          if (i !== c && grid[r][i] === v) dup = true;
          if (i !== r && grid[i][c] === v) dup = true;
        }
        if (dup) conflicts.push([r, c]);
      }
    }
    return conflicts;
  }

  function isPrefilledCompatible(x0, y0, size) {
    const grid = createEmptyGrid(size);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const existing = getCell(x0 + c, y0 + r);
        if (!existing) continue;
        const val = existing.value || existing.solution;
        if (!(val >= 1 && val <= size)) return false;
        grid[r][c] = val;
      }
    }
    return isInitialGridValid(grid, size);
  }

  function resolveAndGenerateChunk(x0, y0, size, prefilled, cluesToRemove) {
    // 1) Strict pass: respect existing corners + prevent future bridge conflicts
    const forbiddenCells = buildFutureBridgeConstraints(x0, y0, size);
    if (forbiddenCells) {
      const strict = generateChunkPuzzle(prefilled, cluesToRemove, { forbiddenCells, size });
      if (strict && validateBoard(strict.solution, size)) {
        return { generated: strict, repaired: false, swaps: [], relaxedCoords: [] };
      }
    }

    // 2) Relaxed pass: respect all existing corners in this chunk only
    const direct = generateChunkPuzzle(prefilled, cluesToRemove, { size });
    if (direct && validateBoard(direct.solution, size)) {
      return { generated: direct, repaired: false, swaps: [], relaxedCoords: [] };
    }

    // Do NOT silently corrupt existing open boards or accept a mismatched solution
    return { generated: null, repaired: false, swaps: [], relaxedCoords: [] };
  }

  function addChunk(cx, cy, placementOverride = null) {
    const cKey = chunkKey(cx, cy);
    if (state.chunks.has(cKey)) return { ok: false, reason: "exists" };

    const nextIndex = state.chunks.size + 1;
    const isExplicitTap = Boolean(placementOverride?.unlocked);
    const tier =
      nextIndex === 1
        ? "standard"
        : placementOverride?.tier || getSlotTier(cx, cy, nextIndex);
    const tierCfg = ZONE_TIERS[tier] || ZONE_TIERS.standard;
    // Always respect the slot's previewed size so clicking a 4x4/6x6 never blows up to 8x8 and crushes neighbors
    const isBoss =
      nextIndex > 1 &&
      nextIndex % BOSS_EVERY === 0 &&
      (placementOverride?.size ? placementOverride.size >= 8 : true);
    let size = placementOverride?.size || tierCfg.size || getChunkSizeForIndex(nextIndex, cx, cy);
    let x0 = placementOverride?.x0 ?? 0;
    let y0 = placementOverride?.y0 ?? 0;

    if (nextIndex === 1) {
      size = 2;
      x0 = 0;
      y0 = 0;
    } else if (isBoss && !placementOverride) {
      size = 8; // Efsanevi / Boss 8x8 only when not locked to a smaller clicked slot
    }
    if (nextIndex > 1 && !placementOverride) {
      // Find a diagonal parent chunk and snap cleanly with bridge overlap
      let parent = null;
      let pDx = 1;
      let pDy = 1;
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        const cand = state.chunks.get(chunkKey(cx - dx, cy - dy));
        if (cand) {
          parent = cand;
          pDx = dx;
          pDy = dy;
          break;
        }
      }
      if (parent) {
        const p = computeNeighborPlacement(parent, pDx, pDy, size);
        x0 = p.x0;
        y0 = p.y0;
      } else {
        x0 = cx * Math.max(1, size - 2);
        y0 = cy * Math.max(1, size - 2);
      }
    }

    if (nextIndex > 1) {
      if (isSlotCollidingWithOpenChunks(x0, y0, size)) {
        return { ok: false, reason: "overlap" };
      }
      if (!isConnectedToAnyActiveChunk(x0, y0, size)) {
        return { ok: false, reason: "disconnected" };
      }
    }

    const spec = getChunkSpec(size);
    const prefilled = createEmptyGrid(size);
    let hasPrefillConflict = false;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const existing = getCell(x0 + c, y0 + r);
        if (existing) {
          const val = existing.value || existing.solution;
          if (!(val >= 1 && val <= size)) {
            if (!isExplicitTap) return { ok: false, reason: "conflict" };
            hasPrefillConflict = true;
          } else {
            prefilled[r][c] = val;
          }
        }
      }
    }

    if (!isInitialGridValid(prefilled, size)) {
      if (!isExplicitTap) return { ok: false, reason: "conflict" };
      hasPrefillConflict = true;
    }

    const metaBonuses = getMetaBonuses(state.flags.metaUpgrades);
    const cluesToRemove = getCluesToRemoveForSize(
      size,
      tier,
      isBoss,
      nextIndex,
      metaBonuses.bonusClues
    );

    let { generated, repaired, swaps, relaxedCoords } = resolveAndGenerateChunk(
      x0,
      y0,
      size,
      prefilled,
      cluesToRemove
    );
    if ((!generated || !validateBoard(generated.solution, size)) && isExplicitTap) {
      console.warn("[ChunkDoku] Fallback solver used for visible slot", { cx, cy, size, hasPrefillConflict });
      const relaxed = prefilled.map((row) => row.slice());
      for (let guard = 0; guard < size * size; guard++) {
        const conflicts = findConflictingCoords(relaxed, size);
        if (conflicts.length === 0) break;
        const [rr, cc] = conflicts[conflicts.length - 1];
        relaxed[rr][cc] = 0;
      }
      generated =
        generateChunkPuzzle(relaxed, cluesToRemove, { size }) ||
        generateChunkPuzzle(createEmptyGrid(size), cluesToRemove, { size });
      repaired = true;
    }
    if (!generated || !validateBoard(generated.solution, size)) {
      return { ok: false, reason: "conflict" };
    }

    // Never mutate existing open chunks' cells when adding a new chunk
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const gx = x0 + c;
        const gy = y0 + r;
        const k = cellKey(gx, gy);
        const existing = state.cells.get(k);

        if (existing) {
          // Shared corner cells stay single-source-of-truth and locked
          existing.fixed = true;
          existing.value = existing.value || existing.solution;
          existing.notes.clear();
        } else {
          state.cells.set(k, {
            value: generated.puzzle[r][c],
            solution: generated.solution[r][c],
            fixed: generated.puzzle[r][c] !== 0,
            notes: new Set(),
          });
        }
      }
    }

    const modifier =
      nextIndex === 1 || state.mode === "daily"
        ? null
        : pickChunkModifier(cx, cy, tier, isBoss);
    const chunk = {
      cx,
      cy,
      x0,
      y0,
      size,
      boxRows: spec.boxRows,
      boxCols: spec.boxCols,
      frameColor: pickChunkFrameColor(x0, y0, size, nextIndex),
      modifier,
      openedAt: performance.now(),
      index: nextIndex,
      tier,
      isBoss,
      solved: false,
      solvedAt: 0,
    };

    // Spend expansion token: opening any new chunk temporarily locks all other frontier '+' slots
    if (nextIndex > 1) {
      state.canExpand = false;
    }

    state.chunks.set(cKey, chunk);
    recomputeSupersededChunks();
    state.lastActiveChunk = { cx, cy };

    // Refresh Shield relic on every newly opened chunk and trigger Radar auto-reveal
    // Shield can come from either the Shield relic or the permanent First Shield meta upgrade
    if (hasRelic("shield")) {
      state.shieldCharges = getRelicLevel("shield");
      state.shieldReady = true;
    } else if (getMetaBonuses(state.flags.metaUpgrades).startsWithShield) {
      state.shieldCharges = Math.max(1, state.shieldCharges || 0);
      state.shieldReady = true;
    }
    const radarRevealed = nextIndex > 1 ? applyRadarToChunk(chunk) : 0;
    const tempAutoRevealed = nextIndex > 1 ? applyTempBuffsToChunk(chunk) : 0;

    // Safety guard: if a newly opened chunk is already 100% filled & valid
    // (e.g. from overlapping corners or auto-reveal), mark it solved immediately
    // and keep expansion unlocked so the map can NEVER softlock.
    if (isChunkCorrect(chunk)) {
      chunk.solved = true;
      chunk.solvedAt = performance.now();
      state.canExpand = true;
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        state.discoveredSlots.add(chunkKey(cx + dx, cy + dy));
      }
    }
    let hintCharged = false;
    if (nextIndex > 1 && hasRelic("hint_charge")) {
      state.freeHintsRemaining += getRelicLevel("hint_charge");
      hintCharged = true;
    }

    const region = getRegionAtChunk(cx, cy);
    let discoveredRegion = null;
    let flagsDirty = false;
    if (state.mode === "normal") {
      if (!state.flags.discoveredRegions.includes(region.id)) {
        state.flags.discoveredRegions.push(region.id);
        if (!state.runDiscoveredRegions.includes(region.id)) {
          state.runDiscoveredRegions.push(region.id);
        }
        if (region.rewardMeta > 0) {
          state.flags.metaCurrency += region.rewardMeta;
          state.runMetaEarned += region.rewardMeta;
        }
        discoveredRegion = region;
        flagsDirty = true;
      }

      const chunkDist = Math.round(Math.hypot(cx, cy));
      if (chunkDist > state.maxDist) state.maxDist = chunkDist;
      if (state.maxDist > state.flags.bestMaxDist) {
        state.flags.bestMaxDist = state.maxDist;
        state.runNewRecord = true;
        flagsDirty = true;
      }

      if (state.chunks.size > state.flags.bestChunks) {
        state.flags.bestChunks = state.chunks.size;
        if (state.chunks.size > 1) state.runNewRecord = true;
        flagsDirty = true;
      }
      if (flagsDirty) saveFlags(state.flags);
    }

    const unlockedAchievements = checkAchievements();
    persistActiveMode();
    return { ok: true, chunk, repaired, radarRevealed, hintCharged, region, discoveredRegion, unlockedAchievements };
  }

  function isCornerBridgeSolved(chunk, dx, dy) {
    const size = chunk.size || CHUNK_SIZE;
    const bridge = getBridgeSize(size, size);
    const x0 = chunk.x0 + (dx > 0 ? size - bridge : 0);
    const y0 = chunk.y0 + (dy > 0 ? size - bridge : 0);
    for (let r = 0; r < bridge; r++) {
      for (let c = 0; c < bridge; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (!cell || cell.value === 0 || cell.value !== cell.solution) {
          return false;
        }
      }
    }
    return true;
  }

  function getMinSizeForCornerDigits(x0, y0, bridge) {
    let maxVal = 0;
    for (let r = 0; r < bridge; r++) {
      for (let c = 0; c < bridge; c++) {
        const existing = getCell(x0 + c, y0 + r);
        if (existing) {
          const v = existing.value || existing.solution || 0;
          if (v > maxVal) maxVal = v;
        }
      }
    }
    if (maxVal <= 2) return 2;
    if (maxVal <= 4) return 4;
    if (maxVal <= 6) return 6;
    if (maxVal <= 8) return 8;
    return 10;
  }

  function findFirstCleanPlacement(chunk, dx, dy, preferredSize, existingSlotsMap) {
    if (isPhysicalCornerOccupied(chunk, dx, dy)) return null;
    const cSz = chunk.size || CHUNK_SIZE;
    const bridge = getBridgeSize(cSz, Math.max(preferredSize, 4));
    const bx0 = chunk.x0 + (dx > 0 ? cSz - bridge : 0);
    const by0 = chunk.y0 + (dy > 0 ? cSz - bridge : 0);
    const minSz = getMinSizeForCornerDigits(bx0, by0, bridge);

    // 1) Try preferred size and shrink down to minSz (never drop a corner just because 8x8/6x6 didn't fit)
    const downSizes = [preferredSize, 6, 4, 2].filter(
      (s, idx, arr) => s <= preferredSize && s >= minSz && arr.indexOf(s) === idx
    );
    // 2) If preferredSize was smaller than the parent corner's digits (e.g. 2x2/4x4 on an 8x8 corner with '7'),
    // try growing up to the smallest size that fits the corner digits cleanly.
    const upSizes = [4, 6, 8, 10].filter(
      (s, idx, arr) => s >= minSz && s > preferredSize && arr.indexOf(s) === idx
    );

    const countTouching = (x0, y0, sz) => {
      let n = 0;
      for (const c of state.chunks.values()) {
        if (c.superseded) continue;
        if (hasBridgeContact(x0, y0, sz, c.x0, c.y0, c.size || CHUNK_SIZE)) n++;
      }
      return n;
    };

    let firstValid = null;
    for (const sz of [...downSizes, ...upSizes]) {
      const placement = computeNeighborPlacement(chunk, dx, dy, sz);
      if (
        !isSlotCollidingWithOpenChunks(placement.x0, placement.y0, placement.size) &&
        !overlapsAnyPlacedSlot(placement.x0, placement.y0, placement.size, existingSlotsMap.values()) &&
        !overlapsEnclosedVoid(placement.x0, placement.y0, placement.size) &&
        hasBridgeContact(placement.x0, placement.y0, placement.size, chunk.x0, chunk.y0, cSz) &&
        isPrefilledCompatible(placement.x0, placement.y0, placement.size)
      ) {
        if (countTouching(placement.x0, placement.y0, placement.size) >= 2) {
          return placement;
        }
        if (!firstValid) firstValid = placement;
      }
    }

    return firstValid;
  }

  function findGapBridgingSlots(solvedChunks, existingSlotsMap, maxSlots = 6) {
    if (!solvedChunks || solvedChunks.length < 2) return;
    let added = 0;
    const baseVoidCount = cachedEnclosedVoidCells.size;

    const allocKeyNear = (a, b) => {
      const mx = Math.round((a.cx + b.cx) / 2);
      const my = Math.round((a.cy + b.cy) / 2);
      for (let r = 0; r <= 4; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            const cx = mx + dx;
            const cy = my + dy;
            const key = chunkKey(cx, cy);
            if (!state.chunks.has(key) && !existingSlotsMap.has(key)) {
              return { cx, cy, key };
            }
          }
        }
      }
      return null;
    };

    const insertSlot = (keyInfo, p) => {
      const tier =
        p.size === 2 ? "standard" : p.size === 4 ? "medium" : p.size === 6 ? "risky" : "elite";
      const anchor = computeSlotAnchor(p.x0, p.y0, p.size);
      state.discoveredSlots.add(keyInfo.key);
      existingSlotsMap.set(keyInfo.key, {
        cx: keyInfo.cx,
        cy: keyInfo.cy,
        x0: p.x0,
        y0: p.y0,
        size: p.size,
        bridge: p.bridge,
        key: keyInfo.key,
        discovered: true,
        unlocked: true,
        cornerSolved: true,
        tempLocked: false,
        tier,
        ...anchor,
      });
      added++;
    };

    for (let i = 0; i < solvedChunks.length && added < maxSlots; i++) {
      const a = solvedChunks[i];
      const aSz = a.size || CHUNK_SIZE;
      for (let j = i + 1; j < solvedChunks.length && added < maxSlots; j++) {
        const b = solvedChunks[j];
        const bSz = b.size || CHUNK_SIZE;
        if (hasBridgeContact(a.x0, a.y0, aSz, b.x0, b.y0, bSz)) continue;

        const rowOverlapStart = Math.max(a.y0, b.y0);
        const rowOverlapEnd = Math.min(a.y0 + aSz, b.y0 + bSz);
        const colOverlapStart = Math.max(a.x0, b.x0);
        const colOverlapEnd = Math.min(a.x0 + aSz, b.x0 + bSz);

        const horizGap =
          b.x0 >= a.x0 + aSz ? b.x0 - (a.x0 + aSz) : a.x0 >= b.x0 + bSz ? a.x0 - (b.x0 + bSz) : -1;
        const vertGap =
          b.y0 >= a.y0 + aSz ? b.y0 - (a.y0 + aSz) : a.y0 >= b.y0 + bSz ? a.y0 - (b.y0 + bSz) : -1;

        const isHorizNear =
          horizGap >= 1 &&
          horizGap <= 4 &&
          (rowOverlapEnd - rowOverlapStart >= 1 || Math.max(a.y0 - (b.y0 + bSz), b.y0 - (a.y0 + aSz)) <= 2);
        const isVertNear =
          vertGap >= 1 &&
          vertGap <= 4 &&
          (colOverlapEnd - colOverlapStart >= 1 || Math.max(a.x0 - (b.x0 + bSz), b.x0 - (a.x0 + aSz)) <= 2);

        if (!isHorizNear && !isVertNear) continue;

        const keyInfo = allocKeyNear(a, b);
        if (!keyInfo) continue;

        // Pass 1: Corner-bridge placement touching both A and B
        let placed = null;
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          if (placed) break;
          if (isPhysicalCornerOccupied(a, dx, dy)) continue;
          for (const sz of [6, 4, 8, 2]) {
            const p = computeNeighborPlacement(a, dx, dy, sz);
            if (
              hasBridgeContact(p.x0, p.y0, p.size, a.x0, a.y0, aSz) &&
              hasBridgeContact(p.x0, p.y0, p.size, b.x0, b.y0, bSz) &&
              !isSlotCollidingWithOpenChunks(p.x0, p.y0, p.size) &&
              !overlapsAnyPlacedSlot(p.x0, p.y0, p.size, existingSlotsMap.values()) &&
              !overlapsEnclosedVoid(p.x0, p.y0, p.size) &&
              isPrefilledCompatible(p.x0, p.y0, p.size)
            ) {
              placed = p;
              break;
            }
          }
        }

        // Pass 2: Zero-overlap flush bridge spanning the gap between A and B
        if (!placed) {
          const activeList = Array.from(state.chunks.values()).filter((c) => !c.superseded);
          let bestFlush = null;
          let bestVoid = -1;
          const tryFlush = (x0, y0, sz) => {
            if (
              overlapsAnyOpenChunk(x0, y0, sz) ||
              overlapsAnyPlacedSlot(x0, y0, sz, existingSlotsMap.values()) ||
              overlapsEnclosedVoid(x0, y0, sz)
            ) return;
            if (
              !hasBridgeContact(x0, y0, sz, a.x0, a.y0, aSz) ||
              !hasBridgeContact(x0, y0, sz, b.x0, b.y0, bSz)
            ) return;
            const vc = computeEnclosedVoidCells([...activeList, { x0, y0, size: sz }]).size;
            if (vc > bestVoid) {
              bestVoid = vc;
              bestFlush = { x0, y0, size: sz, bridge: 0 };
            }
          };

          if (isHorizNear) {
            const gapStart = Math.min(a.x0 + aSz, b.x0 + bSz);
            const gapEnd = Math.max(a.x0, b.x0);
            const topY = Math.min(a.y0, b.y0);
            const botY = Math.max(a.y0 + aSz, b.y0 + bSz);
            for (const sz of [4, 6, 2]) {
              if (bestFlush && bestVoid > baseVoidCount) break;
              for (let x0 = gapStart - sz + 1; x0 <= gapEnd - 1; x0++) {
                tryFlush(x0, topY - sz, sz);
                tryFlush(x0, botY, sz);
                if (bestFlush && bestVoid > baseVoidCount) break;
              }
            }
          }
          if (isVertNear && !(bestFlush && bestVoid > baseVoidCount)) {
            const gapStart = Math.min(a.y0 + aSz, b.y0 + bSz);
            const gapEnd = Math.max(a.y0, b.y0);
            const leftX = Math.min(a.x0, b.x0);
            const rightX = Math.max(a.x0 + aSz, b.x0 + bSz);
            for (const sz of [4, 6, 2]) {
              if (bestFlush && bestVoid > baseVoidCount) break;
              for (let y0 = gapStart - sz + 1; y0 <= gapEnd - 1; y0++) {
                tryFlush(leftX - sz, y0, sz);
                tryFlush(rightX, y0, sz);
                if (bestFlush && bestVoid > baseVoidCount) break;
              }
            }
          }
          placed = bestFlush;
        }

        if (placed) insertSlot(keyInfo, placed);
      }
    }
  }

  function findOuterEdgeSlots(chunk, preferredSize, existingSlotsMap, maxToFind = 3) {
    const cSz = chunk.size || CHUNK_SIZE;
    const found = [];
    const edgeDirs = [
      { dx: 0, dy: -1, mk: (sz, off) => ({ x0: chunk.x0 + off, y0: chunk.y0 - sz, size: sz, bridge: 0 }) },
      { dx: 1, dy: 0, mk: (sz, off) => ({ x0: chunk.x0 + cSz, y0: chunk.y0 + off, size: sz, bridge: 0 }) },
      { dx: 0, dy: 1, mk: (sz, off) => ({ x0: chunk.x0 + off, y0: chunk.y0 + cSz, size: sz, bridge: 0 }) },
      { dx: -1, dy: 0, mk: (sz, off) => ({ x0: chunk.x0 - sz, y0: chunk.y0 + off, size: sz, bridge: 0 }) },
    ];
    const trySizes = [preferredSize, 4, 2].filter((s, i, a) => a.indexOf(s) === i);

    for (const dir of edgeDirs) {
      if (found.length >= maxToFind) break;
      let ncx = 0;
      let ncy = 0;
      let nKey = "";
      for (let step = 2; step <= 8; step++) {
        const candCx = chunk.cx + dir.dx * step;
        const candCy = chunk.cy + dir.dy * step;
        const candKey = chunkKey(candCx, candCy);
        if (!state.chunks.has(candKey) && !existingSlotsMap.has(candKey) && !found.some((f) => f.key === candKey)) {
          ncx = candCx;
          ncy = candCy;
          nKey = candKey;
          break;
        }
      }
      if (!nKey) continue;

      let placed = false;
      for (const sz of trySizes) {
        if (placed) break;
        const maxOff = Math.max(0, cSz - sz);
        for (let off = 0; off <= maxOff; off += 2) {
          const p = dir.mk(sz, off);
          if (
            !overlapsAnyOpenChunk(p.x0, p.y0, p.size) &&
            !overlapsAnyPlacedSlot(p.x0, p.y0, p.size, existingSlotsMap.values()) &&
            !overlapsAnyPlacedSlot(p.x0, p.y0, p.size, found.map((f) => f.placement)) &&
            !overlapsEnclosedVoid(p.x0, p.y0, p.size)
          ) {
            found.push({ cx: ncx, cy: ncy, key: nKey, placement: p });
            placed = true;
            break;
          }
        }
      }
    }
    return found;
  }

  function getNeighborPreviewSlots() {
    if (state.mode === "daily") return [];
    const slots = new Map();
    const activeChunks = [];
    let anyUnsolved = false;
    for (const chunk of state.chunks.values()) {
      if (chunk.superseded) continue;
      // Auto-heal any already-filled chunk stuck with solved=false (e.g. from older Radar/2x2 bug)
      if (!chunk.solved && isChunkCorrect(chunk)) {
        chunk.solved = true;
        chunk.solvedAt = chunk.solvedAt || performance.now();
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          state.discoveredSlots.add(chunkKey(chunk.cx + dx, chunk.cy + dy));
        }
      }
      activeChunks.push(chunk);
      if (!chunk.solved) anyUnsolved = true;
    }

    // Never allow the map to lock with zero unsolved chunks and canExpand === false
    if (activeChunks.length > 0 && !anyUnsolved) {
      state.canExpand = true;
    }

    refreshEnclosedVoidCells(activeChunks);

    const chunksForSlots = activeChunks.slice().sort((a, b) => {
      if (Boolean(a.solved) !== Boolean(b.solved)) return a.solved ? -1 : 1;
      if ((b.solvedAt || 0) !== (a.solvedAt || 0)) return (b.solvedAt || 0) - (a.solvedAt || 0);
      return (b.index || 0) - (a.index || 0);
    });

    if (state.canExpand || state.devPreviewGhosts) {
      findGapBridgingSlots(chunksForSlots.filter((c) => c.solved), slots);
    }

    for (const chunk of chunksForSlots) {
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        if (isPhysicalCornerOccupied(chunk, dx, dy)) continue;
        const baseCx = chunk.cx + dx;
        const baseCy = chunk.cy + dy;
        const baseKey = chunkKey(baseCx, baseCy);

        let ncx = 0;
        let ncy = 0;
        let nKey = "";
        for (let k = 1; k <= 8; k++) {
          const candCx = chunk.cx + dx * k;
          const candCy = chunk.cy + dy * k;
          const candKey = chunkKey(candCx, candCy);
          if (!state.chunks.has(candKey) && !slots.has(candKey)) {
            ncx = candCx;
            ncy = candCy;
            nKey = candKey;
            break;
          }
        }
        if (!nKey) continue;

        const tier = getSlotTier(ncx, ncy);
        const tierCfg = ZONE_TIERS[tier] || ZONE_TIERS.standard;
        const slotSize = tierCfg.size || 4;
        const placement = findFirstCleanPlacement(chunk, dx, dy, slotSize, slots);
        if (!placement) continue;

        // Keep tier/label aligned with the actual fitted fallback size
        const actualTier =
          placement.size === slotSize
            ? tier
            : placement.size === 2
              ? "standard"
              : placement.size === 4
                ? "medium"
                : placement.size === 6
                  ? "risky"
                  : placement.size === 10
                    ? "secret"
                    : "elite";

        const cornerSolved = isCornerBridgeSolved(chunk, dx, dy);
        // Fog of War: neighbors stay hidden/undiscovered until an adjacent chunk is solved
        const discovered =
          Boolean(chunk.solved) ||
          state.discoveredSlots.has(baseKey) ||
          state.discoveredSlots.has(nKey) ||
          state.devPreviewGhosts ||
          !anyUnsolved;
        const unlocked =
          (state.canExpand && discovered && chunk.solved) || state.devPreviewGhosts;
        const tempLocked = !state.canExpand && discovered && chunk.solved && !state.devPreviewGhosts;
        const anchor = computeSlotAnchor(placement.x0, placement.y0, placement.size);
        slots.set(nKey, {
          cx: ncx,
          cy: ncy,
          x0: placement.x0,
          y0: placement.y0,
          size: placement.size,
          bridge: placement.bridge,
          key: nKey,
          discovered,
          unlocked,
          cornerSolved,
          tempLocked,
          tier: actualTier,
          ...anchor,
        });
      }
    }

    // Hard guarantee: when canExpand is true, ensure at least 3 clickable '+' slots
    // exist near the player's last active chunk / outer perimeter (never disappear off-screen).
    const MIN_UNLOCKED_SLOTS = 3;
    if (state.canExpand) {
      let unlockedCount = 0;
      for (const s of slots.values()) if (s.unlocked) unlockedCount++;

      // First promote any discovered/locked candidate slots if all chunks are solved
      if (unlockedCount < MIN_UNLOCKED_SLOTS && !anyUnsolved) {
        for (const s of slots.values()) {
          if (unlockedCount >= MIN_UNLOCKED_SLOTS) break;
          if (!s.unlocked) {
            s.discovered = true;
            s.unlocked = true;
            s.tempLocked = false;
            state.discoveredSlots.add(s.key);
            unlockedCount++;
          }
        }
      }

      if (unlockedCount < MIN_UNLOCKED_SLOTS) {
        const focus = state.lastActiveChunk
          ? state.chunks.get(chunkKey(state.lastActiveChunk.cx, state.lastActiveChunk.cy))
          : null;
        const sortedChunks = activeChunks.slice().sort((a, b) => {
          if (focus && !focus.superseded) {
            return (
              Math.hypot(a.x0 - focus.x0, a.y0 - focus.y0) -
              Math.hypot(b.x0 - focus.x0, b.y0 - focus.y0)
            );
          }
          return Math.hypot(b.x0, b.y0) - Math.hypot(a.x0, a.y0);
        });
        for (const outer of sortedChunks) {
          if (unlockedCount >= MIN_UNLOCKED_SLOTS) break;
          const rescuedList = findOuterEdgeSlots(outer, 4, slots, MIN_UNLOCKED_SLOTS - unlockedCount);
          for (const rescued of rescuedList) {
            const tier = rescued.placement.size === 2 ? "standard" : "medium";
            const anchor = computeSlotAnchor(
              rescued.placement.x0,
              rescued.placement.y0,
              rescued.placement.size
            );
            state.discoveredSlots.add(rescued.key);
            slots.set(rescued.key, {
              cx: rescued.cx,
              cy: rescued.cy,
              x0: rescued.placement.x0,
              y0: rescued.placement.y0,
              size: rescued.placement.size,
              bridge: 0,
              key: rescued.key,
              discovered: true,
              unlocked: true,
              cornerSolved: true,
              tempLocked: false,
              tier,
              ...anchor,
            });
            unlockedCount++;
          }
        }
      }
    }

    return Array.from(slots.values());
  }

  function getUnlockedSlots() {
    return getNeighborPreviewSlots().filter((slot) => slot.unlocked);
  }

  function touchedOwnersForCheck(gx, gy) {
    const owners = getChunksContainingCell(gx, gy);
    if (owners.length === 0) return CHUNK_SIZE;
    return owners.reduce((min, c) => Math.min(min, c.size || CHUNK_SIZE), CHUNK_SIZE);
  }

  function toggleQuickNote(gx, gy, num) {
    if (state.gameOver || !(num >= 1 && num <= 10)) return { changed: false };
    const cell = getCell(gx, gy);
    if (!cell || cell.fixed || cell.value !== 0) return { changed: false };
    const owners = getChunksContainingCell(gx, gy);
    if (owners.some((c) => !c.solved && c.modifier === "no_notes")) {
      return { changed: false, blockedByModifier: "no_notes" };
    }
    const maxD = touchedOwnersForCheck(gx, gy);
    if (num > maxD) return { changed: false };
    state.undoStack.push({ key: cellKey(gx, gy), prevValue: cell.value, prevNotes: Array.from(cell.notes) });
    if (cell.notes.has(num)) cell.notes.delete(num);
    else cell.notes.add(num);
    persistActiveMode();
    return { changed: true };
  }

  function setValue(gx, gy, num) {
    if (state.gameOver) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }
    const cell = getCell(gx, gy);
    if (!cell || cell.fixed) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }

    if (state.noteMode && num >= 1 && num <= 10) {
      const owners = getChunksContainingCell(gx, gy);
      if (owners.some((c) => !c.solved && c.modifier === "no_notes")) {
        return { changed: false, blockedByModifier: "no_notes", wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
      }
      const maxD = touchedOwnersForCheck(gx, gy);
      if (num > maxD || cell.value !== 0) {
        return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
      }
      const prevNotes = Array.from(cell.notes);
      if (cell.notes.has(num)) cell.notes.delete(num);
      else cell.notes.add(num);
      state.undoStack.push({ key: cellKey(gx, gy), prevValue: cell.value, prevNotes });
      persistActiveMode();
      return { changed: true, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }

    const nextValue = num === 0 ? 0 : num;
    if (cell.value === nextValue && cell.notes.size === 0) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }

    const maxDigit = touchedOwnersForCheck(gx, gy);
    if (nextValue > maxDigit) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }
    state.undoStack.push({
      key: cellKey(gx, gy),
      prevValue: cell.value,
      prevNotes: Array.from(cell.notes),
    });
    const prevVal = cell.value;
    cell.value = nextValue;
    cell.notes.clear();
    const touchedOwners = getChunksContainingCell(gx, gy);
    if (touchedOwners.length > 0) {
      const activeOwner = touchedOwners.find((c) => !c.solved) || touchedOwners[0];
      state.lastActiveChunk = { cx: activeOwner.cx, cy: activeOwner.cy };
    }

    let wrongEntry = false;
    let correctEntry = false;
    let shieldBlocked = false;
    let comboBonus = 0;
    let autoFilledCell = null;
    let triggerGameOver = false;
    let milestoneSolved = false;
    let reward = 0;
    const completedDigits = [];

    // Update roguelike run metrics (HP, shield, energy, combo)
    if (nextValue !== 0 && nextValue !== prevVal) {
      if (nextValue === cell.solution) {
        correctEntry = true;
        clearPeerNotes(gx, gy, nextValue);
        state.combo += 1;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
        const activeOwnerForMod = touchedOwners.find((c) => !c.solved) || touchedOwners[0];
        const activeTier = activeOwnerForMod?.tier;
        const modMult = activeOwnerForMod?.modifier === "double_energy" ? CHUNK_MODIFIERS.double_energy.energyMult : 1;
        const comboMult =
          (activeTier === "mythic" || activeTier === "secret" ? 2 : 1) *
          (state.tempEnergyMult === 2 ? 2 : 1) *
          modMult;
        state.energy += (5 + Math.min(state.combo, 10)) * comboMult;
        if (hasRelic("xray") && getRelicLevel("xray") >= 2) {
          state.energy += 3 * (getRelicLevel("xray") - 1);
        }
        if (hasRelic("combo_master") && state.combo % 3 === 0) {
          comboBonus = 8 + (getRelicLevel("combo_master") - 1) * 4;
          state.energy += comboBonus;
        }
        if (hasRelic("auto_single")) {
          const autoLvl = getRelicLevel("auto_single");
          const every = autoLvl >= 2 ? 2 : 3;
          if (state.combo % every === 0) {
            const activeOwner = touchedOwners.find((c) => !c.solved) || touchedOwners[0];
            autoFilledCell = tryAutoFillNakedSingle(activeOwner);
            if (autoFilledCell) {
              const autoVal = autoFilledCell.value;
              for (const c of getChunksContainingCell(autoFilledCell.gx, autoFilledCell.gy)) {
                const cSize = c.size || CHUNK_SIZE;
                if (countDigitInChunk(c, autoVal) >= cSize && !completedDigits.includes(autoVal)) {
                  completedDigits.push(autoVal);
                }
              }
            }
          }
        }
        for (const c of touchedOwners) {
          const cSize = c.size || CHUNK_SIZE;
          if (countDigitInChunk(c, nextValue) >= cSize && !completedDigits.includes(nextValue)) {
            completedDigits.push(nextValue);
          }
        }
      } else {
        wrongEntry = true;
        state.combo = 0;
        state.runFlawlessStreak = 0;
        state.lastErrorFlash = { gx, gy, at: performance.now() };
        if (state.mode !== "free") {
          if (state.tempShieldReady) {
            state.tempShieldReady = false;
            shieldBlocked = true;
          } else if (state.shieldReady) {
            if (state.shieldCharges > 1) {
              state.shieldCharges -= 1;
            } else {
              state.shieldCharges = 0;
              state.shieldReady = false;
            }
            shieldBlocked = true;
          } else {
            if (state.hp > 0) state.hp = Math.max(0, state.hp - 1);
            if (state.hp === 0) {
              state.gameOver = true;
              triggerGameOver = true;
            }
          }
        }
      }
    }

    const completedRows = [];
    const completedCols = [];
    const completedBoxes = [];
    if (correctEntry) {
      for (const chunk of touchedOwners) {
        const size = chunk.size || CHUNK_SIZE;
        const { boxRows, boxCols } = getChunkSpec(size);
        const x0 = chunk.x0;
        const y0 = chunk.y0;
        const row = gy - y0;
        const col = gx - x0;
        let rowOk = true;
        let colOk = true;
        for (let i = 0; i < size; i++) {
          const rc = getCell(x0 + i, gy);
          if (!rc || rc.value !== rc.solution) rowOk = false;
          const cc = getCell(gx, y0 + i);
          if (!cc || cc.value !== cc.solution) colOk = false;
        }
        if (rowOk) completedRows.push({ chunk, row });
        if (colOk) completedCols.push({ chunk, col });

        const br = Math.floor(row / boxRows);
        const bc = Math.floor(col / boxCols);
        let boxOk = true;
        for (let r = 0; r < boxRows && boxOk; r++) {
          for (let c = 0; c < boxCols; c++) {
            const cellInBox = getCell(x0 + bc * boxCols + c, y0 + br * boxRows + r);
            if (!cellInBox || cellInBox.value !== cellInBox.solution) {
              boxOk = false;
              break;
            }
          }
        }
        if (boxOk) completedBoxes.push({ chunk, boxRow: br, boxCol: bc });
      }
    }

    const newlySolved = [];
    let offerRelic = false;
    let rewardSourceTier = "standard";
    let rewardSourceSize = 0;
    let metaEarned = 0;
    const metaBonuses = getMetaBonuses(state.flags.metaUpgrades);
    const tierRank = { standard: 1, medium: 2, risky: 3, elite: 4, boss: 4, mythic: 5, secret: 6 };
    const metaByTier = { standard: 10, medium: 18, risky: 30, elite: 50, boss: 60, mythic: 80, secret: 120 };
    for (const chunk of getChunksContainingCell(gx, gy)) {
      if (!chunk.solved && isChunkCorrect(chunk)) {
        chunk.solved = true;
        chunk.solvedAt = performance.now();
        newlySolved.push(chunk);
        const tierCfg = ZONE_TIERS[chunk.tier] || ZONE_TIERS.standard;
        const src = chunk.isBoss ? "boss" : chunk.tier || "standard";
        if (tierRank[src] > tierRank[rewardSourceTier]) rewardSourceTier = src;
        const rawBonus = chunk.isBoss ? Math.max(150, tierCfg.reward) : tierCfg.reward;
        const sageLvl = getRelicLevel("sage_lens");
        const relicRewardMult = sageLvl === 3 ? 1.55 : sageLvl === 2 ? 1.4 : sageLvl === 1 ? 1.25 : 1;
        const modRewardMult =
          chunk.modifier === "no_notes"
            ? CHUNK_MODIFIERS.no_notes.rewardMult
            : chunk.modifier === "double_energy"
              ? CHUNK_MODIFIERS.double_energy.energyMult
              : 1;
        let bonus = Math.round(rawBonus * metaBonuses.rewardMult * relicRewardMult * modRewardMult);
        if (
          chunk.modifier === "speed_bonus" &&
          chunk.openedAt &&
          performance.now() - chunk.openedAt <= CHUNK_MODIFIERS.speed_bonus.timeLimitMs
        ) {
          bonus += CHUNK_MODIFIERS.speed_bonus.bonusEnergy;
        }
        state.energy += bonus;
        reward += bonus;
        state.runFlawlessStreak = (state.runFlawlessStreak || 0) + 1;
        metaEarned += metaByTier[src] || 15;
        // Rewards/card choice trigger on 4x4, 6x6, 8x8 (and special 10x10) chunks!
        // 2x2 (Sıradan) never opens the reward modal.
        // 4x4 and 6x6 only offer temporary buffs; 8x8/10x10 offer permanent relics if slots < 3.
        const cSz = chunk.size || CHUNK_SIZE;
        if (cSz >= 4) {
          offerRelic = true;
          if (cSz > rewardSourceSize) rewardSourceSize = cSz;
        }
        // Single-chunk temporary buffs expire as soon as this chunk is solved
        consumeTempBuffs();
        if (chunk.isBoss) {
          milestoneSolved = true;
        }
        state.canExpand = true;
        // Reveal the 4 neighboring slots in Fog of War only when this chunk is solved
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          state.discoveredSlots.add(chunkKey(chunk.cx + dx, chunk.cy + dy));
        }
      }
    }

    let flagsDirty = false;
    let dailySolvedReward = 0;
    let dailyStreak = state.flags.dailyState?.streak || 0;

    if (state.mode === "daily" && newlySolved.length > 0) {
      const today = getTodayKey();
      const yesterday = getYesterdayKey();
      const ds = state.flags.dailyState || {};
      const alreadyClaimed = ds.rewardClaimedDate === today;
      const nextStreak = alreadyClaimed
        ? ds.streak || 1
        : ds.lastCompletedDate === yesterday
          ? (ds.streak || 0) + 1
          : 1;
      if (!alreadyClaimed) {
        dailySolvedReward = 50;
        state.flags.metaCurrency += dailySolvedReward;
      }
      dailyStreak = nextStreak;
      state.flags.dailyState = {
        dateKey: today,
        completed: true,
        elapsedSeconds: state.elapsedSeconds || 0,
        streak: nextStreak,
        lastCompletedDate: today,
        rewardClaimedDate: today,
      };
      flagsDirty = true;
      offerRelic = false;
      state.canExpand = false;
    } else if (state.mode === "normal") {
      if (metaEarned > 0) {
        state.flags.metaCurrency += metaEarned;
        state.runMetaEarned += metaEarned;
        flagsDirty = true;
      }
      if (state.energy > state.flags.bestScore) {
        state.flags.bestScore = state.energy;
        flagsDirty = true;
      }
      if (newlySolved.length > 0) {
        let runSolved = 0;
        for (const c of state.chunks.values()) if (c.solved) runSolved++;
        state.flags.totalSolvedChunks += newlySolved.length;
        if (runSolved > state.flags.bestSolvedChunks) {
          state.flags.bestSolvedChunks = runSolved;
        }
        flagsDirty = true;
      }
    } else if (state.mode === "free") {
      offerRelic = false;
    }
    if (flagsDirty) saveFlags(state.flags);
    const unlockedAchievements = checkAchievements();

    persistActiveMode();
    return {
      changed: true,
      correctEntry,
      wrongEntry,
      shieldBlocked,
      comboBonus,
      autoFilledCell,
      completedDigits,
      completedRows,
      completedCols,
      completedBoxes,
      newlySolved,
      offerRelic,
      rewardSourceTier,
      rewardSourceSize,
      reward,
      metaEarned,
      dailySolvedReward,
      dailyStreak,
      milestoneSolved,
      triggerGameOver,
      unlockedAchievements,
    };
  }

  function undo() {
    const last = state.undoStack.pop();
    if (!last) return false;
    const cell = state.cells.get(last.key);
    if (!cell || cell.fixed) return false;

    cell.value = last.prevValue;
    cell.notes = new Set(last.prevNotes);
    for (const chunk of state.chunks.values()) {
      if (chunk.solved && !isChunkCorrect(chunk)) {
        chunk.solved = false;
        chunk.solvedAt = 0;
      }
    }
    persistActiveMode();
    return true;
  }

  function applySavedData(saved) {
    state.chunks.clear();
    state.cells.clear();
    for (const c of saved.chunks) {
      const sz = c.size || CHUNK_SIZE;
      const sp = getChunkSpec(sz);
      state.chunks.set(chunkKey(c.cx, c.cy), {
        cx: c.cx,
        cy: c.cy,
        x0: Number.isFinite(c.x0) ? c.x0 : c.cx * Math.max(1, sz - 2),
        y0: Number.isFinite(c.y0) ? c.y0 : c.cy * Math.max(1, sz - 2),
        size: sz,
        boxRows: c.boxRows || sp.boxRows,
        boxCols: c.boxCols || sp.boxCols,
        frameColor: c.frameColor || null,
        modifier: c.modifier || null,
        openedAt: 0,
        index: c.index || state.chunks.size + 1,
        tier: c.tier || "standard",
        isBoss: Boolean(c.isBoss),
        solved: Boolean(c.solved),
        solvedAt: c.solvedAt || 0,
      });
    }
    for (const [k, value, solution, fixed, notes] of saved.cells) {
      state.cells.set(k, {
        value,
        solution,
        fixed: Boolean(fixed),
        notes: new Set(Array.isArray(notes) ? notes : []),
      });
    }
    state.selected = saved.selected || null;
    state.hp = Number.isFinite(saved.hp) ? saved.hp : DEFAULT_MAX_HP;
    state.maxHp = Number.isFinite(saved.maxHp) ? saved.maxHp : DEFAULT_MAX_HP;
    state.energy = Number.isFinite(saved.energy) ? saved.energy : 0;
    state.combo = Number.isFinite(saved.combo) ? saved.combo : 0;
    state.maxCombo = Number.isFinite(saved.maxCombo) ? saved.maxCombo : 0;
    state.maxDist = Number.isFinite(saved.maxDist) ? saved.maxDist : 0;
    state.elapsedSeconds = Number.isFinite(saved.elapsedSeconds) ? saved.elapsedSeconds : 0;
    state.runNewRecord = Boolean(saved.runNewRecord);
    state.runMetaEarned = Number.isFinite(saved.runMetaEarned) ? saved.runMetaEarned : 0;
    state.runDiscoveredRegions = Array.isArray(saved.runDiscoveredRegions)
      ? saved.runDiscoveredRegions
      : [];
    state.canExpand =
      typeof saved.canExpand === "boolean"
        ? saved.canExpand
        : Array.from(state.chunks.values()).every((c) => c.solved);
    state.discoveredSlots = new Set(
      Array.isArray(saved.discoveredSlots)
        ? saved.discoveredSlots
        : (() => {
            const ds = [];
            for (const c of state.chunks.values()) {
              if (c.solved) {
                for (const [dx, dy] of NEIGHBOR_DIRS) ds.push(chunkKey(c.cx + dx, c.cy + dy));
              }
            }
            return ds;
          })()
    );
    state.freeHintsRemaining = Number.isFinite(saved.freeHintsRemaining)
      ? Math.max(0, Math.floor(saved.freeHintsRemaining))
      : 1;
    state.hintsUsed = Number.isFinite(saved.hintsUsed)
      ? Math.max(0, Math.floor(saved.hintsUsed))
      : 0;
    state.relics = Array.isArray(saved.relics)
      ? saved.relics
          .map((id) => (id === "extra_life" ? "sage_lens" : id))
          .filter((id) => RELIC_BY_ID[id])
          .slice(0, MAX_RELIC_SLOTS)
      : [];
    state.relicLevels = saved.relicLevels && typeof saved.relicLevels === "object" ? { ...saved.relicLevels } : {};
    state.shieldCharges = Number.isFinite(saved.shieldCharges) ? Math.max(0, Math.floor(saved.shieldCharges)) : (saved.shieldReady ? 1 : 0);
    state.runFlawlessStreak = Number.isFinite(saved.runFlawlessStreak) ? Math.max(0, Math.floor(saved.runFlawlessStreak)) : 0;
    state.tempBuffs = Array.isArray(saved.tempBuffs)
      ? saved.tempBuffs.filter((id) => TEMP_BUFF_BY_ID[id])
      : [];
    state.tempShieldReady = Boolean(saved.tempShieldReady);
    state.tempFreeHints = Number.isFinite(saved.tempFreeHints) ? Math.max(0, Math.floor(saved.tempFreeHints)) : 0;
    state.tempEnergyMult = saved.tempEnergyMult === 2 ? 2 : 1;
    state.shieldReady = Boolean(saved.shieldReady);
    state.gameOver = Boolean(saved.gameOver);
    state.lastActiveChunk = { cx: 0, cy: 0 };
    state.undoStack = [];
    state.lastErrorFlash = null;
    recomputeSupersededChunks();
    assignMissingFrameColors();
  }

  function startDailyMode() {
    persistActiveMode();
    const today = getTodayKey();
    const daily = generateDailyPuzzle(today);
    const dailySize = daily.puzzle.length;
    const dailySpec = getChunkSpec(dailySize);
    state.mode = "daily";
    state.dailyRegion = daily.region;
    state.chunks.clear();
    state.cells.clear();
    state.selected = null;
    state.hoveredSlot = null;
    state.lastActiveChunk = { cx: 0, cy: 0 };
    state.undoStack = [];
    state.maxHp = DEFAULT_MAX_HP;
    state.hp = DEFAULT_MAX_HP;
    state.energy = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.maxDist = 0;
    state.elapsedSeconds = 0;
    state.runNewRecord = false;
    state.runMetaEarned = 0;
    state.runDiscoveredRegions = [];
    state.canExpand = false;
    state.discoveredSlots = new Set();
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.activeHint = null;
    state.relics = [];
    state.relicLevels = {};
    state.shieldCharges = 0;
    state.runFlawlessStreak = 0;
    state.tempBuffs = [];
    state.tempShieldReady = false;
    state.tempFreeHints = 0;
    state.tempEnergyMult = 1;
    state.shieldReady = false;
    state.gameOver = false;
    state.lastErrorFlash = null;

    for (let r = 0; r < dailySize; r++) {
      for (let c = 0; c < dailySize; c++) {
        state.cells.set(cellKey(c, r), {
          value: daily.puzzle[r][c],
          solution: daily.solution[r][c],
          fixed: daily.puzzle[r][c] !== 0,
          notes: new Set(),
        });
      }
    }
    state.chunks.set(chunkKey(0, 0), {
      cx: 0,
      cy: 0,
      x0: 0,
      y0: 0,
      size: dailySize,
      boxRows: dailySpec.boxRows,
      boxCols: dailySpec.boxCols,
      frameColor: daily.region?.accentColor || "#38bdf8",
      index: 1,
      tier: "standard",
      isBoss: false,
      solved: false,
      solvedAt: 0,
    });
    return { ok: true, region: daily.region, dateKey: today };
  }

  function startFreeExploreMode() {
    persistActiveMode();
    state.mode = "free";
    state.dailyRegion = null;
    const saved = loadFreeExploreState();
    if (saved && saved.chunks.length > 0) {
      applySavedData(saved);
      state.activeHint = null;
      state.gameOver = false;
      return { ok: true, resumed: true };
    }
    state.chunks.clear();
    state.cells.clear();
    state.selected = null;
    state.hoveredSlot = null;
    state.lastActiveChunk = { cx: 0, cy: 0 };
    state.undoStack = [];
    state.maxHp = 0;
    state.hp = 0;
    state.energy = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.maxDist = 0;
    state.elapsedSeconds = 0;
    state.runNewRecord = false;
    state.runMetaEarned = 0;
    state.runDiscoveredRegions = [];
    state.canExpand = false;
    state.discoveredSlots = new Set();
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.activeHint = null;
    state.relics = [];
    state.relicLevels = {};
    state.shieldCharges = 0;
    state.runFlawlessStreak = 0;
    state.tempBuffs = [];
    state.tempShieldReady = false;
    state.tempFreeHints = 0;
    state.tempEnergyMult = 1;
    state.shieldReady = false;
    state.gameOver = false;
    state.lastErrorFlash = null;
    addChunk(0, 0);
    return { ok: true, resumed: false };
  }

  function switchToNormalMode() {
    persistActiveMode();
    state.mode = "normal";
    state.dailyRegion = null;
    const saved = loadGameState();
    if (saved && saved.chunks.length > 0) {
      applySavedData(saved);
    } else {
      resetNewGame();
    }
  }

  function getDailyStatus() {
    const today = getTodayKey();
    const yesterday = getYesterdayKey();
    const ds = state.flags.dailyState || {};
    const completedToday = ds.dateKey === today && ds.completed;
    const activeStreak =
      ds.lastCompletedDate === today || ds.lastCompletedDate === yesterday ? ds.streak || 0 : 0;
    return {
      dateKey: today,
      completedToday,
      elapsedSeconds: completedToday ? ds.elapsedSeconds || 0 : 0,
      streak: activeStreak,
      region: getDailyRegion(today),
    };
  }

  function resetNewGame() {
    if (state.mode === "free") {
      clearFreeExploreState();
      startFreeExploreMode();
      return;
    }
    if (state.mode === "daily") {
      startDailyMode();
      return;
    }
    const metaBonuses = getMetaBonuses(state.flags.metaUpgrades);
    clearGameState();
    state.mode = "normal";
    state.dailyRegion = null;
    state.chunks.clear();
    state.cells.clear();
    state.selected = null;
    state.hoveredSlot = null;
    state.lastActiveChunk = { cx: 0, cy: 0 };
    state.undoStack = [];
    state.maxHp = DEFAULT_MAX_HP + metaBonuses.bonusMaxHp;
    state.hp = state.maxHp;
    state.energy = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.maxDist = 0;
    state.elapsedSeconds = 0;
    state.runNewRecord = false;
    state.runMetaEarned = 0;
    state.runDiscoveredRegions = [];
    state.canExpand = false;
    state.discoveredSlots = new Set();
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.relics = [];
    state.relicLevels = {};
    state.shieldCharges = metaBonuses.startsWithShield ? 1 : 0;
    state.runFlawlessStreak = 0;
    state.tempBuffs = [];
    state.tempShieldReady = false;
    state.tempFreeHints = 0;
    state.tempEnergyMult = 1;
    state.shieldReady = metaBonuses.startsWithShield;
    state.gameOver = false;
    state.lastErrorFlash = null;
    state.devPreviewGhosts = false;
    addChunk(0, 0);
  }

  function buyMetaUpgrade(upgradeId) {
    const upgrade = META_UPGRADE_BY_ID[upgradeId];
    if (!upgrade) return { ok: false, reason: "invalid" };
    const current = state.flags.metaUpgrades[upgradeId] || 0;
    const cost = getUpgradeCost(upgrade, current);
    if (cost === null) return { ok: false, reason: "max" };
    if (state.flags.metaCurrency < cost) return { ok: false, reason: "funds" };

    state.flags.metaCurrency -= cost;
    state.flags.metaUpgrades[upgradeId] = current + 1;
    saveFlags(state.flags);
    return { ok: true, upgrade, level: current + 1, cost };
  }

  function grantMetaCurrency(amount) {
    state.flags.metaCurrency = Math.max(0, Math.floor(state.flags.metaCurrency + amount));
    saveFlags(state.flags);
  }

  function hasActiveRun() {
    return !state.gameOver && state.chunks.size > 0;
  }

  function updateSettings(partial) {
    state.settings = { ...state.settings, ...partial };
    saveSettings(state.settings);
  }

  function markTutorialSeen() {
    if (state.flags.tutorialSeen) return;
    state.flags.tutorialSeen = true;
    saveFlags(state.flags);
  }

  function getActiveTheme() {
    return state.devPreviewTheme || state.settings.theme || "light";
  }

  function init() {
    const saved = loadGameState();
    if (saved && saved.chunks.length > 0) {
      applySavedData(saved);
    } else {
      addChunk(0, 0);
    }
  }

  function getActiveChunk() {
    if (state.lastActiveChunk) {
      const last = state.chunks.get(chunkKey(state.lastActiveChunk.cx, state.lastActiveChunk.cy));
      if (last && !last.solved && !last.superseded) return last;
    }
    if (state.selected) {
      const owners = getChunksContainingCell(state.selected.gx, state.selected.gy);
      const unsolved = owners.find((c) => !c.solved && !c.superseded);
      if (unsolved) return unsolved;
    }
    let fallback = null;
    for (const chunk of state.chunks.values()) {
      if (chunk.superseded) continue;
      if (!chunk.solved) return chunk;
      fallback = chunk;
    }
    return fallback || { cx: 0, cy: 0, x0: 0, y0: 0, size: 2 };
  }

  function getDigitRemainingCountsInActiveChunk() {
    const active = getActiveChunk();
    const size = active.size || CHUNK_SIZE;
    const x0 = active.x0 ?? 0;
    const y0 = active.y0 ?? 0;
    const found = new Uint8Array(11);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (cell && cell.value >= 1 && cell.value <= size && cell.value === cell.solution) {
          found[cell.value]++;
        }
      }
    }
    const remaining = new Uint8Array(11);
    for (let d = 1; d <= size; d++) {
      remaining[d] = Math.max(0, size - found[d]);
    }
    return remaining;
  }

  function getCompletedDigitsInActiveChunk() {
    const active = getActiveChunk();
    const size = active.size || CHUNK_SIZE;
    const remaining = getDigitRemainingCountsInActiveChunk();
    const done = new Set();
    for (let d = 1; d <= size; d++) {
      if (remaining[d] === 0) done.add(d);
    }
    return done;
  }

  function getStats() {
    let filled = 0;
    let total = 0;
    let solvedChunks = 0;
    for (const cell of state.cells.values()) {
      total++;
      if (cell.value !== 0) filled++;
    }
    for (const chunk of state.chunks.values()) {
      if (chunk.superseded) continue;
      if (chunk.solved) solvedChunks++;
    }
    let activeChunkCount = 0;
    for (const chunk of state.chunks.values()) {
      if (!chunk.superseded) activeChunkCount++;
    }
    return {
      chunkCount: activeChunkCount,
      solvedChunks,
      filled,
      total,
    };
  }

  init();

  const api = {
    state,
    getCell,
    getChunksContainingCell,
    isCellInOverlap,
    isCellError,
    isCornerBridgeSolved,
    addChunk,
    hasRelic,
    getRelicLevel,
    addRelic,
    addTempBuff,
    checkAchievements,
    toggleQuickNote,
    getHintCost,
    requestSmartHint,
    applyActiveHint,
    dismissActiveHint,
    useHint,
    getNeighborPreviewSlots,
    getUnlockedSlots,
    setValue,
    undo,
    resetNewGame,
    startDailyMode,
    startFreeExploreMode,
    switchToNormalMode,
    getDailyStatus,
    getActiveRegionInfo,
    buyMetaUpgrade,
    grantMetaCurrency,
    hasActiveRun,
    updateSettings,
    markTutorialSeen,
    getActiveTheme,
    getActiveChunk,
    getDigitRemainingCountsInActiveChunk,
    getCompletedDigitsInActiveChunk,
    getStats,
    persist: persistActiveMode,
  };
  return api;
}
