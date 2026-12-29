import { createCamera } from "./camera.js";
import { NEIGHBOR_DIRS, THEMES } from "./constants.js";
import { mountDevSection } from "./devTools.js";
import { attachInput } from "./input.js";
import { createModalController } from "./modals.js";
import { createRenderer } from "./renderer.js";
import { createGameState } from "./state.js";

const canvas = document.getElementById("board");
const statBadge = document.getElementById("stat-badge");
const statHp = document.getElementById("stat-hp");
const statEnergy = document.getElementById("stat-energy");
const statCombo = document.getElementById("stat-combo");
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

function updateHud() {
  const { chunkCount, solvedChunks } = game.getStats();
  statBadge.textContent = `${solvedChunks}/${chunkCount} bölge`;
  statHp.textContent = `♥ ${game.state.hp}/${game.state.maxHp}`;
  statEnergy.textContent = `◆ ${game.state.energy}`;
  statCombo.textContent = `⚡ ×${game.state.combo}`;
  btnNotes.classList.toggle("is-active", game.state.noteMode);
  btnNotes.setAttribute("aria-pressed", String(game.state.noteMode));
}

function refresh() {
  updateHud();
  requestRender();
}

const modals = createModalController({
  game,
  onBlockChange: () => {
    if (modals.isBlocked()) inputController?.resetInputState();
  },
  onThemeChange: applyTheme,
  onRender: requestRender,
  onResetInput: () => inputController?.resetInputState(),
  onRestartRun: () => handleNewGame(),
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
    onOpenVictory: () => modals.openVictory(),
    onOpenGameOver: () => modals.openGameOver(),
  },
});

function handleNumberInput(num) {
  if (modals.isBlocked()) return;
  const sel = game.state.selected;
  if (!sel) return;
  const result = game.setValue(sel.gx, sel.gy, num);
  if (!result.changed) return;

  if (result.wrongEntry && !result.triggerGameOver) {
    showToast(`Yanlış! -1 Can (${game.state.hp}/${game.state.maxHp})`);
  } else if (result.newlySolved.length > 0) {
    // Disperse fog over the 4 neighbor directions of every newly solved chunk
    for (const chunk of result.newlySolved) {
      for (const [dx, dy] of NEIGHBOR_DIRS) {
        renderer.triggerFogClear(chunk.cx + dx, chunk.cy + dy);
      }
    }
    const solvedBoss = result.newlySolved.some((c) => c.isBoss);
    showToast(
      solvedBoss
        ? `Boss çözüldü! +${result.reward} Enerji`
        : `Parça çözüldü! +${result.reward} Enerji`
    );
  }
  refresh();

  if (result.triggerGameOver) {
    modals.openGameOver();
  } else if (result.triggerVictory) {
    modals.openVictory();
  }
}

function handleExpandSlot(slot) {
  if (modals.isBlocked()) return;
  const result = game.addChunk(slot.cx, slot.cy);
  if (result.ok) {
    renderer.triggerFogClear(slot.cx, slot.cy);
    camera.animateToChunk(slot.cx, slot.cy, { fit: false, onUpdate: requestRender });
    showToast(
      result.chunk.isBoss
        ? `★ ${result.chunk.index}. Bölge: BOSS Çekirdeği açıldı!`
        : "Yeni bölge açıldı!"
    );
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

// Initial theme, sizing & framing
applyTheme(game.getActiveTheme());
renderer.resize();
camera.centerOnChunk(0, 0, true);
refresh();

// Input bindings with full touch/pointer lock protection
inputController = attachInput(canvas, camera, game, {
  isInteractionBlocked: () => modals.isBlocked(),
  onChange: refresh,
  onRequestRender: requestRender,
  onNumberInput: handleNumberInput,
  onExpandSlot: handleExpandSlot,
  onLockedSlotTap: () => showToast("Önce ortak 3×3 köşeyi çöz!"),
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

for (const slot of relicSlots) {
  slot.addEventListener("click", () => {
    showToast("Yadigar slotu yakında açılacak.");
  });
}

window.addEventListener("resize", () => {
  renderer.resize();
  requestRender();
});

// First visit: go straight to the interactive How-To-Play screen; restore Game Over if persisted
if (!game.state.flags.tutorialSeen) {
  modals.openTutorialFirstVisit();
} else if (game.state.gameOver) {
  modals.openGameOver();
}
