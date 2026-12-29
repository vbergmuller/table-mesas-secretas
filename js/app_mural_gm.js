/* ==========================================================================
   GUERRAS SECRETAS — MURAL DE EXPOSIÇÕES & SALA DO MESTRE (LUPI)
   • Mural: Colagem Editorial + Quadro Livre 2D (1 única escrita no pointerup)
   • Spotlight em tela cheia sincronizado para todos os jogadores
   • Sala do Mestre: Permissões individuais/global das fichas, Monitor dos 5
     Heróis, Presença Online, Log da Sessão e Backup/Restauração (.json)
   ========================================================================== */
(function () {
  "use strict";

  const D = window.DoomData;
  const A = window.DoomApp;
  if (!D || !A) return;

  const esc = D.escapeHtml;
  const S = A.state;

  const DEFAULT_BOARDS = [
    { id: "geral", name: "Geral", order: 1 },
    { id: "pistas", name: "Pistas & Relíquias", order: 2 },
    { id: "locais", name: "Personagens & Locais", order: 3 }
  ];

  const CANVAS = {
    zoom: 1,
    panX: 36,
    panY: 28,
    panning: null,
    dragging: null,
    resizing: null
  };

  /* ------------------------------------------------------------------------
     1. MURAL DE EXPOSIÇÕES DO MESTRE (COLAGEM EDITORIAL + QUADRO LIVRE 2D)
     ------------------------------------------------------------------------ */
  function getSortedBoards() {
    const map = S.muralBoards || {};
    const list = Object.values(map);
    if (!list.length) return DEFAULT_BOARDS;
    return list.sort((a, b) => (a.order || 99) - (b.order || 99));
  }

  async function ensureDefaultBoards() {
    if (!A.isGM()) return;
    if (Object.keys(S.muralBoards || {}).length > 0) return;
    for (const b of DEFAULT_BOARDS) {
      S.muralBoards[b.id] = { ...b, createdAt: Date.now() };
      if (A.cloud.ready) {
        try {
          await A.cloud.fs.setDoc(A.getDocRef("boards", b.id), S.muralBoards[b.id], { merge: true });
        } catch (e) {}
      }
    }
    A.saveLocalCache();
  }

  async function saveMuralItem(item) {
    S.muralItems[item.id] = item;
    A.saveLocalCache();
    renderMuralView();
    if (!A.cloud.ready) return;
    try {
      await A.cloud.fs.setDoc(A.getDocRef("board_items", item.id), item, { merge: true });
    } catch (err) {
      console.error("Erro ao salvar item no Mural:", err);
    }
  }

  async function deleteMuralItem(itemId) {
    delete S.muralItems[itemId];
    A.saveLocalCache();
    renderMuralView();
    if (!A.cloud.ready) return;
    try {
      await A.cloud.fs.deleteDoc(A.getDocRef("board_items", itemId));
    } catch (e) {}
  }

  async function pushSpotlight(item) {
    if (!A.isGM()) return;
    const now = Date.now();
    S.spotlight = item ? { itemId: item.id, by: S.sessionUser.username, at: now } : null;
    S.lastSpotlightAt = now;
    if (item) A.openSpotlight(item, true);
    else A.closeSpotlight();

    if (A.cloud.ready) {
      try {
        await A.cloud.fs.setDoc(
          A.getDocRef("board_state", "main"),
          item
            ? { spotlightItemId: item.id, spotlightBoardId: item.boardId || S.activeBoardId, spotlightBy: S.sessionUser.username, spotlightAt: now }
            : { spotlightItemId: null, spotlightAt: now },
          { merge: true }
        );
      } catch (e) {}
    }
    if (item) {
      A.logEvent("mural", `Lupi expôs "${item.title || "Imagem"}" em tela cheia para todos`);
      A.showToast("Exposição enviada em tela cheia para todos os jogadores!");
    } else {
      A.showToast("Exposição em tela cheia encerrada.");
    }
    renderMuralView();
  }

  function renderMuralView() {
    if (!S.sessionUser) return;
    const gm = A.isGM();
    const boards = getSortedBoards();
    if (!boards.some((b) => b.id === S.activeBoardId)) {
      S.activeBoardId = boards[0].id;
    }

    const tabsEl = document.getElementById("muralBoardTabs");
    tabsEl.innerHTML =
      boards
        .map(
          (b) =>
            `<button type="button" class="mural-tab-btn${b.id === S.activeBoardId ? " active" : ""}" data-board-id="${esc(b.id)}">${esc(b.name)}</button>`
        )
        .join("") +
      (gm ? `<button type="button" class="btn-ghost-sm" id="muralNewBoardBtn">+ Quadro</button>` : "");

    tabsEl.querySelectorAll("[data-board-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.activeBoardId = btn.dataset.boardId;
        renderMuralView();
      });
    });
    const newB = tabsEl.querySelector("#muralNewBoardBtn");
    if (newB) newB.addEventListener("click", openNewBoardModal);

    const actsEl = document.getElementById("muralActionsRow");
    actsEl.innerHTML = `
      <button type="button" class="btn-outline-emerald" id="muralSwitchModeBtn">
        ${S.muralViewMode === "gallery" ? "▦ Quadro Livre 2D" : "▤ Colagem Editorial"}
      </button>
      ${
        gm
          ? `<button type="button" class="btn-solid-emerald" id="muralAddImgBtn">+ Expor Imagem</button>
             <button type="button" class="btn-solid-emerald" id="muralAddNoteBtn">+ Expor Nota</button>
             ${S.spotlight ? `<button type="button" class="btn-ghost-sm is-danger" id="muralEndSpotBtn">Encerrar Revelação</button>` : ""}`
          : ""
      }
    `;

    actsEl.querySelector("#muralSwitchModeBtn").addEventListener("click", () => {
      S.muralViewMode = S.muralViewMode === "gallery" ? "canvas" : "gallery";
      renderMuralView();
    });
    const addImg = actsEl.querySelector("#muralAddImgBtn");
    if (addImg) addImg.addEventListener("click", () => openMuralItemModal("image", null));
    const addNote = actsEl.querySelector("#muralAddNoteBtn");
    if (addNote) addNote.addEventListener("click", () => openMuralItemModal("note", null));
    const endSpot = actsEl.querySelector("#muralEndSpotBtn");
    if (endSpot) endSpot.addEventListener("click", () => pushSpotlight(null));

    const items = Object.values(S.muralItems || {})
      .filter((it) => (it.boardId || "geral") === S.activeBoardId)
      .filter((it) => gm || !it.hiddenFromPlayers)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const galleryWrap = document.getElementById("muralGalleryWrap");
    const canvasShell = document.getElementById("muralCanvasShell");

    galleryWrap.classList.toggle("view-hidden", S.muralViewMode !== "gallery");
    canvasShell.classList.toggle("view-hidden", S.muralViewMode !== "canvas");

    if (S.muralViewMode === "gallery") {
      renderMuralGallery(galleryWrap, items, gm);
    } else {
      renderMuralCanvas(items, gm);
    }
  }

  function renderMuralGallery(wrap, items, gm) {
    if (!items.length) {
      wrap.innerHTML = `
        <div style="column-span:all; text-align:center; padding:64px 20px; color:var(--ink-muted); border:1px dashed var(--line-gold); background:rgba(10,18,13,0.65);">
          <div class="eyebrow-rune" style="margin-bottom:8px;">QUADRO VAZIO</div>
          <p style="margin:0; font-family:var(--font-serif); font-size:20px; font-style:italic;">
            ${gm ? 'Clique em "+ Expor Imagem" ou "+ Expor Nota" acima para revelar pistas e artes aos jogadores.' : "O Mestre ainda não expôs nenhum registro neste quadro."}
          </p>
        </div>`;
      return;
    }

    wrap.innerHTML = items
      .map((it) => {
        const hasImg = it.kind === "image" && it.imageUrl;
        return `
          <article class="mural-exhibit-card${it.hiddenFromPlayers ? " is-hidden-gm" : ""}">
            ${
              hasImg
                ? `<div class="mural-card-media" data-zoom-item="${esc(it.id)}">
                     <img src="${esc(it.imageUrl)}" alt="${esc(it.title || "")}" loading="lazy" />
                   </div>`
                : ""
            }
            <div class="mural-card-body">
              <div class="mural-card-kicker">
                <span class="tag-pill is-gold">${it.kind === "image" ? "IMAGEM" : "DOSSIÊ / NOTA"}</span>
                ${it.hiddenFromPlayers ? `<span class="tag-pill is-trouble">OCULTO DOS JOGADORES</span>` : ""}
              </div>
              ${it.title ? `<h3 class="mural-card-title">${esc(it.title)}</h3>` : ""}
              ${it.text ? `<p class="mural-card-text">${esc(it.text)}</p>` : ""}
              <div class="mural-card-foot">
                <button type="button" class="btn-ghost-sm" data-zoom-item="${esc(it.id)}">⤢ Ampliar</button>
                ${
                  gm
                    ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">
                         <button type="button" class="btn-solid-emerald" style="padding:4px 9px; font-size:11px;" data-spot-item="${esc(it.id)}">✦ Expor p/ Todos</button>
                         <button type="button" class="btn-ghost-sm" data-hide-item="${esc(it.id)}">${it.hiddenFromPlayers ? "Revelar" : "Ocultar"}</button>
                         <button type="button" class="btn-ghost-sm" data-edit-item="${esc(it.id)}">✎</button>
                         <button type="button" class="btn-ghost-sm is-danger" data-del-item="${esc(it.id)}">×</button>
                       </div>`
                    : ""
                }
              </div>
            </div>
          </article>`;
      })
      .join("");

    wrap.querySelectorAll("[data-zoom-item]").forEach((el) => {
      el.addEventListener("click", () => {
        const it = S.muralItems[el.dataset.zoomItem];
        if (it) A.openSpotlight(it, false);
      });
    });
    wrap.querySelectorAll("[data-spot-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = S.muralItems[btn.dataset.spotItem];
        if (it) pushSpotlight(it);
      });
    });
    wrap.querySelectorAll("[data-hide-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = S.muralItems[btn.dataset.hideItem];
        if (!it) return;
        saveMuralItem({ ...it, hiddenFromPlayers: !it.hiddenFromPlayers, updatedAt: Date.now() });
      });
    });
    wrap.querySelectorAll("[data-edit-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = S.muralItems[btn.dataset.editItem];
        if (it) openMuralItemModal(it.kind || "note", it);
      });
    });
    wrap.querySelectorAll("[data-del-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!window.confirm("Remover este item do Mural?")) return;
        deleteMuralItem(btn.dataset.delItem);
      });
    });
  }

  /* Quadro Livre 2D — arraste/redimensionamento 100% local, 1 única escrita no pointerup */
  function applyCanvasTransform() {
    const stage = document.getElementById("muralCanvasStage");
    const lbl = document.getElementById("muralZoomVal");
    if (stage) stage.style.transform = `translate(${CANVAS.panX}px, ${CANVAS.panY}px) scale(${CANVAS.zoom})`;
    if (lbl) lbl.textContent = `${Math.round(CANVAS.zoom * 100)}%`;
  }

  function renderMuralCanvas(items, gm) {
    const stage = document.getElementById("muralCanvasStage");
    if (!stage) return;
    applyCanvasTransform();

    stage.innerHTML = items
      .map((it, idx) => {
        const x = typeof it.x === "number" ? it.x : 40 + (idx % 4) * 330;
        const y = typeof it.y === "number" ? it.y : 40 + Math.floor(idx / 4) * 310;
        const w = typeof it.width === "number" ? it.width : 300;
        const z = typeof it.zIndex === "number" ? it.zIndex : idx + 1;
        return `
          <div class="canvas-item${it.hiddenFromPlayers ? " is-hidden-gm" : ""}" data-citem="${esc(it.id)}" style="left:${x}px; top:${y}px; width:${w}px; z-index:${z};">
            ${it.kind === "image" && it.imageUrl ? `<img src="${esc(it.imageUrl)}" alt="" />` : ""}
            <div style="padding:10px 12px;">
              ${it.title ? `<div style="font-family:var(--font-display); font-size:14px; color:var(--ink-bright); margin-bottom:4px;">${esc(it.title)}</div>` : ""}
              ${it.text ? `<div style="font-size:12px; color:var(--ink-main); line-height:1.45; white-space:pre-wrap;">${esc(it.text)}</div>` : ""}
              <div style="display:flex; gap:5px; margin-top:8px;">
                <button type="button" class="btn-ghost-sm" data-czoom="${esc(it.id)}">⤢</button>
                ${gm ? `<button type="button" class="btn-ghost-sm" data-cspot="${esc(it.id)}">✦ Expor</button>` : ""}
              </div>
            </div>
            ${gm ? `<div class="canvas-resize-handle" data-cresize="${esc(it.id)}"></div>` : ""}
          </div>`;
      })
      .join("");

    stage.querySelectorAll("[data-czoom]").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const it = S.muralItems[b.dataset.czoom];
        if (it) A.openSpotlight(it, false);
      });
    });
    stage.querySelectorAll("[data-cspot]").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const it = S.muralItems[b.dataset.cspot];
        if (it) pushSpotlight(it);
      });
    });
  }

  function bindCanvasInteractions() {
    const vp = document.getElementById("muralCanvasViewport");
    if (!vp) return;

    vp.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const resH = e.target.closest("[data-cresize]");
      if (resH && A.isGM()) {
        const id = resH.dataset.cresize;
        const el = resH.closest(".canvas-item");
        const it = S.muralItems[id];
        if (el && it) {
          CANVAS.resizing = { id, el, startX: e.clientX, origW: parseFloat(el.style.width) || 300, w: parseFloat(el.style.width) || 300 };
          e.preventDefault();
          return;
        }
      }
      const cardEl = e.target.closest("[data-citem]");
      if (cardEl && A.isGM()) {
        const id = cardEl.dataset.citem;
        CANVAS.dragging = {
          id,
          el: cardEl,
          startX: e.clientX,
          startY: e.clientY,
          origX: parseFloat(cardEl.style.left) || 0,
          origY: parseFloat(cardEl.style.top) || 0,
          x: parseFloat(cardEl.style.left) || 0,
          y: parseFloat(cardEl.style.top) || 0,
          moved: false
        };
        cardEl.style.zIndex = String(Date.now() % 100000);
        e.preventDefault();
        return;
      }
      CANVAS.panning = { startX: e.clientX, startY: e.clientY, origX: CANVAS.panX, origY: CANVAS.panY };
      vp.classList.add("is-panning");
    });

    window.addEventListener("pointermove", (e) => {
      if (CANVAS.resizing) {
        const dx = (e.clientX - CANVAS.resizing.startX) / CANVAS.zoom;
        CANVAS.resizing.w = Math.max(200, Math.min(680, Math.round(CANVAS.resizing.origW + dx)));
        CANVAS.resizing.el.style.width = `${CANVAS.resizing.w}px`;
        return;
      }
      if (CANVAS.dragging) {
        const dx = (e.clientX - CANVAS.dragging.startX) / CANVAS.zoom;
        const dy = (e.clientY - CANVAS.dragging.startY) / CANVAS.zoom;
        if (Math.abs(dx) + Math.abs(dy) > 3) CANVAS.dragging.moved = true;
        CANVAS.dragging.x = Math.max(0, Math.round(CANVAS.dragging.origX + dx));
        CANVAS.dragging.y = Math.max(0, Math.round(CANVAS.dragging.origY + dy));
        CANVAS.dragging.el.style.left = `${CANVAS.dragging.x}px`;
        CANVAS.dragging.el.style.top = `${CANVAS.dragging.y}px`;
        return;
      }
      if (CANVAS.panning) {
        CANVAS.panX = CANVAS.panning.origX + (e.clientX - CANVAS.panning.startX);
        CANVAS.panY = CANVAS.panning.origY + (e.clientY - CANVAS.panning.startY);
        applyCanvasTransform();
      }
    });

    window.addEventListener("pointerup", () => {
      if (CANVAS.resizing) {
        const r = CANVAS.resizing;
        CANVAS.resizing = null;
        const it = S.muralItems[r.id];
        if (it && r.w !== r.origW) saveMuralItem({ ...it, width: r.w, updatedAt: Date.now() });
      }
      if (CANVAS.dragging) {
        const d = CANVAS.dragging;
        CANVAS.dragging = null;
        const it = S.muralItems[d.id];
        if (it && d.moved) {
          saveMuralItem({ ...it, x: d.x, y: d.y, zIndex: parseInt(d.el.style.zIndex, 10) || 10, updatedAt: Date.now() });
        }
      }
      if (CANVAS.panning) {
        CANVAS.panning = null;
        vp.classList.remove("is-panning");
      }
    });

    document.getElementById("muralZoomInBtn").addEventListener("click", () => {
      CANVAS.zoom = Math.min(2, +(CANVAS.zoom + 0.15).toFixed(2));
      applyCanvasTransform();
    });
    document.getElementById("muralZoomOutBtn").addEventListener("click", () => {
      CANVAS.zoom = Math.max(0.45, +(CANVAS.zoom - 0.15).toFixed(2));
      applyCanvasTransform();
    });
    document.getElementById("muralZoomResetBtn").addEventListener("click", () => {
      CANVAS.zoom = 1;
      CANVAS.panX = 36;
      CANVAS.panY = 28;
      applyCanvasTransform();
    });
  }

  function openNewBoardModal() {
    if (!A.isGM()) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <label class="field-lbl">Nome do Novo Quadro
        <input type="text" id="nbName" class="editorial-input" maxlength="36" placeholder="Ex: Mapas de Battleworld, Vilões…" />
      </label>`;

    A.openModal({
      eyebrow: "MURAL DE DOOMSTADT",
      title: "CRIAR NOVO QUADRO",
      bodyEl: wrap,
      actions: [
        {
          label: "Criar Quadro",
          onClick: async () => {
            const name = (wrap.querySelector("#nbName").value || "").trim();
            if (!name) return A.showToast("Informe o nome do quadro.");
            const id = `brd_${Date.now().toString(36)}`;
            const rec = { id, name, order: getSortedBoards().length + 1, createdAt: Date.now() };
            S.muralBoards[id] = rec;
            S.activeBoardId = id;
            A.saveLocalCache();
            if (A.cloud.ready) {
              try { await A.cloud.fs.setDoc(A.getDocRef("boards", id), rec); } catch (e) {}
            }
            A.closeModal();
            renderMuralView();
            A.showToast(`Quadro "${name}" criado!`);
          }
        },
        { label: "Cancelar", secondary: true, onClick: A.closeModal }
      ]
    });
  }

  function openMuralItemModal(kind = "image", existing = null) {
    if (!A.isGM()) return;
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "12px";

    wrap.innerHTML = `
      <label class="field-lbl">Título
        <input type="text" id="miTitle" class="editorial-input" maxlength="80" value="${esc(existing ? existing.title || "" : "")}" placeholder="Ex: Decreto de Doomstadt, Mapa do Setor 4…" />
      </label>
      ${
        kind === "image"
          ? `<label class="field-lbl">URL da Imagem (https://… ou ./mural/… ou ./images/…)
               <input type="text" id="miUrl" class="editorial-input" maxlength="500" value="${esc(existing ? existing.imageUrl || "" : "")}" placeholder="https://... ou ./mural/pista.png" />
             </label>
             <div>
               <span class="eyebrow-rune" style="margin-bottom:6px;">OU ESCOLHA UMA ARTE DA PASTA ./images/</span>
               <div class="art-quick-picks">
                 ${D.CURATED_MURAL_ART.map(
                   (art) => `<button type="button" class="art-pick-btn" data-art-url="${esc(art.url)}" title="${esc(art.label)}" style="background-image:url('${esc(art.url)}')"></button>`
                 ).join("")}
               </div>
             </div>
             <div id="miPreview" style="text-align:center;"></div>`
          : ""
      }
      <label class="field-lbl">${kind === "image" ? "Legenda / Contexto (opcional)" : "Texto da Nota / Dossiê"}
        <textarea id="miText" class="editorial-textarea" rows="4" maxlength="1200">${esc(existing ? existing.text || "" : "")}</textarea>
      </label>
      <label style="display:inline-flex; align-items:center; gap:8px; font-size:12.5px; color:var(--ink-main); cursor:pointer;">
        <input type="checkbox" id="miHidden" ${existing && existing.hiddenFromPlayers ? "checked" : ""} />
        <span>Manter oculto dos jogadores por enquanto (só Lupi vê)</span>
      </label>
    `;

    if (kind === "image") {
      const urlIn = wrap.querySelector("#miUrl");
      const prev = wrap.querySelector("#miPreview");
      const updatePrev = () => {
        const clean = D.sanitizeUrl(urlIn.value);
        prev.innerHTML = clean
          ? `<img src="${esc(clean)}" alt="Prévia" style="max-height:180px; max-width:100%; border:1px solid var(--line-gold);" />`
          : `<span style="font-size:11.5px; color:var(--ink-dim);">Sem imagem selecionada (base64 não é aceito; use link https:// ou caminho ./mural/...).</span>`;
      };
      urlIn.addEventListener("input", updatePrev);
      wrap.querySelectorAll("[data-art-url]").forEach((btn) => {
        btn.addEventListener("click", () => {
          urlIn.value = btn.dataset.artUrl;
          updatePrev();
        });
      });
      updatePrev();
    }

    A.openModal({
      eyebrow: `MURAL · ${S.activeBoardId.toUpperCase()}`,
      title: existing ? "EDITAR ITEM DO MURAL" : kind === "image" ? "EXPOR IMAGEM NO MURAL" : "EXPOR NOTA / DOSSIÊ",
      bodyEl: wrap,
      actions: [
        {
          label: existing ? "Salvar Alterações" : "Publicar no Mural",
          onClick: async () => {
            const title = (wrap.querySelector("#miTitle").value || "").trim();
            const text = (wrap.querySelector("#miText").value || "").trim();
            const hidden = Boolean(wrap.querySelector("#miHidden").checked);
            const imageUrl = kind === "image" ? D.sanitizeUrl(wrap.querySelector("#miUrl").value) : "";
            if (kind === "image" && !imageUrl) return A.showToast("Informe um link https:// ou caminho ./mural/… válido.");
            if (kind === "note" && !title && !text) return A.showToast("Escreva um título ou texto para a nota.");

            const id = existing ? existing.id : `itm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
            const existingCount = Object.values(S.muralItems || {}).filter((x) => (x.boardId || "geral") === S.activeBoardId).length;
            const rec = {
              id,
              boardId: existing ? existing.boardId || S.activeBoardId : S.activeBoardId,
              kind,
              title,
              text,
              imageUrl,
              hiddenFromPlayers: hidden,
              x: existing && typeof existing.x === "number" ? existing.x : 40 + (existingCount % 4) * 330,
              y: existing && typeof existing.y === "number" ? existing.y : 40 + Math.floor(existingCount / 4) * 310,
              width: existing && typeof existing.width === "number" ? existing.width : 310,
              zIndex: existing && typeof existing.zIndex === "number" ? existing.zIndex : existingCount + 1,
              createdBy: S.sessionUser.username,
              updatedAt: Date.now()
            };

            await saveMuralItem(rec);
            A.logEvent("mural", `Lupi ${existing ? "editou" : "publicou"} "${title || "Registro"}" no Mural`);
            A.closeModal();
            A.showToast("Mural atualizado!");
          }
        },
        { label: "Cancelar", secondary: true, onClick: A.closeModal }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     2. SALA DO MESTRE (EXCLUSIVO PARA LUPI)
     ------------------------------------------------------------------------ */
  function renderMasterView() {
    if (!A.isGM()) return;

    // 1. Permissões de Edição das Fichas
    const permHost = document.getElementById("gmPermissionsList");
    const allBtn = document.getElementById("gmToggleAllEditBtn");
    const players = D.USERS.filter((u) => u.role === "player");
    const allEnabled = S.permissions.allowAll || players.every((u) => S.permissions.byHero && S.permissions.byHero[u.heroId]);

    if (allBtn) {
      allBtn.textContent = allEnabled ? "🔒 Trancar Todos" : "✦ Liberar Todos";
    }

    permHost.innerHTML = players
      .map((u) => {
        const h = S.heroes[u.heroId];
        const allowed = Boolean(S.permissions.allowAll || (S.permissions.byHero && S.permissions.byHero[u.heroId]));
        return `
          <div class="perm-row${allowed ? " is-allowed" : ""}">
            <div class="perm-user-meta">
              <img src="${esc(h.portraitUrl)}" alt="${esc(h.firstName)}" />
              <div>
                <div style="font-family:var(--font-display); font-size:13.5px; color:var(--ink-bright);">${esc(u.username)} <span style="color:var(--gold-brass);">· ${esc(h.firstName)}</span></div>
                <div style="font-size:11px; color:var(--ink-muted);">${allowed ? "Pode alterar a própria ficha agora" : "Ficha travada (somente leitura)"}</div>
              </div>
            </div>
            <button type="button" class="perm-toggle-btn${allowed ? " is-on" : ""}" data-perm-hero="${esc(u.heroId)}">
              ${allowed ? "✦ Permitido" : "🔒 Bloqueado"}
            </button>
          </div>`;
      })
      .join("");

    permHost.querySelectorAll("[data-perm-hero]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const hid = btn.dataset.permHero;
        if (S.permissions.allowAll) {
          // Converte allowAll em flags individuais mantendo todos menos este
          S.permissions.allowAll = false;
          D.HERO_IDS.forEach((id) => { S.permissions.byHero[id] = id !== hid; });
        } else {
          S.permissions.byHero[hid] = !S.permissions.byHero[hid];
        }
        await A.savePermissions();
        const h = S.heroes[hid];
        A.showToast(
          S.permissions.byHero[hid]
            ? `Edição liberada para ${h.ownerName} (${h.firstName}).`
            : `Edição bloqueada para ${h.ownerName} (${h.firstName}).`
        );
      });
    });

    // 2. Monitor Rápido dos 5 Heróis
    const monHost = document.getElementById("gmHeroesMonitor");
    monHost.innerHTML = D.HERO_IDS.map((hid) => {
      const h = S.heroes[hid];
      const hpPct = Math.max(0, Math.min(100, (h.saude / Math.max(1, h.saudeMax)) * 100));
      const fpPct = Math.max(0, Math.min(100, (h.focus / Math.max(1, h.focusMax)) * 100));
      return `
        <div class="gm-hero-card">
          <div class="gm-hero-top">
            <img src="${esc(h.portraitUrl)}" alt="${esc(h.firstName)}" />
            <div style="min-width:0;">
              <div style="font-family:var(--font-display); font-size:14px; color:var(--ink-bright); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(h.firstName)}</div>
              <div style="font-size:11px; color:var(--gold-brass);">${esc(h.ownerName)} · Rank ${h.rank} · Karma ${h.karma}</div>
            </div>
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:3px;"><span>Saúde</span><strong style="font-family:var(--font-mono);">${h.saude}/${h.saudeMax}</strong></div>
            <div class="mini-bar-track" style="height:5px; margin-bottom:6px;"><div class="mini-bar-fill" style="width:${hpPct}%"></div></div>
            <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:3px;"><span>Foco</span><strong style="font-family:var(--font-mono);">${h.focus}/${h.focusMax}</strong></div>
            <div class="mini-bar-track" style="height:5px;"><div class="mini-bar-fill is-focus" style="width:${fpPct}%"></div></div>
          </div>
          <div class="gm-hero-actions">
            <button type="button" class="btn-ghost-sm" data-gm-hp="${esc(hid)}" data-d="-10">−10 HP</button>
            <button type="button" class="btn-ghost-sm" data-gm-hp="${esc(hid)}" data-d="10">+10 HP</button>
            <button type="button" class="btn-ghost-sm" data-gm-open="${esc(hid)}">Ver Ficha</button>
            <button type="button" class="btn-outline-emerald" style="padding:4px 9px; font-size:11px;" data-gm-edit="${esc(hid)}">✎ Editar</button>
          </div>
        </div>`;
    }).join("");

    monHost.querySelectorAll("[data-gm-hp]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const h = S.heroes[btn.dataset.gmHp];
        if (!h) return;
        h.saude = Math.max(-h.saudeMax, Math.min(h.saudeMax + 50, h.saude + (parseInt(btn.dataset.d, 10) || 0)));
        await A.saveHero(h.id);
      });
    });
    monHost.querySelectorAll("[data-gm-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.activeHeroId = btn.dataset.gmOpen;
        S.tarotMode = false;
        A.showView("heroes");
      });
    });
    monHost.querySelectorAll("[data-gm-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (window.DoomSheets) window.DoomSheets.openHeroEditorModal(btn.dataset.gmEdit);
      });
    });

    renderMasterPresenceAndFeed();
  }

  function renderMasterPresenceAndFeed() {
    if (!A.isGM()) return;
    const sumEl = document.getElementById("gmOnlineSummary");
    const onlineEl = document.getElementById("gmOnlineList");
    const feedEl = document.getElementById("gmFeedList");

    const users = S.onlineUsers || [];
    if (sumEl) sumEl.textContent = `${users.length} online`;
    if (onlineEl) {
      onlineEl.innerHTML = users.length
        ? users
            .map(
              (u) =>
                `<span class="online-chip"><span class="conn-dot"></span><strong>${esc(u.displayName)}</strong> (${esc(u.roleLabel || "")}) · ${esc(u.location || "")}</span>`
            )
            .join("")
        : `<span style="font-size:11.5px; color:var(--ink-dim);">Nenhuma presença online detectada no momento.</span>`;
    }

    if (feedEl) {
      const logs = S.feedLogs || [];
      feedEl.innerHTML = logs.length
        ? logs
            .map((l) => {
              const t = new Date(l.createdAt || Date.now()).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
              return `
                <div class="feed-item">
                  <div class="feed-item-top"><span>${esc(l.actor || "Mesa")}</span><span>${t}</span></div>
                  <div>${esc(l.summary || "")}</div>
                  ${l.details ? `<div class="feed-item-details">${esc(l.details)}</div>` : ""}
                </div>`;
            })
            .join("")
        : `<div style="font-size:12px; color:var(--ink-dim); padding:14px 0;">Nenhuma rolagem ou alteração registrada ainda.</div>`;
    }
  }

  /* ------------------------------------------------------------------------
     3. BACKUP & RESTAURAÇÃO COMPLETA (.JSON)
     ------------------------------------------------------------------------ */
  function exportBackup() {
    if (!A.isGM()) return;
    const payload = {
      format: "doom-grimoire-backup-v2",
      exportedAt: new Date().toISOString(),
      heroes: S.heroes,
      permissions: S.permissions,
      muralBoards: S.muralBoards,
      muralItems: S.muralItems
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `guerras-secretas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    A.showToast("Backup (.json) baixado com sucesso!");
  }

  async function importBackup(file) {
    if (!A.isGM() || !file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.format !== "doom-grimoire-backup-v2") {
        return A.showToast("Arquivo inválido. Selecione um backup deste Arquivo de Latvéria.");
      }
      if (!window.confirm("Restaurar fichas, permissões e Mural a partir deste backup?")) return;

      if (data.heroes) {
        for (const hid of D.HERO_IDS) {
          if (data.heroes[hid]) {
            S.heroes[hid] = { ...D.DEFAULT_HEROES[hid], ...data.heroes[hid] };
            await A.saveHero(hid);
          }
        }
      }
      if (data.permissions) {
        S.permissions = data.permissions;
        await A.savePermissions();
      }
      if (data.muralBoards) {
        for (const b of Object.values(data.muralBoards)) {
          if (!b || !b.id) continue;
          S.muralBoards[b.id] = b;
          if (A.cloud.ready) await A.cloud.fs.setDoc(A.getDocRef("boards", b.id), b, { merge: true });
        }
      }
      if (data.muralItems) {
        for (const it of Object.values(data.muralItems)) {
          if (!it || !it.id) continue;
          await saveMuralItem(it);
        }
      }
      A.showToast("Backup restaurado e sincronizado com sucesso!");
      renderMasterView();
    } catch (err) {
      console.error("Erro ao importar backup:", err);
      A.showToast("Erro ao ler o arquivo JSON.");
    }
  }

  /* ------------------------------------------------------------------------
     4. BINDINGS & LISTENERS
     ------------------------------------------------------------------------ */
  document.getElementById("spotlightEndAllBtn").addEventListener("click", () => pushSpotlight(null));

  document.getElementById("gmToggleAllEditBtn").addEventListener("click", async () => {
    if (!A.isGM()) return;
    const allOn = S.permissions.allowAll || D.HERO_IDS.every((id) => S.permissions.byHero[id]);
    S.permissions.allowAll = !allOn;
    D.HERO_IDS.forEach((id) => { S.permissions.byHero[id] = !allOn; });
    await A.savePermissions();
    A.showToast(!allOn ? "✦ Edição liberada para TODOS os jogadores!" : "🔒 Edição trancada para todos os jogadores.");
  });

  document.getElementById("gmClearLogBtn").addEventListener("click", async () => {
    if (!A.isGM() || !window.confirm("Limpar o histórico de rolagens da sessão?")) return;
    const old = [...S.feedLogs];
    S.feedLogs = [];
    renderMasterPresenceAndFeed();
    if (A.cloud.ready) {
      for (const l of old) {
        try { await A.cloud.fs.deleteDoc(A.getDocRef("session_logs", l.id)); } catch (e) {}
      }
    }
    A.showToast("Log limpo.");
  });

  document.getElementById("gmExportBackupBtn").addEventListener("click", exportBackup);
  document.getElementById("gmImportBackupInput").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importBackup(f);
    e.target.value = "";
  });

  bindCanvasInteractions();

  document.addEventListener("doom:view-changed", (e) => {
    const v = e.detail && e.detail.view;
    if (v === "mural") {
      ensureDefaultBoards();
      renderMuralView();
    }
    if (v === "master") renderMasterView();
  });
  document.addEventListener("doom:mural-updated", () => {
    if (S.activeView === "mural") renderMuralView();
  });
  document.addEventListener("doom:permissions-updated", () => {
    if (S.activeView === "master") renderMasterView();
  });
  document.addEventListener("doom:heroes-updated", () => {
    if (S.activeView === "master") renderMasterView();
  });
  document.addEventListener("doom:feed-updated", renderMasterPresenceAndFeed);
  document.addEventListener("doom:presence-updated", renderMasterPresenceAndFeed);
})();
