import { TRANSITION_FAILSAFE_MS } from "./constants.js";
import { RELICS, getRarityInfo, getRelicById, pickRelicChoices } from "./relics.js";

const TUTORIAL_STEPS = [
  {
    badge: "1/3",
    title: "Ortadan Başla",
    text: "Bir hücreye dokun ve alttaki 1–9 tuş takımıyla doldur. Hatalı girişler kırmızımsı görünür.",
    demo: "fill",
  },
  {
    badge: "2/3",
    title: "3×3 Köşe Çakışması",
    text: "Parça doğru bitince 4 çapraz yön açılır. Ortak 3×3 köşedeki rakamlar yeni parçada sabit kalır.",
    demo: "overlap",
  },
  {
    badge: "3/3",
    title: "Kaydır & Yakınlaştır",
    text: "Parmağınla sürükleyerek gez, iki parmakla yakınlaştır. Alt çubuktan Not modunu açabilirsin.",
    demo: "move",
  },
];

export function createModalController({
  game,
  onBlockChange,
  onThemeChange,
  onRender,
  onResetInput,
  onRestartRun,
  onRelicPicked,
}) {
  const pauseModal = document.getElementById("pause-modal");
  const settingsModal = document.getElementById("settings-modal");
  const tutorialModal = document.getElementById("tutorial-modal");
  const relicsModal = document.getElementById("relics-modal");
  const relicChoiceModal = document.getElementById("relic-choice-modal");
  const relicsListEl = document.getElementById("relics-list");
  const relicChoiceListEl = document.getElementById("relic-choice-list");
  const gameoverModal = document.getElementById("gameover-modal");
  const victoryModal = document.getElementById("victory-modal");
  const pauseStatsEl = document.getElementById("pause-stats");
  const pauseDevSlot = document.getElementById("pause-dev-slot");

  const goChunks = document.getElementById("go-chunks");
  const goScore = document.getElementById("go-score");
  const goCombo = document.getElementById("go-combo");
  const vicChunks = document.getElementById("vic-chunks");
  const vicScore = document.getElementById("vic-score");
  const vicCombo = document.getElementById("vic-combo");

  const themeButtons = document.querySelectorAll("[data-theme-option]");
  const toggleErrors = document.getElementById("toggle-errors");

  const tutBadge = document.getElementById("tut-badge");
  const tutTitle = document.getElementById("tut-title");
  const tutText = document.getElementById("tut-text");
  const tutDemo = document.getElementById("tut-demo");
  const tutNextBtn = document.getElementById("btn-tut-next");
  const tutPrevBtn = document.getElementById("btn-tut-prev");

  let activePause = false;
  let activeSubModal = null; // "settings" | "tutorial" | "relics" | null
  let activeChoiceModal = false;
  let pendingChoiceAfterVictory = false;
  let pendingChoiceTier = "boss";
  let activeEndModal = null; // "gameover" | "victory" | null
  let returnToPause = false;
  let tutorialStep = 0;
  let isTransitioning = false;
  let failsafeTimer = 0;

  function setTransitionLock(locked) {
    isTransitioning = locked;
    clearTimeout(failsafeTimer);
    document.body.classList.toggle("is-transitioning", locked);

    if (locked) {
      // Failsafe: never allow transition locks / pointer-events: none to stick
      failsafeTimer = setTimeout(() => {
        isTransitioning = false;
        document.body.classList.remove("is-transitioning");
        onBlockChange?.();
      }, TRANSITION_FAILSAFE_MS);
    }
    onBlockChange?.();
  }

  function pulseTransition() {
    setTransitionLock(true);
    requestAnimationFrame(() => {
      setTimeout(() => setTransitionLock(false), 180);
    });
  }

  function syncBodyVisibility() {
    pauseModal.hidden = !activePause;
    settingsModal.hidden = activeSubModal !== "settings";
    tutorialModal.hidden = activeSubModal !== "tutorial";
    relicsModal.hidden = activeSubModal !== "relics";
    relicChoiceModal.hidden = !activeChoiceModal;
    gameoverModal.hidden = activeEndModal !== "gameover";
    victoryModal.hidden = activeEndModal !== "victory";
    onBlockChange?.();
  }

  function renderRelicsCatalog() {
    relicsListEl.innerHTML = "";
    for (const relic of RELICS) {
      const owned = game.hasRelic(relic.id);
      const rarity = getRarityInfo(relic.rarity);
      const card = document.createElement("div");
      card.className = `relic-card rarity-${rarity.id} ${owned ? "is-owned" : "is-locked"}`;
      const stateTag =
        relic.id === "shield" && owned
          ? game.state.shieldReady
            ? " · Hazır"
            : " · Kullanıldı"
          : owned
            ? " · Aktif"
            : "";
      card.innerHTML = `
        <div class="relic-card-icon" aria-hidden="true">${relic.icon}</div>
        <div class="relic-card-body">
          <div class="relic-card-head">
            <span class="relic-card-title">${relic.name}${stateTag}</span>
            <span class="rarity-badge">${rarity.label}</span>
          </div>
          <span class="relic-card-desc">${relic.desc}</span>
        </div>
      `;
      relicsListEl.appendChild(card);
    }
  }

  function openRelicChoice(sourceTier = "standard") {
    onResetInput?.();
    activePause = false;
    activeSubModal = null;
    activeEndModal = null;
    activeChoiceModal = true;
    const choices = pickRelicChoices(game.state.relics, 3, sourceTier);
    relicChoiceListEl.innerHTML = "";
    for (const relic of choices) {
      const rarity = getRarityInfo(relic.rarity);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `relic-card rarity-${rarity.id}`;
      btn.innerHTML = `
        <div class="relic-card-icon" aria-hidden="true">${relic.icon}</div>
        <div class="relic-card-body">
          <div class="relic-card-head">
            <span class="relic-card-title">${relic.name}</span>
            <span class="rarity-badge">${rarity.label}</span>
          </div>
          <span class="relic-card-desc">${relic.desc}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        const res = game.addRelic(relic.id);
        activeChoiceModal = false;
        syncBodyVisibility();
        pulseTransition();
        onRelicPicked?.(getRelicById(relic.id), res);
      });
      relicChoiceListEl.appendChild(btn);
    }
    syncBodyVisibility();
    pulseTransition();
  }

  function closeRelicChoice() {
    activeChoiceModal = false;
    syncBodyVisibility();
    pulseTransition();
  }

  function fillSummary(chunksEl, scoreEl, comboEl) {
    chunksEl.textContent = String(game.state.chunks.size);
    scoreEl.textContent = String(game.state.energy);
    comboEl.textContent = `×${game.state.maxCombo}`;
  }

  function openGameOver() {
    onResetInput?.();
    activePause = false;
    activeSubModal = null;
    activeEndModal = "gameover";
    fillSummary(goChunks, goScore, goCombo);
    syncBodyVisibility();
    pulseTransition();
  }

  function openVictory({ queueRelicChoice = false, sourceTier = "boss" } = {}) {
    onResetInput?.();
    activePause = false;
    activeSubModal = null;
    activeChoiceModal = false;
    activeEndModal = "victory";
    pendingChoiceAfterVictory = Boolean(queueRelicChoice);
    pendingChoiceTier = sourceTier;
    fillSummary(vicChunks, vicScore, vicCombo);
    syncBodyVisibility();
    pulseTransition();
  }

  function closeEndModal({ allowQueuedChoice = false } = {}) {
    activeEndModal = null;
    const showChoice = allowQueuedChoice && pendingChoiceAfterVictory;
    const tier = pendingChoiceTier;
    pendingChoiceAfterVictory = false;
    if (showChoice) {
      openRelicChoice(tier);
      return;
    }
    syncBodyVisibility();
    pulseTransition();
  }

  function syncStats() {
    const { solvedChunks, chunkCount } = game.getStats();
    const { bestSolvedChunks, totalSolvedChunks } = game.state.flags;
    pauseStatsEl.textContent = `Bu oyun: ${solvedChunks}/${chunkCount} · Rekor: ${bestSolvedChunks} · Toplam: ${totalSolvedChunks}`;
  }

  function syncSettingsUI() {
    const currentTheme = game.state.settings.theme;
    for (const btn of themeButtons) {
      const selected = btn.dataset.themeOption === currentTheme;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    }
    toggleErrors.checked = Boolean(game.state.settings.showErrors);
  }

  function renderTutorialStep() {
    const step = TUTORIAL_STEPS[tutorialStep];
    tutBadge.textContent = step.badge;
    tutTitle.textContent = step.title;
    tutText.textContent = step.text;
    tutDemo.dataset.demo = step.demo;
    tutPrevBtn.disabled = tutorialStep === 0;
    tutNextBtn.textContent = tutorialStep === TUTORIAL_STEPS.length - 1 ? "Başla" : "İleri";
  }

  function openPause() {
    onResetInput?.();
    activePause = true;
    activeSubModal = null;
    syncStats();
    syncBodyVisibility();
    pulseTransition();
  }

  function closePause() {
    activePause = false;
    activeSubModal = null;
    returnToPause = false;
    syncBodyVisibility();
    pulseTransition();
  }

  function openSubModal(name, { fromPause = false } = {}) {
    onResetInput?.();
    returnToPause = fromPause;
    activeSubModal = name;
    if (name === "settings") syncSettingsUI();
    if (name === "relics") renderRelicsCatalog();
    if (name === "tutorial") {
      tutorialStep = 0;
      renderTutorialStep();
    }
    syncBodyVisibility();
    pulseTransition();
  }

  function closeSubModal() {
    const closing = activeSubModal;
    activeSubModal = null;
    if (closing === "tutorial") {
      game.markTutorialSeen();
    }
    if (returnToPause) {
      activePause = true;
      returnToPause = false;
      syncStats();
    } else {
      activePause = false;
    }
    syncBodyVisibility();
    pulseTransition();
  }

  function handleEscape() {
    if (activeChoiceModal) {
      closeRelicChoice();
    } else if (activeEndModal === "victory") {
      closeEndModal({ allowQueuedChoice: true });
    } else if (activeEndModal === "gameover") {
      return;
    } else if (activeSubModal) {
      closeSubModal();
    } else if (activePause) {
      closePause();
    } else {
      openPause();
    }
  }

  // Interactive demo tap inside How-To-Play
  tutDemo.addEventListener("click", (e) => {
    const cell = e.target.closest(".tut-cell");
    if (!cell || cell.dataset.fixed === "true") return;
    cell.textContent = cell.textContent === "5" ? "9" : "5";
    cell.classList.toggle("is-filled", true);
  });

  // Button wiring
  document.getElementById("btn-pause-resume").addEventListener("click", closePause);
  document.getElementById("btn-open-relics").addEventListener("click", () =>
    openSubModal("relics", { fromPause: true })
  );
  document.getElementById("btn-open-settings").addEventListener("click", () =>
    openSubModal("settings", { fromPause: true })
  );
  document.getElementById("btn-open-tutorial").addEventListener("click", () =>
    openSubModal("tutorial", { fromPause: true })
  );
  document.getElementById("btn-relics-close").addEventListener("click", closeSubModal);
  document.getElementById("btn-relic-choice-skip").addEventListener("click", closeRelicChoice);
  document.getElementById("btn-settings-close").addEventListener("click", closeSubModal);
  document.getElementById("btn-tut-close").addEventListener("click", closeSubModal);
  document.getElementById("btn-gameover-restart").addEventListener("click", () => {
    closeEndModal();
    onRestartRun?.();
  });
  document.getElementById("btn-victory-continue").addEventListener("click", () =>
    closeEndModal({ allowQueuedChoice: true })
  );
  document.getElementById("btn-victory-restart").addEventListener("click", () => {
    closeEndModal();
    onRestartRun?.();
  });

  tutPrevBtn.addEventListener("click", () => {
    if (tutorialStep > 0) {
      tutorialStep--;
      renderTutorialStep();
    }
  });
  tutNextBtn.addEventListener("click", () => {
    if (tutorialStep < TUTORIAL_STEPS.length - 1) {
      tutorialStep++;
      renderTutorialStep();
    } else {
      closeSubModal();
    }
  });

  for (const btn of themeButtons) {
    btn.addEventListener("click", () => {
      const theme = btn.dataset.themeOption;
      game.state.devPreviewTheme = null;
      game.updateSettings({ theme });
      syncSettingsUI();
      onThemeChange(theme);
    });
  }

  toggleErrors.addEventListener("change", () => {
    game.updateSettings({ showErrors: toggleErrors.checked });
    onRender();
  });

  return {
    pauseDevSlot,
    openPause,
    closePause,
    openGameOver,
    openVictory,
    openRelicChoice,
    closeEndModal,
    openTutorialFirstVisit: () => openSubModal("tutorial", { fromPause: false }),
    handleEscape,
    isBlocked: () =>
      isTransitioning ||
      activePause ||
      activeSubModal !== null ||
      activeChoiceModal ||
      activeEndModal !== null,
  };
}
