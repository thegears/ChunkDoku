import { playSfx, triggerHaptic } from "./audio.js";
import { createCamera } from "./camera.js";
import { NEIGHBOR_DIRS, THEMES, ZONE_TIERS } from "./constants.js";
import { mountDevSection } from "./devTools.js";
import { applyDomTranslations, t } from "./i18n.js";
import { attachInput } from "./input.js";
import { createModalController } from "./modals.js";
import { initPwa } from "./pwa.js";
import { getRarityInfo, getRelicById } from "./relics.js";
import { REGIONS } from "./regions.js";
import { createRenderer } from "./renderer.js";
import { createGameState } from "./state.js";

const canvas = document.getElementById("board");
const statBadge = document.getElementById("stat-badge");
const statMode = document.getElementById("stat-mode");
const statHp = document.getElementById("stat-hp");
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
const hintCardTitle = document.getElementById("hint-card-title");
const hintCardBody = document.getElementById("hint-card-body");
const btnHintApply = document.getElementById("btn-hint-apply");
const btnHintClose = document.getElementById("btn-hint-close");
const numButtons = document.querySelectorAll(".num-btn");

const game = createGameState();
const camera = createCamera();
const renderer = createRenderer(canvas, camera, game);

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
    if (keepAnimating) requestRender();
  });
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
  statEnergy.textContent = `◆ ${game.state.energy}`;
  statCombo.textContent = `⚡ ×${game.state.combo}`;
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
    const isFree = game.state.freeHintsRemaining > 0;
    const canAfford = isFree || game.state.energy >= cost;
    btnHint.textContent = isFree
      ? t(l, "hint.free", { n: game.state.freeHintsRemaining })
      : t(l, "hint.paid", { cost });
    btnHint.classList.toggle("is-unaffordable", !canAfford);
    btnHint.setAttribute("aria-disabled", String(!canAfford));
  }

  // Auto-dim completed 9/9 digits on keypad when setting is enabled
  const completed =
    game.state.settings.autoDimDigits !== false
      ? game.getCompletedDigitsInActiveChunk()
      : new Set();
  for (const btn of numButtons) {
    const num = Number(btn.dataset.num);
    btn.classList.toggle("is-completed", completed.has(num));
  }

  const fallbackIcons = ["✦", "◈", "⬡"];
  relicSlots.forEach((slotEl, idx) => {
    const relicId = game.state.relics[idx];
    const relic = relicId ? getRelicById(relicId) : null;
    const rarity = relic ? getRarityInfo(relic.rarity) : null;
    const iconEl = slotEl.querySelector(".relic-icon");
    slotEl.classList.remove("rarity-common", "rarity-rare", "rarity-epic", "rarity-legendary");
    slotEl.classList.toggle("is-equipped", Boolean(relic));
    if (rarity) slotEl.classList.add(`rarity-${rarity.id}`);
    slotEl.classList.toggle(
      "is-spent",
      Boolean(relic && relic.id === "shield" && !game.state.shieldReady)
    );
    if (iconEl) iconEl.textContent = relic ? relic.icon : fallbackIcons[idx];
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
      showToast(
        t(l, res?.replaced ? "toast.relicReplaced" : "toast.relicAdded", {
          icon: relic.icon,
          name: t(l, `relic.${relic.id}.name`),
          rarity: t(l, `rarity.${rarity.id}`),
        })
      );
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
    camera.centerOnChunk(active.cx, active.cy, true);
    refresh();
  },
  onStartDaily: () => {
    const status = game.getDailyStatus();
    if (status.completedToday) {
      showToast(t(lang(), "toast.dailyAlready"));
      modals.openHome();
      return;
    }
    game.startDailyMode();
    camera.centerOnChunk(0, 0, true);
    showToast(`${status.region.icon} ${status.region.name}`);
    refresh();
  },
  onStartFree: () => {
    game.startFreeExploreMode();
    const active = game.getActiveChunk();
    camera.centerOnChunk(active.cx, active.cy, true);
    showToast(t(lang(), "toast.freeOpened"));
    refresh();
  },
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
    onOpenRelicChoice: () => modals.openRelicChoice(),
  },
});

