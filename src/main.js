import { playSfx, syncAmbientAudio, triggerHaptic } from "./audio.js";
import { createCamera } from "./camera.js";
import { CHUNK_MODIFIERS, NEIGHBOR_DIRS, THEMES, ZONE_TIERS } from "./constants.js";
import { mountDevSection } from "./devTools.js";
import { triggerDigitBurst } from "./fx.js";
import { applyDomTranslations, t } from "./i18n.js";
import { attachInput } from "./input.js";
import { createMinimap } from "./minimap.js";
import { createModalController } from "./modals.js";
import { initPwa } from "./pwa.js";
import { getRarityInfo, getRelicById } from "./relics.js";
import { REGIONS } from "./regions.js";
import { createRenderer } from "./renderer.js";
import { createGameState } from "./state.js";

const canvas = document.getElementById("board");
const statBadge = document.getElementById("stat-badge");
const brandProgressEl = document.getElementById("brand-progress");
const statMode = document.getElementById("stat-mode");
const statModifier = document.getElementById("stat-modifier");
const statHp = document.getElementById("stat-hp");
const btnMinimap = document.getElementById("btn-minimap");
const minimapPanel = document.getElementById("minimap-panel");
const minimapCanvas = document.getElementById("minimap-canvas");
const statEnergy = document.getElementById("stat-energy");
const statCombo = document.getElementById("stat-combo");
const statRegions = document.getElementById("stat-regions");
const statTimer = document.getElementById("stat-timer");
const relicSlots = document.querySelectorAll(".relic-slot");
const toastEl = document.getElementById("toast");
const discoveryBanner = document.getElementById("discovery-banner");
const discoveryIcon = document.getElementById("discovery-icon");
const discoveryName = document.getElementById("discovery-name");
const discoveryRarity = document.getElementById("discovery-rarity");
const discoveryReward = document.getElementById("discovery-reward");
const discoveryRadar = document.getElementById("discovery-radar");
const btnCenter = document.getElementById("btn-center");
const btnUndo = document.getElementById("btn-undo");
const btnPause = document.getElementById("btn-pause");
const btnNew = document.getElementById("btn-new");
const btnNotes = document.getElementById("btn-notes");
const btnHint = document.getElementById("btn-hint");
const btnErase = document.getElementById("btn-erase");
const hintCard = document.getElementById("hint-card");
const digitBurstLayer = document.getElementById("digit-burst-layer");
const hintCardTitle = document.getElementById("hint-card-title");
const hintCardBody = document.getElementById("hint-card-body");
const btnHintApply = document.getElementById("btn-hint-apply");
const btnHintClose = document.getElementById("btn-hint-close");
const numButtons = document.querySelectorAll(".num-btn");

const game = createGameState();
const camera = createCamera();
const renderer = createRenderer(canvas, camera, game);
const minimap = createMinimap(minimapCanvas, camera, game, {
  onNavigate: (wx, wy) => camera.animateToWorld(wx, wy, { onUpdate: requestRender }),
});

function toggleMinimap() {
  const next = !minimap.isVisible();
  minimap.setVisible(next);
  if (minimapPanel) minimapPanel.hidden = !next;
  if (btnMinimap) btnMinimap.setAttribute("aria-pressed", String(next));
}

function updateAmbient() {
  syncAmbientAudio(game.state.settings, game.getActiveRegionInfo());
}

let prevHudHp = game.state.hp;
let prevHudEnergy = game.state.energy;
let prevHudCombo = game.state.combo;

function triggerPillBump(el, cls = "is-bump") {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function toastUnlockedAchievements(list) {
  if (!Array.isArray(list) || list.length === 0) return;
  const l = lang();
  playSfx("achievement", game.state.settings);
  for (const ach of list) {
    showToast(t(l, "toast.achievementUnlocked", { name: t(l, `ach.${ach.id}.name`), m: ach.rewardMeta }));
  }
}

let rafId = 0;
let toastTimer = 0;
let discoveryTimer = 0;
let inputController = null;

function applyTheme(themeName) {
  const safeTheme = THEMES[themeName] ? themeName : "slate";
  document.documentElement.setAttribute("data-theme", safeTheme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", THEMES[safeTheme].bg);
  requestRender();
}

function requestRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    const keepAnimating = renderer.render();
    if (minimap.isVisible()) minimap.draw();
    if (keepAnimating) requestRender();
  });
}

function isReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function playDigitComplete(digit) {
  if (!(digit >= 1 && digit <= 10)) return;
  const reduce = isReducedMotion() || game.state.settings.bgEffects === false;
  triggerDigitBurst(digitBurstLayer, digit, { reduceMotion: reduce });
  playSfx("digit", game.state.settings);
  triggerHaptic("combo", game.state.settings);
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
  }, 2400);
}

function showDiscoveryBanner(region, radarRevealed = 0) {
  if (!discoveryBanner || !region) return;
  const l = lang();
  const rarity = getRarityInfo(region.rarity || "common");
  discoveryBanner.style.setProperty("--disc-color", region.accentColor || rarity.color);
  if (discoveryIcon) discoveryIcon.textContent = region.icon || "◈";
  if (discoveryName) discoveryName.textContent = region.name || "";
  if (discoveryRarity) discoveryRarity.textContent = t(l, `rarity.${rarity.id}`);
  if (discoveryReward) discoveryReward.textContent = t(l, "discovery.reward", { m: region.rewardMeta || 0 });
  if (discoveryRadar) {
    discoveryRadar.hidden = radarRevealed <= 0;
    if (radarRevealed > 0) discoveryRadar.textContent = `📡 +${radarRevealed}`;
  }
  discoveryBanner.hidden = false;
  requestAnimationFrame(() => {
    discoveryBanner.classList.add("is-visible");
  });
  clearTimeout(discoveryTimer);
  discoveryTimer = setTimeout(() => {
    discoveryBanner.classList.remove("is-visible");
    setTimeout(() => {
      if (!discoveryBanner.classList.contains("is-visible")) {
        discoveryBanner.hidden = true;
      }
    }, 300);
  }, 3200);
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function lang() {
  return game.state.settings.language === "en" ? "en" : "tr";
}

function updateHud() {
  const l = lang();
  const { chunkCount, solvedChunks } = game.getStats();
  const mode = game.state.mode;
  statBadge.textContent = t(l, "hud.regions", { solved: solvedChunks, total: chunkCount });
  if (statMode) {
    statMode.hidden = mode === "normal";
    if (mode === "daily") statMode.textContent = t(l, "mode.daily");
    else if (mode === "free") statMode.textContent = t(l, "mode.free");
  }
  statHp.hidden = mode === "free";
  statHp.textContent = `♥ ${game.state.hp}/${game.state.maxHp}`;
  if (statModifier) {
    const activeMod = game.getActiveChunk()?.modifier;
    const modCfg = activeMod ? CHUNK_MODIFIERS[activeMod] : null;
    statModifier.hidden = !modCfg;
    if (modCfg) statModifier.textContent = `${modCfg.icon} ${t(l, `mod.${modCfg.id}`)}`;
  }
  statEnergy.textContent = `◆ ${game.state.energy}`;
  statCombo.textContent = `⚡ ×${game.state.combo}`;
  if (game.state.hp < prevHudHp) triggerPillBump(statHp, "is-hurt");
  if (game.state.energy !== prevHudEnergy) triggerPillBump(statEnergy, "is-bump");
  if (game.state.combo > prevHudCombo) triggerPillBump(statCombo, "is-bump");
  prevHudHp = game.state.hp;
  prevHudEnergy = game.state.energy;
  prevHudCombo = game.state.combo;
  if (statRegions) {
    statRegions.textContent = `◈ ${(game.state.flags.discoveredRegions || []).length}/${REGIONS.length}`;
  }
  if (statTimer) {
    statTimer.hidden = game.state.settings.showTimer === false;
    statTimer.textContent = formatTime(game.state.elapsedSeconds);
  }
  btnNotes.classList.toggle("is-active", game.state.noteMode);
  btnNotes.setAttribute("aria-pressed", String(game.state.noteMode));

  if (btnHint) {
    const l = lang();
    const cost = game.getHintCost();
    const totalFree = (game.state.tempFreeHints || 0) + (game.state.freeHintsRemaining || 0);
    const isFree = totalFree > 0;
    const canAfford = isFree || game.state.energy >= cost;
    btnHint.textContent = isFree
      ? t(l, "hint.free", { n: totalFree })
      : t(l, "hint.paid", { cost });
    btnHint.classList.toggle("is-unaffordable", !canAfford);
    btnHint.setAttribute("aria-disabled", String(!canAfford));
  }

  // Dynamic keypad size (1..N) + remaining count badges for active chunk (2x2 / 4x4 / 6x6 / 8x8)
  const activeChunk = game.getActiveChunk();
  const activeSize = activeChunk?.size || 8;
  const keypadEl = document.querySelector(".keypad");
  if (keypadEl) {
    keypadEl.style.setProperty("--pad-cols", String(activeSize));
  }
  const remainingCounts = game.getDigitRemainingCountsInActiveChunk();
  const autoDim = game.state.settings.autoDimDigits !== false;
  const selCellVal = game.state.selected
    ? game.getCell(game.state.selected.gx, game.state.selected.gy)?.value || 0
    : 0;
  if (brandProgressEl && activeChunk) {
    const x0 = activeChunk.x0 ?? 0;
    const y0 = activeChunk.y0 ?? 0;
    let filledOk = 0;
    for (let r = 0; r < activeSize; r++) {
      for (let c = 0; c < activeSize; c++) {
        const cell = game.getCell(x0 + c, y0 + r);
        if (cell && cell.value !== 0 && cell.value === cell.solution) filledOk++;
      }
    }
    const pct = activeSize > 0 ? Math.round((filledOk / (activeSize * activeSize)) * 100) : 0;
    brandProgressEl.style.width = `${pct}%`;
    brandProgressEl.classList.toggle("is-done", pct >= 100);
  }
  for (const btn of numButtons) {
    const num = Number(btn.dataset.num);
    const outOfRange = num > activeSize;
    btn.hidden = outOfRange;
    if (outOfRange) continue;
    const rem = remainingCounts[num] ?? 0;
    const badge = btn.querySelector(".num-badge");
    if (badge) {
      badge.textContent = String(rem);
      badge.classList.toggle("is-zero", rem === 0);
    }
    btn.classList.toggle("is-completed", autoDim && rem === 0);
    btn.classList.toggle("is-matching", selCellVal === num);
  }

  const fallbackIcons = ["✦", "◈", "⬡"];
  relicSlots.forEach((slotEl, idx) => {
    const relicId = game.state.relics[idx];
    const relic = relicId ? getRelicById(relicId) : null;
    const rarity = relic ? getRarityInfo(relic.rarity) : null;
    const lvl = relic ? game.getRelicLevel(relic.id) : 0;
    const iconEl = slotEl.querySelector(".relic-icon");
    const lvlBadge = slotEl.querySelector(".relic-lvl-badge");
    slotEl.classList.remove("rarity-common", "rarity-rare", "rarity-epic", "rarity-legendary");
    slotEl.classList.toggle("is-equipped", Boolean(relic));
    if (rarity) slotEl.classList.add(`rarity-${rarity.id}`);
    slotEl.classList.toggle(
      "is-spent",
      Boolean(relic && relic.id === "shield" && !game.state.shieldReady)
    );
    if (iconEl) iconEl.textContent = relic ? relic.icon : fallbackIcons[idx];
    if (lvlBadge) {
      if (relic && relic.id === "shield" && game.state.shieldCharges >= 2) {
        lvlBadge.hidden = false;
        lvlBadge.textContent = `×${game.state.shieldCharges}`;
      } else if (relic && lvl >= 2) {
        lvlBadge.hidden = false;
        lvlBadge.textContent = `L${lvl}`;
      } else {
        lvlBadge.hidden = true;
      }
    }
    slotEl.setAttribute(
      "aria-label",
      relic
        ? `${relic.name} (${rarity.label}): ${relic.desc}`
        : `Boş yadigar slotu ${idx + 1}`
    );
  });
}

function refresh() {
  updateHud();
  requestRender();
}

const modals = createModalController({
  game,
  onBlockChange: () => {
    if (modals.isBlocked()) inputController?.resetInputState();
    updateHud();
  },
  onThemeChange: applyTheme,
  onRender: requestRender,
  onResetInput: () => inputController?.resetInputState(),
  onRestartRun: () => handleNewGame(),
  onRelicPicked: (relic, res) => {
    if (relic) {
      const l = lang();
      const rarity = getRarityInfo(relic.rarity);
      const active = game.getActiveChunk();
      renderer.triggerBurstAtChunk(active.cx, active.cy, rarity.color, 16);
      if (relic.isTempBuff) {
        showToast(`${relic.icon} ${relic.name} (${l === "en" ? "1 Board" : "1 Chunk"})!`);
      } else if (res?.upgraded) {
        playSfx("achievement", game.state.settings);
        showToast(
          t(l, "toast.relicUpgraded", {
            icon: relic.icon,
            name: t(l, `relic.${relic.id}.name`),
            level: res.level,
          })
        );
      } else {
        showToast(
          t(l, res?.replaced ? "toast.relicReplaced" : "toast.relicAdded", {
            icon: relic.icon,
            name: t(l, `relic.${relic.id}.name`),
            rarity: t(l, `rarity.${rarity.id}`),
          })
        );
      }
      toastUnlockedAchievements(res?.unlockedAchievements);
    }
    refresh();
  },
  onMetaPurchased: (res) => {
    const l = lang();
    showToast(
      t(l, "toast.metaBought", {
        icon: res.upgrade.icon,
        name: t(l, `meta.${res.upgrade.id}.name`),
        level: res.level,
      })
    );
    refresh();
  },
  onRecenter: () => handleCenter(),
  onStartNormal: () => {
    game.switchToNormalMode();
    const active = game.getActiveChunk();
    camera.centerOnChunk(active.cx, active.cy, true, active);
    refresh();
  },
  onStartDaily: () => {
    const status = game.getDailyStatus();
    if (status.completedToday) {
      modals.openDailyComplete(status);
      return;
    }
    game.startDailyMode();
    camera.centerOnChunk(0, 0, true, game.getActiveChunk());
    showToast(`${status.region.icon} ${status.region.name}`);
    updateAmbient();
    refresh();
  },
  onStartFree: () => {
    game.startFreeExploreMode();
    const active = game.getActiveChunk();
    camera.centerOnChunk(active.cx, active.cy, true, active);
    showToast(t(lang(), "toast.freeOpened"));
    updateAmbient();
    refresh();
  },
  onAmbientChange: updateAmbient,
  onToast: showToast,
});

// DEV section is strictly mounted only on 10.* local network hosts
mountDevSection(modals.pauseDevSlot, {
  game,
  camera,
  callbacks: {
    onThemeChange: applyTheme,
    onRender: requestRender,
    onRefresh: refresh,
    onToast: showToast,
    onClosePauseForTest: () => modals.closePause(),
    onOpenGameOver: () => modals.openGameOver(),
    onOpenRelicChoice: (tier, size) => modals.openRelicChoice(tier, size),
    onDigitComplete: playDigitComplete,
    onChunkSolved: (chunk) => {
      playSfx("chunk", game.state.settings);
      triggerHaptic("chunk", game.state.settings);
      renderer.triggerBurstAtChunk(chunk.cx, chunk.cy, chunk.isBoss ? "#fbbf24" : "#34d399", 18);
      if (game.state.mode !== "daily") {
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          renderer.triggerFogClear(chunk.cx + dx, chunk.cy + dy);
        }
      }
    },
    onRowSweep: (chunk, row) => renderer.triggerRowSweep(chunk, row),
    onColSweep: (chunk, col) => renderer.triggerColSweep(chunk, col),
  },
});

