import { CHUNK_SIZE } from "./constants.js";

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

  addBtn("Satırı / Sütunu Tamamla", () => {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    const sel = game.state.selected;
    let targetRow = -1;
    let targetCol = -1;
    if (sel && sel.gx >= x0 && sel.gx < x0 + size && sel.gy >= y0 && sel.gy < y0 + size) {
      targetCol = sel.gx - x0;
      targetRow = sel.gy - y0;
    } else {
      for (let r = 0; r < size && targetRow === -1; r++) {
        for (let c = 0; c < size; c++) {
          const cell = game.getCell(x0 + c, y0 + r);
          if (cell && !cell.fixed && cell.value !== cell.solution) {
            targetRow = r;
            targetCol = c;
            break;
          }
        }
      }
    }
    if (targetRow === -1) {
      callbacks.onToast("DEV: Aktif chunk'ta doldurulacak boş hücre yok.");
      return;
    }

    const rowHasEmpty = Array.from({ length: size }, (_, c) => {
      const cell = game.getCell(x0 + c, y0 + targetRow);
      return cell && !cell.fixed && cell.value !== cell.solution;
    }).some(Boolean);

    let lastResult = null;
    const completedDigitsSet = new Set();
    const fillCell = (gx, gy) => {
      const cell = game.getCell(gx, gy);
      if (cell && !cell.fixed && cell.value !== cell.solution) {
        lastResult = game.setValue(gx, gy, cell.solution);
        for (const d of lastResult?.completedDigits || []) completedDigitsSet.add(d);
      }
    };

    if (rowHasEmpty) {
      for (let c = 0; c < size; c++) fillCell(x0 + c, y0 + targetRow);
      callbacks.onRowSweep?.(chunk, targetRow);
      callbacks.onToast(`DEV: Satır ${targetRow + 1} tamamlandı.`);
    } else {
      for (let r = 0; r < size; r++) fillCell(x0 + targetCol, y0 + r);
      callbacks.onColSweep?.(chunk, targetCol);
      callbacks.onToast(`DEV: Sütun ${targetCol + 1} tamamlandı.`);
    }

    callbacks.onRefresh();
    if (completedDigitsSet.size > 0 && !(lastResult?.newlySolved?.length > 0)) {
      for (const d of completedDigitsSet) callbacks.onDigitComplete?.(d);
    }
    if (lastResult?.newlySolved?.length > 0) {
      for (const s of lastResult.newlySolved) callbacks.onChunkSolved?.(s);
      if (lastResult.offerRelic) callbacks.onOpenRelicChoice(lastResult.rewardSourceTier, lastResult.rewardSourceSize);
    }
  });

  addBtn("Sayıyı Tamamla", () => {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    const sel = game.state.selected;
    const remaining = game.getDigitRemainingCountsInActiveChunk();
    let digit = 0;
    if (sel) {
      const cell = game.getCell(sel.gx, sel.gy);
      const candidate = cell ? cell.value || cell.solution : 0;
      if (candidate >= 1 && candidate <= size && remaining[candidate] > 0) {
        digit = candidate;
      }
    }
    if (!digit) {
      for (let d = 1; d <= size; d++) {
        if (remaining[d] > 0) {
          digit = d;
          break;
        }
      }
    }
    if (!digit) {
      callbacks.onToast("DEV: Tüm sayılar zaten tamamlandı.");
      return;
    }

    let lastResult = null;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = game.getCell(x0 + c, y0 + r);
        if (cell && !cell.fixed && cell.solution === digit && cell.value !== digit) {
          lastResult = game.setValue(x0 + c, y0 + r, digit);
        }
      }
    }
    callbacks.onRefresh();
    callbacks.onDigitComplete?.(digit);
    callbacks.onToast(`DEV: [${digit}] sayısı tamamlandı!`);
    if (lastResult?.newlySolved?.length > 0) {
      for (const s of lastResult.newlySolved) callbacks.onChunkSolved?.(s);
      if (lastResult.offerRelic) callbacks.onOpenRelicChoice(lastResult.rewardSourceTier, lastResult.rewardSourceSize);
    }
  });

  function revealActiveChunk() {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    let lastResult = null;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = game.getCell(x0 + c, y0 + r);
        if (cell && !cell.fixed && cell.value !== cell.solution) {
          lastResult = game.setValue(x0 + c, y0 + r, cell.solution);
        }
      }
    }
    callbacks.onChunkSolved?.(chunk);
    callbacks.onRefresh();
    if (lastResult?.newlySolved?.length > 0) {
      if (lastResult.offerRelic) callbacks.onOpenRelicChoice(lastResult.rewardSourceTier, lastResult.rewardSourceSize);
      callbacks.onToast(
        lastResult.offerRelic
          ? `DEV: ${chunk.size}×${chunk.size} tamamlandı — ödül seç!`
          : `DEV: ${chunk.size}×${chunk.size} tamamlandı (ödül sadece 6×6+ chunk'larda).`
      );
    } else {
      callbacks.onToast("DEV: Bölge zaten tamamlanmış.");
    }
  }

  addBtn("Bölgeyi Keşfet (R)", revealActiveChunk);

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== "r" && e.key !== "R") return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) {
      return;
    }
    e.preventDefault();
    revealActiveChunk();
  });

  addBtn("Yanlış (-1 Can)", () => {
    const chunk = findTargetChunk();
    if (!chunk) return;
    callbacks.onClosePauseForTest();
    const size = chunk.size || CHUNK_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    let target = null;
    for (let r = 0; r < size && !target; r++) {
      for (let c = 0; c < size && !target; c++) {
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
    const wrong = target.cell.solution === 1 ? Math.min(2, size) : 1;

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

  addBtn("10 Chunk Aç", () => {
    callbacks.onClosePauseForTest();
    let opened = 0;
    let repaired = 0;
    let failed = 0;
    let lastChunk = null;

    const countExistingDiagonalNeighbors = (cx, cy) => {
      let n = 0;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        if (game.state.chunks.has(`${cx + dx},${cy + dy}`)) n++;
      }
      return n;
    };

    const solveChunkSilently = (chunk) => {
      if (!chunk || chunk.solved) return;
      const size = chunk.size || CHUNK_SIZE;
      const x0 = chunk.x0;
      const y0 = chunk.y0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const cell = game.getCell(x0 + c, y0 + r);
          if (cell && !cell.fixed && cell.value !== cell.solution) {
            game.setValue(x0 + c, y0 + r, cell.solution);
          }
        }
      }
    };

    for (let i = 0; i < 10; i++) {
      // Ensure we have an expansion token by solving any unsolved chunks first
      for (const chunk of game.state.chunks.values()) {
        if (!chunk.solved) solveChunkSilently(chunk);
      }

      const slots = game.getUnlockedSlots();
      if (slots.length === 0) break;

      // Prefer multi-corner merge slots (2+ existing diagonal neighbors) to stress-test solver
      slots.sort(
        (a, b) =>
          countExistingDiagonalNeighbors(b.cx, b.cy) -
          countExistingDiagonalNeighbors(a.cx, a.cy)
      );
      const bestCount = countExistingDiagonalNeighbors(slots[0].cx, slots[0].cy);
      const topSlots = slots.filter(
        (s) => countExistingDiagonalNeighbors(s.cx, s.cy) === bestCount
      );
      const pick = topSlots[Math.floor(Math.random() * topSlots.length)];

      const res = game.addChunk(pick.cx, pick.cy, pick);
      if (res.ok) {
        opened++;
        if (res.repaired) repaired++;
        lastChunk = res.chunk;
        callbacks.onChunkSolved?.(res.chunk);
      } else {
        failed++;
      }
    }

    if (lastChunk) {
      camera.animateToChunk(lastChunk.cx, lastChunk.cy, {
        fit: true,
        rect: lastChunk,
        onUpdate: callbacks.onRender,
      });
    }
    callbacks.onRefresh();
    const parts = [`DEV: ${opened} yeni chunk açıldı`];
    if (repaired > 0) parts.push(`${repaired} fallback onarım`);
    if (failed > 0) parts.push(`${failed} hata`);
    parts.push(`toplam: ${game.state.chunks.size}`);
    callbacks.onToast(parts.join(" · "));
  });

  section.append(heading, grid);
  container.appendChild(section);
}