function handleNumberInput(num) {
  if (modals.isBlocked()) return;
  const sel = game.state.selected;
  if (!sel) return;
  const result = game.setValue(sel.gx, sel.gy, num);
  if (!result.changed) return;

  if (result.correctEntry) {
    playSfx("correct", game.state.settings);
    triggerHaptic(result.comboBonus > 0 ? "combo" : "tap", game.state.settings);
    renderer.triggerCellPop(sel.gx, sel.gy, "#38bdf8");
    for (const item of result.completedRows) renderer.triggerRowSweep(item.chunk, item.row);
    for (const item of result.completedCols) renderer.triggerColSweep(item.chunk, item.col);
    for (const item of result.completedBoxes) {
      renderer.triggerBoxSweep(item.chunk, item.boxRow, item.boxCol);
    }
  } else if (!result.wrongEntry) {
    playSfx("tap", game.state.settings);
    triggerHaptic("tap", game.state.settings);
  }

  if (result.shieldBlocked) {
    playSfx("shield", game.state.settings);
    triggerHaptic("combo", game.state.settings);
    renderer.triggerBurstAtCell(sel.gx, sel.gy, "#38bdf8", 12);
    showToast(t(lang(), "toast.shieldBlocked"));
  } else if (result.wrongEntry && !result.triggerGameOver && game.state.mode !== "free") {
    playSfx("wrong", game.state.settings);
    triggerHaptic("wrong", game.state.settings);
    showToast(t(lang(), "toast.wrong", { hp: game.state.hp, maxHp: game.state.maxHp }));
  } else if (result.wrongEntry && game.state.mode === "free") {
    playSfx("wrong", game.state.settings);
    triggerHaptic("wrong", game.state.settings);
  } else if (result.comboBonus > 0 && result.newlySolved.length === 0) {
    showToast(t(lang(), "toast.comboBonus", { n: result.comboBonus }));
  } else if (result.newlySolved.length > 0) {
    playSfx("chunk", game.state.settings);
    triggerHaptic("chunk", game.state.settings);
    for (const chunk of result.newlySolved) {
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

  if (result.triggerGameOver) {
    modals.openGameOver();
  } else if (result.offerRelic) {
    modals.openRelicChoice(result.rewardSourceTier);
  }
}

function handleExpandSlot(slot) {
  if (modals.isBlocked()) return;
  const result = game.addChunk(slot.cx, slot.cy);
  if (result.ok) {
    const tierCfg = ZONE_TIERS[result.chunk.tier] || ZONE_TIERS.standard;
    renderer.triggerFogClear(slot.cx, slot.cy);
    renderer.triggerBurstAtChunk(
      slot.cx,
      slot.cy,
      result.discoveredRegion ? result.discoveredRegion.accentColor : result.chunk.isBoss ? "#fbbf24" : tierCfg.border,
      16
    );
    camera.animateToChunk(slot.cx, slot.cy, { fit: false, onUpdate: requestRender });
    const radarMsg = result.radarRevealed > 0 ? ` · 📡 +${result.radarRevealed} kare` : "";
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
          : t(lang(), "toast.regionOpened", { tier: tierCfg.label, badge: tierCfg.badge })) + radarMsg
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
    modals.openRelicChoice(mr.rewardSourceTier);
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
    onUpdate: requestRender,
  });
}

function handleNewGame() {
  game.resetNewGame();
  modals.closePause();
  camera.centerOnChunk(0, 0, true);
  showToast(t(lang(), "toast.newRun"));
  refresh();
}

// Initial language, theme, sizing & framing
applyDomTranslations(game.state.settings.language);
applyTheme(game.getActiveTheme());
renderer.resize();
camera.centerOnChunk(0, 0, true);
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
  onExpandSlot: handleExpandSlot,
  onLockedSlotTap: (slot) =>
    showToast(t(lang(), slot?.tempLocked ? "toast.lockedExpand" : "toast.lockedDir")),
  onUndo: handleUndo,
  onToggleNotes: handleToggleNotes,
  onCenter: handleCenter,
  onEscape: () => modals.handleEscape(),
});

// HUD button bindings
btnCenter.addEventListener("click", handleCenter);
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