function handleNumberInput(num) {
  if (modals.isBlocked()) return;
  const sel = game.state.selected;
  if (!sel) return;
  const energyBeforeMove = game.state.energy;
  const result = game.setValue(sel.gx, sel.gy, num);
  if (!result.changed) {
    if (result.blockedByModifier === "no_notes") showToast(t(lang(), "toast.noNotesBlocked"));
    return;
  }

  if (result.correctEntry) {
    playSfx("correct", game.state.settings, { combo: game.state.combo });
    triggerHaptic(result.comboBonus > 0 ? "combo" : "tap", game.state.settings);
    renderer.triggerCellPop(sel.gx, sel.gy, "#38bdf8");
    const gainedEnergy = Math.max(0, game.state.energy - energyBeforeMove - (result.reward || 0));
    if (result.comboBonus > 0) {
      renderer.triggerFloatTextAtCell(sel.gx, sel.gy, `🔥 +${result.comboBonus} ◆`, "#fbbf24");
    } else if (gainedEnergy > 0) {
      renderer.triggerFloatTextAtCell(sel.gx, sel.gy, `+${gainedEnergy} ◆`, "#38bdf8");
    }
    if (result.autoFilledCell) {
      renderer.triggerCellPop(result.autoFilledCell.gx, result.autoFilledCell.gy, "#fbbf24");
    }
    for (const item of result.completedRows) renderer.triggerRowSweep(item.chunk, item.row);
    for (const item of result.completedCols) renderer.triggerColSweep(item.chunk, item.col);
    for (const item of result.completedBoxes) {
      renderer.triggerBoxSweep(item.chunk, item.boxRow, item.boxCol);
    }
    if (result.completedDigits?.length > 0 && result.newlySolved.length === 0) {
      for (const d of result.completedDigits) playDigitComplete(d);
    }
  } else if (!result.wrongEntry) {
    playSfx("tap", game.state.settings);
    triggerHaptic("tap", game.state.settings);
  }

  if (result.shieldBlocked) {
    playSfx("shield", game.state.settings);
    triggerHaptic("combo", game.state.settings);
    renderer.triggerBurstAtCell(sel.gx, sel.gy, "#38bdf8", 12);
    renderer.triggerFloatTextAtCell(sel.gx, sel.gy, "🛡", "#7dd3fc");
    showToast(t(lang(), "toast.shieldBlocked"));
  } else if (result.wrongEntry && !result.triggerGameOver && game.state.mode !== "free") {
    playSfx("wrong", game.state.settings);
    triggerHaptic("wrong", game.state.settings);
    showToast(t(lang(), "toast.wrong", { hp: game.state.hp, maxHp: game.state.maxHp }));
  } else if (result.wrongEntry && game.state.mode === "free") {
    playSfx("wrong", game.state.settings);
    triggerHaptic("wrong", game.state.settings);
  } else if (result.autoFilledCell && result.newlySolved.length === 0) {
    showToast(t(lang(), "toast.autoSingle", { v: result.autoFilledCell.value }));
  } else if (result.comboBonus > 0 && result.newlySolved.length === 0) {
    showToast(t(lang(), "toast.comboBonus", { n: result.comboBonus }));
  } else if (result.newlySolved.length > 0) {
    playSfx("chunk", game.state.settings);
    triggerHaptic("chunk", game.state.settings);
    for (const chunk of result.newlySolved) {
      renderer.triggerBurstAtChunk(chunk.cx, chunk.cy, chunk.isBoss ? "#fbbf24" : "#34d399", 18);
      if (result.reward > 0) {
        renderer.triggerFloatTextAtChunk(chunk.cx, chunk.cy, `+${result.reward} ◆`, "#34d399", chunk);
      }
      if (game.state.mode !== "daily") {
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          renderer.triggerFogClear(chunk.cx + dx, chunk.cy + dy);
        }
      }
    }
    if (game.state.mode === "daily") {
      showToast(
        t(lang(), "toast.dailySolved", {
          m: result.dailySolvedReward || 0,
          s: result.dailyStreak || 1,
        })
      );
    } else {
      const solvedMilestone = result.milestoneSolved || result.newlySolved.some((c) => c.isBoss);
      showToast(
        t(lang(), solvedMilestone ? "toast.milestoneSolved" : "toast.chunkSolved", {
          r: result.reward,
          m: result.metaEarned || 0,
        })
      );
    }
  }
  refresh();
  toastUnlockedAchievements(result.unlockedAchievements);

  if (result.triggerGameOver) {
    modals.openGameOver();
  } else if (game.state.mode === "daily" && result.newlySolved.length > 0) {
    modals.openDailyComplete();
  } else if (result.offerRelic) {
    modals.openRelicChoice(result.rewardSourceTier, result.rewardSourceSize);
  }
}

