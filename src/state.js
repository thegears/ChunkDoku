import {
  BOSS_CLUES_TO_REMOVE,
  BOSS_EVERY,
  BOX_SIZE,
  CHUNK_SIZE,
  DEFAULT_MAX_HP,
  NEIGHBOR_DIRS,
  STEP,
  ZONE_TIERS,
} from "./constants.js";
import { createEmptyGrid, generateChunkPuzzle } from "./generator.js";
import { findSmartHint } from "./hints.js";
import { META_UPGRADE_BY_ID, getMetaBonuses, getUpgradeCost } from "./meta.js";
import { generateDailyPuzzle, getDailyRegion, getTodayKey, getYesterdayKey } from "./modes.js";
import { getRegionAtChunk } from "./regions.js";
import { MAX_RELIC_SLOTS, RELIC_BY_ID } from "./relics.js";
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
  if (r < 0.5) return "standard";
  if (r < 0.82) return "risky";
  return "elite";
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
    freeHintsRemaining: 1, // 1 free hint per run
    hintsUsed: 0,
    activeHint: null, // Smart guided hint currently displayed
    relics: [], // equipped relic IDs (max 3)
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

  function getChunksContainingCell(gx, gy) {
    const result = [];
    for (const chunk of state.chunks.values()) {
      const x0 = chunk.cx * STEP;
      const y0 = chunk.cy * STEP;
      if (gx >= x0 && gx < x0 + CHUNK_SIZE && gy >= y0 && gy < y0 + CHUNK_SIZE) {
        result.push(chunk);
      }
    }
    return result;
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

  function addRelic(id) {
    if (!RELIC_BY_ID[id]) return { ok: false, reason: "invalid" };
    if (state.relics.includes(id)) {
      return { ok: false, reason: "duplicate" };
    }

    let replaced = null;
    if (state.relics.length >= MAX_RELIC_SLOTS) {
      replaced = state.relics.shift();
    }
    state.relics.push(id);

    if (id === "shield") state.shieldReady = true;

    saveGameState(state);
    return { ok: true, id, replaced, stacked: false };
  }

  function getHintCost() {
    if (state.freeHintsRemaining > 0) return 0;
    let chunksCleared = 0;
    for (const c of state.chunks.values()) if (c.solved) chunksCleared++;
    const raw = Math.round((25 + state.hintsUsed * 15) * (1 + chunksCleared * 0.12));
    return hasRelic("sage_lens") ? Math.round(raw * 0.7) : raw;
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

    const usedFree = state.freeHintsRemaining > 0;
    const cost = getHintCost();
    if (!usedFree && state.energy < cost) {
      return { ok: false, reason: "funds", cost };
    }

    if (usedFree) state.freeHintsRemaining -= 1;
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
    const x0 = chunk.cx * STEP;
    const y0 = chunk.cy * STEP;
    const candidates = [];

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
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

    const count = Math.min(2, candidates.length);
    for (let i = 0; i < count; i++) {
      candidates[i].value = candidates[i].solution;
      candidates[i].fixed = true;
      candidates[i].notes.clear();
    }
    return count;
  }

  function isChunkCorrect(chunk) {
    const x0 = chunk.cx * STEP;
    const y0 = chunk.cy * STEP;
    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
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
      const x0 = chunk.cx * STEP;
      const y0 = chunk.cy * STEP;
      const col = gx - x0;
      const row = gy - y0;
      const br = Math.floor(row / BOX_SIZE) * BOX_SIZE;
      const bc = Math.floor(col / BOX_SIZE) * BOX_SIZE;

      for (let i = 0; i < CHUNK_SIZE; i++) {
        if (i !== col && getCell(x0 + i, gy)?.value === val) return true;
        if (i !== row && getCell(gx, y0 + i)?.value === val) return true;
      }
      for (let r = br; r < br + BOX_SIZE; r++) {
        for (let c = bc; c < bc + BOX_SIZE; c++) {
          const ogx = x0 + c;
          const ogy = y0 + r;
          if ((ogx !== gx || ogy !== gy) && getCell(ogx, ogy)?.value === val) return true;
        }
      }
    }
    return false;
  }

  function addChunk(cx, cy) {
    const cKey = chunkKey(cx, cy);
    if (state.chunks.has(cKey)) return { ok: false, reason: "exists" };

    const x0 = cx * STEP;
    const y0 = cy * STEP;
    const prefilled = createEmptyGrid();

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
        const existing = getCell(x0 + c, y0 + r);
        if (existing) {
          prefilled[r][c] = existing.value || existing.solution;
        }
      }
    }

    const nextIndex = state.chunks.size + 1;
    const isBoss = nextIndex % BOSS_EVERY === 0;
    const tier = isBoss ? "elite" : getSlotTier(cx, cy, nextIndex);
    const tierCfg = ZONE_TIERS[tier] || ZONE_TIERS.standard;
    const metaBonuses = getMetaBonuses(state.flags.metaUpgrades);
    const baseRemovals = isBoss ? BOSS_CLUES_TO_REMOVE : tierCfg.cluesToRemove;
    const cluesToRemove = Math.max(24, baseRemovals - metaBonuses.bonusClues);

    const generated = generateChunkPuzzle(prefilled, cluesToRemove);
    if (!generated) return { ok: false, reason: "conflict" };

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
        const gx = x0 + c;
        const gy = y0 + r;
        const k = cellKey(gx, gy);
        const existing = state.cells.get(k);

        if (existing) {
          // Shared 3x3 corner cells stay single-source-of-truth and locked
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

    const chunk = {
      cx,
      cy,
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
    state.lastActiveChunk = { cx, cy };

    // Refresh Shield relic on every newly opened chunk and trigger Radar auto-reveal
    // Shield can come from either the Shield relic or the permanent First Shield meta upgrade
    if (hasRelic("shield") || getMetaBonuses(state.flags.metaUpgrades).startsWithShield) {
      state.shieldReady = true;
    }
    const radarRevealed = nextIndex > 1 ? applyRadarToChunk(chunk) : 0;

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

    persistActiveMode();
    return { ok: true, chunk, radarRevealed, region, discoveredRegion };
  }

  function isCornerBridgeSolved(chunk, dx, dy) {
    const x0 = chunk.cx * STEP + (dx > 0 ? STEP : 0);
    const y0 = chunk.cy * STEP + (dy > 0 ? STEP : 0);
    for (let r = 0; r < BOX_SIZE; r++) {
      for (let c = 0; c < BOX_SIZE; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (!cell || cell.value === 0 || cell.value !== cell.solution) {
          return false;
        }
      }
    }
    return true;
  }

  function getNeighborPreviewSlots() {
    if (state.mode === "daily") return [];
    const slots = new Map();
    for (const chunk of state.chunks.values()) {
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        const ncx = chunk.cx + dx;
        const ncy = chunk.cy + dy;
        const nKey = chunkKey(ncx, ncy);
        if (state.chunks.has(nKey)) continue;

        const cornerSolved = isCornerBridgeSolved(chunk, dx, dy);
        // Frontier Selection: while canExpand is true, EVERY empty neighbor of ANY solved chunk is clickable
        const unlocked =
          (state.canExpand && chunk.solved) || state.devPreviewGhosts;
        const tempLocked = !state.canExpand && chunk.solved && !state.devPreviewGhosts;
        const tier = getSlotTier(ncx, ncy, state.chunks.size + 1);
        const prev = slots.get(nKey);
        if (!prev) {
          slots.set(nKey, {
            cx: ncx,
            cy: ncy,
            key: nKey,
            unlocked,
            cornerSolved,
            tempLocked,
            tier,
          });
        } else if (unlocked && !prev.unlocked) {
          prev.unlocked = true;
          prev.tempLocked = false;
          prev.cornerSolved = prev.cornerSolved || cornerSolved;
        }
      }
    }
    return Array.from(slots.values());
  }

  function getUnlockedSlots() {
    return getNeighborPreviewSlots().filter((slot) => slot.unlocked);
  }

  function setValue(gx, gy, num) {
    if (state.gameOver) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }
    const cell = getCell(gx, gy);
    if (!cell || cell.fixed) {
      return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }

    if (state.noteMode && num >= 1 && num <= 9) {
      if (cell.value !== 0) {
        return { changed: false, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
      }
      const prevNotes = Array.from(cell.notes);
      if (cell.notes.has(num)) cell.notes.delete(num);
      else cell.notes.add(num);
      state.undoStack.push({ key: cellKey(gx, gy), prevValue: cell.value, prevNotes });
      saveGameState(state);
      return { changed: true, wrongEntry: false, newlySolved: [], reward: 0, triggerGameOver: false, milestoneSolved: false };
    }

    const nextValue = num === 0 ? 0 : num;
    if (cell.value === nextValue && cell.notes.size === 0) {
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
    let triggerGameOver = false;
    let milestoneSolved = false;
    let reward = 0;

    // Update roguelike run metrics (HP, shield, energy, combo)
    if (nextValue !== 0 && nextValue !== prevVal) {
      if (nextValue === cell.solution) {
        correctEntry = true;
        state.combo += 1;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
        state.energy += 5 + Math.min(state.combo, 10);
        if (hasRelic("combo_master") && state.combo % 5 === 0) {
          comboBonus = 1;
          state.energy += 1;
        }
      } else {
        wrongEntry = true;
        state.combo = 0;
        state.lastErrorFlash = { gx, gy, at: performance.now() };
        if (state.mode !== "free") {
          if (
            (hasRelic("shield") || getMetaBonuses(state.flags.metaUpgrades).startsWithShield) &&
            state.shieldReady
          ) {
            state.shieldReady = false;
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
        const x0 = chunk.cx * STEP;
        const y0 = chunk.cy * STEP;
        const row = gy - y0;
        const col = gx - x0;
        let rowOk = true;
        let colOk = true;
        for (let i = 0; i < CHUNK_SIZE; i++) {
          const rc = getCell(x0 + i, gy);
          if (!rc || rc.value !== rc.solution) rowOk = false;
          const cc = getCell(gx, y0 + i);
          if (!cc || cc.value !== cc.solution) colOk = false;
        }
        if (rowOk) completedRows.push({ chunk, row });
        if (colOk) completedCols.push({ chunk, col });

        const br = Math.floor(row / BOX_SIZE);
        const bc = Math.floor(col / BOX_SIZE);
        let boxOk = true;
        for (let r = 0; r < BOX_SIZE && boxOk; r++) {
          for (let c = 0; c < BOX_SIZE; c++) {
            const cellInBox = getCell(x0 + bc * BOX_SIZE + c, y0 + br * BOX_SIZE + r);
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
    let metaEarned = 0;
    const metaBonuses = getMetaBonuses(state.flags.metaUpgrades);
    const tierRank = { standard: 1, risky: 2, elite: 3, boss: 4 };
    const metaByTier = { standard: 15, risky: 30, elite: 45, boss: 60 };
    for (const chunk of getChunksContainingCell(gx, gy)) {
      if (!chunk.solved && isChunkCorrect(chunk)) {
        chunk.solved = true;
        chunk.solvedAt = performance.now();
        newlySolved.push(chunk);
        const tierCfg = ZONE_TIERS[chunk.tier] || ZONE_TIERS.standard;
        const src = chunk.isBoss ? "boss" : chunk.tier || "standard";
        if (tierRank[src] > tierRank[rewardSourceTier]) rewardSourceTier = src;
        const rawBonus = chunk.isBoss ? Math.max(150, tierCfg.reward) : tierCfg.reward;
        const relicRewardMult = hasRelic("sage_lens") ? 1.25 : 1;
        const bonus = Math.round(rawBonus * metaBonuses.rewardMult * relicRewardMult);
        state.energy += bonus;
        reward += bonus;
        metaEarned += metaByTier[src] || 15;
        if (chunk.isBoss || tierCfg.relicChance >= 1 || Math.random() < tierCfg.relicChance) {
          offerRelic = true;
        }
        if (chunk.isBoss) {
          milestoneSolved = true;
        }
        state.canExpand = true;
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

    persistActiveMode();
    return {
      changed: true,
      correctEntry,
      wrongEntry,
      shieldBlocked,
      comboBonus,
      completedRows,
      completedCols,
      completedBoxes,
      newlySolved,
      offerRelic,
      rewardSourceTier,
      reward,
      metaEarned,
      dailySolvedReward,
      dailyStreak,
      milestoneSolved,
      triggerGameOver,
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
    saveGameState(state);
    return true;
  }

  function applySavedData(saved) {
    state.chunks.clear();
    state.cells.clear();
    for (const c of saved.chunks) {
      state.chunks.set(chunkKey(c.cx, c.cy), {
        cx: c.cx,
        cy: c.cy,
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
    state.shieldReady = Boolean(saved.shieldReady);
    state.gameOver = Boolean(saved.gameOver);
    state.lastActiveChunk = { cx: 0, cy: 0 };
    state.undoStack = [];
    state.lastErrorFlash = null;
  }

  function startDailyMode() {
    persistActiveMode();
    const today = getTodayKey();
    const daily = generateDailyPuzzle(today);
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
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.relics = [];
    state.shieldReady = false;
    state.gameOver = false;
    state.lastErrorFlash = null;

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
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
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.relics = [];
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
    state.freeHintsRemaining = 1;
    state.hintsUsed = 0;
    state.relics = [];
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
      for (const c of saved.chunks) {
        state.chunks.set(chunkKey(c.cx, c.cy), {
          cx: c.cx,
          cy: c.cy,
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
      state.shieldReady = Boolean(saved.shieldReady);
      state.gameOver = Boolean(saved.gameOver);
    } else {
      addChunk(0, 0);
    }
  }

  function getActiveChunk() {
    if (state.lastActiveChunk) {
      const last = state.chunks.get(chunkKey(state.lastActiveChunk.cx, state.lastActiveChunk.cy));
      if (last && !last.solved) return last;
    }
    if (state.selected) {
      const owners = getChunksContainingCell(state.selected.gx, state.selected.gy);
      const unsolved = owners.find((c) => !c.solved);
      if (unsolved) return unsolved;
    }
    let fallback = null;
    for (const chunk of state.chunks.values()) {
      if (!chunk.solved) return chunk;
      fallback = chunk;
    }
    return fallback || { cx: 0, cy: 0 };
  }

  function getCompletedDigitsInActiveChunk() {
    const active = getActiveChunk();
    const x0 = active.cx * STEP;
    const y0 = active.cy * STEP;
    const counts = new Uint8Array(10);
    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
        const cell = getCell(x0 + c, y0 + r);
        if (cell && cell.value >= 1 && cell.value <= 9 && cell.value === cell.solution) {
          counts[cell.value]++;
        }
      }
    }
    const done = new Set();
    for (let d = 1; d <= 9; d++) {
      if (counts[d] >= CHUNK_SIZE) done.add(d);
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
      if (chunk.solved) solvedChunks++;
    }
    return {
      chunkCount: state.chunks.size,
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
    addRelic,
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
    getCompletedDigitsInActiveChunk,
    getStats,
    persist: persistActiveMode,
  };
  return api;
}
