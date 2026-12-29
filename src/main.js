import { playSfx, triggerHaptic } from "./audio.js";
import { createCamera } from "./camera.js";
import { NEIGHBOR_DIRS, THEMES, ZONE_TIERS } from "./constants.js";
import { mountDevSection } from "./devTools.js";
import { applyDomTranslations } from "./i18n.js";
import { attachInput } from "./input.js";
import { createModalController } from "./modals.js";
import { getRarityInfo, getRelicById } from "./relics.js";
import { REGIONS } from "./regions.js";
import { createRenderer } from "./renderer.js";
import { createGameState } from "./state.js";

const canvas = document.getElementById("board");
const statBadge = document.getElementById("stat-badge");
const statHp = document.getElementById("stat-hp");
const statEnergy = document.getElementById("stat-energy");
const statCombo = document.getElementById("stat-combo");
const statRegions = document.getElementById("stat-regions");
const statTimer = document.getElementById("stat-timer");
const relicSlots = document.querySelectorAll(".relic-slot");
const toastEl = document.getElementById("toast");
const btnCenter = document.getElementById("btn-center");
const btnUndo = document.getElementById("btn-undo");
const btnPause = document.getElementById("btn-pause");
const btnNew = document.getElementById("btn-new");
const btnNotes = document.getElementById("btn-notes");
const btnErase = document.getElementById("btn-erase");
const numButtons = document.querySelectorAll(".num-btn");

const game = createGameState();
const camera = createCamera();
const renderer = createRenderer(canvas, camera, game);

let rafId = 0;
let toastTimer = 0;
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

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function updateHud() {
  const { chunkCount, solvedChunks } = game.getStats();
  statBadge.textContent = `${solvedChunks}/${chunkCount} bölge`;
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
      const rarity = getRarityInfo(relic.rarity);
      const active = game.getActiveChunk();
      renderer.triggerBurstAtChunk(active.cx, active.cy, rarity.color, 16);
      showToast(
        res?.replaced
          ? `${relic.icon} ${relic.name} (${rarity.label}) eklendi (eski yadigar değişti).`
          : `${relic.icon} ${relic.name} (${rarity.label}) eklendi!`
      );
    }
    refresh();
  },
  onMetaPurchased: (res) => {
    showToast(`${res.upgrade.icon} ${res.upgrade.name} Sv.${res.level} açıldı!`);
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
    showToast("🛡 Kalkan yanlış hamleyi engelledi!");
  } else if (result.wrongEntry && !result.triggerGameOver) {
    playSfx("wrong", game.state.settings);
    triggerHaptic("wrong", game.state.settings);
    showToast(`Yanlış! -1 Can (${game.state.hp}/${game.state.maxHp})`);
  } else if (result.comboBonus > 0 && result.newlySolved.length === 0) {
    showToast(`🔥 Kombo Ustası! +${result.comboBonus} Enerji`);
  } else if (result.newlySolved.length > 0) {
    playSfx("chunk", game.state.settings);
    triggerHaptic("chunk", game.state.settings);
    // Disperse fog over the 4 neighbor directions of every newly solved chunk
    for (const chunk of result.newlySolved) {
      renderer.triggerBurstAtChunk(chunk.cx, chunk.cy, chunk.isBoss ? "#fbbf24" : "#34d399", 18);
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        renderer.triggerFogClear(chunk.cx + dx, chunk.cy + dy);
      }
    }
    const solvedMilestone = result.milestoneSolved || result.newlySolved.some((c) => c.isBoss);
    const metaMsg = result.metaEarned > 0 ? ` · +${result.metaEarned} Öz` : "";
    showToast(
      solvedMilestone
        ? `♛ Dönüm Noktası fethedildi! +${result.reward} Enerji${metaMsg}`
        : `Parça çözüldü! +${result.reward} Enerji${metaMsg}`
    );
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
    playSfx("chunk", game.state.settings);
    triggerHaptic("chunk", game.state.settings);
    if (result.discoveredRegion) {
      const r = result.discoveredRegion;
      showToast(`${r.icon} ${r.name} Keşfedildi! (+${r.rewardMeta} Öz)${radarMsg}`);
    } else {
      showToast(
        result.chunk.isBoss
          ? `★ ${result.chunk.index}. Bölge: BOSS Çekirdeği!${radarMsg}`
          : `${tierCfg.label} Bölge (${tierCfg.badge}) açıldı!${radarMsg}`
      );
    }
    refresh();
  } else if (result.reason === "conflict") {
    showToast("Bu köşeler arasında çakışma var, başka yön seç.");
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
  showToast("Yeni oyun başladı.");
  refresh();
}

// Initial language, theme, sizing & framing
applyDomTranslations(game.state.settings.language);
applyTheme(game.getActiveTheme());
renderer.resize();
camera.centerOnChunk(0, 0, true);
refresh();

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
    showToast(
      slot?.sealedByCommit
        ? "Bu parçadan rota seçildi; başka yöne dönülemez."
        : "Önce ortak 3×3 köşeyi çöz!"
    ),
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
      const shieldInfo =
        relic.id === "shield" ? (game.state.shieldReady ? " [Hazır]" : " [Kullanıldı]") : "";
      showToast(`${relic.icon} ${relic.name}${shieldInfo}: ${relic.desc}`);
    } else {
      showToast("Parça tamamlayınca yadigar seçebilirsin.");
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