function handleExpandSlot(slot) {
  if (modals.isBlocked()) return;
  const result = game.addChunk(slot.cx, slot.cy, slot);
  if (result.ok) {
    const tierCfg = ZONE_TIERS[result.chunk.tier] || ZONE_TIERS.standard;
    renderer.triggerFogClear(slot.cx, slot.cy);
    renderer.triggerBurstAtChunk(
      slot.cx,
      slot.cy,
      result.discoveredRegion ? result.discoveredRegion.accentColor : result.chunk.isBoss ? "#fbbf24" : tierCfg.border,
      16,
      result.chunk
    );
    camera.animateToChunk(slot.cx, slot.cy, { fit: true, rect: result.chunk, onUpdate: requestRender });
    const radarMsg = result.radarRevealed > 0 ? ` · 📡 +${result.radarRevealed} kare` : "";
    const hintMsg = result.hintCharged ? ` · ${t(lang(), "toast.hintCharged")}` : "";
    if (result.discoveredRegion) {
      const r = result.discoveredRegion;
      renderer.triggerShockwaveAtChunk(slot.cx, slot.cy, r.accentColor);
      renderer.triggerBurstAtChunk(slot.cx, slot.cy, r.accentColor, 20);
      playSfx("discovery", game.state.settings);
      triggerHaptic("discovery", game.state.settings);
      showDiscoveryBanner(r, result.radarRevealed);
    } else {
      playSfx("chunk", game.state.settings);
      triggerHaptic("chunk", game.state.settings);
      showToast(
        (result.chunk.isBoss
          ? t(lang(), "toast.milestoneOpened", { n: result.chunk.index })
          : t(lang(), "toast.regionOpened", { tier: tierCfg.label, badge: tierCfg.badge })) +
          radarMsg +
          hintMsg
      );
    }
    refresh();
  } else if (result.reason === "conflict") {
    showToast(t(lang(), "toast.conflict"));
  }
}

