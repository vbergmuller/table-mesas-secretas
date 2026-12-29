/* ==========================================================================
   MESA TÁTICA — GRID DE BATALHA ESTILO OWLBEAR RODEO
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (./js/core.js) e usa window.GrimorioSfx.
   • Firestore (Spark): mesas/mesa-principal/battle_maps/current
                        mesas/mesa-principal/map_tokens/{tokenId}
   • Moldes de área (Explosão / Cone) são objetos interativos (kind:"template")
     que podem ser movidos, girados, redimensionados, duplicados e deletados.
   • Tecla Delete/Backspace, Ctrl+Z / Ctrl+Y (Undo/Redo), Ctrl+D (Duplicar),
     Ghost Snap com distância em espaços, barra flutuante contextual e atalhos.
   • REGRA DE ECONOMIA: arrastar/ajustar/pintar é 100% local; gravação no
     Firestore acontece UMA ÚNICA VEZ no pointerup.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Mesa Tática: núcleo (js/core.js) não encontrado.");
    return;
  }

  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const esc = G.escapeHtml;
  const SVG_NS = "http://www.w3.org/2000/svg";

  /* ------------------------------------------------------------------------
     1. CONFIGURAÇÃO
     ------------------------------------------------------------------------ */
  const CELL = 48;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 3;
  const PING_THROTTLE_MS = 900;
  const PING_MAX_AGE_MS = 15000;
  const MAX_HISTORY = 40;

  const AVAILABLE_MAPS = [
    { id: "procedural", name: "Grid Tático Procedural Esmeralda", imageUrl: "", cols: 20, rows: 14 },
    { id: "cidade", name: "Ruas de Nova York", imageUrl: "./mapas/cidade.jpg", cols: 24, rows: 16 },
    { id: "base-hidra", name: "Base Secreta da HIDRA", imageUrl: "./mapas/base-hidra.jpg", cols: 22, rows: 14 },
    { id: "asgard", name: "Ponte do Bifrost (Asgard)", imageUrl: "./mapas/asgard.jpg", cols: 20, rows: 14 },
    { id: "sanctum", name: "Sanctum Sanctorum", imageUrl: "./mapas/sanctum.jpg", cols: 18, rows: 14 }
  ];

  const DEFAULT_MAP = {
    mapId: "procedural",
    name: "Grid Tático Procedural Esmeralda",
    imageUrl: "",
    cols: 20,
    rows: 14,
    scaleNote: "1 espaço = 1,5 m (5 pés)",
    fogEnabled: false,
    fogHidden: [],
    ping: null,
    activeSceneId: "",
    activeSceneName: "",
    tokenShape: "square" // "square" | "circle"
  };

  const TOOL_LABELS = {
    move: "Mover (V)",
    ruler: "Régua (R)",
    circle: "Criar Explosão (C)",
    cone: "Criar Cone (K)",
    ping: "Ping (P)",
    fog: "Névoa (F)"
  };

  const TOKEN_STATUS_LIST = [
    { id: "Atordoado", icon: "⚡", label: "Atordoado" },
    { id: "Caído", icon: "⬇", label: "Caído" },
    { id: "Cego", icon: "◌", label: "Cego" },
    { id: "Agarrado", icon: "⛓", label: "Agarrado" },
    { id: "Invisível", icon: "👻", label: "Invisível" },
    { id: "Protegido", icon: "🛡", label: "Protegido" }
  ];

  /* ------------------------------------------------------------------------
     2. ESTADO LOCAL
     ------------------------------------------------------------------------ */
  const M = {
    map: { ...DEFAULT_MAP },
    fogSet: new Set(),
    tokens: {},
    tool: "move",
    fogBrush: "hide",
    zoom: 1,
    panX: 0,
    panY: 0,
    fitted: false,
    sideCollapsed: false,
    sideTab: "control", // "control" | "scenes" | "library"
    selectedId: null,
    spaceHeld: false,

    pointers: new Map(),
    drag: null,
    tplAdjust: null,
    tplDraft: null,
    pan: null,
    pinch: null,
    pendingSelect: null,
    fogPaint: null,
    ruler: null,
    powerOverlay: null,

    undoStack: [],
    redoStack: [],

    lastPingSentAt: 0,
    lastPingShownAt: 0,
    listenersAttached: false,
    imageStatus: {},
    warnedImages: {},
    stats: { tokenWrites: 0, mapWrites: 0 }
  };

  /* ------------------------------------------------------------------------
     3. DOM
     ------------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  const mapStage = $("mapStage");
  if (!mapStage) return;

  const mapBody = mapStage.querySelector(".map-body");
  const viewport = $("mapViewport");
  const quickBar = $("mapQuickBar");
  const board = $("mapBoard");
  const bgEl = $("mapBg");
  const templatesSvg = $("mapTemplatesSvg");
  const turnGlow = $("mapTurnGlow");
  const tokenLayer = $("mapTokenLayer");
  const fogSvg = $("mapFogSvg");
  const overlaySvg = $("mapOverlaySvg");
  const sidePanel = $("mapSidePanel");
  const toolbar = $("mapToolbar");
  const zoomLabel = $("mapZoomLabel");
  const statusLine = $("mapStatusLine");
  const turnNameEl = $("mapTurnName");
  const roundNumEl = $("mapRoundNum");
  const eyebrowEl = $("mapEyebrow");
  const radiusInput = $("mapTemplateRadius");
  const openGmBtn = $("mapOpenGmBtn");
  const openSheetBtn = $("mapOpenSheetBtn");
  const undoBtn = $("mapUndoBtn");
  const redoBtn = $("mapRedoBtn");
  const toggleSideBtn = $("mapToggleSideBtn");

  const powerLayer = document.createElementNS(SVG_NS, "g");
  const toolLayer = document.createElementNS(SVG_NS, "g");
  const pingLayer = document.createElementNS(SVG_NS, "g");
  overlaySvg.appendChild(powerLayer);
  overlaySvg.appendChild(toolLayer);
  overlaySvg.appendChild(pingLayer);
  const powerBannerEl = $("mapPowerBanner");

  /* ------------------------------------------------------------------------
     4. UTILITÁRIOS
     ------------------------------------------------------------------------ */
  function num(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clampInt(v, min, max, fallback = min) {
    const n = Math.round(num(v, fallback));
    return Math.max(min, Math.min(max, n));
  }

  function sanitizeAssetPath(p) {
    const s = String(p || "").trim();
    if (!s || /^(data|javascript|blob):/i.test(s) || s.length > 500) return "";
    return s;
  }

  function isGM() {
    return G.state.sessionRole === "gm";
  }

  function myCharId() {
    const r = G.state.sessionRole || "";
    return r.startsWith("player_") ? r.slice(7) : null;
  }

  function cloudOn() {
    return G.isCloudReady();
  }

  function cellKey(x, y) {
    return `${x},${y}`;
  }

  function boardW() {
    return M.map.cols * CELL;
  }

  function boardH() {
    return M.map.rows * CELL;
  }

  function normalizeName(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function initialsOf(label) {
    const words = String(label || "?")
      .replace(/#\d+/g, "")
      .split(/\s+/)
      .filter(Boolean);
    return (words.slice(0, 2).map((w) => w[0]).join("") || "?").toUpperCase();
  }

  function tokenNumberSuffix(label) {
    const m = String(label || "").match(/#(\d+)\s*$/);
    return m ? m[1] : "";
  }

  function chebyshev(ax, ay, bx, by) {
    return Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  }

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text != null) el.textContent = text;
    return el;
  }

  /* ------------------------------------------------------------------------
     5. NORMALIZAÇÃO
     ------------------------------------------------------------------------ */
  function normalizeMap(d) {
    const cols = clampInt(d.cols, 5, 60, DEFAULT_MAP.cols);
    const rows = clampInt(d.rows, 5, 60, DEFAULT_MAP.rows);
    const fogHidden = Array.isArray(d.fogHidden)
      ? d.fogHidden.filter((k) => typeof k === "string").slice(0, 3600)
      : [];
    return {
      mapId: typeof d.mapId === "string" ? d.mapId : DEFAULT_MAP.mapId,
      name: typeof d.name === "string" && d.name.trim() ? d.name.trim().slice(0, 60) : DEFAULT_MAP.name,
      imageUrl: sanitizeAssetPath(d.imageUrl),
      cols,
      rows,
      scaleNote: typeof d.scaleNote === "string" ? d.scaleNote.slice(0, 40) : DEFAULT_MAP.scaleNote,
      fogEnabled: Boolean(d.fogEnabled),
      fogHidden,
      ping: d.ping && typeof d.ping === "object" ? d.ping : null,
      activeSceneId: typeof d.activeSceneId === "string" ? d.activeSceneId.slice(0, 60) : "",
      activeSceneName: typeof d.activeSceneName === "string" ? d.activeSceneName.slice(0, 60) : "",
      tokenShape: d.tokenShape === "circle" ? "circle" : "square"
    };
  }

  function normalizeToken(id, d) {
    const kind = d.kind === "player" ? "player" : d.kind === "template" ? "template" : "npc";
    const size = kind === "template" ? 1 : [1, 2, 3].includes(Number(d.size)) ? Number(d.size) : 1;
    const hpMax = Math.max(1, num(d.hpMax, 1));
    const focusMax = Math.max(1, num(d.focusMax, 1));
    return {
      id,
      label: String(d.label || (kind === "template" ? "Molde de Área" : "Token")).slice(0, 44),
      kind,
      refId: String(d.refId || ""),
      npcType: String(d.npcType || ""),
      rank: clampInt(d.rank, 1, 6, 1),
      x: clampInt(d.x, 0, 59, 0),
      y: clampInt(d.y, 0, 59, 0),
      elevation: clampInt(d.elevation, 0, 120, 0),
      size,
      hp: Math.max(-hpMax, num(d.hp, hpMax)),
      hpMax,
      focus: Math.max(-focusMax, num(d.focus, focusMax)),
      focusMax,
      drHealth: Math.max(0, num(d.drHealth, 0)),
      drFocus: Math.max(0, num(d.drFocus, 0)),
      hiddenFromPlayers: Boolean(d.hiddenFromPlayers),
      conditions: Array.isArray(d.conditions) ? d.conditions.filter((c) => typeof c === "string") : [],
      statusConditions: Array.isArray(d.statusConditions) ? d.statusConditions.filter((c) => typeof c === "string") : [],
      auraRadius: clampInt(d.auraRadius, 0, 40, 0),
      imageUrl: sanitizeAssetPath(d.imageUrl),
      initId: String(d.initId || ""),
      shape: d.shape === "cone" ? "cone" : "circle",
      radius: clampInt(d.radius, 1, 40, 6),
      angle: ((Math.round(num(d.angle, 0)) % 360) + 360) % 360,
      createdBy: String(d.createdBy || "").slice(0, 32),
      updatedAt: num(d.updatedAt, 0)
    };
  }

  function rebuildFogSet() {
    M.fogSet = new Set(M.map.fogHidden);
  }

  /* ------------------------------------------------------------------------
     6. VITAIS, PERMISSÕES E GEOMETRIA DE MOLDES
     ------------------------------------------------------------------------ */
  function getTokenVitals(t) {
    if (t.kind === "player" && G.charStates[t.refId]) {
      const c = G.charStates[t.refId];
      const def = G.CHARACTERS[t.refId] || {};
      const dr = def.damageReduction || {};
      const derived =
        window.GrimorioCompendium && typeof window.GrimorioCompendium.computeDerivedBonuses === "function"
          ? window.GrimorioCompendium.computeDerivedBonuses(t.refId)
          : null;
      return {
        hp: c.saude,
        hpMax: c.saudeMax,
        focus: c.focus,
        focusMax: c.focusMax,
        concentrating: Boolean(c.concentrating),
        drHealth: derived ? derived.drHealth : num(dr.health, 0),
        drFocus: derived ? derived.drFocus : num(dr.focus, 0)
      };
    }
    return {
      hp: t.hp,
      hpMax: t.hpMax,
      focus: t.focus,
      focusMax: t.focusMax,
      concentrating: false,
      drHealth: t.drHealth,
      drFocus: t.drFocus
    };
  }

  function computeConditions(v) {
    const list = [];
    if (v.hp <= -v.hpMax) list.push("MORTO");
    else if (v.hp <= 0) list.push("INCONSCIENTE");
    if (v.focus <= -v.focusMax) list.push("ESTILHAÇADO");
    else if (v.focus <= 0) list.push("DESMORALIZADO");
    return list;
  }

  function publicHealthLabel(v) {
    const pct = v.hp / Math.max(1, v.hpMax);
    if (v.hp <= 0) return "Abatido";
    if (pct <= 0.25) return "Gravemente ferido";
    if (pct < 1) return "Ferido";
    return "Ileso";
  }

  function canMoveToken(t) {
    if (!t) return false;
    if (isGM()) return true;
    if (window.GrimorioDirector && typeof window.GrimorioDirector.isPaused === "function" && window.GrimorioDirector.isPaused()) {
      return false;
    }
    if (t.kind === "template") return !t.hiddenFromPlayers;
    return t.kind === "player" && t.refId === myCharId();
  }

  function canDeleteToken(t) {
    if (!t) return false;
    if (isGM()) return true;
    return t.kind === "template" && !t.hiddenFromPlayers;
  }

  function tokenCells(t) {
    const cells = [];
    for (let dx = 0; dx < t.size; dx++) {
      for (let dy = 0; dy < t.size; dy++) cells.push([t.x + dx, t.y + dy]);
    }
    return cells;
  }

  function isTokenFogged(t) {
    if (!M.map.fogEnabled) return false;
    return tokenCells(t).every(([x, y]) => M.fogSet.has(cellKey(x, y)));
  }

  function isTokenVisible(t) {
    if (!t) return false;
    if (isGM()) return true;
    if (t.kind === "player" && t.refId === myCharId()) return true;
    if (t.hiddenFromPlayers) return false;
    if (t.kind !== "template" && isTokenFogged(t)) return false;
    return true;
  }

  function getTemplateCells(shape, cx, cy, radius, angleDeg) {
    const cells = new Set();
    const R = clampInt(radius, 1, 40, 6);
    if (shape === "circle") {
      for (let x = Math.max(0, cx - R); x <= Math.min(M.map.cols - 1, cx + R); x++) {
        for (let y = Math.max(0, cy - R); y <= Math.min(M.map.rows - 1, cy + R); y++) {
          if (Math.hypot(x - cx, y - cy) <= R + 0.35) cells.add(cellKey(x, y));
        }
      }
    } else {
      const angle = (num(angleDeg, 0) * Math.PI) / 180;
      const half = Math.PI / 4;
      for (let x = Math.max(0, cx - R); x <= Math.min(M.map.cols - 1, cx + R); x++) {
        for (let y = Math.max(0, cy - R); y <= Math.min(M.map.rows - 1, cy + R); y++) {
          if (x === cx && y === cy) continue;
          const d = Math.hypot(x - cx, y - cy);
          if (d > R + 0.35) continue;
          let diff = Math.atan2(y - cy, x - cx) - angle;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          if (Math.abs(diff) <= half + 0.06) cells.add(cellKey(x, y));
        }
      }
    }
    return cells;
  }

  function countTargetsInCells(cellSet) {
    return Object.values(M.tokens).filter(
      (t) => t.kind !== "template" && isTokenVisible(t) && tokenCells(t).some(([x, y]) => cellSet.has(cellKey(x, y)))
    ).length;
  }

  /* ------------------------------------------------------------------------
     7. HISTÓRICO UNDO / REDO (CTRL+Z / CTRL+Y)
     ------------------------------------------------------------------------ */
  function updateHistoryUI() {
    if (undoBtn) undoBtn.disabled = M.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = M.redoStack.length === 0;
  }

  function pushHistory(entry) {
    M.undoStack.push(entry);
    if (M.undoStack.length > MAX_HISTORY) M.undoStack.shift();
    M.redoStack.length = 0;
    updateHistoryUI();
  }

  function applyHistoryEntry(entry, direction) {
    const isUndo = direction === "undo";
    if (entry.type === "token") {
      const target = isUndo ? entry.before : entry.after;
      if (!target) {
        if (entry.initSnapshot) removeInitiative(entry.initSnapshot.id);
        deleteToken(entry.id);
      } else {
        const { id, ...data } = target;
        writeToken(entry.id, data);
        if (isUndo && !entry.after && entry.initSnapshot) {
          if (!G.state.gmInitiative.some((i) => i.id === entry.initSnapshot.id)) {
            G.state.gmInitiative.push({ ...entry.initSnapshot });
            G.renderGmInitiative();
            G.pushGmStateToCloud();
          }
        }
        M.selectedId = entry.id;
      }
    } else if (entry.type === "fog") {
      const hidden = isUndo ? entry.before : entry.after;
      writeMap({ fogHidden: [...hidden] });
    }
    renderAll();
    renderSide();
  }

  function performUndo() {
    if (!M.undoStack.length) {
      G.showToast("Nada para desfazer.");
      return;
    }
    const entry = M.undoStack.pop();
    M.redoStack.push(entry);
    applyHistoryEntry(entry, "undo");
    sfx("undo");
    updateHistoryUI();
    G.showToast(`Desfeito: ${entry.label}`);
  }

  function performRedo() {
    if (!M.redoStack.length) {
      G.showToast("Nada para refazer.");
      return;
    }
    const entry = M.redoStack.pop();
    M.undoStack.push(entry);
    applyHistoryEntry(entry, "redo");
    sfx("redo");
    updateHistoryUI();
    G.showToast(`Refeito: ${entry.label}`);
  }

  /* ------------------------------------------------------------------------
     8. ESCRITAS NO FIRESTORE (SEMPRE PONTUAIS, NUNCA DURANTE O ARRASTE)
     ------------------------------------------------------------------------ */
  async function writeToken(id, patch) {
    const prev = M.tokens[id] || {};
    M.tokens[id] = normalizeToken(id, { ...prev, ...patch, updatedAt: Date.now() });
    renderAll();
    if (!cloudOn()) return;
    M.stats.tokenWrites += 1;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("map_tokens", id),
        { ...patch, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Mesa Tática: erro ao salvar token:", err);
      G.showToast("Falha ao salvar o token na nuvem.");
    }
  }

  async function deleteToken(id) {
    delete M.tokens[id];
    if (M.selectedId === id) M.selectedId = null;
    renderAll();
    renderSide();
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.deleteDoc(G.getCloudDoc("map_tokens", id));
    } catch (err) {
      console.error("Mesa Tática: erro ao remover token:", err);
    }
  }

  async function writeMap(patch) {
    M.map = normalizeMap({ ...M.map, ...patch });
    rebuildFogSet();
    renderAll();
    if (!cloudOn()) return;
    M.stats.mapWrites += 1;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("battle_maps", "current"),
        { ...patch, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Mesa Tática: erro ao salvar mapa:", err);
      G.showToast("Falha ao salvar o mapa na nuvem.");
    }
  }

  function removeTokenWithUndo(id) {
    const t = M.tokens[id];
    if (!t || !canDeleteToken(t)) {
      G.showToast("Você não tem permissão para remover este item.");
      return;
    }
    const snapshot = { ...t };
    const initSnapshot = t.kind === "npc" && t.initId
      ? G.state.gmInitiative.find((i) => i.id === t.initId) || null
      : null;

    if (initSnapshot) removeInitiative(initSnapshot.id);
    deleteToken(id);
    pushHistory({
      type: "token",
      id,
      label: `Remover ${snapshot.label}`,
      before: snapshot,
      after: null,
      initSnapshot: initSnapshot ? { ...initSnapshot } : null
    });
    sfx("delete");
    G.showToast(`"${snapshot.label}" removido (Ctrl+Z para desfazer).`, performUndo, "Desfazer");
  }

  function duplicateToken(id) {
    const t = M.tokens[id];
    if (!t) return;
    if (t.kind === "player") {
      G.showToast("Heróis são únicos no mapa.");
      return;
    }
    if (!canDeleteToken(t)) return;
    const newId = `${t.kind === "template" ? "tpl" : "npc"}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nx = Math.min(M.map.cols - t.size, t.x + 1);
    const ny = Math.min(M.map.rows - t.size, t.y + 1);
    const copyData = {
      ...t,
      x: nx,
      y: ny,
      initId: "",
      label: t.kind === "template" ? `${t.label}` : `${t.label.replace(/\s*#\d+$/, "")} #${nextTokenNumber(t.refId, t.label)}`
    };
    delete copyData.id;
    writeToken(newId, copyData);
    M.selectedId = newId;
    pushHistory({
      type: "token",
      id: newId,
      label: `Duplicar ${t.label}`,
      before: null,
      after: { ...M.tokens[newId] }
    });
    sfx(t.kind === "template" ? "template" : "drop");
    renderAll();
    renderSide();
    G.showToast(`"${M.tokens[newId].label}" duplicado.`);
  }

  /* ------------------------------------------------------------------------
     9. LISTENERS EM TEMPO REAL
     ------------------------------------------------------------------------ */
  function attachListeners() {
    if (M.listenersAttached || !cloudOn()) return;
    M.listenersAttached = true;
    const fs = G.cloud.fs;

    fs.onSnapshot(
      G.getCloudDoc("battle_maps", "current"),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const next = normalizeMap(data);
        if (M.fogPaint) next.fogHidden = M.map.fogHidden;
        const sizeChanged = next.cols !== M.map.cols || next.rows !== M.map.rows;
        M.map = next;
        rebuildFogSet();
        if (sizeChanged) M.fitted = false;
        handleRemotePing(data.ping);
        renderAll();
        if (sizeChanged && isMapVisible()) fitToViewport();
        renderSideIfIdle();
      },
      (err) => console.error("Mesa Tática: erro no listener do mapa:", err)
    );

    fs.onSnapshot(
      G.getCloudCollection("map_tokens"),
      (snap) => {
        const next = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = normalizeToken(docSnap.id, docSnap.data());
        });
        M.tokens = next;
        if (M.selectedId && !M.tokens[M.selectedId]) M.selectedId = null;
        renderAll();
        renderSideIfIdle();
      },
      (err) => console.error("Mesa Tática: erro no listener de tokens:", err)
    );
  }

  /* ------------------------------------------------------------------------
     10. IMAGENS COM FALLBACK
     ------------------------------------------------------------------------ */
  function imageReady(url) {
    if (!url) return false;
    const st = M.imageStatus[url];
    if (st === "ok") return true;
    if (st === "fail" || st === "loading") return false;
    M.imageStatus[url] = "loading";
    const img = new Image();
    img.onload = () => {
      M.imageStatus[url] = "ok";
      renderAll();
    };
    img.onerror = () => {
      M.imageStatus[url] = "fail";
      if (isGM() && !M.warnedImages[url]) {
        M.warnedImages[url] = true;
        G.showToast(`Imagem não encontrada (${url}) — usando visual procedural.`);
      }
      renderAll();
    };
    img.src = url;
    return false;
  }

  /* ------------------------------------------------------------------------
     11. ZOOM & PAN
     ------------------------------------------------------------------------ */
  function isMapVisible() {
    return G.state.activeView === "map";
  }

  function applyTransform() {
    board.style.transform = `translate(${M.panX}px, ${M.panY}px) scale(${M.zoom})`;
    zoomLabel.textContent = `${Math.round(M.zoom * 100)}%`;
  }

  function fitToViewport() {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (!vw || !vh) return;
    const pad = 28;
    const z = Math.min((vw - pad) / boardW(), (vh - pad) / boardH());
    M.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    M.panX = (vw - boardW() * M.zoom) / 2;
    M.panY = (vh - boardH() * M.zoom) / 2;
    M.fitted = true;
    applyTransform();
  }

  function zoomAt(newZoom, localX, localY) {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
    const bx = (localX - M.panX) / M.zoom;
    const by = (localY - M.panY) / M.zoom;
    M.zoom = z;
    M.panX = localX - bx * z;
    M.panY = localY - by * z;
    applyTransform();
  }

  function zoomCenter(factor) {
    zoomAt(M.zoom * factor, viewport.clientWidth / 2, viewport.clientHeight / 2);
  }

  function stageFactor() {
    const rect = viewport.getBoundingClientRect();
    return rect.width > 0 ? viewport.offsetWidth / rect.width : 1;
  }

  function clientToLocal(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    const f = stageFactor();
    return { lx: (clientX - rect.left) * f, ly: (clientY - rect.top) * f };
  }

  function clientToBoard(clientX, clientY) {
    const { lx, ly } = clientToLocal(clientX, clientY);
    return { bx: (lx - M.panX) / M.zoom, by: (ly - M.panY) / M.zoom };
  }

  function boardToCell(bx, by) {
    return {
      cx: Math.max(0, Math.min(M.map.cols - 1, Math.floor(bx / CELL))),
      cy: Math.max(0, Math.min(M.map.rows - 1, Math.floor(by / CELL)))
    };
  }

  function centerOnToken(t) {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const cx = (t.x + t.size / 2) * CELL;
    const cy = (t.y + t.size / 2) * CELL;
    M.panX = vw / 2 - cx * M.zoom;
    M.panY = vh / 2 - cy * M.zoom;
    applyTransform();
  }

  /* ------------------------------------------------------------------------
     12. RENDERIZAÇÃO (TABULEIRO, MOLDES, TOKENS, NÉVOA, OVERLAY, QUICK BAR)
     ------------------------------------------------------------------------ */
  function renderBoardFrame() {
    board.style.width = `${boardW()}px`;
    board.style.height = `${boardH()}px`;
    board.style.setProperty("--cell", `${CELL}px`);
    board.classList.toggle("tokens-square", M.map.tokenShape !== "circle");

    const url = M.map.imageUrl;
    const ok = url ? imageReady(url) : false;
    if (ok) {
      bgEl.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`;
      bgEl.classList.remove("is-procedural");
    } else {
      bgEl.style.backgroundImage = "";
      bgEl.classList.add("is-procedural");
    }

    const failed = url && M.imageStatus[url] === "fail";
    const scenePrefix = M.map.activeSceneName ? `Cena: ${M.map.activeSceneName} • ` : "";
    statusLine.textContent =
      `${scenePrefix}${M.map.name} • ${M.map.cols} × ${M.map.rows}` +
      (failed ? " • grid procedural" : "") +
      (M.map.fogEnabled ? " • névoa ativa" : "") +
      ` • ${TOOL_LABELS[M.tool] || ""} • Del remove • Ctrl+Z desfaz`;

    [templatesSvg, fogSvg, overlaySvg].forEach((svg) => {
      if (!svg) return;
      svg.setAttribute("viewBox", `0 0 ${boardW()} ${boardH()}`);
      svg.setAttribute("width", boardW());
      svg.setAttribute("height", boardH());
    });
  }

  function drawTemplateGeometry(container, { shape, cx, cy, radius, angle, isSelected, isHidden, isDraft, label }) {
    const R = clampInt(radius, 1, 40, 6);
    const cells = getTemplateCells(shape, cx, cy, R, angle);
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute(
      "class",
      [
        "tpl-shape-group",
        isSelected ? "is-selected" : "",
        isHidden ? "is-hidden" : "",
        isDraft ? "is-draft" : ""
      ]
        .filter(Boolean)
        .join(" ")
    );

    cells.forEach((k) => {
      const [x, y] = k.split(",").map(Number);
      g.appendChild(svgEl("rect", { x: x * CELL + 1, y: y * CELL + 1, width: CELL - 2, height: CELL - 2, rx: 3, class: "ov-area-cell" }));
    });

    const px = (cx + 0.5) * CELL;
    const py = (cy + 0.5) * CELL;
    const rr = (R + 0.5) * CELL;

    if (shape === "circle") {
      g.appendChild(svgEl("circle", { cx: px, cy: py, r: rr, class: "ov-area-shape" }));
    } else {
      const rad = (num(angle, 0) * Math.PI) / 180;
      const half = Math.PI / 4;
      const a1 = rad - half;
      const a2 = rad + half;
      const d = `M ${px} ${py} L ${px + rr * Math.cos(a1)} ${py + rr * Math.sin(a1)} A ${rr} ${rr} 0 0 1 ${px + rr * Math.cos(a2)} ${py + rr * Math.sin(a2)} Z`;
      g.appendChild(svgEl("path", { d, class: "ov-area-shape" }));
    }

    if (isDraft) {
      const n = countTargetsInCells(cells);
      const txt = `${label || (shape === "circle" ? "Explosão" : "Cone")} • ${R} esp. • ${n} ${n === 1 ? "alvo" : "alvos"}`;
      const w = Math.max(88, txt.length * 7 + 18);
      g.appendChild(svgEl("rect", { x: px - w / 2, y: py - 34, width: w, height: 22, rx: 6, class: "ov-label-bg" }));
      g.appendChild(svgEl("text", { x: px, y: py - 19, class: "ov-label" }, txt));
    }

    container.appendChild(g);
  }

  function renderTemplatesLayer() {
    if (!templatesSvg) return;
    templatesSvg.innerHTML = "";
    // Auras de alcance nos tokens (Chebyshev)
    Object.values(M.tokens)
      .filter((t) => t.kind !== "template" && t.auraRadius > 0 && isTokenVisible(t))
      .forEach((t) => {
        let tx = t.x;
        let ty = t.y;
        if (M.drag && M.drag.id === t.id && M.drag.moved) {
          tx = M.drag.previewX;
          ty = M.drag.previewY;
        }
        const half = (t.auraRadius + t.size / 2) * CELL;
        const cx = (tx + t.size / 2) * CELL;
        const cy = (ty + t.size / 2) * CELL;
        templatesSvg.appendChild(
          svgEl("rect", {
            x: cx - half,
            y: cy - half,
            width: half * 2,
            height: half * 2,
            rx: 8,
            class: "ov-token-aura"
          })
        );
      });
    Object.values(M.tokens)
      .filter((t) => t.kind === "template" && isTokenVisible(t))
      .forEach((t) => {
        let cx = t.x;
        let cy = t.y;
        let radius = t.radius;
        let angle = t.angle;
        if (M.drag && M.drag.id === t.id && M.drag.moved) {
          cx = M.drag.previewX;
          cy = M.drag.previewY;
        }
        if (M.tplAdjust && M.tplAdjust.id === t.id) {
          radius = M.tplAdjust.radius;
          angle = M.tplAdjust.angle;
        }
        drawTemplateGeometry(templatesSvg, {
          shape: t.shape,
          cx,
          cy,
          radius,
          angle,
          isSelected: M.selectedId === t.id,
          isHidden: t.hiddenFromPlayers,
          isDraft: false
        });
      });
  }

  function getTurnTokenId() {
    const entry = G.getCurrentTurnEntry();
    if (!entry) return null;
    const entryName = normalizeName(entry.name);
    const list = Object.values(M.tokens).filter((t) => t.kind !== "template");
    const byInit = list.find((t) => t.initId && t.initId === entry.id);
    if (byInit) return byInit.id;
    const byName = list.find((t) => normalizeName(t.label) === entryName);
    if (byName) return byName.id;
    const byHero = list.find(
      (t) => t.kind === "player" && G.CHARACTERS[t.refId] && normalizeName(G.CHARACTERS[t.refId].fullName) === entryName
    );
    return byHero ? byHero.id : null;
  }

  function buildTokenInner(t, v, conds) {
    if (t.kind === "template") {
      const cells = getTemplateCells(t.shape, t.x, t.y, t.radius, t.angle);
      const count = countTargetsInCells(cells);
      const icon = t.shape === "cone" ? "◤" : "◎";
      const badges = [];
      if (t.hiddenFromPlayers && isGM()) badges.push(`<span class="tk-badge is-hidden">OCULTO</span>`);
      badges.push(`<span class="tk-badge">${t.radius} esp. • ${count} ${count === 1 ? "alvo" : "alvos"}</span>`);
      return `
        <div class="map-token-badges">${badges.join("")}</div>
        <div class="map-token-disc is-template-disc" title="Arraste para mover • Delete para remover">
          <span class="map-tpl-ico" style="${t.shape === "cone" ? `transform: rotate(${t.angle}deg)` : ""}">${icon}</span>
        </div>
        <div class="map-token-name">${esc(t.label)}</div>
      `;
    }

    let imgHtml = "";
    const heroSavedUrl =
      t.kind === "player" && G.charStates[t.refId] && G.charStates[t.refId].tokenUrl
        ? G.charStates[t.refId].tokenUrl
        : "";
    const effectiveCustomUrl = heroSavedUrl || t.imageUrl || "";
    const custom = effectiveCustomUrl && imageReady(effectiveCustomUrl) ? effectiveCustomUrl : "";
    const heroPortrait = t.kind === "player" ? G.resolvedAssets.portraits[t.refId] : "";
    if (custom) {
      imgHtml = `<img src="${esc(custom)}" alt="" draggable="false" />`;
    } else if (heroPortrait) {
      imgHtml = `<img class="is-portrait" src="${esc(heroPortrait)}" alt="" draggable="false" />`;
    } else {
      imgHtml = `<span class="map-token-initials">${esc(initialsOf(t.label))}</span>`;
    }

    const showNumbers = isGM() || (t.kind === "player" && t.refId === myCharId());
    const hpPct = Math.max(0, Math.min(100, (v.hp / Math.max(1, v.hpMax)) * 100));
    const badges = [];
    if (t.elevation > 0) badges.push(`<span class="tk-badge is-elev">↑ ${t.elevation}</span>`);
    if (t.hiddenFromPlayers && isGM()) badges.push(`<span class="tk-badge is-hidden">OCULTO</span>`);
    if (v.concentrating) badges.push(`<span class="tk-badge">CONCENTRADO</span>`);
    conds.forEach((c) => badges.push(`<span class="tk-badge is-alert">${esc(c)}</span>`));
    (t.statusConditions || []).forEach((sc) => {
      const meta = TOKEN_STATUS_LIST.find((x) => x.id === sc);
      badges.push(`<span class="tk-badge is-status-cond">${meta ? meta.icon + " " : ""}${esc(sc)}</span>`);
    });
    const numSuffix = tokenNumberSuffix(t.label);

    return `
      <div class="map-token-badges">${badges.join("")}</div>
      <div class="map-token-disc">${imgHtml}${numSuffix ? `<span class="map-token-num">${esc(numSuffix)}</span>` : ""}</div>
      <div class="map-token-hp" title="${showNumbers ? `Saúde ${v.hp}/${v.hpMax}` : publicHealthLabel(v)}"><div class="map-token-hp-fill" style="width:${hpPct}%"></div></div>
      <div class="map-token-name">${esc(t.label)}</div>
    `;
  }

  function renderTokens() {
    const turnId = getTurnTokenId();
    const seen = new Set();
    const mine = myCharId();

    Object.values(M.tokens)
      .sort((a, b) => (a.kind === "template" ? -1 : b.kind === "template" ? 1 : b.size - a.size))
      .forEach((t) => {
        if (!isTokenVisible(t)) return;
        seen.add(t.id);
        let el = tokenLayer.querySelector(`[data-token-id="${CSS.escape(t.id)}"]`);
        if (!el) {
          el = document.createElement("div");
          el.dataset.tokenId = t.id;
          tokenLayer.appendChild(el);
        }
        const v = getTokenVitals(t);
        const conds = t.kind === "template" ? [] : computeConditions(v);
        const isDragging = M.drag && M.drag.id === t.id;

        el.className = [
          "map-token",
          `kind-${t.kind}`,
          `size-${t.size}`,
          t.hiddenFromPlayers ? "is-hidden" : "",
          turnId === t.id ? "is-turn" : "",
          M.selectedId === t.id ? "is-selected" : "",
          t.kind === "player" && t.refId === mine ? "is-mine" : "",
          canMoveToken(t) ? "is-movable" : "",
          t.kind !== "template" && v.hp <= 0 ? "is-down" : "",
          t.kind !== "template" && t.elevation > 0 ? "is-flying" : "",
          isDragging ? "is-dragging" : ""
        ]
          .filter(Boolean)
          .join(" ");

        el.style.width = `${t.size * CELL}px`;
        el.style.height = `${t.size * CELL}px`;
        if (!isDragging) {
          el.style.left = `${t.x * CELL}px`;
          el.style.top = `${t.y * CELL}px`;
        }
        const html = buildTokenInner(t, v, conds);
        if (el._lastHtml !== html) {
          el.innerHTML = html;
          el._lastHtml = html;
        }
      });

    tokenLayer.querySelectorAll(".map-token").forEach((el) => {
      if (!seen.has(el.dataset.tokenId)) el.remove();
    });

    // Alça de redimensionamento / rotação para Molde de Área selecionado
    tokenLayer.querySelectorAll(".map-tpl-handle").forEach((h) => h.remove());
    const sel = M.selectedId ? M.tokens[M.selectedId] : null;
    if (sel && sel.kind === "template" && canMoveToken(sel)) {
      const r = M.tplAdjust && M.tplAdjust.id === sel.id ? M.tplAdjust.radius : sel.radius;
      const angDeg = M.tplAdjust && M.tplAdjust.id === sel.id ? M.tplAdjust.angle : sel.angle;
      const rad = ((sel.shape === "cone" ? angDeg : 0) * Math.PI) / 180;
      const cx = M.drag && M.drag.id === sel.id && M.drag.moved ? M.drag.previewX : sel.x;
      const cy = M.drag && M.drag.id === sel.id && M.drag.moved ? M.drag.previewY : sel.y;
      const distPx = (r + 0.5) * CELL;
      const hx = (cx + 0.5) * CELL + Math.cos(rad) * distPx;
      const hy = (cy + 0.5) * CELL + Math.sin(rad) * distPx;
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "map-tpl-handle";
      handle.dataset.tplHandle = sel.id;
      handle.style.left = `${hx}px`;
      handle.style.top = `${hy}px`;
      handle.title = sel.shape === "cone" ? "Arraste para girar e ajustar o alcance do cone" : "Arraste para ajustar o raio da explosão";
      handle.textContent = sel.shape === "cone" ? "↻" : "↔";
      tokenLayer.appendChild(handle);
    }

    const turnTok = turnId ? M.tokens[turnId] : null;
    if (turnTok && isTokenVisible(turnTok)) {
      turnGlow.classList.remove("view-hidden");
      turnGlow.style.left = `${turnTok.x * CELL}px`;
      turnGlow.style.top = `${turnTok.y * CELL}px`;
      turnGlow.style.width = `${turnTok.size * CELL}px`;
      turnGlow.style.height = `${turnTok.size * CELL}px`;
    } else {
      turnGlow.classList.add("view-hidden");
    }
  }

  function renderFog() {
    fogSvg.innerHTML = "";
    if (!M.map.fogEnabled) return;
    const set = M.fogPaint ? M.fogPaint.set : M.fogSet;
    const gm = isGM();
    const frag = document.createDocumentFragment();
    set.forEach((key) => {
      const [x, y] = key.split(",").map(Number);
      if (!(x >= 0 && y >= 0 && x < M.map.cols && y < M.map.rows)) return;
      const r = document.createElementNS(SVG_NS, "rect");
      r.setAttribute("x", x * CELL);
      r.setAttribute("y", y * CELL);
      r.setAttribute("width", CELL + 0.6);
      r.setAttribute("height", CELL + 0.6);
      r.setAttribute("class", gm ? "fog-cell is-gm" : "fog-cell");
      frag.appendChild(r);
    });
    fogSvg.appendChild(frag);
  }

  function drawLabel(x, y, text, extraClass = "") {
    const w = Math.max(66, text.length * 7.2 + 18);
    toolLayer.appendChild(svgEl("rect", { x: x - w / 2, y: y - 13, width: w, height: 24, rx: 6, class: `ov-label-bg${extraClass ? " " + extraClass : ""}` }));
    toolLayer.appendChild(svgEl("text", { x, y: y + 4, class: "ov-label" }, text));
  }

  function renderOverlay() {
    toolLayer.innerHTML = "";

    // Ghost Snap + Medidor de movimento colorido por alcance (Foundry Drag Ruler!)
    if (M.drag && M.drag.moved) {
      const t = M.tokens[M.drag.id];
      if (t) {
        const nx = M.drag.previewX;
        const ny = M.drag.previewY;
        toolLayer.appendChild(
          svgEl("rect", {
            x: nx * CELL + 2,
            y: ny * CELL + 2,
            width: t.size * CELL - 4,
            height: t.size * CELL - 4,
            rx: 8,
            class: "ov-ghost-snap"
          })
        );
        const dist = chebyshev(M.drag.origX, M.drag.origY, nx, ny);
        if (dist > 0) {
          const x1 = (M.drag.origX + t.size / 2) * CELL;
          const y1 = (M.drag.origY + t.size / 2) * CELL;
          const x2 = (nx + t.size / 2) * CELL;
          const y2 = (ny + t.size / 2) * CELL;
          const speedCls = dist > 12 ? "is-over" : dist > 6 ? "is-dash" : "";
          const meters = (dist * 1.5).toFixed(1).replace(".", ",");
          toolLayer.appendChild(svgEl("line", { x1, y1, x2, y2, class: `ov-ruler${speedCls ? " " + speedCls : ""}` }));
          toolLayer.appendChild(svgEl("circle", { cx: x1, cy: y1, r: 4.5, class: "ov-dot" }));
          drawLabel((x1 + x2) / 2, (y1 + y2) / 2 - 16, `${dist} esp. • ${meters} m`, speedCls);
        }
      }
    }

    if (M.ruler) {
      const { ax, ay, bx, by } = M.ruler;
      const x1 = (ax + 0.5) * CELL;
      const y1 = (ay + 0.5) * CELL;
      const x2 = (bx + 0.5) * CELL;
      const y2 = (by + 0.5) * CELL;
      const horiz = chebyshev(ax, ay, bx, by);
      const tokAt = (cx, cy) =>
        Object.values(M.tokens).find(
          (t) => t.kind !== "template" && isTokenVisible(t) && cx >= t.x && cx < t.x + t.size && cy >= t.y && cy < t.y + t.size
        );
      const tA = tokAt(ax, ay);
      const tB = tokAt(bx, by);
      const ezA = tA ? tA.elevation || 0 : 0;
      const ezB = tB ? tB.elevation || 0 : 0;
      const dz = Math.abs(ezB - ezA);
      const dist = Math.max(horiz, dz);
      const lbl = dz > 0 ? `${dist} esp. (↕${dz} alt)` : `${dist} ${dist === 1 ? "espaço" : "espaços"}`;
      toolLayer.appendChild(svgEl("rect", { x: bx * CELL, y: by * CELL, width: CELL, height: CELL, rx: 4, class: "ov-cell-target" }));
      toolLayer.appendChild(svgEl("line", { x1, y1, x2, y2, class: "ov-ruler" }));
      toolLayer.appendChild(svgEl("circle", { cx: x1, cy: y1, r: 5.5, class: "ov-dot" }));
      toolLayer.appendChild(svgEl("circle", { cx: x2, cy: y2, r: 5.5, class: "ov-dot" }));
      drawLabel((x1 + x2) / 2, (y1 + y2) / 2 - 16, lbl);
    }

    if (M.tplDraft) {
      drawTemplateGeometry(toolLayer, {
        shape: M.tplDraft.shape,
        cx: M.tplDraft.cx,
        cy: M.tplDraft.cy,
        radius: M.tplDraft.radius,
        angle: M.tplDraft.angle,
        isSelected: true,
        isHidden: false,
        isDraft: true
      });
    }

    if (M.fogPaint || M.tool === "fog") {
      toolLayer.appendChild(svgEl("rect", { x: 1, y: 1, width: boardW() - 2, height: boardH() - 2, class: "ov-fog-frame" }));
    }
    renderPowerOverlay();
  }

  function renderPowerOverlay() {
    powerLayer.innerHTML = "";
    const po = M.powerOverlay;
    if (!po || !po.power) {
      if (powerBannerEl) {
        powerBannerEl.classList.add("view-hidden");
        powerBannerEl.innerHTML = "";
      }
      return;
    }

    const power = po.power;
    const g = power.grid || {};
    const cState = G.charStates[po.charId];
    const rank = (cState && cState.rank) || 4;
    const casterToken =
      M.tokens[`hero_${po.charId}`] ||
      Object.values(M.tokens).find((t) => t.kind === "player" && t.refId === po.charId) ||
      null;

    const cx = casterToken ? casterToken.x + (casterToken.size - 1) / 2 : Math.floor(M.map.cols / 2);
    const cy = casterToken ? casterToken.y + (casterToken.size - 1) / 2 : Math.floor(M.map.rows / 2);
    const px = (cx + 0.5) * CELL;
    const py = (cy + 0.5) * CELL;

    const effRange = g.rangePerRank ? g.rangePerRank * rank : g.rangeSpaces || 0;
    const effAreaRad = g.areaRadiusPerRank ? g.areaRadiusPerRank * rank : g.areaRadius || 0;

    // 1. Anel de Alcance Normal (esmeralda) & Dobro com Trouble (âmbar) — padrão Chebyshev (quadrado no grid)
    if (effRange > 0 && effRange <= 60) {
      const halfN = (effRange + 0.5) * CELL;
      powerLayer.appendChild(
        svgEl("rect", {
          x: px - halfN,
          y: py - halfN,
          width: halfN * 2,
          height: halfN * 2,
          rx: 6,
          class: "ov-range-normal"
        })
      );
      if (!g.earshot) {
        const halfT = (effRange * 2 + 0.5) * CELL;
        powerLayer.appendChild(
          svgEl("rect", {
            x: px - halfT,
            y: py - halfT,
            width: halfT * 2,
            height: halfT * 2,
            rx: 8,
            class: "ov-range-trouble"
          })
        );
      }
    }

    // 2. Prévia de Área de Efeito (quando centrado no conjurador ou em ponto de referência)
    if (g.areaType === "circle" && effAreaRad > 0) {
      const drawRad = Math.min(effAreaRad, 40);
      drawTemplateGeometry(powerLayer, {
        shape: "circle",
        cx: Math.round(cx),
        cy: Math.round(cy),
        radius: drawRad,
        angle: 0,
        isSelected: true,
        isHidden: false,
        isDraft: false
      });
    }

    // 3. Contagem de alvos visíveis no alcance / área
    const visibleFoes = Object.values(M.tokens).filter(
      (t) => t.kind !== "template" && isTokenVisible(t) && (!casterToken || t.id !== casterToken.id)
    );
    const inNormal = [];
    const inTrouble = [];
    const inArea = [];
    visibleFoes.forEach((t) => {
      const dist = chebyshev(Math.round(cx), Math.round(cy), t.x, t.y);
      if (effAreaRad > 0 && g.areaSelf && dist <= effAreaRad) inArea.push(`${t.label} (${dist})`);
      if (effRange > 0) {
        if (dist <= effRange) inNormal.push(`${t.label} (${dist})`);
        else if (!g.earshot && dist <= effRange * 2) inTrouble.push(`${t.label} (${dist})`);
      }
    });

    if (powerBannerEl) {
      const chips = [];
      if (effRange > 0) {
        const m = (effRange * 1.5).toFixed(effRange % 2 === 0 ? 0 : 1).replace(".", ",");
        chips.push(`<span class="mpb-chip">Alcance: ${effRange} casas (${m} m)</span>`);
        if (!g.earshot && effRange <= 60) chips.push(`<span class="mpb-chip is-warn">Trouble: ${effRange + 1}–${effRange * 2} casas</span>`);
      }
      if (effAreaRad > 0) chips.push(`<span class="mpb-chip is-area">Área Raio: ${effAreaRad} casas</span>`);
      if (g.pushPerRank) chips.push(`<span class="mpb-chip is-area">Empurrão: ${g.pushPerRank * rank} casas</span>`);
      if (g.los) chips.push(`<span class="mpb-chip">Linha de Visão</span>`);
      if (g.earshot) chips.push(`<span class="mpb-chip">Alcance Auditivo</span>`);
      if (power.conc || power.usesConcentration) chips.push(`<span class="mpb-chip is-warn">Concentração</span>`);

      let targetLine = casterToken
        ? `Origem: <strong>${esc(casterToken.label)}</strong> (${casterToken.x}, ${casterToken.y})`
        : `Token de ${esc((G.CHARACTERS[po.charId] && G.CHARACTERS[po.charId].firstName) || "herói")} não está no mapa (usando centro do grid)`;

      if (inArea.length) targetLine += ` • <strong>Na área (${inArea.length}):</strong> ${esc(inArea.slice(0, 4).join(", "))}`;
      else if (inNormal.length) targetLine += ` • <strong>No alcance (${inNormal.length}):</strong> ${esc(inNormal.slice(0, 4).join(", "))}`;
      if (inTrouble.length) targetLine += ` • <strong>Trouble (${inTrouble.length}):</strong> ${esc(inTrouble.slice(0, 3).join(", "))}`;

      powerBannerEl.classList.remove("view-hidden");
      powerBannerEl.innerHTML = `
        <div class="mpb-top">
          <div class="mpb-title-row">
            <span class="mpb-eyebrow">PROJEÇÃO TÁTICA DE PODER</span>
            <strong class="mpb-title">${esc(power.name)}</strong>
          </div>
          <div class="mpb-actions">
            ${effAreaRad > 0 ? `<button type="button" class="small-btn accent" id="mpbPinTplBtn">◎ Fixar Molde (${Math.min(effAreaRad, 40)} esp.)</button>` : ""}
            <button type="button" class="small-btn" id="mpbClearBtn">✕ Limpar</button>
          </div>
        </div>
        <div class="mpb-chips">${chips.join("")}</div>
        <div class="mpb-targets">${targetLine}</div>
      `;

      const pinBtn = powerBannerEl.querySelector("#mpbPinTplBtn");
      if (pinBtn) {
        pinBtn.addEventListener("click", () => {
          const r = clampInt(effAreaRad, 1, 40, 10);
          const id = `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
          const data = {
            label: power.name.slice(0, 38),
            kind: "template",
            refId: power.id || "",
            x: clampInt(Math.round(cx), 0, M.map.cols - 1),
            y: clampInt(Math.round(cy), 0, M.map.rows - 1),
            size: 1,
            shape: "circle",
            radius: r,
            angle: 0,
            hiddenFromPlayers: false,
            createdBy: G.state.sessionDisplayName || (isGM() ? "Mestre" : "Jogador")
          };
          writeToken(id, data);
          pushHistory({ type: "token", id, label: `Molde ${power.name}`, before: null, after: { ...M.tokens[id] } });
          M.selectedId = id;
          M.powerOverlay = null;
          sfx("confirm");
          renderAll();
          renderSide();
          G.showToast(`Molde "${power.name}" (raio ${r}) fixado no grid!`);
        });
      }
      const clrBtn = powerBannerEl.querySelector("#mpbClearBtn");
      if (clrBtn) {
        clrBtn.addEventListener("click", () => {
          M.powerOverlay = null;
          renderOverlay();
        });
      }
    }
  }

  function projectPowerOnGrid({ charId, power }) {
    if (!power) return;
    M.powerOverlay = { charId: charId || G.state.activeCharId || "loki", power };
    G.showView("map");
    if (isGM() && !M.tokens[`hero_${M.powerOverlay.charId}`]) {
      placeHeroes();
    }
    const casterToken = M.tokens[`hero_${M.powerOverlay.charId}`];
    setTool("move");
    renderAll();
    requestAnimationFrame(() => {
      if (casterToken) centerOnToken(casterToken);
    });
    sfx("spotlight");
  }

  /* Barra Contextual Flutuante estilo Owlbear no topo do viewport */
  function renderQuickBar() {
    if (!quickBar) return;
    const t = M.selectedId ? M.tokens[M.selectedId] : null;
    if (!t || !isTokenVisible(t)) {
      quickBar.classList.add("view-hidden");
      quickBar.innerHTML = "";
      return;
    }

    quickBar.classList.remove("view-hidden");
    const gm = isGM();

    if (t.kind === "template") {
      const cells = getTemplateCells(t.shape, t.x, t.y, t.radius, t.angle);
      const count = countTargetsInCells(cells);
      quickBar.innerHTML = `
        <span class="qb-title">${t.shape === "cone" ? "◤" : "◎"} ${esc(t.label)}</span>
        <span class="qb-meta">${t.radius} esp. • ${count} ${count === 1 ? "alvo" : "alvos"}</span>
        <button type="button" class="qb-btn" data-qb="rad-minus" title="Diminuir raio">− Raio</button>
        <button type="button" class="qb-btn" data-qb="rad-plus" title="Aumentar raio">+ Raio</button>
        ${t.shape === "cone" ? `<button type="button" class="qb-btn" data-qb="rot-45" title="Girar cone +45°">↻ 45°</button>` : ""}
        ${gm ? `<button type="button" class="qb-btn" data-qb="hide" title="Ocultar / Revelar">${t.hiddenFromPlayers ? "👁" : "⊘"}</button>` : ""}
        <button type="button" class="qb-btn" data-qb="dup" title="Duplicar (Ctrl+D)">⧉</button>
        <button type="button" class="qb-btn is-del" data-qb="del" title="Remover (Delete)">🗑</button>
      `;
    } else {
      const v = getTokenVitals(t);
      const isHero = t.kind === "player";
      const isMine = isHero && t.refId === myCharId();
      const B = window.GrimorioBestiary;
      const tpl = !isHero && B ? B.getTemplate(t.refId) : null;
      quickBar.innerHTML = `
        <span class="qb-title">${esc(t.label)}</span>
        <span class="qb-meta">${gm || isMine ? `HP ${v.hp}/${v.hpMax}` : esc(publicHealthLabel(v))}${t.elevation > 0 ? ` • ↑${t.elevation}` : ""}</span>
        ${gm ? `<button type="button" class="qb-btn" data-qb="hp-5" title="-5 Saúde">−5</button>` : ""}
        ${gm ? `<button type="button" class="qb-btn" data-qb="hp+5" title="+5 Saúde">+5</button>` : ""}
        ${gm || isMine ? `<button type="button" class="qb-btn" data-qb="elev+2" title="Subir voo / elevação (+2 casas)">↑+2</button>` : ""}
        ${(gm || isMine) && t.elevation > 0 ? `<button type="button" class="qb-btn" data-qb="elev-2" title="Descer voo / elevação (−2 casas)">↓−2</button>` : ""}
        ${gm && tpl ? `<button type="button" class="qb-btn is-accent" data-qb="atk" title="Rolar Ataque d616">🎲 Atacar</button>` : ""}
        ${gm || isMine ? (isHero ? `<button type="button" class="qb-btn" data-qb="sheet" title="Abrir ficha">Ficha</button>` : "") : ""}
        ${gm ? `<button type="button" class="qb-btn" data-qb="hide" title="Ocultar / Revelar">${t.hiddenFromPlayers ? "👁" : "⊘"}</button>` : ""}
        ${gm && !isHero ? `<button type="button" class="qb-btn" data-qb="dup" title="Duplicar (Ctrl+D)">⧉</button>` : ""}
        ${gm ? `<button type="button" class="qb-btn is-del" data-qb="del" title="Remover (Delete)">🗑</button>` : ""}
      `;
    }

    quickBar.querySelectorAll("[data-qb]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = btn.dataset.qb;
        const cur = M.tokens[t.id];
        if (!cur) return;
        if (act === "del") return removeTokenWithUndo(cur.id);
        if (act === "dup") return duplicateToken(cur.id);
        if (act === "hp-5") return applyVitalDelta(cur.id, "health", -5);
        if (act === "hp+5") return applyVitalDelta(cur.id, "health", 5);
        if (act === "elev+2" || act === "elev-2") {
          const delta = act === "elev+2" ? 2 : -2;
          const nextEl = clampInt((cur.elevation || 0) + delta, 0, 120, 0);
          if (nextEl === (cur.elevation || 0)) return;
          const before = { ...cur };
          writeToken(cur.id, { elevation: nextEl });
          pushHistory({ type: "token", id: cur.id, label: `Elevação ${cur.label}`, before, after: { ...M.tokens[cur.id] } });
          sfx("click");
          renderSide();
          return;
        }
        if (act === "sheet" && cur.kind === "player") return G.openCharacterSheet(cur.refId);
        if (act === "atk" && window.GrimorioBestiary) {
          const tpl = window.GrimorioBestiary.getTemplate(cur.refId);
          if (tpl) window.GrimorioBestiary.openAttackModal(tpl, cur.id);
          return;
        }
        if (act === "hide" && isGM()) {
          const before = { ...cur };
          writeToken(cur.id, { hiddenFromPlayers: !cur.hiddenFromPlayers });
          pushHistory({ type: "token", id: cur.id, label: "Visibilidade", before, after: { ...M.tokens[cur.id] } });
          renderSide();
          return;
        }
        if (act === "rad-minus" || act === "rad-plus") {
          const nextR = clampInt(cur.radius + (act === "rad-plus" ? 1 : -1), 1, 40, cur.radius);
          if (nextR === cur.radius) return;
          const before = { ...cur };
          writeToken(cur.id, { radius: nextR });
          pushHistory({ type: "token", id: cur.id, label: `Raio ${cur.label}`, before, after: { ...M.tokens[cur.id] } });
          sfx("click");
          renderSide();
          return;
        }
        if (act === "rot-45") {
          const before = { ...cur };
          const nextA = (cur.angle + 45) % 360;
          writeToken(cur.id, { angle: nextA });
          pushHistory({ type: "token", id: cur.id, label: `Girar ${cur.label}`, before, after: { ...M.tokens[cur.id] } });
          sfx("click");
          renderSide();
        }
      });
    });
  }

  function renderHeader() {
    const entry = G.getCurrentTurnEntry();
    turnNameEl.textContent = entry ? entry.name : "—";
    roundNumEl.textContent = G.state.gmRound;
    const scLabel = M.map.activeSceneName ? ` • CENA: ${M.map.activeSceneName.toUpperCase()}` : "";
    eyebrowEl.textContent = (isGM() ? "GRID DE BATALHA • MODO MESTRE" : "GRID DE BATALHA • TEMPO REAL") + scLabel;
    openGmBtn.classList.toggle("view-hidden", !isGM());
    openSheetBtn.classList.toggle("view-hidden", isGM() || !myCharId());
    toolbar.querySelectorAll(".gm-only").forEach((b) => b.classList.toggle("view-hidden", !isGM()));
    if (!isGM() && M.tool === "fog") setTool("move");
    updateHistoryUI();
  }

  function renderAll() {
    renderBoardFrame();
    renderTemplatesLayer();
    renderTokens();
    renderFog();
    renderOverlay();
    renderQuickBar();
    renderHeader();
    refreshSideLive();
  }

  /* ------------------------------------------------------------------------
     13. PING SINCRONIZADO
     ------------------------------------------------------------------------ */
  function showPing(x, y, by) {
    const px = (x + 0.5) * CELL;
    const py = (y + 0.5) * CELL;
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "ov-ping");
    [0, 1, 2].forEach((i) => {
      const c = svgEl("circle", { cx: px, cy: py, r: CELL * 0.45, class: "ov-ping-ring" });
      c.style.animationDelay = `${i * 0.35}s`;
      g.appendChild(c);
    });
    g.appendChild(svgEl("circle", { cx: px, cy: py, r: 6, class: "ov-ping-core" }));
    if (by) g.appendChild(svgEl("text", { x: px, y: py - CELL * 0.75, class: "ov-ping-label" }, by));
    pingLayer.appendChild(g);
    setTimeout(() => g.remove(), 2600);
  }

  function handleRemotePing(p) {
    if (!p || typeof p.at !== "number") return;
    if (p.at === M.lastPingShownAt) return;
    M.lastPingShownAt = p.at;
    if (Date.now() - p.at > PING_MAX_AGE_MS) return;
    showPing(clampInt(p.x, 0, 59), clampInt(p.y, 0, 59), String(p.by || "").slice(0, 28));
    if (isMapVisible()) sfx("ping");
  }

  function sendPing(cx, cy) {
    const now = Date.now();
    if (now - M.lastPingSentAt < PING_THROTTLE_MS) return;
    M.lastPingSentAt = now;
    const by = G.state.sessionDisplayName || (isGM() ? "Mestre" : "Jogador");
    M.lastPingShownAt = now;
    showPing(cx, cy, by);
    sfx("ping");
    writeMap({ ping: { x: cx, y: cy, by, at: now } });
  }

  /* ------------------------------------------------------------------------
     14. INTERAÇÃO POR PONTEIRO (MOUSE, CANETA E TOQUE)
     ------------------------------------------------------------------------ */
  function setTool(tool) {
    if (tool === "fog" && !isGM()) return;
    M.tool = tool;
    M.ruler = null;
    M.tplDraft = null;
    viewport.dataset.tool = tool;
    toolbar.querySelectorAll("[data-map-tool]").forEach((b) => b.classList.toggle("active", b.dataset.mapTool === tool));
    toolbar.querySelectorAll("[data-opt-for]").forEach((grp) => {
      grp.classList.toggle("view-hidden", !grp.dataset.optFor.split(" ").includes(tool));
    });
    renderAll();
  }

  function startPan(e, isBackgroundClick) {
    M.pan = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: M.panX,
      panY: M.panY,
      moved: false,
      backgroundClick: isBackgroundClick
    };
    viewport.classList.add("is-panning");
  }

  function cancelDrag() {
    if (!M.drag) return;
    M.drag = null;
    renderAll();
  }

  function applyFogBrush(cx, cy) {
    if (!M.fogPaint) return false;
    const key = cellKey(cx, cy);
    const set = M.fogPaint.set;
    if (M.fogBrush === "hide") {
      if (set.has(key)) return false;
      set.add(key);
    } else {
      if (!set.has(key)) return false;
      set.delete(key);
    }
    M.fogPaint.changed = true;
    return true;
  }

  function onPointerDown(e) {
    if (!isMapVisible()) return;
    if (e.target.closest("#mapQuickBar") || e.target.closest(".map-zoom-controls")) return;

    M.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (M.pointers.size === 2) {
      cancelDrag();
      M.tplAdjust = null;
      M.tplDraft = null;
      M.pan = null;
      M.pendingSelect = null;
      const pts = [...M.pointers.values()];
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      M.pinch = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: M.zoom,
        midX: mid.lx,
        midY: mid.ly,
        panX: M.panX,
        panY: M.panY
      };
      return;
    }
    if (M.pointers.size > 2) return;

    if (e.button === 1 || M.spaceHeld) {
      e.preventDefault();
      startPan(e, false);
      return;
    }
    if (e.button !== 0) return;

    const { bx, by } = clientToBoard(e.clientX, e.clientY);
    const { cx, cy } = boardToCell(bx, by);

    const handleEl = e.target.closest("[data-tpl-handle]");
    if (handleEl) {
      const t = M.tokens[handleEl.dataset.tplHandle];
      if (t && canMoveToken(t)) {
        M.tplAdjust = {
          id: t.id,
          pointerId: e.pointerId,
          origRadius: t.radius,
          origAngle: t.angle,
          radius: t.radius,
          angle: t.angle
        };
        sfx("pick");
        e.preventDefault();
        return;
      }
    }

    const tokenEl = e.target.closest(".map-token");

    switch (M.tool) {
      case "move": {
        if (tokenEl) {
          const t = M.tokens[tokenEl.dataset.tokenId];
          if (t && canMoveToken(t)) {
            M.drag = {
              id: t.id,
              pointerId: e.pointerId,
              startClientX: e.clientX,
              startClientY: e.clientY,
              grabOffX: bx - t.x * CELL,
              grabOffY: by - t.y * CELL,
              origX: t.x,
              origY: t.y,
              previewX: t.x,
              previewY: t.y,
              moved: false,
              el: tokenEl
            };
            sfx("pick");
          } else if (t) {
            if (!isGM() && window.GrimorioDirector && window.GrimorioDirector.isPaused && window.GrimorioDirector.isPaused() && t.kind === "player" && t.refId === myCharId()) {
              G.showToast("⏸ Cena pausada pelo Narrador — movimento travado.");
            }
            M.pendingSelect = { id: t.id, pointerId: e.pointerId };
          }
        } else {
          startPan(e, true);
        }
        break;
      }
      case "ruler":
        M.ruler = { ax: cx, ay: cy, bx: cx, by: cy, pointerId: e.pointerId };
        renderOverlay();
        break;
      case "circle":
      case "cone": {
        const defR = clampInt(radiusInput.value, 1, 40, 6);
        M.tplDraft = {
          shape: M.tool,
          cx,
          cy,
          radius: defR,
          defaultRadius: defR,
          angle: 0,
          dragged: false,
          pointerId: e.pointerId
        };
        renderOverlay();
        break;
      }
      case "ping":
        sendPing(cx, cy);
        break;
      case "fog":
        if (!isGM()) break;
        if (!M.map.fogEnabled) {
          G.showToast("Ligue a Névoa de Guerra no painel lateral para pintar.");
          break;
        }
        M.fogPaint = { set: new Set(M.fogSet), origHidden: [...M.map.fogHidden], pointerId: e.pointerId, changed: false };
        if (applyFogBrush(cx, cy)) renderFog();
        break;
      default:
        break;
    }
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!M.pointers.has(e.pointerId)) return;
    M.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (M.pinch && M.pointers.size >= 2) {
      const pts = [...M.pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const curMid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, M.pinch.zoom * (dist / M.pinch.dist)));
      const ratio = nextZoom / M.pinch.zoom;
      M.panX = curMid.lx - (M.pinch.midX - M.pinch.panX) * ratio;
      M.panY = curMid.ly - (M.pinch.midY - M.pinch.panY) * ratio;
      M.zoom = nextZoom;
      applyTransform();
      return;
    }

    if (M.pan && e.pointerId === M.pan.pointerId) {
      const f = stageFactor();
      const dx = (e.clientX - M.pan.startX) * f;
      const dy = (e.clientY - M.pan.startY) * f;
      if (Math.abs(dx) + Math.abs(dy) > 4) M.pan.moved = true;
      M.panX = M.pan.panX + dx;
      M.panY = M.pan.panY + dy;
      applyTransform();
      return;
    }

    const { bx, by } = clientToBoard(e.clientX, e.clientY);
    const { cx, cy } = boardToCell(bx, by);

    if (M.tplAdjust && e.pointerId === M.tplAdjust.pointerId) {
      const t = M.tokens[M.tplAdjust.id];
      if (!t) return;
      const ox = (t.x + 0.5) * CELL;
      const oy = (t.y + 0.5) * CELL;
      const distCells = clampInt(Math.round(Math.hypot(bx - ox, by - oy) / CELL - 0.5), 1, 40, t.radius);
      M.tplAdjust.radius = distCells;
      if (t.shape === "cone") {
        const deg = Math.round((Math.atan2(by - oy, bx - ox) * 180) / Math.PI);
        M.tplAdjust.angle = ((deg % 360) + 360) % 360;
      }
      renderTemplatesLayer();
      renderTokens();
      return;
    }

    if (M.drag && e.pointerId === M.drag.pointerId) {
      const d = M.drag;
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) > 4) {
        d.moved = true;
        d.el.classList.add("is-dragging");
      }
      if (!d.moved) return;
      const t = M.tokens[d.id];
      if (!t) return;
      const maxX = boardW() - t.size * CELL;
      const maxY = boardH() - t.size * CELL;
      const leftPx = Math.max(0, Math.min(maxX, bx - d.grabOffX));
      const topPx = Math.max(0, Math.min(maxY, by - d.grabOffY));
      d.el.style.left = `${leftPx}px`;
      d.el.style.top = `${topPx}px`;
      d.previewX = clampInt(Math.round(leftPx / CELL), 0, M.map.cols - t.size);
      d.previewY = clampInt(Math.round(topPx / CELL), 0, M.map.rows - t.size);
      if (t.kind === "template") renderTemplatesLayer();
      renderOverlay();
      return;
    }

    if (M.tplDraft && e.pointerId === M.tplDraft.pointerId) {
      const ox = (M.tplDraft.cx + 0.5) * CELL;
      const oy = (M.tplDraft.cy + 0.5) * CELL;
      const distPx = Math.hypot(bx - ox, by - oy);
      if (distPx > CELL * 0.6) {
        M.tplDraft.dragged = true;
        M.tplDraft.radius = clampInt(Math.round(distPx / CELL), 1, 40, M.tplDraft.defaultRadius);
        if (M.tplDraft.shape === "cone") {
          const deg = Math.round((Math.atan2(by - oy, bx - ox) * 180) / Math.PI);
          M.tplDraft.angle = ((deg % 360) + 360) % 360;
        }
        renderOverlay();
      }
      return;
    }

    if (M.ruler && M.ruler.pointerId === e.pointerId) {
      if (M.ruler.bx !== cx || M.ruler.by !== cy) {
        M.ruler.bx = cx;
        M.ruler.by = cy;
        renderOverlay();
      }
      return;
    }

    if (M.fogPaint && M.fogPaint.pointerId === e.pointerId) {
      if (applyFogBrush(cx, cy)) renderFog();
    }
  }

  function onPointerUp(e) {
    if (!M.pointers.has(e.pointerId)) return;
    M.pointers.delete(e.pointerId);

    if (M.pinch) {
      if (M.pointers.size < 2) M.pinch = null;
      return;
    }

    if (M.pan && e.pointerId === M.pan.pointerId) {
      const p = M.pan;
      M.pan = null;
      viewport.classList.remove("is-panning");
      if (!p.moved && p.backgroundClick && M.selectedId) {
        M.selectedId = null;
        renderAll();
        renderSide();
      }
      return;
    }

    if (M.tplAdjust && e.pointerId === M.tplAdjust.pointerId) {
      const adj = M.tplAdjust;
      M.tplAdjust = null;
      const t = M.tokens[adj.id];
      if (t && (adj.radius !== adj.origRadius || adj.angle !== adj.origAngle)) {
        const before = { ...t };
        writeToken(t.id, { radius: adj.radius, angle: adj.angle });
        pushHistory({ type: "token", id: t.id, label: `Ajustar ${t.label}`, before, after: { ...M.tokens[t.id] } });
        sfx("drop");
        renderSide();
      } else {
        renderAll();
      }
      return;
    }

    if (M.drag && e.pointerId === M.drag.pointerId) {
      const d = M.drag;
      const t = M.tokens[d.id];
      M.drag = null;
      if (!t) return;
      if (!d.moved) {
        selectToken(t.id);
        return;
      }
      const nx = d.previewX;
      const ny = d.previewY;
      if (nx !== d.origX || ny !== d.origY) {
        const before = { ...t };
        writeToken(t.id, { x: nx, y: ny });
        pushHistory({ type: "token", id: t.id, label: `Mover ${t.label}`, before, after: { ...M.tokens[t.id] } });
        sfx("drop");
        const el = tokenLayer.querySelector(`[data-token-id="${CSS.escape(t.id)}"]`);
        if (el) {
          el.classList.remove("just-dropped");
          void el.offsetWidth;
          el.classList.add("just-dropped");
        }
      } else {
        renderAll();
      }
      return;
    }

    if (M.tplDraft && e.pointerId === M.tplDraft.pointerId) {
      const dr = M.tplDraft;
      M.tplDraft = null;
      const id = `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const label = dr.shape === "cone" ? "Cone de Área" : "Explosão";
      const newData = {
        label,
        kind: "template",
        shape: dr.shape,
        x: dr.cx,
        y: dr.cy,
        size: 1,
        radius: dr.dragged ? dr.radius : dr.defaultRadius,
        angle: dr.angle,
        hiddenFromPlayers: false,
        createdBy: G.state.sessionDisplayName || (isGM() ? "Mestre" : "Jogador")
      };
      writeToken(id, newData);
      M.selectedId = id;
      pushHistory({ type: "token", id, label: `Criar ${label}`, before: null, after: { ...M.tokens[id] } });
      sfx("template");
      setTool("move");
      renderSide();
      G.showToast(`${label} fixada no mapa — arraste, ajuste pela alça ou aperte Delete para remover.`);
      return;
    }

    if (M.pendingSelect && M.pendingSelect.pointerId === e.pointerId) {
      const id = M.pendingSelect.id;
      M.pendingSelect = null;
      selectToken(id);
      return;
    }

    if (M.ruler && M.ruler.pointerId === e.pointerId) {
      M.ruler.pointerId = null;
      return;
    }

    if (M.fogPaint && M.fogPaint.pointerId === e.pointerId) {
      const fp = M.fogPaint;
      M.fogPaint = null;
      if (fp.changed) {
        const after = [...fp.set];
        writeMap({ fogHidden: after });
        pushHistory({ type: "fog", label: "Névoa de Guerra", before: fp.origHidden, after });
        sfx("drop");
      } else {
        renderFog();
      }
    }
  }

  function onPointerCancel(e) {
    M.pointers.delete(e.pointerId);
    if (M.drag && M.drag.pointerId === e.pointerId) cancelDrag();
    if (M.tplAdjust && M.tplAdjust.pointerId === e.pointerId) {
      M.tplAdjust = null;
      renderAll();
    }
    if (M.tplDraft && M.tplDraft.pointerId === e.pointerId) {
      M.tplDraft = null;
      renderOverlay();
    }
    if (M.pan && M.pan.pointerId === e.pointerId) {
      M.pan = null;
      viewport.classList.remove("is-panning");
    }
    if (M.fogPaint && M.fogPaint.pointerId === e.pointerId) {
      M.fogPaint = null;
      renderFog();
    }
    if (M.pointers.size < 2) M.pinch = null;
  }

  viewport.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  viewport.addEventListener("auxclick", (e) => {
    if (e.button === 1) e.preventDefault();
  });
  viewport.addEventListener(
    "wheel",
    (e) => {
      if (!isMapVisible()) return;
      e.preventDefault();
      const { lx, ly } = clientToLocal(e.clientX, e.clientY);
      zoomAt(M.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), lx, ly);
    },
    { passive: false }
  );

  toolbar.querySelectorAll("[data-map-tool]").forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.mapTool));
  });
  toolbar.querySelectorAll("[data-fog-brush]").forEach((btn) => {
    btn.addEventListener("click", () => {
      M.fogBrush = btn.dataset.fogBrush;
      toolbar.querySelectorAll("[data-fog-brush]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  if (undoBtn) undoBtn.addEventListener("click", performUndo);
  if (redoBtn) redoBtn.addEventListener("click", performRedo);
  if (toggleSideBtn) {
    toggleSideBtn.addEventListener("click", () => {
      M.sideCollapsed = !M.sideCollapsed;
      if (mapBody) mapBody.classList.toggle("is-side-collapsed", M.sideCollapsed);
      toggleSideBtn.classList.toggle("active", !M.sideCollapsed);
      requestAnimationFrame(() => applyTransform());
    });
  }

  $("mapZoomInBtn").addEventListener("click", () => zoomCenter(1.2));
  $("mapZoomOutBtn").addEventListener("click", () => zoomCenter(1 / 1.2));
  $("mapZoomResetBtn").addEventListener("click", fitToViewport);
  $("mapBackMenuBtn").addEventListener("click", () => G.showView("menu"));
  openGmBtn.addEventListener("click", () => G.showView("gm"));
  openSheetBtn.addEventListener("click", () => {
    const id = myCharId();
    if (id) G.openCharacterSheet(id);
  });

  /* Atalhos de Teclado estilo Owlbear Rodeo */
  document.addEventListener("keydown", (e) => {
    if (!isMapVisible()) return;
    const tag = document.activeElement ? document.activeElement.tagName : "";
    const inInput = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);

    if (e.key === "Escape") {
      M.ruler = null;
      M.tplDraft = null;
      if (M.selectedId) {
        M.selectedId = null;
        renderSide();
      }
      setTool("move");
      return;
    }

    if (inInput) return;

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
      if (k === "d" && M.selectedId) {
        e.preventDefault();
        duplicateToken(M.selectedId);
        return;
      }
    }

    if ((e.key === "Delete" || e.key === "Backspace") && M.selectedId) {
      e.preventDefault();
      removeTokenWithUndo(M.selectedId);
      return;
    }

    if (e.code === "Space") {
      if (!M.spaceHeld) {
        M.spaceHeld = true;
        viewport.classList.add("is-panning");
      }
      e.preventDefault();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "v") setTool("move");
    else if (k === "r" || k === "m") setTool("ruler");
    else if (k === "c") setTool("circle");
    else if (k === "k") setTool("cone");
    else if (k === "p") setTool("ping");
    else if (k === "f" && isGM()) setTool("fog");
    else if (k === "0") fitToViewport();
    else if (k === "+" || k === "=") zoomCenter(1.2);
    else if (k === "-") zoomCenter(1 / 1.2);
  });

  document.addEventListener("keyup", (e) => {
    if (e.code === "Space" && M.spaceHeld) {
      M.spaceHeld = false;
      if (!M.pan) viewport.classList.remove("is-panning");
    }
  });

  /* ------------------------------------------------------------------------
     15. CRIAÇÃO DE TOKENS (HERÓIS E NPCs)
     ------------------------------------------------------------------------ */
  function isAreaFree(x, y, size, ignoreId) {
    if (x < 0 || y < 0 || x + size > M.map.cols || y + size > M.map.rows) return false;
    return !Object.values(M.tokens).some((t) => {
      if (t.id === ignoreId || t.kind === "template") return false;
      return x < t.x + t.size && x + size > t.x && y < t.y + t.size && y + size > t.y;
    });
  }

  function findFreeCell(size, prefX, prefY) {
    const maxR = Math.max(M.map.cols, M.map.rows);
    for (let r = 0; r <= maxR; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = prefX + dx;
          const y = prefY + dy;
          if (isAreaFree(x, y, size)) return { x, y };
        }
      }
    }
    return { x: 0, y: 0 };
  }

  function placeHeroes() {
    if (!isGM()) return;
    let created = 0;
    G.CHARACTER_IDS.forEach((charId, idx) => {
      const id = `hero_${charId}`;
      if (M.tokens[id]) return;
      const def = G.CHARACTERS[charId];
      const c = G.charStates[charId];
      const pos = findFreeCell(1, 1, Math.min(M.map.rows - 1, 2 + idx * 2));
      writeToken(id, {
        label: def.fullName,
        kind: "player",
        refId: charId,
        npcType: "Herói",
        rank: c.rank,
        x: pos.x,
        y: pos.y,
        size: 1,
        hp: c.saude,
        hpMax: c.saudeMax,
        focus: c.focus,
        focusMax: c.focusMax,
        drHealth: num(def.damageReduction && def.damageReduction.health, 0),
        drFocus: num(def.damageReduction && def.damageReduction.focus, 0),
        hiddenFromPlayers: false,
        conditions: [],
        imageUrl: sanitizeAssetPath(c.tokenUrl || ""),
        initId: `init_${charId}`
      });
      created += 1;
    });
    if (created) sfx("drop");
    G.showToast(created ? `${created} herói(s) posicionado(s) no mapa.` : "Os heróis já estão no mapa.");
  }

  function nextTokenNumber(refId, baseName) {
    let maxN = 0;
    Object.values(M.tokens).forEach((t) => {
      if (t.kind === "template") return;
      if (t.refId !== refId && normalizeName(t.label.replace(/#\d+\s*$/, "")) !== normalizeName(baseName)) return;
      const n = parseInt(tokenNumberSuffix(t.label), 10);
      if (n > maxN) maxN = n;
      else if (!n) maxN = Math.max(maxN, 1);
    });
    return maxN + 1;
  }

  function createNpcToken(tpl) {
    const id = `npc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const size = [1, 2, 3].includes(Number(tpl.size)) ? Number(tpl.size) : 1;
    const n = nextTokenNumber(tpl.id, tpl.name);
    const label = `${tpl.name} #${n}`;
    const pos = findFreeCell(size, Math.max(0, M.map.cols - 3 - size), 2);
    const hpMax = Math.max(1, num(tpl.hpMax, 30));
    const focusMax = Math.max(1, num(tpl.focusMax, 30));
    writeToken(id, {
      label,
      kind: "npc",
      refId: tpl.id,
      npcType: tpl.type || "Capanga",
      rank: clampInt(tpl.rank, 1, 6, 1),
      x: pos.x,
      y: pos.y,
      size,
      hp: hpMax,
      hpMax,
      focus: focusMax,
      focusMax,
      drHealth: Math.max(0, num(tpl.drHealth, 0)),
      drFocus: Math.max(0, num(tpl.drFocus, 0)),
      hiddenFromPlayers: false,
      conditions: [],
      imageUrl: sanitizeAssetPath(tpl.tokenPath),
      initId: `init_${id}`
    });
    sfx("drop");
    return { id, label, initId: `init_${id}`, hpMax };
  }

  /* ------------------------------------------------------------------------
     16. DANO / CURA EM TOKENS
     ------------------------------------------------------------------------ */
  function applyVitalDelta(tokenId, type, delta, source = "Mesa Tática") {
    const t = M.tokens[tokenId];
    if (!t || t.kind === "template" || !delta) return;
    const isHealth = type === "health";
    const label = isHealth ? "SAÚDE" : "FOCUS";

    if (t.kind === "player" && G.charStates[t.refId]) {
      const c = G.charStates[t.refId];
      const def = G.CHARACTERS[t.refId];
      const key = isHealth ? "saude" : "focus";
      const maxKey = isHealth ? "saudeMax" : "focusMax";
      const old = c[key];
      c[key] = Math.max(-c[maxKey], c[key] + delta);
      if (old === c[key]) return;
      G.logSessionEvent(
        "vital",
        `Mestre alterou ${label} de ${def.fullName}: ${old} → ${c[key]} (${delta > 0 ? "+" : ""}${delta})`,
        `Ajuste pela ${source}`,
        "Mestre"
      );
      G.syncCharUI(t.refId, true);
      if (window.GrimorioDirector && typeof window.GrimorioDirector.notifyTokenVitalDelta === "function") {
        window.GrimorioDirector.notifyTokenVitalDelta(tokenId, delta, isHealth ? "hp" : "focus", isHealth && old > 0 && c[key] <= 0);
      }
      return;
    }

    const key = isHealth ? "hp" : "focus";
    const maxKey = isHealth ? "hpMax" : "focusMax";
    const old = t[key];
    const nextVal = Math.max(-t[maxKey], Math.min(t[maxKey], t[key] + delta));
    if (old === nextVal) return;
    const before = { ...t };
    const after = { ...t, [key]: nextVal };
    const conds = computeConditions(getTokenVitals(after));
    writeToken(tokenId, { [key]: nextVal, conditions: conds });
    pushHistory({ type: "token", id: tokenId, label: `${label} ${t.label}`, before, after: { ...M.tokens[tokenId] } });
    sfx(delta < 0 ? "damage" : "heal");
    if (window.GrimorioDirector && typeof window.GrimorioDirector.notifyTokenVitalDelta === "function") {
      window.GrimorioDirector.notifyTokenVitalDelta(tokenId, delta, isHealth ? "hp" : "focus", isHealth && old > 0 && nextVal <= 0);
    }
    const condTxt = conds.length ? ` • ${conds.join(", ")}` : "";
    G.logSessionEvent(
      "vital",
      `${t.label}: ${label} ${old} → ${nextVal} (${delta > 0 ? "+" : ""}${delta})${condTxt}`,
      `Ajuste pela ${source}${t.hiddenFromPlayers ? " (token oculto)" : ""}`,
      "Mestre"
    );
  }

  /* ------------------------------------------------------------------------
     17. PAINEL LATERAL
     ------------------------------------------------------------------------ */
  function selectToken(id) {
    const t = M.tokens[id];
    if (!t || !isTokenVisible(t)) return;
    M.selectedId = id;
    renderAll();
    renderSide();
  }

  function renderSideIfIdle() {
    const ae = document.activeElement;
    const typing = ae && sidePanel.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName);
    if (!typing) renderSide();
  }

  function refreshSideLive() {
    const t = M.selectedId ? M.tokens[M.selectedId] : null;
    if (!t || t.kind === "template") return;
    const v = getTokenVitals(t);
    sidePanel.querySelectorAll("[data-live]").forEach((el) => {
      const k = el.dataset.live;
      if (k === "hp") el.textContent = `${v.hp} / ${v.hpMax}`;
      if (k === "focus") el.textContent = `${v.focus} / ${v.focusMax}`;
      if (k === "hpbar") el.style.width = `${Math.max(0, Math.min(100, (v.hp / Math.max(1, v.hpMax)) * 100))}%`;
      if (k === "fpbar") el.style.width = `${Math.max(0, Math.min(100, (v.focus / Math.max(1, v.focusMax)) * 100))}%`;
      if (k === "conds") {
        const conds = computeConditions(v);
        if (v.concentrating) conds.unshift("CONCENTRADO");
        el.innerHTML = conds.length
          ? conds.map((c) => `<span class="status-cond-pill${c === "CONCENTRADO" ? "" : " is-alert"}">${esc(c)}</span>`).join("")
          : `<span class="map-muted">Sem condições ativas</span>`;
      }
      if (k === "public-health") el.textContent = publicHealthLabel(v);
    });
  }

  function renderSide() {
    const t = M.selectedId ? M.tokens[M.selectedId] : null;
    if (t && isTokenVisible(t)) {
      if (t.kind === "template") renderTemplatePanel(t);
      else if (isGM()) renderGmTokenPanel(t);
      else renderPlayerTokenPanel(t);
    } else {
      renderOverviewPanel();
    }
    refreshSideLive();
  }

  function tokenListHtml() {
    const q = String(M.tokenSearch || "").trim().toLowerCase();
    const list = Object.values(M.tokens)
      .filter(isTokenVisible)
      .filter((t) => !q || t.label.toLowerCase().includes(q) || (t.npcType || "").toLowerCase().includes(q))
      .sort((a, b) => {
        const order = { player: 0, npc: 1, template: 2 };
        return order[a.kind] !== order[b.kind] ? order[a.kind] - order[b.kind] : a.label.localeCompare(b.label);
      });
    const searchHtml = `<input type="search" id="mapTokenSearchIn" class="init-input map-tk-search" placeholder="Filtrar tokens..." value="${esc(M.tokenSearch || "")}" />`;
    if (!list.length) {
      return `${searchHtml}<div class="map-muted">${q ? "Nenhum token corresponde à busca." : "Nenhum token ou molde no mapa ainda."}</div>`;
    }
    return (
      searchHtml +
      list
        .map((t) => {
          if (t.kind === "template") {
            return `
              <button type="button" class="map-token-row${t.hiddenFromPlayers ? " is-hidden" : ""}" data-pick-token="${esc(t.id)}">
                <span class="map-token-row-dot kind-template"></span>
                <span class="map-token-row-name">${t.shape === "cone" ? "◤" : "◎"} ${esc(t.label)}</span>
                <span class="map-token-row-hp">${t.radius} esp.</span>
              </button>`;
          }
          const v = getTokenVitals(t);
          const showNum = isGM() || (t.kind === "player" && t.refId === myCharId());
          return `
            <button type="button" class="map-token-row${t.hiddenFromPlayers ? " is-hidden" : ""}" data-pick-token="${esc(t.id)}">
              <span class="map-token-row-dot kind-${t.kind}"></span>
              <span class="map-token-row-name">${esc(t.label)}</span>
              <span class="map-token-row-hp">${showNum ? `${v.hp}/${v.hpMax}` : esc(publicHealthLabel(v))}${t.hiddenFromPlayers ? " • oculto" : ""}</span>
            </button>`;
        })
        .join("")
    );
  }

  function bindTokenList() {
    const searchEl = $("mapTokenSearchIn");
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        M.tokenSearch = searchEl.value || "";
        const pos = searchEl.selectionStart;
        renderOverviewPanel();
        const nextIn = $("mapTokenSearchIn");
        if (nextIn) {
          nextIn.focus();
          try { nextIn.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }
    sidePanel.querySelectorAll("[data-pick-token]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = M.tokens[btn.dataset.pickToken];
        if (!t) return;
        selectToken(t.id);
        centerOnToken(t);
      });
    });
  }

  function focusTokenByName(name, charId = "") {
    const list = Object.values(M.tokens).filter((t) => t.kind !== "template" && isTokenVisible(t));
    let found = null;
    if (charId) found = list.find((t) => t.kind === "player" && t.refId === charId);
    if (!found && name) {
      const target = normalizeName(name);
      found = list.find((t) => normalizeName(t.label) === target) || list.find((t) => normalizeName(t.label).includes(target) || target.includes(normalizeName(t.label)));
    }
    if (!found) return false;
    G.showView("map");
    selectToken(found.id);
    requestAnimationFrame(() => centerOnToken(found));
    return true;
  }

  function renderTemplatePanel(t) {
    const gm = isGM();
    const cells = getTemplateCells(t.shape, t.x, t.y, t.radius, t.angle);
    const count = countTargetsInCells(cells);

    sidePanel.innerHTML = `
      <div class="map-side-head">
        <button type="button" class="small-btn" id="mapSideBackBtn">←</button>
        <h2>${t.shape === "cone" ? "◤" : "◎"} ${esc(t.label)}</h2>
      </div>
      <div class="map-side-body">
        <div class="map-side-section">
          <div class="map-kind-line">Molde de Área Interativo • ${count} ${count === 1 ? "alvo na área" : "alvos na área"}</div>
          <div class="map-form-grid">
            <label class="map-field span-2">Rótulo (ex: Supernova, Winds of Watoomb)
              <input type="text" id="mapTplLabel" class="init-input" maxlength="44" value="${esc(t.label)}" />
            </label>
            <label class="map-field">Formato
              <select id="mapTplShape" class="init-input">
                <option value="circle"${t.shape === "circle" ? " selected" : ""}>Explosão (Círculo)</option>
                <option value="cone"${t.shape === "cone" ? " selected" : ""}>Cone (90°)</option>
              </select>
            </label>
            <label class="map-field">Raio (espaços)
              <input type="number" id="mapTplRadius" class="init-input" min="1" max="40" value="${t.radius}" />
            </label>
            ${
              t.shape === "cone"
                ? `<label class="map-field span-2">Ângulo do Cone (${t.angle}°)
                    <input type="range" id="mapTplAngle" min="0" max="355" step="5" value="${t.angle}" class="focus-boost-slider" />
                  </label>`
                : ""
            }
          </div>
          <button type="button" class="small-btn accent" id="mapTplSaveBtn">Aplicar no Molde</button>
        </div>

        <div class="map-side-section">
          <div class="map-btn-grid">
            <button type="button" class="small-btn" id="mapTplDupBtn">⧉ Duplicar (Ctrl+D)</button>
            <button type="button" class="small-btn" id="mapTplCenterBtn">Centralizar</button>
            ${
              gm
                ? `<button type="button" class="small-btn ${t.hiddenFromPlayers ? "accent" : ""}" id="mapTplHideBtn" style="grid-column:span 2;">${t.hiddenFromPlayers ? "👁 Revelar aos Jogadores" : "Ocultar dos Jogadores"}</button>`
                : ""
            }
            <button type="button" class="small-btn danger" id="mapTplDelBtn" style="grid-column:span 2;">🗑 Remover Molde (Delete)</button>
          </div>
          <div class="map-muted">Dica: arraste o centro para mover ou arraste a alça na borda para mudar raio/direção.</div>
        </div>
      </div>`;

    $("mapSideBackBtn").addEventListener("click", () => {
      M.selectedId = null;
      renderAll();
      renderSide();
    });

    const angSlider = $("mapTplAngle");
    if (angSlider) {
      angSlider.addEventListener("input", () => {
        M.tplAdjust = { id: t.id, origRadius: t.radius, origAngle: t.angle, radius: t.radius, angle: Number(angSlider.value) };
        renderTemplatesLayer();
        renderTokens();
      });
      angSlider.addEventListener("change", () => {
        const val = Number(angSlider.value);
        M.tplAdjust = null;
        const before = { ...t };
        writeToken(t.id, { angle: val });
        pushHistory({ type: "token", id: t.id, label: `Girar ${t.label}`, before, after: { ...M.tokens[t.id] } });
        renderSide();
      });
    }

    $("mapTplSaveBtn").addEventListener("click", () => {
      const before = { ...t };
      const label = ($("mapTplLabel").value || "").trim() || t.label;
      const shape = $("mapTplShape").value === "cone" ? "cone" : "circle";
      const radius = clampInt($("mapTplRadius").value, 1, 40, t.radius);
      writeToken(t.id, { label, shape, radius });
      pushHistory({ type: "token", id: t.id, label: `Editar ${label}`, before, after: { ...M.tokens[t.id] } });
      G.showToast("Molde atualizado.");
      renderSide();
    });

    $("mapTplDupBtn").addEventListener("click", () => duplicateToken(t.id));
    $("mapTplCenterBtn").addEventListener("click", () => centerOnToken(t));
    const hideBtn = $("mapTplHideBtn");
    if (hideBtn) {
      hideBtn.addEventListener("click", () => {
        const before = { ...t };
        writeToken(t.id, { hiddenFromPlayers: !t.hiddenFromPlayers });
        pushHistory({ type: "token", id: t.id, label: "Visibilidade", before, after: { ...M.tokens[t.id] } });
        renderSide();
      });
    }
    $("mapTplDelBtn").addEventListener("click", () => removeTokenWithUndo(t.id));
  }

  function renderOverviewPanel() {
    const gm = isGM();
    const shortcuts = `
      <div class="map-side-section">
        <div class="gm-section-label">Atalhos (estilo Owlbear)</div>
        <ul class="map-help-list">
          <li><strong>V / R / C / K / P:</strong> Mover, Régua, Explosão, Cone, Ping${gm ? " • <strong>F</strong> Névoa" : ""}.</li>
          <li><strong>Delete / Backspace:</strong> remove o item selecionado.</li>
          <li><strong>Ctrl+Z / Ctrl+Y:</strong> desfaz e refaz ações.</li>
          <li><strong>Ctrl+D:</strong> duplica molde ou NPC selecionado.</li>
          <li><strong>Espaço + arrastar:</strong> navega pelo mapa (Pan).</li>
        </ul>
      </div>`;

    if (!gm) {
      const mine = myCharId();
      const myTok = mine ? M.tokens[`hero_${mine}`] : null;
      sidePanel.innerHTML = `
        <div class="map-side-head"><h2>MESA TÁTICA</h2></div>
        <div class="map-side-body">
          <div class="map-side-section">
            <div class="gm-section-label">Seu Token</div>
            ${
              myTok
                ? `<button type="button" class="small-btn accent" data-pick-token="${esc(myTok.id)}">Selecionar ${esc(myTok.label)}</button>`
                : `<div class="map-muted">O Mestre ainda não posicionou seu herói no mapa.</div>`
            }
          </div>
          <div class="map-side-section">
            <div class="gm-section-label">Tokens &amp; Moldes Visíveis</div>
            <div class="map-token-list">${tokenListHtml()}</div>
          </div>
          ${shortcuts}
        </div>`;
      bindTokenList();
      return;
    }

    const S = window.GrimorioScenes;
    const allMaps = S && typeof S.getAllMaps === "function" ? S.getAllMaps() : AVAILABLE_MAPS;
    const activeTab = ["control", "scenes", "library"].includes(M.sideTab) ? M.sideTab : "control";

    sidePanel.innerHTML = `
      <div class="map-side-head"><h2>CONTROLE TÁTICO</h2></div>
      <div class="map-side-tabs" role="tablist">
        <button type="button" class="map-side-tab${activeTab === "control" ? " active" : ""}" data-map-side-tab="control">Mapa</button>
        <button type="button" class="map-side-tab${activeTab === "scenes" ? " active" : ""}" data-map-side-tab="scenes">Cenas</button>
        <button type="button" class="map-side-tab${activeTab === "library" ? " active" : ""}" data-map-side-tab="library">Biblioteca</button>
      </div>
      <div class="map-side-body" id="mapSideBody"></div>`;

    sidePanel.querySelectorAll("[data-map-side-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        M.sideTab = btn.dataset.mapSideTab;
        renderSide();
      });
    });

    const bodyEl = $("mapSideBody");

    if (activeTab === "scenes" && S && typeof S.renderScenesTab === "function") {
      S.renderScenesTab(bodyEl);
      return;
    }

    if (activeTab === "library" && S && typeof S.renderLibraryTab === "function") {
      S.renderLibraryTab(bodyEl);
      return;
    }

    const presetMatch = allMaps.find((m) => m.id === M.map.mapId);
    const options = allMaps
      .map(
        (m) =>
          `<option value="${esc(m.id)}"${presetMatch && presetMatch.id === m.id ? " selected" : ""}>${m.isLibrary ? "★ " : ""}${esc(m.name)}</option>`
      )
      .join("");

    const activeSceneBanner = M.map.activeSceneId
      ? `<div class="scene-mini-banner">
           <span>Cena ativa: <strong>${esc(M.map.activeSceneName || "Sem nome")}</strong></span>
           <button type="button" class="small-btn accent" id="mapQuickSaveSceneBtn" title="Salvar posição dos tokens e névoa nesta cena">💾 Salvar</button>
         </div>`
      : "";

    bodyEl.innerHTML = `
        ${activeSceneBanner}
        <div class="map-side-section">
          <div class="gm-section-label">Tokens &amp; Moldes</div>
          <div class="map-btn-grid">
            <button type="button" class="small-btn accent" id="mapPlaceHeroesBtn">✦ Posicionar Heróis (Loki, Ciclope, Wanda)</button>
            <button type="button" class="small-btn" id="mapOpenBestiaryBtn">Abrir Bestiário</button>
          </div>
          <div class="map-shape-row">
            <span class="map-muted">Formato:</span>
            <button type="button" class="gm-filter-pill${M.map.tokenShape !== "circle" ? " active" : ""}" data-token-shape="square">◼ Quadrado</button>
            <button type="button" class="gm-filter-pill${M.map.tokenShape === "circle" ? " active" : ""}" data-token-shape="circle">● Circular</button>
          </div>
          <div class="map-token-list">${tokenListHtml()}</div>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Mapa Ativo</div>
          <select id="mapPresetSelect" class="init-input">
            ${options}
            <option value="custom"${presetMatch ? "" : " selected"}>Personalizado…</option>
          </select>
          <div class="map-form-grid">
            <label class="map-field span-2">Nome
              <input type="text" id="mapNameInput" class="init-input" maxlength="60" value="${esc(M.map.name)}" />
            </label>
            <label class="map-field span-2">Link HTTPS ou caminho (./mapas/…)
              <input type="text" id="mapImageInput" class="init-input" maxlength="500" placeholder="https://... ou ./mapas/arena.jpg" value="${esc(M.map.imageUrl)}" />
            </label>
            <label class="map-field">Colunas
              <input type="number" id="mapColsInput" class="init-input" min="5" max="60" value="${M.map.cols}" />
            </label>
            <label class="map-field">Linhas
              <input type="number" id="mapRowsInput" class="init-input" min="5" max="60" value="${M.map.rows}" />
            </label>
            <label class="map-field span-2">Escala
              <input type="text" id="mapScaleInput" class="init-input" maxlength="40" value="${esc(M.map.scaleNote)}" />
            </label>
          </div>
          <div class="map-btn-grid">
            <button type="button" class="small-btn accent" id="mapApplyBtn">Aplicar Mapa</button>
            <button type="button" class="small-btn" id="mapSaveToLibBtn" title="Guardar este link na Biblioteca de Mapas">+ Salvar Link</button>
          </div>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Névoa de Guerra</div>
          <div class="map-btn-grid">
            <button type="button" class="small-btn ${M.map.fogEnabled ? "accent" : ""}" id="mapFogToggleBtn">${M.map.fogEnabled ? "Névoa: LIGADA" : "Névoa: DESLIGADA"}</button>
            <button type="button" class="small-btn" id="mapFogBrushBtn">Usar Pincel</button>
            <button type="button" class="small-btn" id="mapFogRevealAllBtn">Revelar Tudo</button>
            <button type="button" class="small-btn" id="mapFogCoverAllBtn">Cobrir Tudo</button>
          </div>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Clima Animado no Grid (Weather FX)</div>
          <div class="map-weather-grid">
            ${(window.GrimorioDirector && window.GrimorioDirector.WEATHER_PRESETS ? window.GrimorioDirector.WEATHER_PRESETS : [])
              .map((w) => {
                const curW = window.GrimorioDirector ? window.GrimorioDirector.getWeather() : "none";
                return `<button type="button" class="gm-filter-pill${curW === w.id ? " active" : ""}" data-map-weather="${esc(w.id)}">${w.icon} ${esc(w.label)}</button>`;
              })
              .join("")}
          </div>
        </div>
        ${shortcuts}`;

    bindTokenList();

    bodyEl.querySelectorAll("[data-token-shape]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const shape = btn.dataset.tokenShape === "circle" ? "circle" : "square";
        if (shape === M.map.tokenShape) return;
        writeMap({ tokenShape: shape });
        G.showToast(shape === "square" ? "Tokens alterados para formato Quadrado." : "Tokens alterados para formato Circular.");
        renderSide();
      });
    });

    const quickSaveBtn = $("mapQuickSaveSceneBtn");
    if (quickSaveBtn && S && typeof S.saveCurrentToActiveScene === "function") {
      quickSaveBtn.addEventListener("click", () => S.saveCurrentToActiveScene());
    }

    const preset = $("mapPresetSelect");
    preset.addEventListener("change", () => {
      const m = allMaps.find((x) => x.id === preset.value);
      if (!m) return;
      $("mapNameInput").value = m.name;
      $("mapImageInput").value = m.imageUrl;
      $("mapColsInput").value = m.cols;
      $("mapRowsInput").value = m.rows;
      if (m.scaleNote) $("mapScaleInput").value = m.scaleNote;
    });

    $("mapApplyBtn").addEventListener("click", () => {
      const rawImg = ($("mapImageInput").value || "").trim();
      if (/^(data|blob|javascript):/i.test(rawImg)) {
        G.showToast("Base64 não é permitido. Use um link https://... ou ./mapas/...");
        return;
      }
      applyMapPatch({
        mapId: preset.value,
        name: ($("mapNameInput").value || "").trim() || "Mapa sem nome",
        imageUrl: sanitizeAssetPath(rawImg),
        cols: clampInt($("mapColsInput").value, 5, 60, 20),
        rows: clampInt($("mapRowsInput").value, 5, 60, 14),
        scaleNote: ($("mapScaleInput").value || "").trim()
      });
    });

    const saveToLibBtn = $("mapSaveToLibBtn");
    if (saveToLibBtn && S && typeof S.saveMapToLibrary === "function") {
      saveToLibBtn.addEventListener("click", () => {
        const rawImg = ($("mapImageInput").value || "").trim();
        if (/^(data|blob|javascript):/i.test(rawImg)) {
          G.showToast("Base64 não é permitido. Use um link https://... ou ./mapas/...");
          return;
        }
        const cleanUrl = sanitizeAssetPath(rawImg);
        if (!cleanUrl) {
          G.showToast("Informe um link https://... ou caminho ./mapas/... para salvar na Biblioteca.");
          return;
        }
        S.saveMapToLibrary({
          name: ($("mapNameInput").value || "").trim() || "Mapa Salvo",
          imageUrl: cleanUrl,
          cols: clampInt($("mapColsInput").value, 5, 60, 20),
          rows: clampInt($("mapRowsInput").value, 5, 60, 14),
          scaleNote: ($("mapScaleInput").value || "").trim() || "1 espaço ≈ 2 m"
        });
      });
    }

    $("mapPlaceHeroesBtn").addEventListener("click", placeHeroes);
    $("mapOpenBestiaryBtn").addEventListener("click", () => {
      G.showView("gm");
      const tab = document.querySelector('[data-gm-tab="bestiary"]');
      if (tab) tab.click();
    });
    $("mapFogToggleBtn").addEventListener("click", () => {
      writeMap({ fogEnabled: !M.map.fogEnabled });
      renderSide();
    });
    $("mapFogBrushBtn").addEventListener("click", () => {
      if (!M.map.fogEnabled) writeMap({ fogEnabled: true });
      setTool("fog");
      renderSide();
    });
    $("mapFogRevealAllBtn").addEventListener("click", () => {
      const before = [...M.map.fogHidden];
      writeMap({ fogHidden: [] });
      pushHistory({ type: "fog", label: "Revelar Névoa", before, after: [] });
    });
    $("mapFogCoverAllBtn").addEventListener("click", () => {
      const before = [...M.map.fogHidden];
      const all = [];
      for (let x = 0; x < M.map.cols; x++) for (let y = 0; y < M.map.rows; y++) all.push(cellKey(x, y));
      writeMap({ fogEnabled: true, fogHidden: all });
      pushHistory({ type: "fog", label: "Cobrir Névoa", before, after: all });
      renderSide();
    });

    bodyEl.querySelectorAll("[data-map-weather]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (window.GrimorioDirector && typeof window.GrimorioDirector.setWeather === "function") {
          window.GrimorioDirector.setWeather(btn.dataset.mapWeather);
        }
      });
    });
  }

  function vitalsBlockHtml() {
    return `
      <div class="map-vital">
        <div class="gm-stat-row"><span>SAÚDE</span><strong data-live="hp">—</strong></div>
        <div class="roster-mini-track"><div class="roster-mini-fill" data-live="hpbar"></div></div>
      </div>
      <div class="map-vital">
        <div class="gm-stat-row"><span>FOCUS</span><strong data-live="focus">—</strong></div>
        <div class="roster-mini-track"><div class="roster-mini-fill focus-fill" data-live="fpbar"></div></div>
      </div>`;
  }

  function renderPlayerTokenPanel(t) {
    const isMine = t.kind === "player" && t.refId === myCharId();
    sidePanel.innerHTML = `
      <div class="map-side-head">
        <button type="button" class="small-btn" id="mapSideBackBtn">←</button>
        <h2>${esc(t.label)}</h2>
      </div>
      <div class="map-side-body">
        <div class="map-side-section">
          <div class="map-kind-line">${t.kind === "player" ? "Herói" : esc(t.npcType || "NPC")} • ${t.size}×${t.size}</div>
          ${isMine ? vitalsBlockHtml() : `<div class="gm-stat-row"><span>ESTADO</span><strong data-live="public-health">—</strong></div>`}
          <div class="gm-cond-badges" data-live="conds"></div>
        </div>
        ${
          isMine
            ? `<div class="map-side-section">
                <div class="gm-section-label">Elevação / Voo (${t.elevation || 0} casas)</div>
                <div class="map-btn-grid">
                  <button type="button" class="small-btn" data-pl-elev="2">↑ +2</button>
                  <button type="button" class="small-btn" data-pl-elev="-2">↓ −2</button>
                  <button type="button" class="small-btn" data-pl-elev="0">Solo (0)</button>
                </div>
              </div>
              <div class="map-side-section">
                <div class="gm-section-label">Aura de Alcance</div>
                <div class="map-size-row">
                  ${[0, 6, 10, 20]
                    .map((r) => `<button type="button" class="gm-filter-pill${(t.auraRadius || 0) === r ? " active" : ""}" data-pl-aura="${r}">${r === 0 ? "Sem Aura" : `${r} esp.`}</button>`)
                    .join("")}
                </div>
              </div>
              <div class="map-side-section"><button type="button" class="small-btn accent" id="mapOpenMySheetBtn">Abrir Minha Ficha</button>
               <div class="map-muted">Arraste seu token para movê-lo (botão direito abre menu rápido).</div></div>`
            : ""
        }
      </div>`;
    $("mapSideBackBtn").addEventListener("click", () => {
      M.selectedId = null;
      renderAll();
      renderSide();
    });
    const sheetBtn = $("mapOpenMySheetBtn");
    if (sheetBtn) sheetBtn.addEventListener("click", () => G.openCharacterSheet(t.refId));
    sidePanel.querySelectorAll("[data-pl-elev]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.plElev);
        const nextEl = delta === 0 ? 0 : clampInt((t.elevation || 0) + delta, 0, 120, 0);
        writeToken(t.id, { elevation: nextEl });
        renderSide();
      });
    });
    sidePanel.querySelectorAll("[data-pl-aura]").forEach((btn) => {
      btn.addEventListener("click", () => setTokenAura(t.id, Number(btn.dataset.plAura) || 0));
    });
  }

  function renderGmTokenPanel(t) {
    const isHero = t.kind === "player" && G.charStates[t.refId];
    const v = getTokenVitals(t);
    const B = window.GrimorioBestiary;
    const tpl = !isHero && B ? B.getTemplate(t.refId) : null;

    sidePanel.innerHTML = `
      <div class="map-side-head">
        <button type="button" class="small-btn" id="mapSideBackBtn">←</button>
        <h2>${esc(t.label)}</h2>
      </div>
      <div class="map-side-body">
        <div class="map-side-section">
          <div class="map-kind-line">${isHero ? "Herói (ficha sincronizada)" : esc(t.npcType || "NPC")} • Rank ${isHero ? G.charStates[t.refId].rank : t.rank} • DR ${v.drHealth}/${v.drFocus}</div>
          ${vitalsBlockHtml()}
          <div class="gm-cond-badges" data-live="conds"></div>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Dano / Cura Rápida</div>
          <div class="map-quick-row">
            <input type="number" id="mapQuickVal" class="init-input" value="10" min="1" />
            <button type="button" class="gm-mini-btn" data-quick="health" data-sign="-1">− Saúde</button>
            <button type="button" class="gm-mini-btn" data-quick="health" data-sign="1">+ Saúde</button>
            <button type="button" class="gm-mini-btn" data-quick="focus" data-sign="-1">− Focus</button>
            <button type="button" class="gm-mini-btn" data-quick="focus" data-sign="1">+ Focus</button>
          </div>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Editar Token</div>
          <div class="map-form-grid">
            ${
              isHero
                ? ""
                : `<label class="map-field span-2">Nome
                    <input type="text" id="mapTkLabel" class="init-input" maxlength="40" value="${esc(t.label)}" />
                  </label>`
            }
            <label class="map-field">Saúde
              <input type="number" id="mapTkHp" class="init-input" value="${v.hp}" />
            </label>
            <label class="map-field">Saúde Máx
              <input type="number" id="mapTkHpMax" class="init-input" min="1" value="${v.hpMax}" />
            </label>
            <label class="map-field">Focus
              <input type="number" id="mapTkFp" class="init-input" value="${v.focus}" />
            </label>
            <label class="map-field">Focus Máx
              <input type="number" id="mapTkFpMax" class="init-input" min="1" value="${v.focusMax}" />
            </label>
            ${
              isHero
                ? ""
                : `<label class="map-field">DR Saúde
                    <input type="number" id="mapTkDrH" class="init-input" min="0" value="${t.drHealth}" />
                  </label>
                  <label class="map-field">DR Focus
                    <input type="number" id="mapTkDrF" class="init-input" min="0" value="${t.drFocus}" />
                  </label>`
            }
            <label class="map-field">Elevação / Voo (casas)
              <input type="number" id="mapTkElev" class="init-input" min="0" max="120" value="${t.elevation || 0}" />
            </label>
            <label class="map-field span-2">Link da imagem do token (https://... ou ./tokens/…)
              <input type="text" id="mapTkImg" class="init-input" maxlength="500" placeholder="${isHero ? "vazio = link salvo na ficha / retrato" : "https://... ou ./tokens/capanga.png"}" value="${esc(isHero ? (G.charStates[t.refId].tokenUrl || t.imageUrl) : t.imageUrl)}" />
            </label>
          </div>
          <button type="button" class="small-btn accent" id="mapTkSaveBtn">Salvar Alterações</button>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Tamanho &amp; Visibilidade</div>
          <div class="map-size-row">
            ${[1, 2, 3]
              .map((s) => `<button type="button" class="gm-filter-pill${t.size === s ? " active" : ""}" data-tk-size="${s}">${s}×${s}</button>`)
              .join("")}
          </div>
          <button type="button" class="small-btn ${t.hiddenFromPlayers ? "accent" : ""}" id="mapTkHideBtn">
            ${t.hiddenFromPlayers ? "👁 Revelar aos Jogadores" : "Ocultar dos Jogadores"}
          </button>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Condições Táticas &amp; Aura de Alcance</div>
          <div class="map-size-row" style="flex-wrap:wrap; margin-bottom:6px;">
            ${TOKEN_STATUS_LIST.map((st) => {
              const on = Array.isArray(t.statusConditions) && t.statusConditions.includes(st.id);
              return `<button type="button" class="gm-filter-pill${on ? " active" : ""}" data-tk-status="${esc(st.id)}">${st.icon} ${esc(st.label)}</button>`;
            }).join("")}
          </div>
          <div class="map-size-row">
            ${[0, 6, 10, 20]
              .map((r) => `<button type="button" class="gm-filter-pill${(t.auraRadius || 0) === r ? " active" : ""}" data-tk-aura="${r}">${r === 0 ? "Aura Off" : `Aura ${r}`}</button>`)
              .join("")}
          </div>
        </div>

        <div class="map-side-section">
          <div class="map-btn-grid">
            ${tpl ? `<button type="button" class="small-btn accent" id="mapTkAttackBtn">🎲 Rolar Ataque d616</button>` : ""}
            ${isHero ? `<button type="button" class="small-btn" id="mapTkSheetBtn">Abrir Ficha</button>` : `<button type="button" class="small-btn" id="mapTkDupBtn">⧉ Duplicar</button>`}
            <button type="button" class="small-btn" id="mapTkCenterBtn">Centralizar</button>
            <button type="button" class="small-btn danger" id="mapTkRemoveBtn">🗑 Remover (Del)</button>
          </div>
        </div>
      </div>`;

    $("mapSideBackBtn").addEventListener("click", () => {
      M.selectedId = null;
      renderAll();
      renderSide();
    });

    sidePanel.querySelectorAll("[data-quick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Math.abs(parseInt($("mapQuickVal").value, 10) || 0);
        if (!val) return;
        applyVitalDelta(t.id, btn.dataset.quick, val * Number(btn.dataset.sign));
      });
    });

    $("mapTkSaveBtn").addEventListener("click", () => {
      const imageUrl = sanitizeAssetPath($("mapTkImg").value);
      if (imageUrl) delete M.imageStatus[imageUrl];
      const hpMax = Math.max(1, parseInt($("mapTkHpMax").value, 10) || 1);
      const focusMax = Math.max(1, parseInt($("mapTkFpMax").value, 10) || 1);
      const hp = Math.max(-hpMax, parseInt($("mapTkHp").value, 10) || 0);
      const focus = Math.max(-focusMax, parseInt($("mapTkFp").value, 10) || 0);
      const elevation = clampInt($("mapTkElev") ? $("mapTkElev").value : t.elevation, 0, 120, 0);

      if (isHero) {
        const c = G.charStates[t.refId];
        const def = G.CHARACTERS[t.refId];
        const vitalsChanged = c.saude !== hp || c.saudeMax !== hpMax || c.focus !== focus || c.focusMax !== focusMax;
        const urlChanged = (c.tokenUrl || "") !== imageUrl;
        c.saudeMax = hpMax;
        c.focusMax = focusMax;
        c.saude = hp;
        c.focus = focus;
        c.tokenUrl = imageUrl;
        if (vitalsChanged) {
          G.logSessionEvent(
            "vital",
            `Mestre ajustou ${def.fullName}: Saúde ${hp}/${hpMax} • Focus ${focus}/${focusMax}`,
            "Ajuste pela Mesa Tática",
            "Mestre"
          );
        }
        if (vitalsChanged || urlChanged) {
          G.syncCharUI(t.refId, true);
        }
        if (imageUrl !== t.imageUrl || elevation !== (t.elevation || 0)) writeToken(t.id, { imageUrl, elevation });
        else renderAll();
      } else {
        const before = { ...t };
        const label = ($("mapTkLabel").value || "").trim() || t.label;
        const patch = {
          label,
          hp,
          hpMax,
          focus,
          focusMax,
          elevation,
          drHealth: Math.max(0, parseInt($("mapTkDrH").value, 10) || 0),
          drFocus: Math.max(0, parseInt($("mapTkDrF").value, 10) || 0),
          imageUrl
        };
        patch.conditions = computeConditions({ hp, hpMax, focus, focusMax });
        writeToken(t.id, patch);
        pushHistory({ type: "token", id: t.id, label: `Editar ${label}`, before, after: { ...M.tokens[t.id] } });
        if (label !== t.label) renameInitiative(t.initId, label);
      }
      G.showToast("Token atualizado.");
      renderSide();
    });

    sidePanel.querySelectorAll("[data-tk-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const size = Number(btn.dataset.tkSize);
        if (size === t.size) return;
        const before = { ...t };
        const x = Math.max(0, Math.min(t.x, M.map.cols - size));
        const y = Math.max(0, Math.min(t.y, M.map.rows - size));
        writeToken(t.id, { size, x, y });
        pushHistory({ type: "token", id: t.id, label: `Tamanho ${t.label}`, before, after: { ...M.tokens[t.id] } });
        renderSide();
      });
    });

    $("mapTkHideBtn").addEventListener("click", () => {
      const before = { ...t };
      const hidden = !t.hiddenFromPlayers;
      writeToken(t.id, { hiddenFromPlayers: hidden });
      pushHistory({ type: "token", id: t.id, label: "Visibilidade", before, after: { ...M.tokens[t.id] } });
      G.showToast(hidden ? `${t.label} agora está oculto dos jogadores.` : `${t.label} foi revelado aos jogadores.`);
      renderSide();
    });

    sidePanel.querySelectorAll("[data-tk-status]").forEach((btn) => {
      btn.addEventListener("click", () => toggleTokenStatus(t.id, btn.dataset.tkStatus));
    });
    sidePanel.querySelectorAll("[data-tk-aura]").forEach((btn) => {
      btn.addEventListener("click", () => setTokenAura(t.id, Number(btn.dataset.tkAura) || 0));
    });

    const atkBtn = $("mapTkAttackBtn");
    if (atkBtn && tpl) atkBtn.addEventListener("click", () => B.openAttackModal(tpl, t.id));
    const sheetBtn = $("mapTkSheetBtn");
    if (sheetBtn) sheetBtn.addEventListener("click", () => G.openCharacterSheet(t.refId));
    const dupBtn = $("mapTkDupBtn");
    if (dupBtn) dupBtn.addEventListener("click", () => duplicateToken(t.id));
    $("mapTkCenterBtn").addEventListener("click", () => centerOnToken(t));
    $("mapTkRemoveBtn").addEventListener("click", () => removeTokenWithUndo(t.id));
  }

  function toggleTokenStatus(tokenId, statusId) {
    const t = M.tokens[tokenId];
    if (!t || t.kind === "template") return;
    const cur = Array.isArray(t.statusConditions) ? [...t.statusConditions] : [];
    const next = cur.includes(statusId) ? cur.filter((x) => x !== statusId) : [...cur, statusId];
    writeToken(tokenId, { statusConditions: next });
    renderAll();
    renderSide();
  }

  function setTokenAura(tokenId, radius) {
    const t = M.tokens[tokenId];
    if (!t || t.kind === "template") return;
    writeToken(tokenId, { auraRadius: clampInt(radius, 0, 40, 0) });
    renderAll();
    renderSide();
  }

  function getTokenBoardCenter(tokenId) {
    const t = M.tokens[tokenId];
    if (!t) return null;
    return {
      x: (t.x + t.size / 2) * CELL,
      y: (t.y + t.size / 2) * CELL
    };
  }

  /* Menu Contextual no Botão Direito sobre Tokens (estilo Foundry/Roll20) */
  const ctxMenuEl = $("mapContextMenu");

  function closeContextMenu() {
    if (ctxMenuEl) {
      ctxMenuEl.classList.add("view-hidden");
      ctxMenuEl.innerHTML = "";
    }
  }

  function openTokenContextMenu(t, clientX, clientY) {
    if (!ctxMenuEl || !t || !isTokenVisible(t)) return;
    const gm = isGM();
    const isMine = t.kind === "player" && t.refId === myCharId();
    const isTpl = t.kind === "template";

    const items = [];
    if (gm && !isTpl) {
      items.push(`
        <div class="mcm-quick-hp">
          <button type="button" class="gm-mini-btn" data-ctx-hp="-10">−10</button>
          <button type="button" class="gm-mini-btn" data-ctx-hp="-5">−5</button>
          <button type="button" class="gm-mini-btn" data-ctx-hp="5">+5</button>
          <button type="button" class="gm-mini-btn" data-ctx-hp="10">+10</button>
        </div>
        <div class="mcm-cond-bar">
          ${TOKEN_STATUS_LIST.map((st) => {
            const on = Array.isArray(t.statusConditions) && t.statusConditions.includes(st.id);
            return `<button type="button" class="gm-filter-pill${on ? " active" : ""}" data-ctx-st="${esc(st.id)}" title="${esc(st.label)}">${st.icon}</button>`;
          }).join("")}
        </div>
      `);
    }

    if ((gm || isMine) && !isTpl) {
      const nextAura = (t.auraRadius || 0) === 0 ? 6 : t.auraRadius === 6 ? 10 : 0;
      items.push(`<button type="button" class="mcm-item" data-ctx-act="aura" data-val="${nextAura}">◎ ${t.auraRadius ? `Aura: ${t.auraRadius} esp. (próx: ${nextAura || "Off"})` : "Acender Aura (6 esp.)"}</button>`);
    }

    if (t.kind === "player" && (gm || isMine)) {
      items.push(`<button type="button" class="mcm-item" data-ctx-act="sheet">📄 Abrir Ficha</button>`);
    }

    if (gm) {
      items.push(`<button type="button" class="mcm-item" data-ctx-act="hide">${t.hiddenFromPlayers ? "👁 Revelar aos Jogadores" : "🙈 Ocultar dos Jogadores"}</button>`);
      if (t.kind !== "player") {
        items.push(`<button type="button" class="mcm-item" data-ctx-act="dup">⧉ Duplicar</button>`);
      }
      items.push(`<button type="button" class="mcm-item is-danger" data-ctx-act="del">🗑 Remover do Grid</button>`);
    } else if (isTpl && canDeleteToken(t)) {
      items.push(`<button type="button" class="mcm-item is-danger" data-ctx-act="del">🗑 Remover Molde</button>`);
    }

    if (!items.length) return;
    ctxMenuEl.innerHTML = `<div class="mcm-head">${esc(t.label)}</div>${items.join("")}`;
    ctxMenuEl.classList.remove("view-hidden");

    const maxX = window.innerWidth - 230;
    const maxY = window.innerHeight - 280;
    ctxMenuEl.style.left = `${Math.max(8, Math.min(clientX, maxX))}px`;
    ctxMenuEl.style.top = `${Math.max(8, Math.min(clientY, maxY))}px`;

    ctxMenuEl.querySelectorAll("[data-ctx-hp]").forEach((b) => {
      b.addEventListener("click", () => {
        applyVitalDelta(t.id, "health", Number(b.dataset.ctxHp) || 0);
        closeContextMenu();
      });
    });
    ctxMenuEl.querySelectorAll("[data-ctx-st]").forEach((b) => {
      b.addEventListener("click", () => {
        toggleTokenStatus(t.id, b.dataset.ctxSt);
        closeContextMenu();
      });
    });
    ctxMenuEl.querySelectorAll("[data-ctx-act]").forEach((b) => {
      b.addEventListener("click", () => {
        const act = b.dataset.ctxAct;
        closeContextMenu();
        if (act === "aura") setTokenAura(t.id, Number(b.dataset.val) || 0);
        else if (act === "sheet") G.openCharacterSheet(t.refId);
        else if (act === "hide") writeToken(t.id, { hiddenFromPlayers: !t.hiddenFromPlayers });
        else if (act === "dup") duplicateToken(t.id);
        else if (act === "del") removeTokenWithUndo(t.id);
      });
    });
  }

  viewport.addEventListener("contextmenu", (e) => {
    const tkEl = e.target.closest(".map-token");
    if (!tkEl) {
      closeContextMenu();
      return;
    }
    const t = M.tokens[tkEl.dataset.tokenId];
    if (!t || !isTokenVisible(t)) return;
    e.preventDefault();
    selectToken(t.id);
    openTokenContextMenu(t, e.clientX, e.clientY);
  });

  document.addEventListener("pointerdown", (e) => {
    if (ctxMenuEl && !ctxMenuEl.classList.contains("view-hidden") && !e.target.closest("#mapContextMenu")) {
      closeContextMenu();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeContextMenu();
  });

  function renameInitiative(initId, label) {
    if (!initId) return;
    const item = G.state.gmInitiative.find((i) => i.id === initId);
    if (!item) return;
    item.name = label;
    G.renderGmInitiative();
    G.pushGmStateToCloud();
  }

  function removeInitiative(initId) {
    const before = G.state.gmInitiative.length;
    G.state.gmInitiative = G.state.gmInitiative.filter((i) => i.id !== initId);
    if (G.state.gmInitiative.length !== before) {
      G.renderGmInitiative();
      G.pushGmStateToCloud();
    }
  }

  /* ------------------------------------------------------------------------
     18. ALVOS PARA O ROLADOR DE ATAQUE DO BESTIÁRIO
     ------------------------------------------------------------------------ */
  function getTargetOptions(excludeId) {
    const B = window.GrimorioBestiary;
    return Object.values(M.tokens)
      .filter((t) => t.kind !== "template" && t.id !== excludeId)
      .map((t) => {
        const v = getTokenVitals(t);
        let defenses = null;
        if (t.kind === "player" && G.CHARACTERS[t.refId]) {
          defenses = {};
          G.CHARACTERS[t.refId].attributes.forEach((a) => {
            defenses[a.id] = a.defense;
          });
        } else if (B) {
          const tpl = B.getTemplate(t.refId);
          if (tpl && tpl.defenses) defenses = { ...tpl.defenses };
        }
        return { id: t.id, label: t.label, kind: t.kind, drHealth: v.drHealth, drFocus: v.drFocus, defenses };
      })
      .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === "player" ? -1 : 1));
  }

  /* ------------------------------------------------------------------------
     18b. GANCHOS PARA CENAS & BIBLIOTECA DE MAPAS (js/scenes.js)
     ------------------------------------------------------------------------ */
  function applyMapPatch(patch) {
    const cols = clampInt(patch.cols != null ? patch.cols : M.map.cols, 5, 60, 20);
    const rows = clampInt(patch.rows != null ? patch.rows : M.map.rows, 5, 60, 14);
    const imageUrl = patch.imageUrl != null ? sanitizeAssetPath(patch.imageUrl) : M.map.imageUrl;
    const fogHidden = (Array.isArray(patch.fogHidden) ? patch.fogHidden : M.map.fogHidden).filter((k) => {
      const [x, y] = k.split(",").map(Number);
      return x < cols && y < rows;
    });
    if (imageUrl) delete M.imageStatus[imageUrl];
    M.fitted = false;
    writeMap({
      mapId: patch.mapId != null ? patch.mapId : M.map.mapId,
      name: patch.name != null ? patch.name : M.map.name,
      imageUrl,
      cols,
      rows,
      scaleNote: patch.scaleNote != null ? patch.scaleNote : M.map.scaleNote,
      fogEnabled: patch.fogEnabled != null ? Boolean(patch.fogEnabled) : M.map.fogEnabled,
      fogHidden,
      activeSceneId: patch.activeSceneId != null ? patch.activeSceneId : M.map.activeSceneId,
      activeSceneName: patch.activeSceneName != null ? patch.activeSceneName : M.map.activeSceneName
    });
    Object.values(M.tokens).forEach((t) => {
      if (t.x + t.size > cols || t.y + t.size > rows) {
        writeToken(t.id, { x: Math.max(0, Math.min(t.x, cols - t.size)), y: Math.max(0, Math.min(t.y, rows - t.size)) });
      }
    });
    fitToViewport();
    G.logSessionEvent("system", `Mestre trocou o mapa para "${M.map.name}" (${cols} × ${rows})`, "Mesa Tática", "Mestre");
    G.showToast("Mapa atualizado para toda a mesa.");
    renderSide();
  }

  function getTokensSnapshot() {
    return Object.values(M.tokens).map((t) => ({
      id: t.id,
      label: t.label,
      kind: t.kind,
      refId: t.refId,
      npcType: t.npcType,
      rank: t.rank,
      x: t.x,
      y: t.y,
      elevation: t.elevation || 0,
      size: t.size,
      hp: t.hp,
      hpMax: t.hpMax,
      focus: t.focus,
      focusMax: t.focusMax,
      drHealth: t.drHealth,
      drFocus: t.drFocus,
      hiddenFromPlayers: t.hiddenFromPlayers,
      conditions: Array.isArray(t.conditions) ? [...t.conditions] : [],
      imageUrl: t.imageUrl,
      initId: t.initId,
      shape: t.shape,
      radius: t.radius,
      angle: t.angle,
      createdBy: t.createdBy
    }));
  }

  function buildDefaultHeroesSnapshot(cols, rows) {
    return G.CHARACTER_IDS.map((charId, idx) => {
      const def = G.CHARACTERS[charId];
      const c = G.charStates[charId];
      return {
        id: `hero_${charId}`,
        label: def.fullName,
        kind: "player",
        refId: charId,
        npcType: "Herói",
        rank: c.rank,
        x: Math.min(Math.max(0, cols - 1), 1),
        y: Math.min(Math.max(0, rows - 1), 2 + idx * 2),
        elevation: 0,
        size: 1,
        hp: c.saude,
        hpMax: c.saudeMax,
        focus: c.focus,
        focusMax: c.focusMax,
        drHealth: num(def.damageReduction && def.damageReduction.health, 0),
        drFocus: num(def.damageReduction && def.damageReduction.focus, 0),
        hiddenFromPlayers: false,
        conditions: [],
        imageUrl: sanitizeAssetPath(c.tokenUrl || ""),
        initId: `init_${charId}`,
        shape: "circle",
        radius: 6,
        angle: 0,
        createdBy: "Mestre"
      };
    });
  }

  // Carrega uma cena completa (mapa + névoa + tokens) usando 1 único writeBatch no Firestore
  async function loadSceneToBoard(scene) {
    if (!isGM() || !scene) return;
    const cols = clampInt(scene.cols, 5, 60, 20);
    const rows = clampInt(scene.rows, 5, 60, 14);
    const imageUrl = sanitizeAssetPath(scene.imageUrl);
    if (imageUrl) delete M.imageStatus[imageUrl];

    const fogHidden = (Array.isArray(scene.fogHidden) ? scene.fogHidden : []).filter((k) => {
      const [x, y] = k.split(",").map(Number);
      return x < cols && y < rows;
    });

    const nextTokensArr = Array.isArray(scene.tokens) ? scene.tokens : [];
    const oldIds = Object.keys(M.tokens);
    const nextMap = {};
    nextTokensArr.forEach((raw) => {
      if (!raw || !raw.id) return;
      const clean = normalizeToken(raw.id, {
        ...raw,
        x: Math.max(0, Math.min(num(raw.x, 0), cols - (num(raw.size, 1) || 1))),
        y: Math.max(0, Math.min(num(raw.y, 0), rows - (num(raw.size, 1) || 1))),
        updatedAt: Date.now()
      });
      nextMap[clean.id] = clean;
    });

    const mapPatch = {
      mapId: scene.mapId || "custom",
      name: scene.mapName || scene.name || "Cena",
      imageUrl,
      cols,
      rows,
      scaleNote: scene.scaleNote || "1 espaço ≈ 2 m",
      fogEnabled: Boolean(scene.fogEnabled),
      fogHidden,
      activeSceneId: scene.id,
      activeSceneName: scene.name,
      updatedAt: Date.now()
    };

    // Atualiza imediatamente na tela local
    M.selectedId = null;
    M.undoStack.length = 0;
    M.redoStack.length = 0;
    M.fitted = false;
    M.map = normalizeMap({ ...M.map, ...mapPatch });
    rebuildFogSet();
    M.tokens = nextMap;
    renderAll();
    fitToViewport();
    renderSide();

    if (cloudOn()) {
      try {
        const fs = G.cloud.fs;
        const batch = fs.writeBatch(G.cloud.db);
        batch.set(G.getCloudDoc("battle_maps", "current"), mapPatch, { merge: true });

        oldIds.forEach((id) => {
          if (!nextMap[id]) {
            batch.delete(G.getCloudDoc("map_tokens", id));
          }
        });
        Object.values(nextMap).forEach((t) => {
          const { id, ...data } = t;
          batch.set(G.getCloudDoc("map_tokens", id), { ...data, updatedAt: Date.now() });
        });

        await batch.commit();
        M.stats.mapWrites += 1;
      } catch (err) {
        console.error("Mesa Tática: erro ao ativar cena em lote:", err);
        G.showToast("Erro ao sincronizar cena na nuvem.");
      }
    }

    sfx("spotlight");
    G.logSessionEvent(
      "system",
      `Mestre ativou a cena "${scene.name}" (${cols} × ${rows})`,
      `Mapa: ${mapPatch.name} • ${Object.keys(nextMap).length} token(s)`,
      "Mestre"
    );
  }

  /* ------------------------------------------------------------------------
     19. EVENTOS DO NÚCLEO
     ------------------------------------------------------------------------ */
  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:char-sync", () => {
    renderTokens();
    renderQuickBar();
    refreshSideLive();
  });
  document.addEventListener("grimorio:initiative", () => {
    renderTokens();
    renderHeader();
  });
  document.addEventListener("grimorio:view", (e) => {
    const view = e.detail && e.detail.view;
    if (view !== "map") {
      M.pointers.clear();
      M.drag = null;
      M.tplAdjust = null;
      M.tplDraft = null;
      M.pan = null;
      M.pinch = null;
      M.fogPaint = null;
      M.spaceHeld = false;
      return;
    }
    if (!isGM() && M.tool === "fog") setTool("move");
    renderAll();
    renderSide();
    requestAnimationFrame(() => {
      if (!M.fitted) fitToViewport();
      else applyTransform();
    });
  });
  window.addEventListener("resize", () => {
    if (isMapVisible() && !M.fitted) fitToViewport();
  });

  /* ------------------------------------------------------------------------
     20. API PÚBLICA
     ------------------------------------------------------------------------ */
  window.GrimorioMap = {
    AVAILABLE_MAPS,
    createNpcToken,
    applyVitalDelta,
    getTargetOptions,
    getToken: (id) => (M.tokens[id] ? { ...M.tokens[id] } : null),
    getTokenBoardCenter,
    getVisibleTokens: () => Object.values(M.tokens).filter(isTokenVisible),
    toggleTokenStatus,
    setTokenAura,
    getMapState: () => ({ ...M.map, fogHidden: [...M.map.fogHidden] }),
    getTokensSnapshot,
    buildDefaultHeroesSnapshot,
    applyMapPatch,
    loadSceneToBoard,
    setSideTab: (tab) => {
      M.sideTab = tab;
      M.selectedId = null;
      renderAll();
      renderSide();
    },
    refreshSide: () => renderSideIfIdle(),
    placeHeroes,
    focusTokenByName,
    projectPowerOnGrid,
    clearPowerOverlay: () => {
      M.powerOverlay = null;
      renderOverlay();
    },
    performUndo,
    performRedo,
    getWriteStats: () => ({ ...M.stats })
  };

  rebuildFogSet();
  setTool("move");
  renderAll();
  renderSide();
  if (cloudOn()) attachListeners();
})();
