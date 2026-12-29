import { CHUNK_SIZE, STEP } from "./constants.js";

const THEME_ORDER = ["slate", "ocean", "light"];

/**
 * Only mounts the DEV section on local 10.* network hosts.
 * On all other domains, nothing is added to the DOM.
 */
export function mountDevSection(container, { game, camera, callbacks }) {
  if (!container || typeof window === "undefined") return;
  if (!window.location.hostname.startsWith("10.")) return;

  const section = document.createElement("section");
  section.className = "dev-section";
  section.setAttribute("aria-label", "Geliştirici araçları");

  const heading = document.createElement("h3");
  heading.className = "dev-heading";
  heading.textContent = "DEV";

  const grid = document.createElement("div");
  grid.className = "dev-grid";

  function addBtn(label, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dev-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    grid.appendChild(btn);
    return btn;
  }

  function findTargetChunk() {
    const sel = game.state.selected;
    if (sel) {
      const owners = game.getChunksContainingCell(sel.gx, sel.gy);
      const unsolved = owners.find((c) => !c.solved);
      if (unsolved) return unsolved;
    }
    for (const chunk of game.state.chunks.values()) {
      if (!chunk.solved) return chunk;
    }
    return game.state.chunks.values().next().value || null;
  }

  addBtn("Tema Önizle", () => {
    const current = game.getActiveTheme();
    const next = THEME_ORDER[(THEME_ORDER.indexOf(current) + 1) % THEME_ORDER.length];
    game.state.devPreviewTheme = next === game.state.settings.theme ? null : next;
    callbacks.onThemeChange(next);
    callbacks.onToast(`DEV önizleme teması: ${next}`);
  });

  const btnGhosts = addBtn("", () => {
    game.state.devPreviewGhosts = !game.state.devPreviewGhosts;
    updateGhostLabel();
    callbacks.onRender();
    callbacks.onToast(
      game.state.devPreviewGhosts
        ? "DEV: Komşu yuvalar geçici olarak gösteriliyor."
        : "DEV: Komşu önizleme kapatıldı."
    );
  });
  const updateGhostLabel = () => {
    btnGhosts.textContent = game.state.devPreviewGhosts
      ? "Komşu Önizleme: Açık"
      : "Komşu Önizle";
    btnGhosts.classList.toggle("is-active", game.state.devPreviewGhosts);
  };
  updateGhostLabel();

  addBtn("Kamera Testi", () => {
    callbacks.onClosePauseForTest();
    camera.animateToChunk(1, 1, {
      fit: false,
      duration: 360,
      onUpdate: callbacks.onRender,
      onDone: () => {
        setTimeout(() => {
          camera.animateToChunk(0, 0, {
            fit: true,
            duration: 360,
            onUpdate: callbacks.onRender,
          });
        }, 280);
      },
    });
    callbacks.onToast("DEV: Kamera geçiş testi çalıştı.");
  });

  addBtn("Bildirim Testi", () => {
    callbacks.onToast("DEV: Test bildirimi başarılı.");
  });

  addBtn("Parçayı Çöz", () => {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const x0 = chunk.cx * STEP;
    const y0 = chunk.cy * STEP;
    let lastResult = null;
    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
        const cell = game.getCell(x0 + c, y0 + r);
        if (cell && !cell.fixed && cell.value !== cell.solution) {
          lastResult = game.setValue(x0 + c, y0 + r, cell.solution);
        }
      }
    }
    callbacks.onRefresh();
    if (lastResult?.triggerVictory) {
      callbacks.onOpenVictory();
    } else if (lastResult?.newlySolved?.length > 0) {
      callbacks.onOpenRelicChoice();
      callbacks.onToast(
        chunk.isBoss
          ? `DEV: Boss parça çözüldü (+${lastResult?.reward || 150} Enerji)`
          : "DEV: Parça çözüldü — bir yadigar seç!"
      );
    }
  });

  addBtn("Yanlış (-1 Can)", () => {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const x0 = chunk.cx * STEP;
    const y0 = chunk.cy * STEP;
    let target = null;
    for (let r = 0; r < CHUNK_SIZE && !target; r++) {
      for (let c = 0; c < CHUNK_SIZE && !target; c++) {
        const cell = game.getCell(x0 + c, y0 + r);
        if (cell && !cell.fixed && cell.value !== cell.solution) {
          target = { gx: x0 + c, gy: y0 + r, cell };
        }
      }
    }
    if (!target) {
      callbacks.onToast("DEV: Hata yapılacak boş hücre yok.");
      return;
    }
    const wrong =
      target.cell.value === target.cell.solution || target.cell.value === 0
        ? target.cell.solution === 9
          ? 1
          : target.cell.solution + 1
        : target.cell.value === 9
          ? target.cell.solution === 1
            ? 2
            : 1
          : target.cell.value + 1 === target.cell.solution
            ? target.cell.value === 8
              ? 1
              : target.cell.value + 2
            : target.cell.value + 1;

    game.state.selected = { gx: target.gx, gy: target.gy };
    const res = game.setValue(target.gx, target.gy, wrong);
    callbacks.onRefresh();
    if (res.triggerGameOver) {
      callbacks.onOpenGameOver();
    } else {
      callbacks.onToast(`DEV: Yanlış hamle (-1 Can: ${game.state.hp}/${game.state.maxHp})`);
    }
  });

  addBtn("Boss Chunk Aç", () => {
    callbacks.onClosePauseForTest();
    let boss = null;
    for (const c of game.state.chunks.values()) {
      if (c.isBoss) boss = c;
    }
    if (!boss) {
      for (let i = 1; i <= 10 && game.state.chunks.size < 5; i++) {
        const res = game.addChunk(i, i);
        if (res.ok && res.chunk.isBoss) boss = res.chunk;
      }
    }
    if (boss) {
      camera.animateToChunk(boss.cx, boss.cy, { fit: false, onUpdate: callbacks.onRender });
      callbacks.onRefresh();
      callbacks.onToast(`DEV: ${boss.index}. Bölge (★ BOSS) açıldı!`);
    } else {
      callbacks.onToast("DEV: Boss chunk oluşturulamadı.");
    }
  });

  addBtn("Victory Testi", () => {
    callbacks.onOpenVictory();
  });

  addBtn("Game Over Testi", () => {
    callbacks.onOpenGameOver();
  });

  addBtn("Yadigar Seç", () => {
    callbacks.onOpenRelicChoice();
  });

  addBtn("+100 Öz", () => {
    game.grantMetaCurrency(100);
    callbacks.onToast(`DEV: +100 Öz (Toplam: ✧${game.state.flags.metaCurrency})`);
  });

  section.append(heading, grid);
  container.appendChild(section);
}