function handleUndo() {
  if (modals.isBlocked()) return;
  if (game.undo()) {
    refresh();
  }
}

function handleToggleNotes() {
  if (modals.isBlocked()) return;
  game.state.noteMode = !game.state.noteMode;
  updateHud();
}

function syncHintCard() {
  if (!hintCard) return;
  const hint = game.state.activeHint;
  if (!hint || modals.isBlocked()) {
    hintCard.hidden = true;
    return;
  }
  const l = lang();
  let titleKey = "hint.leastTitle";
  let bodyKey = "hint.leastBody";
  if (hint.type === "naked_single") {
    titleKey = "hint.nakedTitle";
    bodyKey = "hint.nakedBody";
  } else if (hint.type === "hidden_single") {
    if (hint.scope === "box") {
      titleKey = "hint.hiddenBoxTitle";
      bodyKey = "hint.hiddenBoxBody";
    } else if (hint.scope === "row") {
      titleKey = "hint.hiddenRowTitle";
      bodyKey = "hint.hiddenRowBody";
    } else {
      titleKey = "hint.hiddenColTitle";
      bodyKey = "hint.hiddenColBody";
    }
  }
  hintCardTitle.textContent = t(l, titleKey);
  hintCardBody.textContent = t(l, bodyKey, {
    v: hint.value,
    cands: (hint.candidates || []).join(", "),
  });
  hintCard.hidden = false;
}

