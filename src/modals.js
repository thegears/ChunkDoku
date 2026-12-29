import { TRANSITION_FAILSAFE_MS } from "./constants.js";
import { applyDomTranslations } from "./i18n.js";
import { META_UPGRADES, getUpgradeCost } from "./meta.js";
import { REGION_RARITIES, REGIONS, getRegionAtChunk, getRegionById } from "./regions.js";
import { RELICS, getRarityInfo, getRelicById, pickRelicChoices } from "./relics.js";
import { clearAllStorage } from "./storage.js";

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
  onMetaPurchased,
  onToast,
}) {
  const mainMenuModal = document.getElementById("main-menu-modal");
  const metaModal = document.getElementById("meta-modal");
  const statsModal = document.getElementById("stats-modal");
  const statsGridEl = document.getElementById("stats-grid");
  const homeMetaCurrencyEl = document.getElementById("home-meta-currency");
  const homeBestPillEl = document.getElementById("home-best-pill");
  const homeDistPillEl = document.getElementById("home-dist-pill");
  const btnHomePlay = document.getElementById("btn-home-play");
  const ctaTitleEl = document.getElementById("cta-title");
  const ctaMetaEl = document.getElementById("cta-meta");
  const btnHomeNew = document.getElementById("btn-home-new");
  const homeAtlasSubEl = document.getElementById("home-atlas-sub");
  const homeMetaSubEl = document.getElementById("home-meta-sub");
  const metaBalanceEl = document.getElementById("meta-modal-balance");
  const metaListEl = document.getElementById("meta-list");
  const atlasModal = document.getElementById("atlas-modal");
  const atlasProgressEl = document.getElementById("atlas-progress");
  const atlasGridEl = document.getElementById("atlas-grid");
  const btnHomeAtlas = document.getElementById("btn-home-atlas");

  const pauseModal = document.getElementById("pause-modal");
  const settingsModal = document.getElementById("settings-modal");
  const tutorialModal = document.getElementById("tutorial-modal");
  const relicsModal = document.getElementById("relics-modal");
  const relicChoiceModal = document.getElementById("relic-choice-modal");
  const relicsListEl = document.getElementById("relics-list");
  const relicChoiceListEl = document.getElementById("relic-choice-list");
  const gameoverModal = document.getElementById("gameover-modal");
  const pauseStatsEl = document.getElementById("pause-stats");
  const pauseDevSlot = document.getElementById("pause-dev-slot");

  const goSolved = document.getElementById("go-solved");
  const goMeta = document.getElementById("go-meta");
  const goDist = document.getElementById("go-dist");
  const goCombo = document.getElementById("go-combo");
  const goRegionsCount = document.getElementById("go-regions-count");
  const goRegionsList = document.getElementById("go-regions-list");
  const goRelicsCount = document.getElementById("go-relics-count");
  const goRelicsList = document.getElementById("go-relics-list");
  const goRecordPill = document.getElementById("go-record-pill");

  const langButtons = document.querySelectorAll("[data-lang-option]");
  const themeButtons = document.querySelectorAll("[data-theme-option]");
  const toggleSound = document.getElementById("toggle-sound");
  const sliderVolume = document.getElementById("slider-volume");
  const volumeLabel = document.getElementById("volume-label");
  const toggleHaptics = document.getElementById("toggle-haptics");
  const toggleAutoDim = document.getElementById("toggle-autodim");
  const toggleTimer = document.getElementById("toggle-timer");
  const toggleErrors = document.getElementById("toggle-errors");
  const toggleBgEffects = document.getElementById("toggle-bgeffects");
  const btnResetAll = document.getElementById("btn-reset-all");
  const resetConfirmBox = document.getElementById("reset-confirm-box");
  const btnResetConfirm = document.getElementById("btn-reset-confirm");
  const btnResetCancel = document.getElementById("btn-reset-cancel");

  const tutBadge = document.getElementById("tut-badge");
  const tutTitle = document.getElementById("tut-title");
  const tutText = document.getElementById("tut-text");
  const tutDemo = document.getElementById("tut-demo");
  const tutNextBtn = document.getElementById("btn-tut-next");
  const tutPrevBtn = document.getElementById("btn-tut-prev");

  let activeHome = false;
  let activeMeta = false;
  let activeAtlas = false;
  let activeStats = false;
  let activePause = false;
  let activeSubModal = null; // "settings" | "tutorial" | "relics" | null
  let activeChoiceModal = false;
  let activeEndModal = null; // "gameover" | null
  let returnTarget = null; // "pause" | "home" | null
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
    mainMenuModal.hidden = !activeHome;
    metaModal.hidden = !activeMeta;
    atlasModal.hidden = !activeAtlas;
    statsModal.hidden = !activeStats;
    pauseModal.hidden = !activePause;
    settingsModal.hidden = activeSubModal !== "settings";
    tutorialModal.hidden = activeSubModal !== "tutorial";
    relicsModal.hidden = activeSubModal !== "relics";
    relicChoiceModal.hidden = !activeChoiceModal;
    gameoverModal.hidden = activeEndModal !== "gameover";
    onBlockChange?.();
  }

  function syncHomeUI() {
    const flags = game.state.flags;
    const found = flags.discoveredRegions || ["meadow_origin"];
    const lastRegion = getRegionById(found[found.length - 1]);
    const active = game.getActiveChunk();
    const activeRegion = getRegionAtChunk(active.cx, active.cy);
    const hasRun = game.hasActiveRun();

    homeMetaCurrencyEl.textContent = String(flags.metaCurrency || 0);
    homeBestPillEl.textContent = `En İyi: ${Math.max(1, flags.bestChunks || 0)} Bölge`;
    homeDistPillEl.textContent = `⌖ ${flags.bestMaxDist || 0}`;

    ctaTitleEl.textContent = hasRun ? "Devam Et" : "Seferi Başlat";
    ctaMetaEl.textContent = hasRun
      ? `${activeRegion.name} · ${game.state.chunks.size} Bölge · ♥ ${game.state.hp}/${game.state.maxHp} · ◆ ${game.state.energy}`
      : "Sonsuz haritada ilk bölgeni aç";
    btnHomeNew.hidden = !hasRun;

    homeAtlasSubEl.textContent = `${found.length}/${REGIONS.length} · ${lastRegion.name}`;
    const totalLvl = Object.values(flags.metaUpgrades || {}).reduce((s, v) => s + v, 0);
    const maxTotalLvl = META_UPGRADES.reduce((s, u) => s + u.maxLevel, 0);
    homeMetaSubEl.textContent = `Sv ${totalLvl}/${maxTotalLvl} · Bonuslar`;
  }

  function renderStatsModal() {
    const flags = game.state.flags;
    const items = [
      ["En Büyük Harita", `${flags.bestChunks || 0} Bölge`],
      ["Keşfedilen", `${(flags.discoveredRegions || []).length}/${REGIONS.length}`],
      ["En Uzak Mesafe", String(flags.bestMaxDist || 0)],
      ["En Yüksek Skor", String(flags.bestScore || 0)],
      ["Toplam Çözülen", String(flags.totalSolvedChunks || 0)],
      ["Kalıcı Öz", `✧ ${flags.metaCurrency || 0}`],
    ];
    statsGridEl.innerHTML = items
      .map(
        ([label, value]) =>
          `<div class="summary-item"><span class="summary-label">${label}</span><span class="summary-value">${value}</span></div>`
      )
      .join("");
  }

  function openStats() {
    onResetInput?.();
    returnTarget = "home";
    activeHome = false;
    activeStats = true;
    renderStatsModal();
    syncBodyVisibility();
    pulseTransition();
  }

  function closeStats() {
    activeStats = false;
    if (returnTarget === "home") {
      activeHome = true;
      syncHomeUI();
    }
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function renderAtlasModal() {
    const discovered = new Set(game.state.flags.discoveredRegions || []);
    atlasProgressEl.textContent = `${discovered.size}/${REGIONS.length}`;
    atlasGridEl.innerHTML = "";

    const order = ["common", "rare", "epic", "legendary"];
    for (const rarityId of order) {
      const rarity = REGION_RARITIES[rarityId];
      const groupRegions = REGIONS.filter((r) => r.rarity === rarityId);
      const foundCount = groupRegions.filter((r) => discovered.has(r.id)).length;

      const header = document.createElement("div");
      header.className = "atlas-group-head";
      header.style.setProperty("--rarity-color", rarity.color);
      header.innerHTML = `<span>${rarity.label}</span><span>${foundCount}/${groupRegions.length}</span>`;
      atlasGridEl.appendChild(header);

      for (const region of groupRegions) {
        const isFound = discovered.has(region.id);
        const item = document.createElement("div");
        item.className = `atlas-item ${isFound ? "is-discovered" : "is-hidden"}`;
        if (isFound) item.style.setProperty("--biome-color", region.accentColor);
        item.innerHTML = `
          <div class="atlas-item-head">
            <span class="atlas-item-icon" aria-hidden="true">${isFound ? region.icon : "◌"}</span>
            <span class="atlas-item-name">${isFound ? region.name : "???"}</span>
          </div>
          <span class="atlas-item-desc">${isFound ? region.desc : `Min. mesafe ${region.minDist}`}</span>
        `;
        atlasGridEl.appendChild(item);
      }
    }
  }

  function openAtlas() {
    onResetInput?.();
    returnTarget = "home";
    activeHome = false;
    activeAtlas = true;
    renderAtlasModal();
    syncBodyVisibility();
    pulseTransition();
  }

  function closeAtlas() {
    activeAtlas = false;
    if (returnTarget === "home") {
      activeHome = true;
      syncHomeUI();
    }
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function renderMetaShop() {
    const balance = game.state.flags.metaCurrency || 0;
    metaBalanceEl.textContent = `✧ ${balance}`;
    metaListEl.innerHTML = "";
    for (const up of META_UPGRADES) {
      const level = game.state.flags.metaUpgrades[up.id] || 0;
      const cost = getUpgradeCost(up, level);
      const isMax = cost === null;
      const canBuy = !isMax && balance >= cost;

      const card = document.createElement("div");
      card.className = "relic-card";
      card.innerHTML = `
        <div class="relic-card-icon" aria-hidden="true">${up.icon}</div>
        <div class="relic-card-body">
          <div class="relic-card-head">
            <span class="relic-card-title">${up.name}</span>
            <span class="meta-level-pill">Sv. ${level}/${up.maxLevel}</span>
          </div>
          <span class="relic-card-desc">${up.desc}</span>
        </div>
        <button type="button" class="meta-buy-btn" ${canBuy ? "" : "disabled"}>
          ${isMax ? "MAX" : `✧ ${cost}`}
        </button>
      `;
      const buyBtn = card.querySelector(".meta-buy-btn");
      buyBtn.addEventListener("click", () => {
        const res = game.buyMetaUpgrade(up.id);
        if (res.ok) {
          renderMetaShop();
          syncHomeUI();
          onMetaPurchased?.(res);
        }
      });
      metaListEl.appendChild(card);
    }
  }

  function openHome() {
    onResetInput?.();
    activeHome = true;
    activeMeta = false;
    activePause = false;
    activeSubModal = null;
    activeChoiceModal = false;
    activeEndModal = null;
    returnTarget = null;
    syncHomeUI();
    syncBodyVisibility();
    pulseTransition();
  }

  function closeHome() {
    activeHome = false;
    syncBodyVisibility();
    pulseTransition();
  }

  function openMetaShop({ fromHome = true } = {}) {
    onResetInput?.();
    returnTarget = fromHome ? "home" : "pause";
    activeHome = false;
    activePause = false;
    activeMeta = true;
    renderMetaShop();
    syncBodyVisibility();
    pulseTransition();
  }

  function closeMetaShop() {
    activeMeta = false;
    if (returnTarget === "home") {
      activeHome = true;
      syncHomeUI();
    } else if (returnTarget === "pause") {
      activePause = true;
      syncStats();
    }
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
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

  function openGameOver() {
    onResetInput?.();
    activeHome = false;
    activeMeta = false;
    activeAtlas = false;
    activeStats = false;
    activePause = false;
    activeSubModal = null;
    activeChoiceModal = false;
    activeEndModal = "gameover";

    const { solvedChunks, chunkCount } = game.getStats();
    goSolved.textContent = `${solvedChunks}/${chunkCount} Board`;
    goMeta.textContent = `+${game.state.runMetaEarned || 0} Öz`;
    goDist.textContent = String(game.state.maxDist || 0);
    goCombo.textContent = `×${game.state.maxCombo || 0}`;
    goRecordPill.hidden = !game.state.runNewRecord;

    const runRegions = game.state.runDiscoveredRegions || [];
    goRegionsCount.textContent = `${runRegions.length} Bölge`;
    goRegionsList.innerHTML = "";
    if (runRegions.length === 0) {
      const empty = document.createElement("span");
      empty.className = "report-empty";
      empty.textContent = "Bu seferde yeni bölge keşfedilmedi.";
      goRegionsList.appendChild(empty);
    } else {
      for (const id of runRegions) {
        const reg = getRegionById(id);
        const chip = document.createElement("span");
        chip.className = "report-chip";
        chip.style.setProperty("--biome-color", reg.accentColor);
        chip.textContent = `${reg.icon} ${reg.name}`;
        goRegionsList.appendChild(chip);
      }
    }

    const relics = game.state.relics || [];
    goRelicsCount.textContent = `${relics.length}/3`;
    goRelicsList.innerHTML = "";
    if (relics.length === 0) {
      const empty = document.createElement("span");
      empty.className = "report-empty";
      empty.textContent = "Bu seferde yadigar toplanmadı.";
      goRelicsList.appendChild(empty);
    } else {
      for (const rid of relics) {
        const relic = getRelicById(rid);
        if (!relic) continue;
        const rarity = getRarityInfo(relic.rarity);
        const chip = document.createElement("span");
        chip.className = `report-relic-chip rarity-${rarity.id}`;
        chip.textContent = `${relic.icon} ${relic.name}`;
        goRelicsList.appendChild(chip);
      }
    }

    syncBodyVisibility();
    pulseTransition();
  }

  function closeEndModal() {
    activeEndModal = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function syncStats() {
    const { solvedChunks, chunkCount } = game.getStats();
    const { bestSolvedChunks, totalSolvedChunks, metaCurrency } = game.state.flags;
    pauseStatsEl.textContent = `Bu oyun: ${solvedChunks}/${chunkCount} · Rekor: ${bestSolvedChunks} · Öz: ✧${metaCurrency || 0} · Toplam: ${totalSolvedChunks}`;
  }

  function syncSettingsUI() {
    const s = game.state.settings;
    for (const btn of langButtons) {
      const selected = btn.dataset.langOption === s.language;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    }
    for (const btn of themeButtons) {
      const selected = btn.dataset.themeOption === s.theme;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    }
    if (toggleSound) toggleSound.checked = Boolean(s.soundEnabled);
    if (sliderVolume) sliderVolume.value = String(s.volume ?? 70);
    if (volumeLabel) volumeLabel.textContent = `${s.volume ?? 70}%`;
    if (toggleHaptics) toggleHaptics.checked = Boolean(s.hapticsEnabled);
    if (toggleAutoDim) toggleAutoDim.checked = Boolean(s.autoDimDigits);
    if (toggleTimer) toggleTimer.checked = Boolean(s.showTimer);
    if (toggleErrors) toggleErrors.checked = Boolean(s.showErrors);
    if (toggleBgEffects) toggleBgEffects.checked = Boolean(s.bgEffects);
    if (resetConfirmBox) resetConfirmBox.hidden = true;
    if (btnResetAll) btnResetAll.hidden = false;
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
    activeHome = false;
    activeMeta = false;
    activePause = true;
    activeSubModal = null;
    syncStats();
    syncBodyVisibility();
    pulseTransition();
  }

  function closePause() {
    activePause = false;
    activeSubModal = null;
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function openSubModal(name, { fromPause = false, fromHome = false } = {}) {
    onResetInput?.();
    returnTarget = fromPause ? "pause" : fromHome ? "home" : null;
    activeHome = false;
    activePause = false;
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
    if (returnTarget === "pause") {
      activePause = true;
      syncStats();
    } else if (returnTarget === "home") {
      activeHome = true;
      syncHomeUI();
    } else {
      activePause = false;
    }
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function handleEscape() {
    if (activeChoiceModal) {
      closeRelicChoice();
    } else if (activeStats) {
      closeStats();
    } else if (activeAtlas) {
      closeAtlas();
    } else if (activeMeta) {
      closeMetaShop();
    } else if (activeEndModal === "gameover") {
      return;
    } else if (activeSubModal) {
      closeSubModal();
    } else if (activePause) {
      closePause();
    } else if (activeHome) {
      if (game.hasActiveRun()) closeHome();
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
  btnHomePlay.addEventListener("click", () => {
    if (!game.hasActiveRun()) {
      closeHome();
      onRestartRun?.();
    } else {
      closeHome();
    }
  });
  btnHomeNew.addEventListener("click", () => {
    closeHome();
    onRestartRun?.();
  });
  document.getElementById("btn-home-meta").addEventListener("click", () =>
    openMetaShop({ fromHome: true })
  );
  btnHomeAtlas?.addEventListener("click", openAtlas);
  document.getElementById("btn-atlas-close").addEventListener("click", closeAtlas);
  document.getElementById("btn-home-stats").addEventListener("click", openStats);
  document.getElementById("btn-stats-close").addEventListener("click", closeStats);
  document.getElementById("btn-home-achievements").addEventListener("click", openAtlas);
  document.getElementById("btn-home-relics").addEventListener("click", () =>
    openSubModal("relics", { fromHome: true })
  );
  document.getElementById("btn-home-quick-theme").addEventListener("click", () => {
    const order = ["slate", "ocean", "light"];
    const next = order[(order.indexOf(game.getActiveTheme()) + 1) % order.length];
    game.state.devPreviewTheme = null;
    game.updateSettings({ theme: next });
    onThemeChange(next);
  });
  document.getElementById("btn-mode-daily").addEventListener("click", () =>
    onToast?.("Günlük Bulmaca yakında eklenecek!")
  );
  document.getElementById("btn-mode-free").addEventListener("click", () =>
    onToast?.("Serbest Keşif modu yakında eklenecek!")
  );
  document.getElementById("btn-gameover-home").addEventListener("click", () => {
    closeEndModal();
    openHome();
  });
  document.getElementById("btn-home-tutorial").addEventListener("click", () =>
    openSubModal("tutorial", { fromHome: true })
  );
  document.getElementById("btn-home-settings").addEventListener("click", () =>
    openSubModal("settings", { fromHome: true })
  );
  document.getElementById("btn-meta-close").addEventListener("click", closeMetaShop);
  document.getElementById("btn-pause-home").addEventListener("click", openHome);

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

  for (const btn of langButtons) {
    btn.addEventListener("click", () => {
      const language = btn.dataset.langOption === "en" ? "en" : "tr";
      game.updateSettings({ language });
      applyDomTranslations(language);
      syncSettingsUI();
      syncHomeUI();
    });
  }

  for (const btn of themeButtons) {
    btn.addEventListener("click", () => {
      const theme = btn.dataset.themeOption;
      game.state.devPreviewTheme = null;
      game.updateSettings({ theme });
      syncSettingsUI();
      onThemeChange(theme);
    });
  }

  toggleSound?.addEventListener("change", () => {
    game.updateSettings({ soundEnabled: toggleSound.checked });
  });
  sliderVolume?.addEventListener("input", () => {
    const volume = Number(sliderVolume.value);
    if (volumeLabel) volumeLabel.textContent = `${volume}%`;
    game.updateSettings({ volume });
  });
  toggleHaptics?.addEventListener("change", () => {
    game.updateSettings({ hapticsEnabled: toggleHaptics.checked });
  });
  toggleAutoDim?.addEventListener("change", () => {
    game.updateSettings({ autoDimDigits: toggleAutoDim.checked });
    onRender();
  });
  toggleTimer?.addEventListener("change", () => {
    game.updateSettings({ showTimer: toggleTimer.checked });
    onBlockChange?.();
  });
  toggleErrors?.addEventListener("change", () => {
    game.updateSettings({ showErrors: toggleErrors.checked });
    onRender();
  });
  toggleBgEffects?.addEventListener("change", () => {
    game.updateSettings({ bgEffects: toggleBgEffects.checked });
    onRender();
  });

  // Two-step Reset All Progress confirmation
  btnResetAll?.addEventListener("click", () => {
    btnResetAll.hidden = true;
    resetConfirmBox.hidden = false;
  });
  btnResetCancel?.addEventListener("click", () => {
    resetConfirmBox.hidden = true;
    btnResetAll.hidden = false;
  });
  btnResetConfirm?.addEventListener("click", () => {
    clearAllStorage();
    window.location.reload();
  });

  return {
    pauseDevSlot,
    openHome,
    closeHome,
    openMetaShop,
    openPause,
    closePause,
    openGameOver,
    openRelicChoice,
    closeEndModal,
    openTutorialFirstVisit: () => openSubModal("tutorial", { fromHome: true }),
    handleEscape,
    isBlocked: () =>
      isTransitioning ||
      activeHome ||
      activeMeta ||
      activeAtlas ||
      activeStats ||
      activePause ||
      activeSubModal !== null ||
      activeChoiceModal ||
      activeEndModal !== null,
  };
}
