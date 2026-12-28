/* ==========================================================================
   MURAL DA MESA — QUADRO VIRTUAL DE IMAGENS, PISTAS E REFERÊNCIAS
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (./js/core.js).
   • Firestore (Spark) sob mesas/mesa-principal/:
       - board_state/main
       - boards/{boardId}
       - board_items/{itemId}
       - board_links/{linkId}
   • REGRA DE ECONOMIA: arrastar e redimensionar cards são 100% locais;
     a gravação no Firestore ocorre UMA ÚNICA VEZ no pointerup (ao soltar).
   • SEM BASE64: aceita apenas caminhos relativos (./mural/...) ou HTTPS.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Mural: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MAX_HISTORY = 40;

  /* ------------------------------------------------------------------------
     1. CONFIGURAÇÃO & ATALHOS LOCAIS (./mural/)
     ------------------------------------------------------------------------ */
  const CANVAS_W = 3200;
  const CANVAS_H = 2200;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 2.2;
  const MIN_CARD_W = 190;
  const MAX_CARD_W = 640;

  // Adicione aqui os nomes dos arquivos que você colocar na pasta ./mural/ do GitHub
  // para inseri-los no Mural com 1 clique pelo modal "+ Imagem".
  const AVAILABLE_BOARD_IMAGES = [
    { label: "Dossiê da HIDRA", path: "./mural/dossie-hidra.png" },
    { label: "Mapa de Manhattan", path: "./mural/mapa-manhattan.jpg" },
    { label: "Símbolo Arcano", path: "./mural/simbolo-arcano.png" },
    { label: "Foto de Vigilância", path: "./mural/vigilancia.jpg" }
  ];

  const DEFAULT_BOARDS = [
    { id: "geral", name: "Geral", order: 1, createdAt: 1 },
    { id: "pistas", name: "Pistas & Investigação", order: 2, createdAt: 2 },
    { id: "locais", name: "NPCs & Locais", order: 3, createdAt: 3 }
  ];

  const CARD_STYLES = [
    { id: "default", label: "Esmeralda Padrão" },
    { id: "highlight", label: "Destaque Luminoso" },
    { id: "evidence", label: "Evidência / Pista" }
  ];

  /* ------------------------------------------------------------------------
     2. ESTADO LOCAL
     ------------------------------------------------------------------------ */
  const B = {
    state: {
      activeBoardId: "geral",
      allowPlayersEdit: true,
      spotlightItemId: null,
      spotlightBoardId: null,
      spotlightBy: "",
      spotlightAt: 0
    },
    currentBoardId: "geral",
    boards: {},
    items: {},
    links: {},

    zoom: 0.9,
    panX: 40,
    panY: 30,
    fitted: false,
    panMode: false,
    spaceHeld: false,
    connectMode: false,
    connectFromId: null,
    selectedId: null,
    undoStack: [],
    redoStack: [],

    pointers: new Map(),
    drag: null,
    resize: null,
    pan: null,
    pinch: null,

    localLightboxItemId: null,
    dismissedSpotlightAt: 0,
    activeSpotlightAt: 0,

    listenersAttached: false,
    seededBoards: false,
    stats: { itemWrites: 0, stateWrites: 0 }
  };

  /* ------------------------------------------------------------------------
     3. DOM
     ------------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  const boardStage = $("boardStage");
  if (!boardStage) return;

  const eyebrowEl = $("boardEyebrow");
  const tabsListEl = $("boardTabsList");
  const addTabBtn = $("boardAddTabBtn");
  const addImageBtn = $("boardAddImageBtn");
  const addNoteBtn = $("boardAddNoteBtn");
  const connectBtn = $("boardConnectBtn");
  const createGroupEl = $("boardCreateGroup");
  const panModeBtn = $("boardPanModeBtn");
  const undoBtn = $("boardUndoBtn");
  const redoBtn = $("boardRedoBtn");
  const zoomLabelEl = $("boardZoomLabel");
  const gmControlsEl = $("boardGmControls");
  const allowPlayersChk = $("boardAllowPlayersChk");
  const stopSpotlightBtn = $("boardStopSpotlightBtn");
  const openGmBtn = $("boardOpenGmBtn");
  const viewportEl = $("boardViewport");
  const canvasEl = $("boardCanvas");
  const linksSvg = $("boardLinksSvg");
  const cardsLayer = $("boardCardsLayer");
  const statusBar = $("boardStatusBar");

  // Lightbox global (funciona em qualquer tela do site)
  const spotlightBackdrop = $("spotlightBackdrop");
  const spotlightBadge = $("spotlightBadge");
  const spotlightTitle = $("spotlightTitle");
  const spotlightBody = $("spotlightBody");
  const spotlightEndAllBtn = $("spotlightEndAllBtn");
  const spotlightCloseBtn = $("spotlightCloseBtn");

  /* ------------------------------------------------------------------------
     4. UTILITÁRIOS & PERMISSÕES
     ------------------------------------------------------------------------ */
  function isGM() {
    return G.state.sessionRole === "gm";
  }

  function isLoggedIn() {
    return Boolean(G.state.sessionRole);
  }

  function isBoardVisible() {
    return G.state.activeView === "board";
  }

  function cloudOn() {
    return G.isCloudReady();
  }

  function num(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function sanitizeImageUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^(data|blob|javascript):/i.test(s)) return "";
    if (s.length > 500) return "";
    if (s.startsWith("./") || /^https:\/\//i.test(s)) return s;
    return "";
  }

  function canCreate() {
    return isGM() || Boolean(B.state.allowPlayersEdit);
  }

  function isItemVisible(item) {
    if (!item) return false;
    if (isGM()) return true;
    return !item.hiddenFromPlayers;
  }

  function canEditItem(item) {
    if (!item) return false;
    if (isGM()) return true;
    return Boolean(B.state.allowPlayersEdit) && !item.locked && !item.hiddenFromPlayers;
  }

  function getSortedBoards() {
    const arr = Object.values(B.boards);
    if (!arr.length) return [...DEFAULT_BOARDS];
    return arr.sort((a, b) => (a.order || 99) - (b.order || 99) || (a.createdAt || 0) - (b.createdAt || 0));
  }

  function getActiveBoardName() {
    const b = B.boards[B.currentBoardId];
    if (b && b.name) return b.name;
    const def = DEFAULT_BOARDS.find((x) => x.id === B.currentBoardId);
    return def ? def.name : "Geral";
  }

  function nextZIndex() {
    let maxZ = 1;
    Object.values(B.items).forEach((it) => {
      if (it.boardId === B.currentBoardId && (it.zIndex || 1) > maxZ) maxZ = it.zIndex;
    });
    return maxZ + 1;
  }

  function normalizeItem(id, raw) {
    const d = raw || {};
    return {
      id: id || d.id || `bi_${Date.now().toString(36)}`,
      boardId: String(d.boardId || "geral"),
      kind: d.kind === "image" ? "image" : "note",
      title: String(d.title || "").slice(0, 80),
      text: String(d.text || "").slice(0, 1200),
      imageUrl: sanitizeImageUrl(d.imageUrl),
      imageFit: d.imageFit === "contain" ? "contain" : "cover",
      x: clamp(Math.round(num(d.x, 120)), 0, CANVAS_W - MIN_CARD_W),
      y: clamp(Math.round(num(d.y, 120)), 0, CANVAS_H - 120),
      width: clamp(Math.round(num(d.width, d.kind === "image" ? 300 : 250)), MIN_CARD_W, MAX_CARD_W),
      zIndex: Math.max(1, Math.round(num(d.zIndex, 1))),
      style: ["default", "highlight", "evidence"].includes(d.style) ? d.style : "default",
      hiddenFromPlayers: Boolean(d.hiddenFromPlayers),
      locked: Boolean(d.locked),
      createdBy: String(d.createdBy || "Mesa").slice(0, 40),
      createdRole: String(d.createdRole || "gm"),
      updatedAt: num(d.updatedAt, Date.now())
    };
  }

  function normalizeLink(id, raw) {
    const d = raw || {};
    return {
      id: id || d.id || `bl_${Date.now().toString(36)}`,
      boardId: String(d.boardId || "geral"),
      fromItemId: String(d.fromItemId || ""),
      toItemId: String(d.toItemId || ""),
      label: String(d.label || "").trim().slice(0, 48)
    };
  }

  /* ------------------------------------------------------------------------
     5. FIRESTORE (ESCRITAS PONTUAIS + LISTENERS)
     ------------------------------------------------------------------------ */
  async function writeBoardState(patch) {
    B.state = { ...B.state, ...patch };
    renderToolbar();
    if (!cloudOn()) return;
    B.stats.stateWrites += 1;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("board_state", "main"),
        { ...patch, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Mural: erro ao salvar estado do mural:", err);
      G.showToast("Erro ao sincronizar estado do Mural.");
    }
  }

  async function writeItem(id, patch) {
    const prev = B.items[id] || {};
    const merged = normalizeItem(id, { ...prev, ...patch, updatedAt: Date.now() });
    B.items[id] = merged;
    renderBoard();
    if (!cloudOn()) return merged;
    B.stats.itemWrites += 1;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("board_items", id),
        { ...patch, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Mural: erro ao salvar card:", err);
      G.showToast("Erro ao salvar card na nuvem.");
    }
    return merged;
  }

  async function deleteItem(id) {
    delete B.items[id];
    // Remove também links conectados a este card
    const orphanLinks = Object.values(B.links).filter((l) => l.fromItemId === id || l.toItemId === id);
    orphanLinks.forEach((l) => delete B.links[l.id]);
    if (B.state.spotlightItemId === id && isGM()) {
      writeBoardState({ spotlightItemId: null, spotlightBoardId: null });
    }
    if (B.selectedId === id) B.selectedId = null;
    renderBoard();
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.deleteDoc(G.getCloudDoc("board_items", id));
      for (const l of orphanLinks) {
        G.cloud.fs.deleteDoc(G.getCloudDoc("board_links", l.id)).catch(() => {});
      }
    } catch (err) {
      console.error("Mural: erro ao excluir card:", err);
    }
  }

  async function writeLink(id, data) {
    const clean = normalizeLink(id, data);
    B.links[clean.id] = clean;
    renderLinks();
    if (!cloudOn()) return clean;
    try {
      await G.cloud.fs.setDoc(G.getCloudDoc("board_links", clean.id), { ...clean, updatedAt: Date.now() }, { merge: true });
    } catch (err) {
      console.error("Mural: erro ao salvar conexão:", err);
    }
    return clean;
  }

  async function deleteLink(id) {
    delete B.links[id];
    renderLinks();
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.deleteDoc(G.getCloudDoc("board_links", id));
    } catch (err) {
      console.error("Mural: erro ao remover conexão:", err);
    }
  }

  async function writeBoardTab(boardObj) {
    B.boards[boardObj.id] = boardObj;
    renderTabs();
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.setDoc(G.getCloudDoc("boards", boardObj.id), boardObj, { merge: true });
    } catch (err) {
      console.error("Mural: erro ao salvar quadro:", err);
    }
  }

  async function deleteBoardTab(boardId) {
    if (["geral", "pistas", "locais"].includes(boardId)) return;
    delete B.boards[boardId];
    if (B.currentBoardId === boardId) {
      B.currentBoardId = "geral";
      if (isBoardVisible()) G.pushPresenceToCloud();
    }
    renderTabs();
    renderBoard();
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.deleteDoc(G.getCloudDoc("boards", boardId));
    } catch (err) {
      console.error("Mural: erro ao remover quadro:", err);
    }
  }

  function updateHistoryUI() {
    if (undoBtn) undoBtn.disabled = B.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = B.redoStack.length === 0;
  }

  function pushHistory(entry) {
    B.undoStack.push(entry);
    if (B.undoStack.length > MAX_HISTORY) B.undoStack.shift();
    B.redoStack.length = 0;
    updateHistoryUI();
  }

  function applyHistory(entry, dir) {
    const isUndo = dir === "undo";
    const target = isUndo ? entry.before : entry.after;
    if (!target) {
      deleteItem(entry.id);
    } else {
      const { id, ...data } = target;
      writeItem(entry.id, data);
      if (isUndo && !entry.after && Array.isArray(entry.links)) {
        entry.links.forEach((l) => writeLink(l.id, l));
      }
      B.selectedId = entry.id;
      renderBoard();
    }
  }

  function performUndo() {
    if (!B.undoStack.length) {
      G.showToast("Nada para desfazer no Mural.");
      return;
    }
    const entry = B.undoStack.pop();
    B.redoStack.push(entry);
    applyHistory(entry, "undo");
    sfx("undo");
    updateHistoryUI();
    G.showToast(`Desfeito: ${entry.label}`);
  }

  function performRedo() {
    if (!B.redoStack.length) {
      G.showToast("Nada para refazer no Mural.");
      return;
    }
    const entry = B.redoStack.pop();
    B.undoStack.push(entry);
    applyHistory(entry, "redo");
    sfx("redo");
    updateHistoryUI();
    G.showToast(`Refeito: ${entry.label}`);
  }

  function removeItemWithUndo(id) {
    const item = B.items[id];
    if (!item || !canEditItem(item)) return;
    const before = { ...item };
    const relatedLinks = Object.values(B.links)
      .filter((l) => l.fromItemId === id || l.toItemId === id)
      .map((l) => ({ ...l }));
    deleteItem(id);
    pushHistory({ type: "item", id, label: `Excluir ${before.title || "card"}`, before, after: null, links: relatedLinks });
    sfx("delete");
    G.showToast(`"${before.title || "Card"}" removido (Ctrl+Z para desfazer).`, performUndo, "Desfazer");
  }

  function seedLocalBoards() {
    if (Object.keys(B.boards).length) return;
    DEFAULT_BOARDS.forEach((b) => {
      B.boards[b.id] = { ...b };
    });
    renderTabs();
  }

  async function seedCloudBoardsIfEmpty() {
    if (B.seededBoards || !cloudOn()) return;
    B.seededBoards = true;
    for (const b of DEFAULT_BOARDS) {
      await writeBoardTab({ ...b });
    }
  }

  function attachListeners() {
    if (B.listenersAttached || !cloudOn()) return;
    B.listenersAttached = true;
    const fs = G.cloud.fs;

    // 1. Quadros (boards)
    fs.onSnapshot(
      G.getCloudCollection("boards"),
      (snap) => {
        if (snap.empty) {
          seedLocalBoards();
          if (isGM() && !B.seededBoards) seedCloudBoardsIfEmpty();
          return;
        }
        B.seededBoards = true;
        const next = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data() || {};
          next[docSnap.id] = {
            id: docSnap.id,
            name: String(d.name || docSnap.id).slice(0, 40),
            order: num(d.order, 99),
            createdAt: num(d.createdAt, 0)
          };
        });
        B.boards = next;
        if (!B.boards[B.currentBoardId]) {
          B.currentBoardId = getSortedBoards()[0].id;
        }
        renderTabs();
      },
      (err) => console.error("Mural: erro no listener de quadros:", err)
    );

    // 2. Estado global do Mural (allowPlayersEdit + spotlight)
    fs.onSnapshot(
      G.getCloudDoc("board_state", "main"),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() || {};
        B.state = {
          activeBoardId: typeof d.activeBoardId === "string" ? d.activeBoardId : "geral",
          allowPlayersEdit: typeof d.allowPlayersEdit === "boolean" ? d.allowPlayersEdit : true,
          spotlightItemId: d.spotlightItemId || null,
          spotlightBoardId: d.spotlightBoardId || null,
          spotlightBy: String(d.spotlightBy || ""),
          spotlightAt: num(d.spotlightAt, 0)
        };
        renderToolbar();
        renderBoard();
        syncSpotlightOverlay();
      },
      (err) => console.error("Mural: erro no listener de board_state:", err)
    );

    // 3. Cards (board_items)
    fs.onSnapshot(
      G.getCloudCollection("board_items"),
      (snap) => {
        const next = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = normalizeItem(docSnap.id, docSnap.data());
        });
        B.items = next;
        renderBoard();
        syncSpotlightOverlay();
      },
      (err) => console.error("Mural: erro no listener de board_items:", err)
    );

    // 4. Conexões (board_links)
    fs.onSnapshot(
      G.getCloudCollection("board_links"),
      (snap) => {
        const next = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = normalizeLink(docSnap.id, docSnap.data());
        });
        B.links = next;
        renderLinks();
      },
      (err) => console.error("Mural: erro no listener de board_links:", err)
    );
  }

  /* ------------------------------------------------------------------------
     6. ZOOM, PAN E COORDENADAS (COMPATÍVEL COM .stage-scaler 16:9)
     ------------------------------------------------------------------------ */
  function applyTransform() {
    canvasEl.style.width = `${CANVAS_W}px`;
    canvasEl.style.height = `${CANVAS_H}px`;
    canvasEl.style.transform = `translate(${B.panX}px, ${B.panY}px) scale(${B.zoom})`;
    zoomLabelEl.textContent = `${Math.round(B.zoom * 100)}%`;
  }

  function stageFactor() {
    const rect = viewportEl.getBoundingClientRect();
    return rect.width > 0 ? viewportEl.offsetWidth / rect.width : 1;
  }

  function clientToLocal(cx, cy) {
    const rect = viewportEl.getBoundingClientRect();
    const f = stageFactor();
    return { lx: (cx - rect.left) * f, ly: (cy - rect.top) * f };
  }

  function clientToCanvas(cx, cy) {
    const { lx, ly } = clientToLocal(cx, cy);
    return { x: (lx - B.panX) / B.zoom, y: (ly - B.panY) / B.zoom };
  }

  function zoomAt(newZoom, localX, localY) {
    const z = clamp(newZoom, MIN_ZOOM, MAX_ZOOM);
    const cx = (localX - B.panX) / B.zoom;
    const cy = (localY - B.panY) / B.zoom;
    B.zoom = z;
    B.panX = localX - cx * z;
    B.panY = localY - cy * z;
    applyTransform();
  }

  function zoomCenter(factor) {
    zoomAt(B.zoom * factor, viewportEl.clientWidth / 2, viewportEl.clientHeight / 2);
  }

  function fitAll() {
    const vw = viewportEl.clientWidth;
    const vh = viewportEl.clientHeight;
    if (!vw || !vh) return;
    const visible = getCurrentBoardItems();
    if (!visible.length) {
      B.zoom = 1;
      B.panX = Math.round((vw - 900) / 2);
      B.panY = 24;
      B.fitted = true;
      applyTransform();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    visible.forEach((it) => {
      const el = cardsLayer.querySelector(`[data-item-id="${CSS.escape(it.id)}"]`);
      const h = el ? el.offsetHeight || 220 : 220;
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
      maxX = Math.max(maxX, it.x + it.width);
      maxY = Math.max(maxY, it.y + h);
    });
    const pad = 60;
    const w = Math.max(300, maxX - minX + pad * 2);
    const h = Math.max(240, maxY - minY + pad * 2);
    B.zoom = clamp(Math.min(vw / w, vh / h, 1.15), MIN_ZOOM, MAX_ZOOM);
    B.panX = (vw - (maxX - minX) * B.zoom) / 2 - minX * B.zoom;
    B.panY = (vh - (maxY - minY) * B.zoom) / 2 - minY * B.zoom;
    B.fitted = true;
    applyTransform();
  }

  function getSpawnCoords(width) {
    const vw = viewportEl.clientWidth || 900;
    const vh = viewportEl.clientHeight || 500;
    const cx = (vw / 2 - B.panX) / B.zoom;
    const cy = (vh / 2 - B.panY) / B.zoom;
    const jitter = () => Math.round((Math.random() - 0.5) * 70);
    return {
      x: clamp(Math.round(cx - width / 2 + jitter()), 24, CANVAS_W - width - 24),
      y: clamp(Math.round(cy - 110 + jitter()), 24, CANVAS_H - 260)
    };
  }

  /* ------------------------------------------------------------------------
     7. RENDERIZAÇÃO (ABAS, TOOLBAR, CARDS, LINHAS SVG)
     ------------------------------------------------------------------------ */
  function getCurrentBoardItems() {
    return Object.values(B.items)
      .filter((it) => it.boardId === B.currentBoardId && isItemVisible(it))
      .sort((a, b) => (a.zIndex || 1) - (b.zIndex || 1));
  }

  function renderTabs() {
    const boards = getSortedBoards();
    tabsListEl.innerHTML = "";
    boards.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `board-tab-btn${b.id === B.currentBoardId ? " active" : ""}`;
      btn.dataset.boardTab = b.id;
      const isCustom = !["geral", "pistas", "locais"].includes(b.id);
      btn.innerHTML =
        `<span>${esc(b.name)}</span>` +
        (isGM() && isCustom ? `<span class="board-tab-del" data-del-board="${esc(b.id)}" title="Excluir quadro">×</span>` : "");

      btn.addEventListener("click", (e) => {
        const del = e.target.closest("[data-del-board]");
        if (del) {
          e.stopPropagation();
          if (window.confirm(`Excluir o quadro "${b.name}"?`)) {
            deleteBoardTab(b.id);
            G.showToast(`Quadro "${b.name}" removido.`);
          }
          return;
        }
        if (B.currentBoardId === b.id) return;
        B.currentBoardId = b.id;
        B.connectFromId = null;
        B.fitted = false;
        renderTabs();
        renderBoard();
        requestAnimationFrame(fitAll);
        if (isBoardVisible()) G.pushPresenceToCloud();
      });
      tabsListEl.appendChild(btn);
    });
    addTabBtn.classList.toggle("view-hidden", !isGM());
  }

  function renderToolbar() {
    const gm = isGM();
    const editable = canCreate();
    eyebrowEl.textContent = gm
      ? "QUADRO DE INVESTIGAÇÃO • MODO MESTRE"
      : B.state.allowPlayersEdit
        ? "QUADRO DE INVESTIGAÇÃO • COLABORATIVO"
        : "QUADRO DE INVESTIGAÇÃO • SOMENTE LEITURA";

    openGmBtn.classList.toggle("view-hidden", !gm);
    gmControlsEl.classList.toggle("view-hidden", !gm);
    addTabBtn.classList.toggle("view-hidden", !gm);
    createGroupEl.classList.toggle("view-hidden", !editable);

    if (allowPlayersChk) allowPlayersChk.checked = Boolean(B.state.allowPlayersEdit);
    stopSpotlightBtn.classList.toggle("view-hidden", !(gm && B.state.spotlightItemId));

    if (!editable && B.connectMode) {
      B.connectMode = false;
      B.connectFromId = null;
    }
    connectBtn.classList.toggle("is-active", B.connectMode);
    panModeBtn.classList.toggle("is-active", B.panMode);
    viewportEl.classList.toggle("is-pan-mode", B.panMode || B.spaceHeld);
    viewportEl.classList.toggle("is-connect-mode", B.connectMode);
    updateHistoryUI();
    updateStatusBar();
  }

  function updateStatusBar() {
    if (B.connectMode) {
      statusBar.textContent = B.connectFromId
        ? "Modo Conectar: clique no card de destino (ou clique em uma linha para removê-la) • Esc cancela"
        : "Modo Conectar: clique no card de origem • Clique em uma linha existente para removê-la";
      return;
    }
    const count = getCurrentBoardItems().length;
    const readOnly = !isGM() && !B.state.allowPlayersEdit;
    statusBar.textContent =
      `${getActiveBoardName()} • ${count} ${count === 1 ? "card" : "cards"}` +
      (readOnly ? " • Somente leitura (Mestre bloqueou edição)" : " • Arraste cards livremente • Duplo clique amplia");
  }

  function buildCardElement(item) {
    const editable = canEditItem(item);
    const gm = isGM();
    const el = document.createElement("article");
    el.dataset.itemId = item.id;
    el.className = [
      "board-card",
      `kind-${item.kind}`,
      `style-${item.style}`,
      item.hiddenFromPlayers ? "is-hidden" : "",
      item.locked ? "is-locked" : "",
      editable ? "is-movable" : "",
      B.selectedId === item.id ? "is-selected" : "",
      B.connectFromId === item.id ? "is-connect-origin" : "",
      B.state.spotlightItemId === item.id ? "is-spotlighted" : ""
    ]
      .filter(Boolean)
      .join(" ");
    el.style.left = `${item.x}px`;
    el.style.top = `${item.y}px`;
    el.style.width = `${item.width}px`;
    el.style.zIndex = String(item.zIndex || 1);

    const statusBadges = [];
    if (item.hiddenFromPlayers && gm) statusBadges.push(`<span class="bc-pill">OCULTO</span>`);
    if (item.locked) statusBadges.push(`<span class="bc-pill">🔒 TRAVADO</span>`);
    if (B.state.spotlightItemId === item.id) statusBadges.push(`<span class="bc-pill is-live">✦ AO VIVO</span>`);

    const actions = [
      `<button type="button" class="bc-act-btn" data-bc-act="zoom" title="Ampliar (só para você)">🔍</button>`
    ];
    if (gm) {
      actions.push(`<button type="button" class="bc-act-btn is-accent" data-bc-act="spotlight" title="Apresentar em tela cheia para todos">✦</button>`);
    }
    if (editable) {
      actions.push(`<button type="button" class="bc-act-btn" data-bc-act="edit" title="Editar">✎</button>`);
      actions.push(`<button type="button" class="bc-act-btn" data-bc-act="dup" title="Duplicar">⧉</button>`);
    }
    if (gm) {
      actions.push(`<button type="button" class="bc-act-btn" data-bc-act="hide" title="${item.hiddenFromPlayers ? "Revelar aos jogadores" : "Ocultar dos jogadores"}">${item.hiddenFromPlayers ? "👁" : "⊘"}</button>`);
      actions.push(`<button type="button" class="bc-act-btn" data-bc-act="lock" title="${item.locked ? "Destravar" : "Travar para jogadores"}">${item.locked ? "🔓" : "🔒"}</button>`);
    }
    if (editable) {
      actions.push(`<button type="button" class="bc-act-btn" data-bc-act="del" title="Excluir">×</button>`);
    }

    let mediaHtml = "";
    if (item.kind === "image") {
      if (item.imageUrl) {
        mediaHtml = `
          <div class="bc-media">
            <img class="bc-img fit-${item.imageFit}" src="${esc(item.imageUrl)}" alt="${esc(item.title || "Imagem do mural")}" draggable="false" />
            <div class="bc-img-fallback view-hidden">
              <span>Imagem indisponível</span>
              <small>${esc(item.imageUrl)}</small>
            </div>
          </div>`;
      } else {
        mediaHtml = `
          <div class="bc-media">
            <div class="bc-img-fallback">
              <span>Sem imagem definida</span>
              <small>Adicione um caminho ./mural/... ou link HTTPS</small>
            </div>
          </div>`;
      }
    }

    el.innerHTML = `
      <div class="bc-head">
        <div class="bc-title">${esc(item.title || (item.kind === "image" ? "Imagem" : "Nota"))}</div>
        <div class="bc-actions">${actions.join("")}</div>
      </div>
      ${statusBadges.length ? `<div class="bc-badges">${statusBadges.join("")}</div>` : ""}
      ${mediaHtml}
      ${item.text ? `<div class="bc-text">${esc(item.text).replace(/\n/g, "<br />")}</div>` : ""}
      <div class="bc-foot">
        <span>${esc(item.createdBy || "Mesa")}</span>
      </div>
      ${editable ? `<div class="bc-resize-handle" data-bc-resize="${esc(item.id)}" title="Arraste para redimensionar"></div>` : ""}
    `;

    const imgEl = el.querySelector(".bc-img");
    if (imgEl) {
      imgEl.addEventListener("error", () => {
        imgEl.classList.add("view-hidden");
        const fb = el.querySelector(".bc-img-fallback");
        if (fb) fb.classList.remove("view-hidden");
        renderLinks();
      });
      imgEl.addEventListener("load", renderLinks);
    }

    el.addEventListener("dblclick", (e) => {
      if (e.target.closest(".bc-actions") || e.target.closest(".bc-resize-handle")) return;
      if (B.connectMode) return;
      openLocalLightbox(item.id);
    });

    el.querySelectorAll("[data-bc-act]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleCardAction(item.id, btn.dataset.bcAct);
      });
    });

    return el;
  }

  function renderBoard() {
    const items = getCurrentBoardItems();
    cardsLayer.innerHTML = "";
    if (!items.length) {
      cardsLayer.innerHTML = `
        <div class="board-empty-hint">
          <div class="board-empty-title">Quadro "${esc(getActiveBoardName())}" vazio</div>
          <div class="board-empty-sub">Use <strong>+ Imagem</strong> ou <strong>+ Nota</strong> na barra acima para começar a montar pistas e referências.</div>
        </div>`;
    } else {
      const frag = document.createDocumentFragment();
      items.forEach((it) => frag.appendChild(buildCardElement(it)));
      cardsLayer.appendChild(frag);
    }
    updateStatusBar();
    requestAnimationFrame(renderLinks);
  }

  function getCardCenter(id) {
    const it = B.items[id];
    if (!it) return null;
    const el = cardsLayer.querySelector(`[data-item-id="${CSS.escape(id)}"]`);
    if (el) {
      const x = parseFloat(el.style.left) || it.x;
      const y = parseFloat(el.style.top) || it.y;
      const w = el.offsetWidth || it.width;
      const h = el.offsetHeight || 160;
      return { x: x + w / 2, y: y + h / 2 };
    }
    return { x: it.x + it.width / 2, y: it.y + 80 };
  }

  function renderLinks() {
    linksSvg.setAttribute("width", CANVAS_W);
    linksSvg.setAttribute("height", CANVAS_H);
    linksSvg.setAttribute("viewBox", `0 0 ${CANVAS_W} ${CANVAS_H}`);
    linksSvg.innerHTML = "";

    const canRemove = isGM() || B.connectMode;
    Object.values(B.links).forEach((link) => {
      if (link.boardId !== B.currentBoardId) return;
      const a = B.items[link.fromItemId];
      const b = B.items[link.toItemId];
      if (!a || !b || !isItemVisible(a) || !isItemVisible(b)) return;
      const p1 = getCardCenter(a.id);
      const p2 = getCardCenter(b.id);
      if (!p1 || !p2) return;

      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("class", `board-link-group${canRemove ? " is-removable" : ""}`);

      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const curveOffset = Math.min(48, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.12);
      const d = `M ${p1.x} ${p1.y} Q ${mx} ${my - curveOffset} ${p2.x} ${p2.y}`;

      const hit = document.createElementNS(SVG_NS, "path");
      hit.setAttribute("d", d);
      hit.setAttribute("class", "board-link-hit");
      g.appendChild(hit);

      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", "board-link-line");
      g.appendChild(path);

      [p1, p2].forEach((p) => {
        const dot = document.createElementNS(SVG_NS, "circle");
        dot.setAttribute("cx", p.x);
        dot.setAttribute("cy", p.y);
        dot.setAttribute("r", 4.5);
        dot.setAttribute("class", "board-link-pin");
        g.appendChild(dot);
      });

      if (link.label) {
        const w = Math.max(54, link.label.length * 7 + 16);
        const ly = my - curveOffset * 0.5;
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", mx - w / 2);
        rect.setAttribute("y", ly - 11);
        rect.setAttribute("width", w);
        rect.setAttribute("height", 22);
        rect.setAttribute("rx", 4);
        rect.setAttribute("class", "board-link-label-bg");
        g.appendChild(rect);

        const txt = document.createElementNS(SVG_NS, "text");
        txt.setAttribute("x", mx);
        txt.setAttribute("y", ly + 4);
        txt.setAttribute("class", "board-link-label");
        txt.textContent = link.label;
        g.appendChild(txt);
      }

      if (canRemove) {
        g.addEventListener("click", (e) => {
          e.stopPropagation();
          if (window.confirm(`Remover conexão${link.label ? ` "${link.label}"` : ""}?`)) {
            deleteLink(link.id);
            G.showToast("Conexão removida.");
          }
        });
      }

      linksSvg.appendChild(g);
    });
  }

  /* ------------------------------------------------------------------------
     8. AÇÕES NOS CARDS + MODO CONECTAR
     ------------------------------------------------------------------------ */
  function handleCardAction(id, act) {
    const item = B.items[id];
    if (!item) return;

    switch (act) {
      case "zoom":
        openLocalLightbox(id);
        break;
      case "spotlight":
        if (!isGM()) return;
        triggerSpotlight(item);
        break;
      case "edit":
        if (!canEditItem(item)) return;
        if (item.kind === "image") openImageModal(item);
        else openNoteModal(item);
        break;
      case "dup": {
        if (!canEditItem(item)) return;
        const newId = `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        writeItem(newId, {
          ...item,
          id: newId,
          title: item.title ? `${item.title} (Cópia)` : "",
          x: clamp(item.x + 30, 0, CANVAS_W - item.width),
          y: clamp(item.y + 30, 0, CANVAS_H - 120),
          zIndex: nextZIndex(),
          createdBy: G.state.sessionDisplayName || (isGM() ? "Mestre" : "Jogador"),
          createdRole: G.state.sessionRole || "gm"
        });
        G.showToast("Card duplicado.");
        break;
      }
      case "hide":
        if (!isGM()) return;
        writeItem(id, { hiddenFromPlayers: !item.hiddenFromPlayers });
        G.showToast(item.hiddenFromPlayers ? "Card revelado aos jogadores." : "Card oculto dos jogadores.");
        break;
      case "lock":
        if (!isGM()) return;
        writeItem(id, { locked: !item.locked });
        G.showToast(item.locked ? "Card destravado." : "Card travado para jogadores.");
        break;
      case "del":
        if (!canEditItem(item)) return;
        removeItemWithUndo(id);
        break;
      default:
        break;
    }
  }

  function handleConnectClick(cardId) {
    if (!B.connectFromId) {
      B.connectFromId = cardId;
      renderBoard();
      return;
    }
    if (B.connectFromId === cardId) {
      B.connectFromId = null;
      renderBoard();
      return;
    }
    const fromId = B.connectFromId;
    B.connectFromId = null;
    const label = window.prompt("Rótulo da conexão (opcional, deixe vazio para sem texto):", "") || "";
    const id = `bl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    writeLink(id, { boardId: B.currentBoardId, fromItemId: fromId, toItemId: cardId, label: label.trim() });
    renderBoard();
    G.showToast("Cards conectados!");
  }

  /* ------------------------------------------------------------------------
     9. LIGHTBOX LOCAL & APRESENTAÇÃO GLOBAL (SPOTLIGHT)
     ------------------------------------------------------------------------ */
  function renderSpotlightContent(item, isGlobal, presenter) {
    spotlightBadge.textContent = isGlobal
      ? `✦ APRESENTAÇÃO AO VIVO • ${presenter || "MESTRE"}`
      : `AMPLIAÇÃO • ${item.kind === "image" ? "IMAGEM" : "NOTA"}`;
    spotlightTitle.textContent = item.title || (item.kind === "image" ? "Imagem do Mural" : "Nota do Mural");
    spotlightEndAllBtn.classList.toggle("view-hidden", !(isGlobal && isGM()));

    if (item.kind === "image") {
      spotlightBody.innerHTML = `
        <div class="spotlight-media">
          ${
            item.imageUrl
              ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.title || "")}" class="spotlight-img" />`
              : `<div class="bc-img-fallback"><span>Sem imagem definida</span></div>`
          }
        </div>
        ${item.text ? `<div class="spotlight-caption">${esc(item.text).replace(/\n/g, "<br />")}</div>` : ""}
      `;
      const img = spotlightBody.querySelector(".spotlight-img");
      if (img) {
        img.addEventListener("error", () => {
          img.replaceWith(
            Object.assign(document.createElement("div"), {
              className: "bc-img-fallback",
              innerHTML: `<span>Não foi possível carregar a imagem</span><small>${esc(item.imageUrl)}</small>`
            })
          );
        });
      }
    } else {
      spotlightBody.innerHTML = `
        <div class="spotlight-note">
          ${esc(item.text || "(Nota sem texto)").replace(/\n/g, "<br />")}
        </div>
      `;
    }

    spotlightBackdrop.classList.remove("view-hidden");
  }

  function openLocalLightbox(itemId) {
    const item = B.items[itemId];
    if (!item || !isItemVisible(item)) return;
    B.localLightboxItemId = itemId;
    renderSpotlightContent(item, false, "");
  }

  function triggerSpotlight(item) {
    if (!isGM() || !item) return;
    if (item.hiddenFromPlayers) {
      // Revela automaticamente ao apresentar para todos
      writeItem(item.id, { hiddenFromPlayers: false });
    }
    const at = Date.now();
    const by = G.state.sessionDisplayName || "Mestre";
    B.dismissedSpotlightAt = 0;
    B.localLightboxItemId = null;
    writeBoardState({
      spotlightItemId: item.id,
      spotlightBoardId: item.boardId,
      spotlightBy: by,
      spotlightAt: at
    });
    renderSpotlightContent(item, true, by);
    sfx("spotlight");
    G.logSessionEvent(
      "system",
      `Mestre apresentou "${item.title || "item do Mural"}" para todos`,
      `Quadro: ${getActiveBoardName()}`,
      "Mestre"
    );
  }

  function endSpotlightForAll() {
    if (!isGM()) return;
    B.localLightboxItemId = null;
    spotlightBackdrop.classList.add("view-hidden");
    writeBoardState({ spotlightItemId: null, spotlightBoardId: null, spotlightAt: 0 });
    G.showToast("Apresentação encerrada para toda a mesa.");
  }

  function closeLightboxLocally() {
    if (B.state.spotlightItemId && B.state.spotlightAt && !B.localLightboxItemId) {
      B.dismissedSpotlightAt = B.state.spotlightAt;
    }
    B.localLightboxItemId = null;
    spotlightBackdrop.classList.add("view-hidden");
  }

  function syncSpotlightOverlay() {
    if (B.localLightboxItemId) return; // usuário está vendo um card localmente
    if (!isLoggedIn()) {
      spotlightBackdrop.classList.add("view-hidden");
      return;
    }
    const sid = B.state.spotlightItemId;
    const sat = B.state.spotlightAt || 0;
    if (!sid) {
      if (B.activeSpotlightAt) {
        B.activeSpotlightAt = 0;
        spotlightBackdrop.classList.add("view-hidden");
      }
      return;
    }
    if (sat && sat === B.dismissedSpotlightAt) return;
    const item = B.items[sid];
    if (!item || !isItemVisible(item)) return;
    B.activeSpotlightAt = sat;
    renderSpotlightContent(item, true, B.state.spotlightBy);
    sfx("spotlight");
  }

  /* ------------------------------------------------------------------------
     10. INTERAÇÃO POR PONTEIRO (DRAG & RESIZE COM 1 ÚNICA ESCRITA NO POINTERUP)
     ------------------------------------------------------------------------ */
  function startPan(e) {
    B.pan = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, panX: B.panX, panY: B.panY };
    viewportEl.classList.add("is-panning");
  }

  function onPointerDown(e) {
    if (!isBoardVisible()) return;
    B.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (B.pointers.size === 2) {
      B.drag = null;
      B.resize = null;
      B.pan = null;
      const pts = [...B.pointers.values()];
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      B.pinch = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: B.zoom,
        midX: mid.lx,
        midY: mid.ly,
        panX: B.panX,
        panY: B.panY
      };
      return;
    }
    if (B.pointers.size > 2) return;

    if (e.button === 1 || B.panMode || B.spaceHeld) {
      e.preventDefault();
      startPan(e);
      return;
    }
    if (e.button !== 0) return;

    if (e.target.closest(".bc-actions") || e.target.closest(".board-link-group")) return;

    // Alça de redimensionamento
    const resHandle = e.target.closest("[data-bc-resize]");
    if (resHandle) {
      const id = resHandle.dataset.bcResize;
      const item = B.items[id];
      const cardEl = resHandle.closest(".board-card");
      if (!item || !cardEl || !canEditItem(item)) return;
      B.selectedId = id;
      const z = nextZIndex();
      cardEl.style.zIndex = String(z);
      cardEl.classList.add("is-dragging");
      B.resize = {
        id,
        pointerId: e.pointerId,
        startX: e.clientX,
        origWidth: item.width,
        zIndex: z,
        el: cardEl,
        moved: false
      };
      sfx("pick");
      e.preventDefault();
      return;
    }

    const cardEl = e.target.closest(".board-card");
    if (cardEl) {
      const id = cardEl.dataset.itemId;
      const item = B.items[id];
      if (!item) return;

      if (B.connectMode) {
        e.preventDefault();
        handleConnectClick(id);
        return;
      }

      if (B.selectedId !== id) {
        B.selectedId = id;
        cardsLayer.querySelectorAll(".board-card.is-selected").forEach((c) => c.classList.remove("is-selected"));
        cardEl.classList.add("is-selected");
      }

      // Eleva zIndex visualmente ao clicar no card
      const z = nextZIndex();
      cardEl.style.zIndex = String(z);

      if (!canEditItem(item)) return;

      const pt = clientToCanvas(e.clientX, e.clientY);
      B.drag = {
        id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        grabOffX: pt.x - item.x,
        grabOffY: pt.y - item.y,
        origX: item.x,
        origY: item.y,
        zIndex: z,
        el: cardEl,
        moved: false
      };
      sfx("pick");
      e.preventDefault();
      return;
    }

    // Fundo do canvas -> limpa seleção e faz Pan livre
    if (B.selectedId) {
      B.selectedId = null;
      cardsLayer.querySelectorAll(".board-card.is-selected").forEach((c) => c.classList.remove("is-selected"));
    }
    startPan(e);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!B.pointers.has(e.pointerId)) return;
    B.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (B.pinch && B.pointers.size >= 2) {
      const pts = [...B.pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const curMid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      const nextZoom = clamp(B.pinch.zoom * (dist / B.pinch.dist), MIN_ZOOM, MAX_ZOOM);
      const ratio = nextZoom / B.pinch.zoom;
      B.panX = curMid.lx - (B.pinch.midX - B.pinch.panX) * ratio;
      B.panY = curMid.ly - (B.pinch.midY - B.pinch.panY) * ratio;
      B.zoom = nextZoom;
      applyTransform();
      return;
    }

    if (B.pan && e.pointerId === B.pan.pointerId) {
      const f = stageFactor();
      B.panX = B.pan.panX + (e.clientX - B.pan.startX) * f;
      B.panY = B.pan.panY + (e.clientY - B.pan.startY) * f;
      applyTransform();
      return;
    }

    if (B.resize && e.pointerId === B.resize.pointerId) {
      // Redimensionamento 100% LOCAL — nenhuma escrita no Firestore aqui.
      const r = B.resize;
      const f = stageFactor();
      const dx = ((e.clientX - r.startX) * f) / B.zoom;
      if (Math.abs(dx) > 3) r.moved = true;
      const nextW = clamp(Math.round(r.origWidth + dx), MIN_CARD_W, MAX_CARD_W);
      r.el.style.width = `${nextW}px`;
      renderLinks();
      return;
    }

    if (B.drag && e.pointerId === B.drag.pointerId) {
      // Movimento 100% LOCAL — nenhuma escrita no Firestore aqui.
      const d = B.drag;
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) > 4) {
        d.moved = true;
        d.el.classList.add("is-dragging");
      }
      if (!d.moved) return;
      const item = B.items[d.id];
      if (!item) return;
      const pt = clientToCanvas(e.clientX, e.clientY);
      const nx = clamp(Math.round(pt.x - d.grabOffX), 0, CANVAS_W - item.width);
      const ny = clamp(Math.round(pt.y - d.grabOffY), 0, CANVAS_H - 100);
      d.el.style.left = `${nx}px`;
      d.el.style.top = `${ny}px`;
      renderLinks();
    }
  }

  function onPointerUp(e) {
    if (!B.pointers.has(e.pointerId)) return;
    B.pointers.delete(e.pointerId);

    if (B.pinch) {
      if (B.pointers.size < 2) B.pinch = null;
      return;
    }

    if (B.pan && e.pointerId === B.pan.pointerId) {
      B.pan = null;
      viewportEl.classList.remove("is-panning");
      return;
    }

    if (B.resize && e.pointerId === B.resize.pointerId) {
      const r = B.resize;
      B.resize = null;
      r.el.classList.remove("is-dragging");
      const nextW = clamp(Math.round(parseFloat(r.el.style.width) || r.origWidth), MIN_CARD_W, MAX_CARD_W);
      if (r.moved && nextW !== r.origWidth) {
        const before = B.items[r.id] ? { ...B.items[r.id] } : null;
        // ÚNICA escrita do redimensionamento (ao soltar).
        writeItem(r.id, { width: nextW, zIndex: r.zIndex });
        if (before) pushHistory({ type: "item", id: r.id, label: `Redimensionar ${before.title || "card"}`, before, after: { ...B.items[r.id] } });
        sfx("drop");
      }
      return;
    }

    if (B.drag && e.pointerId === B.drag.pointerId) {
      const d = B.drag;
      B.drag = null;
      d.el.classList.remove("is-dragging");
      const item = B.items[d.id];
      if (!item) return;
      if (d.moved) {
        const nx = clamp(Math.round(parseFloat(d.el.style.left) || d.origX), 0, CANVAS_W - item.width);
        const ny = clamp(Math.round(parseFloat(d.el.style.top) || d.origY), 0, CANVAS_H - 100);
        if (nx !== d.origX || ny !== d.origY) {
          const before = { ...item };
          // ÚNICA escrita do arraste (ao soltar).
          writeItem(d.id, { x: nx, y: ny, zIndex: d.zIndex });
          pushHistory({ type: "item", id: d.id, label: `Mover ${item.title || "card"}`, before, after: { ...B.items[d.id] } });
          sfx("drop");
        }
      }
    }
  }

  function onPointerCancel(e) {
    B.pointers.delete(e.pointerId);
    if (B.drag && B.drag.pointerId === e.pointerId) {
      B.drag = null;
      renderBoard();
    }
    if (B.resize && B.resize.pointerId === e.pointerId) {
      B.resize = null;
      renderBoard();
    }
    if (B.pan && B.pan.pointerId === e.pointerId) {
      B.pan = null;
      viewportEl.classList.remove("is-panning");
    }
    if (B.pointers.size < 2) B.pinch = null;
  }

  /* ------------------------------------------------------------------------
     11. MODAIS DE CRIAÇÃO / EDIÇÃO (+ IMAGEM, + NOTA, + QUADRO)
     ------------------------------------------------------------------------ */
  function openImageModal(existing = null) {
    const isEdit = Boolean(existing);
    const gm = isGM();
    const wrap = document.createElement("div");
    wrap.className = "bst-form";

    const shortcutsHtml = AVAILABLE_BOARD_IMAGES.map(
      (img) => `<button type="button" class="gm-filter-pill" data-b-shortcut="${esc(img.path)}">${esc(img.label)}</button>`
    ).join("");

    wrap.innerHTML = `
      <div class="board-form-grid">
        <label class="map-field span-2">Título da Imagem
          <input type="text" class="init-input" id="bImgTitle" maxlength="80" placeholder="Ex: Mapa do Complexo ou Pista #01" value="${esc(existing ? existing.title : "")}" />
        </label>
        <label class="map-field span-2">Caminho local (./mural/...) ou Link HTTPS
          <input type="text" class="init-input" id="bImgUrl" maxlength="500" placeholder="./mural/arquivo.png ou https://..." value="${esc(existing ? existing.imageUrl : "")}" />
        </label>
        <div class="span-2 board-shortcuts">
          <span class="map-muted">Atalhos da pasta <code>./mural/</code>:</span>
          <div class="board-shortcut-pills">${shortcutsHtml}</div>
        </div>
        <div class="span-2 board-preview-box" id="bImgPreview">
          <span class="map-muted">Pré-visualização imediata aparecerá aqui.</span>
        </div>
        <label class="map-field span-2">Legenda (opcional)
          <textarea class="gm-notes-area bst-notes-input" id="bImgText" placeholder="Descrição, pistas ou anotações sobre esta imagem...">${esc(existing ? existing.text : "")}</textarea>
        </label>
        <label class="map-field">Estilo Esmeralda
          <select class="init-input" id="bImgStyle">
            ${CARD_STYLES.map((s) => `<option value="${s.id}"${(existing ? existing.style : "default") === s.id ? " selected" : ""}>${s.label}</option>`).join("")}
          </select>
        </label>
        <label class="map-field">Enquadramento
          <select class="init-input" id="bImgFit">
            <option value="cover"${(existing ? existing.imageFit : "cover") === "cover" ? " selected" : ""}>Preencher (cover)</option>
            <option value="contain"${existing && existing.imageFit === "contain" ? " selected" : ""}>Inteira sem corte (contain)</option>
          </select>
        </label>
        ${
          gm
            ? `<label class="bst-secret-toggle"><input type="checkbox" id="bImgHidden"${existing && existing.hiddenFromPlayers ? " checked" : ""} /> <span>Oculto dos jogadores</span></label>
               <label class="bst-secret-toggle"><input type="checkbox" id="bImgLocked"${existing && existing.locked ? " checked" : ""} /> <span>Travado (jogadores não movem)</span></label>`
            : ""
        }
      </div>
    `;

    const urlIn = wrap.querySelector("#bImgUrl");
    const fitSel = wrap.querySelector("#bImgFit");
    const previewBox = wrap.querySelector("#bImgPreview");

    function updatePreview() {
      const raw = (urlIn.value || "").trim();
      if (!raw) {
        previewBox.innerHTML = `<span class="map-muted">Pré-visualização imediata aparecerá aqui.</span>`;
        return;
      }
      if (/^(data|blob|javascript):/i.test(raw)) {
        previewBox.innerHTML = `<span class="map-muted">⚠ Imagens em base64 não são permitidas. Use <code>./mural/...</code> ou um link <code>https://...</code>.</span>`;
        return;
      }
      const clean = sanitizeImageUrl(raw);
      if (!clean) {
        previewBox.innerHTML = `<span class="map-muted">Informe um caminho começando com <code>./</code> ou um link <code>https://</code>.</span>`;
        return;
      }
      const img = document.createElement("img");
      img.src = clean;
      img.className = `board-preview-img fit-${fitSel.value}`;
      img.alt = "Pré-visualização";
      img.onerror = () => {
        previewBox.innerHTML = `<span class="map-muted">Arquivo ainda não encontrado em <code>${esc(clean)}</code> (você pode salvar mesmo assim e subir o arquivo depois).</span>`;
      };
      previewBox.innerHTML = "";
      previewBox.appendChild(img);
    }

    urlIn.addEventListener("input", updatePreview);
    fitSel.addEventListener("change", updatePreview);
    wrap.querySelectorAll("[data-b-shortcut]").forEach((btn) => {
      btn.addEventListener("click", () => {
        urlIn.value = btn.dataset.bShortcut;
        const titleIn = wrap.querySelector("#bImgTitle");
        if (!titleIn.value.trim()) titleIn.value = btn.textContent;
        updatePreview();
      });
    });
    updatePreview();

    G.openModal({
      iconHtml: G.ICONS.star,
      category: `Mural • ${getActiveBoardName()}`,
      title: isEdit ? "Editar Card de Imagem" : "Nova Imagem no Mural",
      wide: true,
      customEl: wrap,
      actions: [
        {
          label: isEdit ? "Salvar Imagem" : "Adicionar ao Mural",
          onClick: () => {
            const rawUrl = (urlIn.value || "").trim();
            if (/^(data|blob|javascript):/i.test(rawUrl)) {
              G.showToast("Base64 não é permitido. Use ./mural/... ou link https://...");
              return;
            }
            const cleanUrl = sanitizeImageUrl(rawUrl);
            if (!cleanUrl) {
              G.showToast("Informe um caminho ./mural/... ou link https:// válido.");
              urlIn.focus();
              return;
            }
            const title = (wrap.querySelector("#bImgTitle").value || "").trim() || "Imagem";
            const text = (wrap.querySelector("#bImgText").value || "").trim();
            const style = wrap.querySelector("#bImgStyle").value;
            const imageFit = fitSel.value;
            const hiddenFromPlayers = gm ? wrap.querySelector("#bImgHidden").checked : false;
            const locked = gm ? wrap.querySelector("#bImgLocked").checked : false;

            if (isEdit) {
              writeItem(existing.id, { title, text, imageUrl: cleanUrl, imageFit, style, hiddenFromPlayers, locked });
              G.showToast("Card de imagem atualizado.");
            } else {
              const id = `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
              const width = 300;
              const pos = getSpawnCoords(width);
              writeItem(id, {
                boardId: B.currentBoardId,
                kind: "image",
                title,
                text,
                imageUrl: cleanUrl,
                imageFit,
                x: pos.x,
                y: pos.y,
                width,
                zIndex: nextZIndex(),
                style,
                hiddenFromPlayers,
                locked,
                createdBy: G.state.sessionDisplayName || (gm ? "Mestre" : "Jogador"),
                createdRole: G.state.sessionRole || "gm"
              });
              if (!hiddenFromPlayers) {
                G.logSessionEvent("system", `Nova imagem no Mural: "${title}"`, `Quadro: ${getActiveBoardName()}`);
              }
              G.showToast(`"${title}" adicionada ao Mural!`);
            }
            G.closeModal();
          }
        }
      ]
    });
  }

  function openNoteModal(existing = null) {
    const isEdit = Boolean(existing);
    const gm = isGM();
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="board-form-grid">
        <label class="map-field span-2">Título da Nota
          <input type="text" class="init-input" id="bNoteTitle" maxlength="80" placeholder="Ex: Pista sobre o Dr. Destino" value="${esc(existing ? existing.title : "")}" />
        </label>
        <label class="map-field span-2">Conteúdo
          <textarea class="gm-notes-area" id="bNoteText" placeholder="Escreva pistas, teorias, nomes de NPCs ou anotações da investigação...">${esc(existing ? existing.text : "")}</textarea>
        </label>
        <label class="map-field span-2">Estilo Esmeralda
          <select class="init-input" id="bNoteStyle">
            ${CARD_STYLES.map((s) => `<option value="${s.id}"${(existing ? existing.style : "default") === s.id ? " selected" : ""}>${s.label}</option>`).join("")}
          </select>
        </label>
        ${
          gm
            ? `<label class="bst-secret-toggle"><input type="checkbox" id="bNoteHidden"${existing && existing.hiddenFromPlayers ? " checked" : ""} /> <span>Oculto dos jogadores</span></label>
               <label class="bst-secret-toggle"><input type="checkbox" id="bNoteLocked"${existing && existing.locked ? " checked" : ""} /> <span>Travado (jogadores não movem)</span></label>`
            : ""
        }
      </div>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: `Mural • ${getActiveBoardName()}`,
      title: isEdit ? "Editar Nota" : "Nova Nota no Mural",
      customEl: wrap,
      actions: [
        {
          label: isEdit ? "Salvar Nota" : "Adicionar Nota",
          onClick: () => {
            const title = (wrap.querySelector("#bNoteTitle").value || "").trim() || "Nota";
            const text = (wrap.querySelector("#bNoteText").value || "").trim();
            const style = wrap.querySelector("#bNoteStyle").value;
            const hiddenFromPlayers = gm ? wrap.querySelector("#bNoteHidden").checked : false;
            const locked = gm ? wrap.querySelector("#bNoteLocked").checked : false;

            if (isEdit) {
              writeItem(existing.id, { title, text, style, hiddenFromPlayers, locked });
              G.showToast("Nota atualizada.");
            } else {
              const id = `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
              const width = 250;
              const pos = getSpawnCoords(width);
              writeItem(id, {
                boardId: B.currentBoardId,
                kind: "note",
                title,
                text,
                imageUrl: "",
                x: pos.x,
                y: pos.y,
                width,
                zIndex: nextZIndex(),
                style,
                hiddenFromPlayers,
                locked,
                createdBy: G.state.sessionDisplayName || (gm ? "Mestre" : "Jogador"),
                createdRole: G.state.sessionRole || "gm"
              });
              if (!hiddenFromPlayers) {
                G.logSessionEvent("system", `Nova nota no Mural: "${title}"`, `Quadro: ${getActiveBoardName()}`);
              }
              G.showToast(`Nota "${title}" adicionada ao Mural!`);
            }
            G.closeModal();
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     12. EVENTOS
     ------------------------------------------------------------------------ */
  viewportEl.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  viewportEl.addEventListener("auxclick", (e) => {
    if (e.button === 1) e.preventDefault();
  });
  viewportEl.addEventListener(
    "wheel",
    (e) => {
      if (!isBoardVisible()) return;
      e.preventDefault();
      const { lx, ly } = clientToLocal(e.clientX, e.clientY);
      zoomAt(B.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), lx, ly);
    },
    { passive: false }
  );

  $("boardBackMenuBtn").addEventListener("click", () => G.showView("menu"));
  $("boardOpenMapBtn").addEventListener("click", () => G.showView("map"));
  openGmBtn.addEventListener("click", () => G.showView("gm"));
  $("boardZoomInBtn").addEventListener("click", () => zoomCenter(1.2));
  $("boardZoomOutBtn").addEventListener("click", () => zoomCenter(1 / 1.2));
  $("boardZoomFitBtn").addEventListener("click", fitAll);

  if (undoBtn) undoBtn.addEventListener("click", performUndo);
  if (redoBtn) redoBtn.addEventListener("click", performRedo);

  addImageBtn.addEventListener("click", () => openImageModal(null));
  addNoteBtn.addEventListener("click", () => openNoteModal(null));
  connectBtn.addEventListener("click", () => {
    B.connectMode = !B.connectMode;
    B.connectFromId = null;
    if (B.connectMode) B.panMode = false;
    renderToolbar();
    renderBoard();
  });
  panModeBtn.addEventListener("click", () => {
    B.panMode = !B.panMode;
    if (B.panMode) {
      B.connectMode = false;
      B.connectFromId = null;
    }
    renderToolbar();
  });

  addTabBtn.addEventListener("click", () => {
    if (!isGM()) return;
    const name = (window.prompt("Nome do novo quadro (ex: Facções, Vilões, Pistas Ato 2):", "") || "").trim();
    if (!name) return;
    const id = `brd_${Date.now().toString(36)}`;
    const nextOrder = getSortedBoards().length + 1;
    writeBoardTab({ id, name: name.slice(0, 40), order: nextOrder, createdAt: Date.now() });
    B.currentBoardId = id;
    B.fitted = false;
    renderTabs();
    renderBoard();
    requestAnimationFrame(fitAll);
    G.logSessionEvent("system", `Novo quadro criado no Mural: "${name}"`, "Mural da Mesa", "Mestre");
    if (isBoardVisible()) G.pushPresenceToCloud();
    G.showToast(`Quadro "${name}" criado!`);
  });

  allowPlayersChk.addEventListener("change", () => {
    if (!isGM()) return;
    const allow = allowPlayersChk.checked;
    writeBoardState({ allowPlayersEdit: allow });
    G.showToast(allow ? "Jogadores agora podem editar o Mural." : "Mural em modo somente leitura para jogadores.");
  });

  stopSpotlightBtn.addEventListener("click", endSpotlightForAll);
  spotlightEndAllBtn.addEventListener("click", endSpotlightForAll);
  spotlightCloseBtn.addEventListener("click", closeLightboxLocally);
  spotlightBackdrop.addEventListener("click", (e) => {
    if (e.target === spotlightBackdrop) closeLightboxLocally();
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement ? document.activeElement.tagName : "";
    const inInput = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);

    if (e.code === "Space" && isBoardVisible() && !inInput) {
      if (!B.spaceHeld) {
        B.spaceHeld = true;
        viewportEl.classList.add("is-pan-mode");
      }
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      if (!spotlightBackdrop.classList.contains("view-hidden")) {
        closeLightboxLocally();
        return;
      }
      if (isBoardVisible()) {
        if (B.connectMode) {
          B.connectMode = false;
          B.connectFromId = null;
          renderToolbar();
        }
        B.selectedId = null;
        renderBoard();
      }
      return;
    }
    if (!isBoardVisible() || inInput) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        performRedo();
        return;
      }
    }
    if ((e.key === "Delete" || e.key === "Backspace") && B.selectedId) {
      e.preventDefault();
      removeItemWithUndo(B.selectedId);
    }
  });

  document.addEventListener("keyup", (e) => {
    if (e.code === "Space" && B.spaceHeld) {
      B.spaceHeld = false;
      viewportEl.classList.toggle("is-pan-mode", B.panMode);
    }
  });

  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:view", (e) => {
    const view = e.detail && e.detail.view;
    syncSpotlightOverlay();
    if (view !== "board") {
      B.pointers.clear();
      B.drag = null;
      B.resize = null;
      B.pan = null;
      B.pinch = null;
      B.spaceHeld = false;
      return;
    }
    renderTabs();
    renderToolbar();
    renderBoard();
    requestAnimationFrame(() => {
      if (!B.fitted) fitAll();
      else applyTransform();
    });
  });

  window.GrimorioBoard = {
    AVAILABLE_BOARD_IMAGES,
    getActiveBoardName,
    exportBackup: () => ({
      boards: Object.values(B.boards),
      items: Object.values(B.items),
      links: Object.values(B.links),
      state: { ...B.state }
    }),
    importBackup: async (data) => {
      if (!data || !isGM()) return;
      if (Array.isArray(data.boards)) {
        for (const bd of data.boards) {
          if (!bd || !bd.id) continue;
          B.boards[bd.id] = { ...bd };
          if (cloudOn()) await G.cloud.fs.setDoc(G.getCloudDoc("boards", bd.id), bd, { merge: true }).catch(() => {});
        }
      }
      if (Array.isArray(data.items)) {
        for (const it of data.items) {
          if (!it || !it.id) continue;
          B.items[it.id] = { ...it };
          if (cloudOn()) await G.cloud.fs.setDoc(G.getCloudDoc("board_items", it.id), it, { merge: true }).catch(() => {});
        }
      }
      if (Array.isArray(data.links)) {
        for (const lk of data.links) {
          if (!lk || !lk.id) continue;
          B.links[lk.id] = { ...lk };
          if (cloudOn()) await G.cloud.fs.setDoc(G.getCloudDoc("board_links", lk.id), lk, { merge: true }).catch(() => {});
        }
      }
      renderTabs();
      renderBoard();
    },
    getWriteStats: () => ({ ...B.stats })
  };

  seedLocalBoards();
  renderToolbar();
  renderBoard();
  if (cloudOn()) attachListeners();
})();