function handleHint() {
  if (modals.isBlocked()) return;
  const l = lang();
  const res = game.requestSmartHint();
  if (!res.ok) {
    if (res.reason === "funds") {
      playSfx("wrong", game.state.settings);
      triggerHaptic("wrong", game.state.settings);
      showToast(t(l, "toast.hintNoFunds", { cost: res.cost }));
    } else if (res.reason === "none") {
      showToast(t(l, "toast.hintNone"));
    }
    return;
  }

  playSfx("shield", game.state.settings);
  triggerHaptic("tap", game.state.settings);
  syncHintCard();
  if (!res.reused) {
    showToast(res.usedFree ? t(l, "toast.hintFree") : t(l, "toast.hintPaid", { cost: res.cost }));
  }
  refresh();
}

function handleHintApply() {
  const applied = game.applyActiveHint();
  syncHintCard();
  if (!applied) return;
  const mr = applied.moveResult;
  playSfx("correct", game.state.settings);
  triggerHaptic("tap", game.state.settings);
  renderer.triggerCellPop(applied.hint.gx, applied.hint.gy, "#fbbf24");
  if (mr?.completedDigits?.length > 0 && !(mr?.newlySolved?.length > 0)) {
    for (const d of mr.completedDigits) playDigitComplete(d);
  }
  if (mr?.newlySolved?.length > 0) {
    playSfx("chunk", game.state.settings);
    triggerHaptic("chunk", game.state.settings);
    for (const chunk of mr.newlySolved) {
      renderer.triggerBurstAtChunk(chunk.cx, chunk.cy, chunk.isBoss ? "#fbbf24" : "#34d399", 18);
      if (game.state.mode !== "daily") {
        for (const [dx, dy] of NEIGHBOR_DIRS) {
          renderer.triggerFogClear(chunk.cx + dx, chunk.cy + dy);
        }
      }
    }
    if (game.state.mode === "daily") {
      showToast(
        t(lang(), "toast.dailySolved", {
          m: mr.dailySolvedReward || 0,
          s: mr.dailyStreak || 1,
        })
      );
    }
  }
  refresh();
  if (mr?.offerRelic) {
    modals.openRelicChoice(mr.rewardSourceTier, mr.rewardSourceSize);
  }
}

