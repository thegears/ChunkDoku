import { ACHIEVEMENTS } from "./achievements.js";
import { TRANSITION_FAILSAFE_MS } from "./constants.js";
import { applyDomTranslations, t } from "./i18n.js";
import { META_UPGRADES, getUpgradeCost } from "./meta.js";
import { renderMapSilhouette } from "./minimap.js";
import { formatDailyShareText } from "./modes.js";
import { REGION_RARITIES, REGIONS, getRegionAtChunk, getRegionById } from "./regions.js";
import { MAX_RELIC_LEVEL, RELICS, getRarityInfo, getRelicById, getTempBuffById, pickRelicChoices } from "./relics.js";
import { clearAllStorage } from "./storage.js";

const TUTORIAL_STEPS = [
  { id: "sudoku", titleKey: "tut.s1.title", textKey: "tut.s1.text", hintKey: "tut.s1.hint" },
  { id: "overlap", titleKey: "tut.s2.title", textKey: "tut.s2.text", hintKey: "tut.s2.hint" },
  { id: "frontier", titleKey: "tut.s3.title", textKey: "tut.s3.text", hintKey: "tut.s3.hint" },
  { id: "biomes", titleKey: "tut.s4.title", textKey: "tut.s4.text", hintKey: "tut.s4.hint" },
  { id: "loop", titleKey: "tut.s5.title", textKey: "tut.s5.text", hintKey: "tut.s5.hint" },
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
  onRecenter,
  onStartNormal,
  onStartDaily,
  onStartFree,
  onAmbientChange,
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
  const homeNewConfirmBox = document.getElementById("home-new-confirm");
  const btnHomeNewConfirm = document.getElementById("btn-home-new-confirm");
  const btnHomeNewCancel = document.getElementById("btn-home-new-cancel");
  const btnHomeMeta = document.getElementById("btn-home-meta");
  const homeMetaDotEl = document.getElementById("home-meta-dot");
  const homeAtlasSubEl = document.getElementById("home-atlas-sub");
  const homeMetaSubEl = document.getElementById("home-meta-sub");
  const btnModeDaily = document.getElementById("btn-mode-daily");
  const homeDailySubEl = document.getElementById("home-daily-sub");
  const metaBalanceEl = document.getElementById("meta-modal-balance");
  const metaListEl = document.getElementById("meta-list");
  const atlasModal = document.getElementById("atlas-modal");
  const atlasProgressEl = document.getElementById("atlas-progress");
  const atlasProgressBarEl = document.getElementById("atlas-progress-bar");
  const atlasGridEl = document.getElementById("atlas-grid");
  const atlasTabs = document.querySelectorAll("[data-atlas-filter]");
  const btnHomeAtlas = document.getElementById("btn-home-atlas");
  const achievementsModal = document.getElementById("achievements-modal");
  const achievementsProgressEl = document.getElementById("achievements-progress");
  const achievementsProgressBarEl = document.getElementById("achievements-progress-bar");
  const achievementsListEl = document.getElementById("achievements-list");
  const dailyCompleteModal = document.getElementById("daily-complete-modal");
  const dailySharePreviewEl = document.getElementById("daily-share-preview");
  const goMapCanvas = document.getElementById("go-map-canvas");

  const pauseModal = document.getElementById("pause-modal");
  const pauseRegionEl = document.getElementById("pause-region");
  const pStatHp = document.getElementById("p-stat-hp");
  const pStatSolved = document.getElementById("p-stat-solved");
  const pStatRegions = document.getElementById("p-stat-regions");
  const pStatGold = document.getElementById("p-stat-gold");
  const pauseBuffsEl = document.getElementById("pause-buffs");
  const btnPauseNewTrigger = document.getElementById("btn-pause-new-trigger");
  const pauseNewConfirmBox = document.getElementById("pause-new-confirm");
  const btnPauseNewCancel = document.getElementById("btn-pause-new-cancel");
  const settingsModal = document.getElementById("settings-modal");
  const tutorialModal = document.getElementById("tutorial-modal");
  const relicsModal = document.getElementById("relics-modal");
  const relicsProgressEl = document.getElementById("relics-progress");
  const relicsProgressBarEl = document.getElementById("relics-progress-bar");
  const relicTabs = document.querySelectorAll("[data-relic-filter]");
  const relicChoiceModal = document.getElementById("relic-choice-modal");
  const relicsListEl = document.getElementById("relics-list");
  const relicChoiceListEl = document.getElementById("relic-choice-list");
  const gameoverModal = document.getElementById("gameover-modal");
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
  const toggleAmbient = document.getElementById("toggle-ambient");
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
  const tutDotsEl = document.getElementById("tut-dots");
  const tutNextBtn = document.getElementById("btn-tut-next");
  const tutPrevBtn = document.getElementById("btn-tut-prev");

  let activeHome = false;
  let activeMeta = false;
  let activeAtlas = false;
  let activeAchievements = false;
  let activeDailyComplete = false;
  let activeDailyShareText = "";
  let activeStats = false;
  let activePause = false;
  let activeSubModal = null; // "settings" | "tutorial" | "relics" | null
  let activeChoiceModal = false;
  let activeEndModal = null; // "gameover" | null
  let returnTarget = null; // "pause" | "home" | null
  let atlasFilter = "all";
  let relicFilter = "all";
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
    if (achievementsModal) achievementsModal.hidden = !activeAchievements;
    if (dailyCompleteModal) dailyCompleteModal.hidden = !activeDailyComplete;
    statsModal.hidden = !activeStats;
    pauseModal.hidden = !activePause;
    settingsModal.hidden = activeSubModal !== "settings";
    tutorialModal.hidden = activeSubModal !== "tutorial";
    relicsModal.hidden = activeSubModal !== "relics";
    relicChoiceModal.hidden = !activeChoiceModal;
    gameoverModal.hidden = activeEndModal !== "gameover";
    onBlockChange?.();
  }

  function lang() {
    return game.state.settings.language === "en" ? "en" : "tr";
  }

  function syncHomeUI() {
    const l = lang();
    const flags = game.state.flags;
    const found = flags.discoveredRegions || ["meadow_origin"];
    const lastRegion = getRegionById(found[found.length - 1]);
    const active = game.getActiveChunk();
    const activeRegion = getRegionAtChunk(active.cx, active.cy);
    const hasRun = game.hasActiveRun();

    homeMetaCurrencyEl.textContent = String(flags.metaCurrency || 0);
    homeBestPillEl.textContent = t(l, "home.best", { n: Math.max(1, flags.bestChunks || 0) });
    homeDistPillEl.textContent = `⌖ ${flags.bestMaxDist || 0}`;

    ctaTitleEl.textContent = hasRun ? t(l, "home.continue") : t(l, "home.start");
    ctaMetaEl.textContent = hasRun
      ? t(l, "home.ctaMeta", {
          region: activeRegion.name,
          n: game.state.chunks.size,
          hp: game.state.hp,
          maxHp: game.state.maxHp,
          energy: game.state.energy,
        })
      : t(l, "home.startSub");
    btnHomeNew.hidden = !hasRun;
    if (homeNewConfirmBox) homeNewConfirmBox.hidden = true;

    const balance = flags.metaCurrency || 0;
    const canAffordAny = META_UPGRADES.some((up) => {
      const lvl = flags.metaUpgrades?.[up.id] || 0;
      const cost = getUpgradeCost(up, lvl);
      return cost !== null && balance >= cost;
    });
    if (homeMetaDotEl) homeMetaDotEl.hidden = !canAffordAny;
    if (btnHomeMeta) btnHomeMeta.classList.toggle("has-affordable", canAffordAny);

    homeAtlasSubEl.textContent = `${found.length}/${REGIONS.length} · ${lastRegion.name}`;
    const totalLvl = Object.values(flags.metaUpgrades || {}).reduce((s, v) => s + v, 0);
    const maxTotalLvl = META_UPGRADES.reduce((s, u) => s + u.maxLevel, 0);
    homeMetaSubEl.textContent = `${t(l, "meta.level", { l: totalLvl, m: maxTotalLvl })} · ${t(l, "home.bonuses")}`;

    const daily = game.getDailyStatus();
    if (btnModeDaily) btnModeDaily.classList.toggle("is-completed", daily.completedToday);
    if (homeDailySubEl) {
      if (daily.completedToday) {
        const s = Math.max(0, Math.floor(daily.elapsedSeconds || 0));
        const mm = String(Math.floor(s / 60)).padStart(2, "0");
        const ss = String(s % 60).padStart(2, "0");
        homeDailySubEl.textContent = t(l, "home.dailyDone", { time: `${mm}:${ss}` });
      } else {
        homeDailySubEl.textContent = t(l, "home.dailyStreak", { n: daily.streak });
      }
    }
  }

  function renderStatsModal() {
    const l = lang();
    const flags = game.state.flags;
    const items = [
      [t(l, "stats.bestMap"), `${flags.bestChunks || 0} ${t(l, "home.regionWord")}`],
      [t(l, "stats.discovered"), `${(flags.discoveredRegions || []).length}/${REGIONS.length}`],
      [t(l, "stats.maxDist"), String(flags.bestMaxDist || 0)],
      [t(l, "stats.bestScore"), String(flags.bestScore || 0)],
      [t(l, "stats.totalSolved"), String(flags.totalSolvedChunks || 0)],
      [t(l, "stats.metaCurrency"), `✧ ${flags.metaCurrency || 0}`],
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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function renderAchievementsModal() {
    if (!achievementsListEl) return;
    const l = lang();
    const unlocked = new Set(game.state.flags.unlockedAchievements || []);
    if (achievementsProgressEl) achievementsProgressEl.textContent = `${unlocked.size}/${ACHIEVEMENTS.length}`;
    if (achievementsProgressBarEl) {
      achievementsProgressBarEl.style.width = `${Math.round((unlocked.size / ACHIEVEMENTS.length) * 100)}%`;
    }
    achievementsListEl.innerHTML = "";
    for (const ach of ACHIEVEMENTS) {
      const done = unlocked.has(ach.id);
      const card = document.createElement("div");
      card.className = `relic-card ${done ? "is-owned" : "is-locked"}`;
      card.innerHTML = `
        <div class="relic-card-icon" aria-hidden="true">${ach.icon}</div>
        <div class="relic-card-body">
          <div class="relic-card-head">
            <span class="relic-card-title">${t(l, `ach.${ach.id}.name`)}</span>
            <span class="meta-level-pill">${done ? "✓" : `+✧${ach.rewardMeta}`}</span>
          </div>
          <span class="relic-card-desc">${t(l, `ach.${ach.id}.desc`)}</span>
        </div>
      `;
      achievementsListEl.appendChild(card);
    }
  }

  function openAchievements() {
    onResetInput?.();
    returnTarget = "home";
    activeHome = false;
    activeAchievements = true;
    renderAchievementsModal();
    syncBodyVisibility();
    pulseTransition();
  }

  function closeAchievements() {
    activeAchievements = false;
    if (returnTarget === "home") {
      activeHome = true;
      syncHomeUI();
    }
    returnTarget = null;
    syncBodyVisibility();
    pulseTransition();
  }

  function openDailyComplete(status = null) {
    onResetInput?.();
    const ds = status || game.getDailyStatus();
    activeDailyShareText = formatDailyShareText({
      dateKey: ds.dateKey,
      region: ds.region,
      elapsedSeconds: ds.elapsedSeconds,
      streak: ds.streak || 1,
      lang: lang(),
    });
    if (dailySharePreviewEl) dailySharePreviewEl.textContent = activeDailyShareText;
    activeHome = false;
    activePause = false;
    activeDailyComplete = true;
    syncBodyVisibility();
    pulseTransition();
  }

  function closeDailyComplete() {
    activeDailyComplete = false;
    syncBodyVisibility();
    pulseTransition();
  }

  function renderAtlasModal() {
    const l = lang();
    const discovered = new Set(game.state.flags.discoveredRegions || []);
    atlasProgressEl.textContent = `${discovered.size}/${REGIONS.length}`;
    if (atlasProgressBarEl) {
      atlasProgressBarEl.style.width = `${Math.round((discovered.size / REGIONS.length) * 100)}%`;
    }
    atlasGridEl.innerHTML = "";

    for (const tab of atlasTabs) {
      tab.classList.toggle("is-active", tab.dataset.atlasFilter === atlasFilter);
    }

    const filtered =
      atlasFilter === "all" ? REGIONS : REGIONS.filter((r) => r.rarity === atlasFilter);

    for (const region of filtered) {
      const isFound = discovered.has(region.id);
      const item = document.createElement("div");
      item.className = `codex-item ${isFound ? "is-discovered" : "is-hidden"}`;
      if (isFound) item.style.setProperty("--biome-color", region.accentColor);
      item.innerHTML = `
        <div class="codex-item-icon" aria-hidden="true">${region.icon}</div>
        <div class="codex-item-body">
          <span class="codex-item-name">${isFound ? region.name : "???"}</span>
          <span class="codex-item-meta">${
            isFound
              ? `${t(l, `rarity.${region.rarity}`)} · +✧${region.rewardMeta}`
              : t(l, "atlas.minDist", { n: region.minDist })
          }</span>
        </div>
      `;
      atlasGridEl.appendChild(item);
    }
  }

  function openAtlas() {
    onResetInput?.();
    returnTarget = "home";
    activeHome = false;
    activeAtlas = true;
    renderAtlasModal();
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function renderMetaShop() {
    const l = lang();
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
            <span class="relic-card-title">${t(l, `meta.${up.id}.name`)}</span>
            <span class="meta-level-pill">${t(l, "meta.level", { l: level, m: up.maxLevel })}</span>
          </div>
          <span class="relic-card-desc">${t(l, `meta.${up.id}.desc`)}</span>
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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function closeHome() {
    activeHome = false;
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function renderRelicsCatalog() {
    const l = lang();
    if (relicsProgressEl) relicsProgressEl.textContent = `${game.state.relics.length}/${RELICS.length}`;
    if (relicsProgressBarEl) {
      relicsProgressBarEl.style.width = `${Math.round((game.state.relics.length / RELICS.length) * 100)}%`;
    }
    relicsListEl.innerHTML = "";

    for (const tab of relicTabs) {
      tab.classList.toggle("is-active", tab.dataset.relicFilter === relicFilter);
    }

    const filtered =
      relicFilter === "all" ? RELICS : RELICS.filter((r) => r.rarity === relicFilter);

    for (const relic of filtered) {
      const owned = game.hasRelic(relic.id);
      const rarity = getRarityInfo(relic.rarity);
      const card = document.createElement("div");
      card.className = `codex-item ${owned ? "is-discovered" : "is-hidden"} rarity-${rarity.id}`;
      card.style.setProperty("--rarity-color", rarity.color);
      const stateTag =
        relic.id === "shield" && owned
          ? game.state.shieldReady
            ? t(l, "relic.stateReady")
            : t(l, "relic.stateSpent")
          : owned
            ? t(l, "relic.stateActive")
            : t(l, `rarity.${rarity.id}`);
      const descHtml = owned
        ? `<span class="codex-item-desc">${t(l, `relic.${relic.id}.desc`)}</span>`
        : "";
      card.innerHTML = `
        <div class="codex-item-icon" aria-hidden="true">${relic.icon}</div>
        <div class="codex-item-body">
          <span class="codex-item-name">${owned ? t(l, `relic.${relic.id}.name`) : "???"}</span>
          <span class="codex-item-meta">${stateTag}</span>
          ${descHtml}
        </div>
      `;
      card.title = t(l, `relic.${relic.id}.desc`);
      relicsListEl.appendChild(card);
    }
  }

  function openRelicChoice(sourceTier = "standard", sourceSize = 8) {
    const l = lang();
    onResetInput?.();
    activePause = false;
    activeSubModal = null;
    activeEndModal = null;
    activeChoiceModal = true;
    // Relics appear on 8x8 / 10x10 chunks when there's an open slot OR an upgradable relic
    const hasOpenRelicSlot = game.state.relics.length < 3;
    const hasUpgradable = game.state.relics.some((id) => game.getRelicLevel(id) < MAX_RELIC_LEVEL);
    const isRelicOffer = sourceSize >= 8 && (hasOpenRelicSlot || hasUpgradable);
    const choices = pickRelicChoices(game.state.relics, 3, sourceTier, {
      allowRelics: isRelicOffer,
      relicLevels: game.state.relicLevels,
    });

    const titleEl = document.getElementById("relic-choice-title");
    const subEl = relicChoiceModal?.querySelector(".modal-subtitle");
    if (titleEl) {
      titleEl.textContent = isRelicOffer
        ? l === "en"
          ? "Choose a Relic"
          : "Yadigar Seç"
        : l === "en"
          ? "Choose a Reward"
          : "Ödül Seç";
    }
    if (subEl) {
      subEl.textContent = isRelicOffer
        ? l === "en"
          ? "Permanent effect (max 3 slots)"
          : "Kalıcı etki (maks. 3 slot)"
        : l === "en"
          ? "Valid for next board only"
          : "Sadece sonraki chunk için geçerli";
    }

    relicChoiceListEl.innerHTML = "";
    for (const item of choices) {
      const rarity = getRarityInfo(item.rarity);
      const isTemp = Boolean(item.isTempBuff);
      const title = isTemp ? item.name : t(l, `relic.${item.id}.name`);
      const desc = isTemp ? item.desc : t(l, `relic.${item.id}.desc`);
      const badgeLabel = isTemp
        ? (l === "en" ? "1 Board" : "1 Chunk")
        : item.isUpgrade
          ? `Lv.${item.nextLevel - 1}→${item.nextLevel}`
          : t(l, `rarity.${rarity.id}`);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `relic-card rarity-${rarity.id}`;
      btn.innerHTML = `
        <div class="relic-card-icon" aria-hidden="true">${item.icon}</div>
        <div class="relic-card-body">
          <div class="relic-card-head">
            <span class="relic-card-title">${title}</span>
            <span class="rarity-badge">${badgeLabel}</span>
          </div>
          <span class="relic-card-desc">${desc}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        const res = isTemp ? game.addTempBuff(item.id) : game.addRelic(item.id);
        activeChoiceModal = false;
        syncBodyVisibility();
        pulseTransition();
        onRelicPicked?.(isTemp ? item : getRelicById(item.id), res);
      });
      relicChoiceListEl.appendChild(btn);
    }
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function closeRelicChoice() {
    activeChoiceModal = false;
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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

    const l = lang();
    const { solvedChunks, chunkCount } = game.getStats();
    goSolved.textContent = `${solvedChunks}/${chunkCount} Board`;
    goMeta.textContent = `+${game.state.runMetaEarned || 0} ${l === "en" ? "Essence" : "Öz"}`;
    goDist.textContent = String(game.state.maxDist || 0);
    goCombo.textContent = `×${game.state.maxCombo || 0}`;
    goRecordPill.hidden = !game.state.runNewRecord;

    const runRegions = game.state.runDiscoveredRegions || [];
    goRegionsCount.textContent = `${runRegions.length} ${t(l, "home.regionWord")}`;
    goRegionsList.innerHTML = "";
    if (runRegions.length === 0) {
      const empty = document.createElement("span");
      empty.className = "report-empty";
      empty.textContent = t(l, "go.noRegions");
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
      empty.textContent = t(l, "go.noRelics");
      goRelicsList.appendChild(empty);
    } else {
      for (const rid of relics) {
        const relic = getRelicById(rid);
        if (!relic) continue;
        const rarity = getRarityInfo(relic.rarity);
        const chip = document.createElement("span");
        chip.className = `report-relic-chip rarity-${rarity.id}`;
        chip.textContent = `${relic.icon} ${t(l, `relic.${relic.id}.name`)}`;
        goRelicsList.appendChild(chip);
      }
    }

    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function closeEndModal() {
    activeEndModal = null;
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function syncStats() {
    const { solvedChunks } = game.getStats();
    const reg = game.getActiveRegionInfo();
    const sec = Math.max(0, Math.floor(game.state.elapsedSeconds || 0));
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    if (pauseRegionEl) pauseRegionEl.textContent = `${reg.icon} ${reg.name} · ${mm}:${ss}`;
    if (pStatHp) {
      pStatHp.textContent = game.state.mode === "free" ? "∞" : `${game.state.hp}/${game.state.maxHp}`;
    }
    if (pStatSolved) pStatSolved.textContent = String(solvedChunks);
    if (pStatRegions) {
      pStatRegions.textContent = `${(game.state.flags.discoveredRegions || []).length}/${REGIONS.length}`;
    }
    if (pStatGold) pStatGold.textContent = String(game.state.energy || 0);
    if (pauseBuffsEl) {
      const buffs = (game.state.tempBuffs || []).map((id) => getTempBuffById(id)).filter(Boolean);
      pauseBuffsEl.hidden = buffs.length === 0;
      pauseBuffsEl.innerHTML = buffs
        .map((b) => `<span class="pause-buff-chip">${b.icon} ${b.name}</span>`)
        .join("");
    }
    if (pauseNewConfirmBox) pauseNewConfirmBox.hidden = true;
    if (btnPauseNewTrigger) btnPauseNewTrigger.hidden = false;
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
    if (toggleAmbient) toggleAmbient.checked = Boolean(s.ambientEnabled);
    if (sliderVolume) {
      sliderVolume.value = String(s.volume ?? 70);
      sliderVolume.disabled = !s.soundEnabled;
      sliderVolume.closest(".setting-slider-row")?.classList.toggle("is-disabled", !s.soundEnabled);
    }
    if (volumeLabel) volumeLabel.textContent = `${s.volume ?? 70}%`;
    if (toggleHaptics) toggleHaptics.checked = Boolean(s.hapticsEnabled);
    if (toggleAutoDim) toggleAutoDim.checked = Boolean(s.autoDimDigits);
    if (toggleTimer) toggleTimer.checked = Boolean(s.showTimer);
    if (toggleErrors) toggleErrors.checked = Boolean(s.showErrors);
    if (toggleBgEffects) toggleBgEffects.checked = Boolean(s.bgEffects);
    if (resetConfirmBox) resetConfirmBox.hidden = true;
    if (btnResetAll) btnResetAll.hidden = false;
  }

  function buildTutorialVisual(stepId, hintText) {
    if (stepId === "sudoku") {
      return `
        <div class="tut-grid">
          <div class="tut-cell" data-fixed="true">4</div>
          <div class="tut-cell" data-fixed="true">7</div>
          <div class="tut-cell tut-tap-target" role="button" tabindex="0">?</div>
          <div class="tut-cell" data-fixed="true">2</div>
          <div class="tut-cell" data-fixed="true">9</div>
          <div class="tut-cell" data-fixed="true">1</div>
          <div class="tut-cell" data-fixed="true">8</div>
          <div class="tut-cell" data-fixed="true">3</div>
          <div class="tut-cell" data-fixed="true">6</div>
        </div>
        <div class="tut-hint">${hintText}</div>
      `;
    }
    if (stepId === "overlap") {
      return `
        <svg viewBox="0 0 180 116" width="176" height="114" aria-hidden="true">
          <rect x="14" y="8" width="76" height="76" rx="8" fill="rgba(30,41,59,0.9)" stroke="#38bdf8" stroke-width="2" />
          <rect x="90" y="32" width="76" height="76" rx="8" fill="rgba(30,41,59,0.7)" stroke="#60a5fa" stroke-width="2" stroke-dasharray="5 4" />
          <rect x="64" y="58" width="26" height="26" rx="4" fill="rgba(52,211,153,0.28)" stroke="#34d399" stroke-width="2.2" />
          <text x="77" y="75" text-anchor="middle" fill="#6ee7b7" font-size="11" font-weight="800">3×3</text>
          <text x="52" y="36" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="700">9×9</text>
          <text x="128" y="84" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="700">9×9</text>
        </svg>
        <div class="tut-hint">${hintText}</div>
      `;
    }
    if (stepId === "frontier") {
      return `
        <div class="tut-frontier-grid" aria-hidden="true">
          <div class="tut-node is-open">+</div>
          <div class="tut-node is-dim">🔒</div>
          <div class="tut-node is-open">+</div>
          <div class="tut-node is-dim">🔒</div>
          <div class="tut-node is-solved">✓</div>
          <div class="tut-node is-dim">🔒</div>
          <div class="tut-node is-open">+</div>
          <div class="tut-node is-dim">⌖</div>
          <div class="tut-node is-open">+</div>
        </div>
        <div class="tut-hint">${hintText}</div>
      `;
    }
    if (stepId === "biomes") {
      return `
        <div class="tut-biomes-preview">
          <span class="report-chip" style="--biome-color:#38bdf8">⚡ Zeus Zirvesi</span>
          <span class="report-chip" style="--biome-color:#ef4444">🔥 Hades Çukuru</span>
          <span class="report-chip" style="--biome-color:#06b6d4">🔱 Poseidon</span>
          <span class="report-chip" style="--biome-color:#10b981">🌲 Zümrüt Orman</span>
        </div>
        <div class="tut-hint">${hintText}</div>
      `;
    }
    const l = lang();
    return `
      <div class="tut-loop-grid">
        <div class="tut-loop-pill">${t(l, "tut.loop.hp")}</div>
        <div class="tut-loop-pill">${t(l, "tut.loop.milestone")}</div>
        <div class="tut-loop-pill">${t(l, "tut.loop.relic")}</div>
        <div class="tut-loop-pill">${t(l, "tut.loop.essence")}</div>
      </div>
      <div class="tut-hint">${hintText}</div>
    `;
  }

  function renderTutorialStep() {
    const lang = game.state.settings.language || "tr";
    const step = TUTORIAL_STEPS[tutorialStep];
    tutBadge.textContent = `${tutorialStep + 1}/${TUTORIAL_STEPS.length}`;
    tutTitle.textContent = t(lang, step.titleKey);
    tutText.textContent = t(lang, step.textKey);
    tutDemo.dataset.demo = step.id;
    tutDemo.innerHTML = buildTutorialVisual(step.id, t(lang, step.hintKey));
    tutPrevBtn.disabled = tutorialStep === 0;
    tutPrevBtn.textContent = t(lang, "tut.prev");
    tutNextBtn.textContent =
      tutorialStep === TUTORIAL_STEPS.length - 1 ? t(lang, "tut.start") : t(lang, "tut.next");

    if (tutDotsEl) {
      tutDotsEl.innerHTML = "";
      TUTORIAL_STEPS.forEach((_, idx) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = `tut-dot ${idx === tutorialStep ? "is-active" : ""}`;
        dot.setAttribute("role", "tab");
        dot.setAttribute("aria-selected", String(idx === tutorialStep));
        dot.setAttribute("aria-label", `${idx + 1}/${TUTORIAL_STEPS.length}`);
        dot.addEventListener("click", () => {
          tutorialStep = idx;
          renderTutorialStep();
        });
        tutDotsEl.appendChild(dot);
      });
    }
  }

  function openPause() {
    onResetInput?.();
    activeHome = false;
    activeMeta = false;
    activePause = true;
    activeSubModal = null;
    syncStats();
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function closePause() {
    activePause = false;
    activeSubModal = null;
    returnTarget = null;
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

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
    if (goMapCanvas) renderMapSilhouette(goMapCanvas, game);

    syncBodyVisibility();
    pulseTransition();
  }

  function handleEscape() {
    if (activeChoiceModal) {
      closeRelicChoice();
    } else if (activeDailyComplete) {
      closeDailyComplete();
    } else if (activeAchievements) {
      closeAchievements();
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
    closeHome();
    if (onStartNormal) onStartNormal();
    else if (!game.hasActiveRun()) onRestartRun?.();
  });
  btnHomeNew.addEventListener("click", () => {
    btnHomeNew.hidden = true;
    if (homeNewConfirmBox) homeNewConfirmBox.hidden = false;
  });
  btnHomeNewCancel?.addEventListener("click", () => {
    if (homeNewConfirmBox) homeNewConfirmBox.hidden = true;
    btnHomeNew.hidden = !game.hasActiveRun();
  });
  btnHomeNewConfirm?.addEventListener("click", () => {
    closeHome();
    onRestartRun?.();
  });
  // Backdrop click-to-close on non-critical modals
  const bindBackdropClose = (el, handler) => {
    el?.addEventListener("click", (e) => {
      if (e.target === el) handler();
    });
  };
  bindBackdropClose(pauseModal, closePause);
  bindBackdropClose(settingsModal, closeSubModal);
  bindBackdropClose(tutorialModal, closeSubModal);
  bindBackdropClose(relicsModal, closeSubModal);
  bindBackdropClose(atlasModal, closeAtlas);
  bindBackdropClose(achievementsModal, closeAchievements);
  bindBackdropClose(dailyCompleteModal, closeDailyComplete);
  bindBackdropClose(statsModal, closeStats);
  bindBackdropClose(metaModal, closeMetaShop);
  document.getElementById("btn-home-meta").addEventListener("click", () =>
    openMetaShop({ fromHome: true })
  );
  btnHomeAtlas?.addEventListener("click", openAtlas);
  document.getElementById("btn-atlas-close").addEventListener("click", closeAtlas);
  for (const tab of atlasTabs) {
    tab.addEventListener("click", () => {
      atlasFilter = tab.dataset.atlasFilter || "all";
      renderAtlasModal();
    });
  }
  for (const tab of relicTabs) {
    tab.addEventListener("click", () => {
      relicFilter = tab.dataset.relicFilter || "all";
      renderRelicsCatalog();
    });
  }
  document.getElementById("btn-home-stats").addEventListener("click", openStats);
  document.getElementById("btn-stats-close").addEventListener("click", closeStats);
  document.getElementById("btn-home-achievements").addEventListener("click", openAchievements);
  document.getElementById("btn-achievements-close")?.addEventListener("click", closeAchievements);
  document.getElementById("btn-daily-close")?.addEventListener("click", closeDailyComplete);
  document.getElementById("btn-daily-home")?.addEventListener("click", () => {
    closeDailyComplete();
    openHome();
  });
  document.getElementById("btn-daily-share")?.addEventListener("click", async () => {
    if (!activeDailyShareText) return;
    try {
      await navigator.clipboard.writeText(activeDailyShareText);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = activeDailyShareText;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
    }
    onToast?.(t(lang(), "daily.copied"));
  });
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
  btnModeDaily?.addEventListener("click", () => {
    closeHome();
    onStartDaily?.();
  });
  document.getElementById("btn-mode-free")?.addEventListener("click", () => {
    closeHome();
    onStartFree?.();
  });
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
  document.getElementById("btn-pause-close")?.addEventListener("click", closePause);
  document.getElementById("btn-pause-recenter")?.addEventListener("click", () => {
    closePause();
    onRecenter?.();
  });
  btnPauseNewTrigger?.addEventListener("click", () => {
    btnPauseNewTrigger.hidden = true;
    if (pauseNewConfirmBox) pauseNewConfirmBox.hidden = false;
  });
  btnPauseNewCancel?.addEventListener("click", () => {
    if (pauseNewConfirmBox) pauseNewConfirmBox.hidden = true;
    if (btnPauseNewTrigger) btnPauseNewTrigger.hidden = false;
  });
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
    if (sliderVolume) {
      sliderVolume.disabled = !toggleSound.checked;
      sliderVolume.closest(".setting-slider-row")?.classList.toggle("is-disabled", !toggleSound.checked);
    }
    onAmbientChange?.();
  });
  toggleAmbient?.addEventListener("change", () => {
    game.updateSettings({ ambientEnabled: toggleAmbient.checked });
    onAmbientChange?.();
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
    openDailyComplete,
    closeEndModal,
    openTutorialFirstVisit: () => openSubModal("tutorial", { fromHome: true }),
    handleEscape,
    isBlocked: () =>
      isTransitioning ||
      activeHome ||
      activeMeta ||
      activeAtlas ||
      activeAchievements ||
      activeDailyComplete ||
      activeStats ||
      activePause ||
      activeSubModal !== null ||
      activeChoiceModal ||
      activeEndModal !== null,
  };
}