function handleHintClose() {
  game.dismissActiveHint();
  syncHintCard();
  requestRender();
}

function handleCenter() {
  const active = game.getActiveChunk();
  camera.animateToChunk(active.cx, active.cy, {
    fit: true,
    duration: 420,
    rect: active,
    onUpdate: requestRender,
  });
}

function handleNewGame() {
  game.resetNewGame();
  modals.closePause();
  camera.centerOnChunk(0, 0, true, game.getActiveChunk());
  showToast(t(lang(), "toast.newRun"));
  refresh();
}

// Initial language, theme, sizing & framing
applyDomTranslations(game.state.settings.language);
applyTheme(game.getActiveTheme());
renderer.resize();
camera.centerOnChunk(0, 0, true, game.getActiveChunk());
refresh();

// Initialize PWA service worker registration and install button
initPwa({
  installBtn: document.getElementById("btn-pwa-install"),
  getLang: lang,
  onToast: showToast,
});

// Lightweight 1s expedition timer (paused when any modal is open)
setInterval(() => {
  if (modals.isBlocked() || game.state.gameOver || document.hidden) return;
  game.state.elapsedSeconds = (game.state.elapsedSeconds || 0) + 1;
  if (statTimer && game.state.settings.showTimer !== false) {
    statTimer.textContent = formatTime(game.state.elapsedSeconds);
  }
}, 1000);

// Input bindings with full touch/pointer lock protection
inputController = attachInput(canvas, camera, game, {
  isInteractionBlocked: () => modals.isBlocked(),
  onChange: refresh,
  onRequestRender: requestRender,
  onNumberInput: handleNumberInput,
  onQuickNote: (digit) => {
    if (modals.isBlocked() || !game.state.selected) return;
    const res = game.toggleQuickNote(game.state.selected.gx, game.state.selected.gy, digit);
    if (res.blockedByModifier === "no_notes") showToast(t(lang(), "toast.noNotesBlocked"));
    else if (res.changed) refresh();
  },
  onHint: handleHint,
  onToggleMinimap: toggleMinimap,
  onExpandSlot: handleExpandSlot,
  onLockedSlotTap: (slot) =>
    showToast(t(lang(), slot?.tempLocked ? "toast.lockedExpand" : "toast.lockedDir")),
  onUndo: handleUndo,
  onToggleNotes: handleToggleNotes,
  onCenter: handleCenter,
  onEscape: () => modals.handleEscape(),
});

// HUD button bindings
btnMinimap?.addEventListener("click", toggleMinimap);
btnCenter.addEventListener("click", handleCenter);
document.addEventListener("visibilitychange", updateAmbient);
btnUndo.addEventListener("click", handleUndo);
btnPause.addEventListener("click", () => modals.openPause());
btnNew.addEventListener("click", handleNewGame);
btnNotes.addEventListener("click", handleToggleNotes);
btnHint?.addEventListener("click", handleHint);
btnHintApply?.addEventListener("click", handleHintApply);
btnHintClose?.addEventListener("click", handleHintClose);
btnErase.addEventListener("click", () => handleNumberInput(0));

for (const btn of numButtons) {
  btn.addEventListener("click", () => {
    handleNumberInput(Number(btn.dataset.num));
  });
}

relicSlots.forEach((slotEl, idx) => {
  slotEl.addEventListener("click", () => {
    const relicId = game.state.relics[idx];
    const relic = relicId ? getRelicById(relicId) : null;
    if (relic) {
      const l = lang();
      const shieldInfo =
        relic.id === "shield"
          ? ` [${t(l, game.state.shieldReady ? "relic.stateReady" : "relic.stateSpent")}]`
          : "";
      showToast(`${relic.icon} ${t(l, `relic.${relic.id}.name`)}${shieldInfo}: ${t(l, `relic.${relic.id}.desc`)}`);
    } else {
      showToast(t(lang(), "toast.relicEmpty"));
    }
  });
});

window.addEventListener("resize", () => {
  renderer.resize();
  requestRender();
});

// First visit: interactive How-To-Play -> Main Menu; returning: Main Menu over misty atlas
if (!game.state.flags.tutorialSeen) {
  modals.openTutorialFirstVisit();
} else if (game.state.gameOver) {
  modals.openGameOver();
} else {
  modals.openHome();
}
