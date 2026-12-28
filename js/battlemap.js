/* ==========================================================================
   MESA TÁTICA — GRID DE BATALHA COM TOKENS, MAPAS, MOLDES, PING E NÉVOA
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (exposto por ./js/core.js).
   • Firestore (Spark): mesas/mesa-principal/battle_maps/current
                        mesas/mesa-principal/map_tokens/{tokenId}
   • REGRA DE ECONOMIA: arrastar um token é 100% local; a gravação no
     Firestore acontece UMA ÚNICA VEZ no pointerup (ao soltar o token).
     O mesmo vale para o pincel de Névoa de Guerra.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Mesa Tática: núcleo (js/core.js) não encontrado.");
    return;
  }

  /* ------------------------------------------------------------------------
     1. CONFIGURAÇÃO
     ------------------------------------------------------------------------ */
  const CELL = 48; // pixels por espaço no tabuleiro (antes do zoom)
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 3;
  const PING_THROTTLE_MS = 900;
  const PING_MAX_AGE_MS = 15000;

  // Coloque as imagens na pasta ./mapas/ com estes nomes (ou informe outro caminho no painel do Mestre).
  // Se a imagem não existir, a mesa usa automaticamente o Grid Tático Procedural Esmeralda.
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
    scaleNote: "1 espaço ≈ 2 m",
    fogEnabled: false,
    fogHidden: [],
    ping: null
  };

  const TOOL_LABELS = {
    move: "Mover / Selecionar",
    ruler: "Régua de Distância",
    circle: "Molde: Explosão",
    cone: "Molde: Cone",
    ping: "Ping",
    fog: "Névoa de Guerra"
  };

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
    selectedId: null,
    pointers: new Map(),
    drag: null,
    pan: null,
    pinch: null,
    pendingSelect: null,
    fogPaint: null,
    ruler: null,
    template: null,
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

  const viewport = $("mapViewport");
  const board = $("mapBoard");
  const bgEl = $("mapBg");
  const gridEl = $("mapGridLines");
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

  const SVG_NS = "http://www.w3.org/2000/svg";
  const toolLayer = document.createElementNS(SVG_NS, "g");
  const pingLayer = document.createElementNS(SVG_NS, "g");
  overlaySvg.appendChild(toolLayer);
  overlaySvg.appendChild(pingLayer);

  const esc = G.escapeHtml;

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
    if (!s) return "";
    if (/^(data|javascript|blob):/i.test(s)) return ""; // nunca base64/blobs
    if (s.length > 240) return "";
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
    const letters = words.slice(0, 2).map((w) => w[0]).join("");
    return (letters || "?").toUpperCase();
  }

  function tokenNumberSuffix(label) {
    const m = String(label || "").match(/#(\d+)\s*$/);
    return m ? m[1] : "";
  }

  function chebyshev(ax, ay, bx, by) {
    return Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  }

  /* ------------------------------------------------------------------------
     5. NORMALIZAÇÃO DE DADOS VINDOS DO FIRESTORE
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
      ping: d.ping && typeof d.ping === "object" ? d.ping : null
    };
  }

  function normalizeToken(id, d) {
    const size = [1, 2, 3].includes(Number(d.size)) ? Number(d.size) : 1;
    const hpMax = Math.max(1, num(d.hpMax, 1));
    const focusMax = Math.max(1, num(d.focusMax, 1));
    return {
      id,
      label: String(d.label || "Token").slice(0, 40),
      kind: d.kind === "player" ? "player" : "npc",
      refId: String(d.refId || ""),
      npcType: String(d.npcType || ""),
      rank: clampInt(d.rank, 1, 6, 1),
      x: clampInt(d.x, 0, 59, 0),
      y: clampInt(d.y, 0, 59, 0),
      size,
      hp: Math.max(-hpMax, num(d.hp, hpMax)),
      hpMax,
      focus: Math.max(-focusMax, num(d.focus, focusMax)),
      focusMax,
      drHealth: Math.max(0, num(d.drHealth, 0)),
      drFocus: Math.max(0, num(d.drFocus, 0)),
      hiddenFromPlayers: Boolean(d.hiddenFromPlayers),
      conditions: Array.isArray(d.conditions) ? d.conditions.filter((c) => typeof c === "string") : [],
      imageUrl: sanitizeAssetPath(d.imageUrl),
      initId: String(d.initId || ""),
      updatedAt: num(d.updatedAt, 0)
    };
  }

  function rebuildFogSet() {
    M.fogSet = new Set(M.map.fogHidden);
  }

  /* ------------------------------------------------------------------------
     6. VITAIS & CONDIÇÕES DOS TOKENS
     ------------------------------------------------------------------------ */
  function getTokenVitals(t) {
    if (t.kind === "player" && G.charStates[t.refId]) {
      const c = G.charStates[t.refId];
      const def = G.CHARACTERS[t.refId] || {};
      const dr = def.damageReduction || {};
      return {
        hp: c.saude,
        hpMax: c.saudeMax,
        focus: c.focus,
        focusMax: c.focusMax,
        concentrating: Boolean(c.concentrating),
        drHealth: num(dr.health, 0),
        drFocus: num(dr.focus, 0)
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

  /* ------------------------------------------------------------------------
     7. PERMISSÕES
     ------------------------------------------------------------------------ */
  function canMoveToken(t) {
    if (!t) return false;
    if (isGM()) return true;
    return t.kind === "player" && t.refId === myCharId();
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
    if (isGM()) return true;
    if (t.kind === "player" && t.refId === myCharId()) return true;
    if (t.hiddenFromPlayers) return false;
    if (isTokenFogged(t)) return false;
    return true;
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
        if (M.fogPaint) next.fogHidden = M.map.fogHidden; // não atropela o pincel em uso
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
     10. IMAGENS (MAPAS E TOKENS) COM FALLBACK VETORIAL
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
    const pad = 24;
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

  // Fator entre pixels da tela e pixels CSS do viewport (o palco 16:9 é escalado via transform)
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
     12. RENDERIZAÇÃO
     ------------------------------------------------------------------------ */
  function renderBoardFrame() {
    board.style.width = `${boardW()}px`;
    board.style.height = `${boardH()}px`;
    board.style.setProperty("--cell", `${CELL}px`);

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
    statusLine.textContent =
      `${M.map.name} • ${M.map.cols} × ${M.map.rows}` +
      (M.map.scaleNote ? ` • ${M.map.scaleNote}` : "") +
      (failed ? " • imagem não encontrada (grid procedural)" : "") +
      (M.map.fogEnabled ? " • névoa ativa" : "") +
      ` • ${TOOL_LABELS[M.tool] || ""}`;

    fogSvg.setAttribute("viewBox", `0 0 ${boardW()} ${boardH()}`);
    overlaySvg.setAttribute("viewBox", `0 0 ${boardW()} ${boardH()}`);
    fogSvg.setAttribute("width", boardW());
    fogSvg.setAttribute("height", boardH());
    overlaySvg.setAttribute("width", boardW());
    overlaySvg.setAttribute("height", boardH());
  }

  function getTurnTokenId() {
    const entry = G.getCurrentTurnEntry();
    if (!entry) return null;
    const entryName = normalizeName(entry.name);
    const list = Object.values(M.tokens);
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
    let imgHtml = "";
    const custom = t.imageUrl && imageReady(t.imageUrl) ? t.imageUrl : "";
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
    if (t.hiddenFromPlayers && isGM()) badges.push(`<span class="tk-badge is-hidden">OCULTO</span>`);
    if (v.concentrating) badges.push(`<span class="tk-badge">CONCENTRADO</span>`);
    conds.forEach((c) => badges.push(`<span class="tk-badge is-alert">${esc(c)}</span>`));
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
      .sort((a, b) => b.size - a.size)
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
        const conds = computeConditions(v);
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
          v.hp <= 0 ? "is-down" : "",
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

    // Destaque da célula do turno atual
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

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text != null) el.textContent = text;
    return el;
  }

  function tokensInCells(cellSet) {
    return Object.values(M.tokens).filter(
      (t) => isTokenVisible(t) && tokenCells(t).some(([x, y]) => cellSet.has(cellKey(x, y)))
    );
  }

  function drawLabel(x, y, text) {
    const w = Math.max(60, text.length * 7.4 + 18);
    toolLayer.appendChild(svgEl("rect", { x: x - w / 2, y: y - 13, width: w, height: 24, rx: 5, class: "ov-label-bg" }));
    toolLayer.appendChild(svgEl("text", { x, y: y + 4, class: "ov-label" }, text));
  }

  function renderOverlay() {
    toolLayer.innerHTML = "";

    if (M.ruler) {
      const { ax, ay, bx, by } = M.ruler;
      const x1 = (ax + 0.5) * CELL;
      const y1 = (ay + 0.5) * CELL;
      const x2 = (bx + 0.5) * CELL;
      const y2 = (by + 0.5) * CELL;
      const dist = chebyshev(ax, ay, bx, by);
      toolLayer.appendChild(svgEl("rect", { x: bx * CELL, y: by * CELL, width: CELL, height: CELL, class: "ov-cell-target" }));
      toolLayer.appendChild(svgEl("line", { x1, y1, x2, y2, class: "ov-ruler" }));
      toolLayer.appendChild(svgEl("circle", { cx: x1, cy: y1, r: 6, class: "ov-dot" }));
      toolLayer.appendChild(svgEl("circle", { cx: x2, cy: y2, r: 6, class: "ov-dot" }));
      drawLabel((x1 + x2) / 2, (y1 + y2) / 2 - 16, `${dist} ${dist === 1 ? "espaço" : "espaços"}`);
    }

    if (M.template) {
      const R = clampInt(radiusInput.value, 1, 60, 10);
      const cells = new Set();
      if (M.template.type === "circle") {
        const { cx, cy } = M.template;
        for (let x = Math.max(0, cx - R); x <= Math.min(M.map.cols - 1, cx + R); x++) {
          for (let y = Math.max(0, cy - R); y <= Math.min(M.map.rows - 1, cy + R); y++) {
            if (Math.hypot(x - cx, y - cy) <= R + 0.35) cells.add(cellKey(x, y));
          }
        }
        cells.forEach((k) => {
          const [x, y] = k.split(",").map(Number);
          toolLayer.appendChild(svgEl("rect", { x: x * CELL, y: y * CELL, width: CELL, height: CELL, class: "ov-area-cell" }));
        });
        const px = (cx + 0.5) * CELL;
        const py = (cy + 0.5) * CELL;
        toolLayer.appendChild(svgEl("circle", { cx: px, cy: py, r: (R + 0.5) * CELL, class: "ov-area-shape" }));
        toolLayer.appendChild(svgEl("circle", { cx: px, cy: py, r: 7, class: "ov-dot" }));
        const n = tokensInCells(cells).length;
        drawLabel(px, py - 22, `Explosão • raio ${R} • ${n} ${n === 1 ? "alvo" : "alvos"}`);
      } else {
        const { ox, oy, tx, ty } = M.template;
        const px = (ox + 0.5) * CELL;
        const py = (oy + 0.5) * CELL;
        const angle = Math.atan2(ty - py, tx - px);
        const half = Math.PI / 4; // cone de 90°
        for (let x = Math.max(0, ox - R); x <= Math.min(M.map.cols - 1, ox + R); x++) {
          for (let y = Math.max(0, oy - R); y <= Math.min(M.map.rows - 1, oy + R); y++) {
            if (x === ox && y === oy) continue;
            const d = Math.hypot(x - ox, y - oy);
            if (d > R + 0.35) continue;
            let diff = Math.atan2(y - oy, x - ox) - angle;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            if (Math.abs(diff) <= half + 0.06) cells.add(cellKey(x, y));
          }
        }
        cells.forEach((k) => {
          const [x, y] = k.split(",").map(Number);
          toolLayer.appendChild(svgEl("rect", { x: x * CELL, y: y * CELL, width: CELL, height: CELL, class: "ov-area-cell" }));
        });
        const rr = (R + 0.5) * CELL;
        const a1 = angle - half;
        const a2 = angle + half;
        const d = `M ${px} ${py} L ${px + rr * Math.cos(a1)} ${py + rr * Math.sin(a1)} A ${rr} ${rr} 0 0 1 ${px + rr * Math.cos(a2)} ${py + rr * Math.sin(a2)} Z`;
        toolLayer.appendChild(svgEl("path", { d, class: "ov-area-shape" }));
        toolLayer.appendChild(svgEl("circle", { cx: px, cy: py, r: 7, class: "ov-dot" }));
        const n = tokensInCells(cells).length;
        drawLabel(px + Math.cos(angle) * rr * 0.55, py + Math.sin(angle) * rr * 0.55, `Cone • ${R} espaços • ${n} ${n === 1 ? "alvo" : "alvos"}`);
      }
    }

    if (M.fogPaint || M.tool === "fog") {
      // contorno do grid quando pintando névoa (ajuda visual)
      toolLayer.appendChild(svgEl("rect", { x: 1, y: 1, width: boardW() - 2, height: boardH() - 2, class: "ov-fog-frame" }));
    }
  }

  function renderHeader() {
    const entry = G.getCurrentTurnEntry();
    turnNameEl.textContent = entry ? entry.name : "—";
    roundNumEl.textContent = G.state.gmRound;
    eyebrowEl.textContent = isGM()
      ? "GRID DE BATALHA • MODO MESTRE"
      : "GRID DE BATALHA • TEMPO REAL";
    openGmBtn.classList.toggle("view-hidden", !isGM());
    openSheetBtn.classList.toggle("view-hidden", isGM() || !myCharId());
    toolbar.querySelectorAll(".gm-only").forEach((b) => b.classList.toggle("view-hidden", !isGM()));
    if (!isGM() && M.tool === "fog") setTool("move");
  }

  function renderAll() {
    renderBoardFrame();
    renderTokens();
    renderFog();
    renderOverlay();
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
  }

  function sendPing(cx, cy) {
    const now = Date.now();
    if (now - M.lastPingSentAt < PING_THROTTLE_MS) return;
    M.lastPingSentAt = now;
    const by = G.state.sessionDisplayName || (isGM() ? "Mestre" : "Jogador");
    M.lastPingShownAt = now;
    showPing(cx, cy, by);
    writeMap({ ping: { x: cx, y: cy, by, at: now } });
  }

  /* ------------------------------------------------------------------------
     14. INTERAÇÃO POR PONTEIRO (MOUSE, CANETA E TOQUE)
     ------------------------------------------------------------------------ */
  function setTool(tool) {
    if (tool === "fog" && !isGM()) return;
    M.tool = tool;
    M.ruler = null;
    M.template = null;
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
    renderTokens();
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
    M.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (M.pointers.size === 2) {
      // Pinça (zoom com dois dedos): cancela qualquer arraste sem gravar nada
      cancelDrag();
      M.pan = null;
      M.pendingSelect = null;
      const pts = [...M.pointers.values()];
      const mid = clientToLocal((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      M.pinch = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        zoom: M.zoom,
        midX: mid.lx,
        midY: mid.ly
      };
      return;
    }
    if (M.pointers.size > 2) return;

    if (e.button === 1) {
      e.preventDefault();
      startPan(e, false);
      return;
    }
    if (e.button !== 0) return;

    const { bx, by } = clientToBoard(e.clientX, e.clientY);
    const { cx, cy } = boardToCell(bx, by);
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
              moved: false,
              el: tokenEl
            };
          } else if (t) {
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
        M.template = { type: "circle", cx, cy, pointerId: e.pointerId };
        renderOverlay();
        break;
      case "cone":
        M.template = { type: "cone", ox: cx, oy: cy, tx: bx + CELL, ty: by, pointerId: e.pointerId };
        renderOverlay();
        break;
      case "ping":
        sendPing(cx, cy);
        break;
      case "fog":
        if (!isGM()) break;
        if (!M.map.fogEnabled) {
          G.showToast("Ligue a Névoa de Guerra no painel lateral para pintar.");
          break;
        }
        M.fogPaint = { set: new Set(M.fogSet), pointerId: e.pointerId, changed: false };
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
      zoomAt(M.pinch.zoom * (dist / M.pinch.dist), M.pinch.midX, M.pinch.midY);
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

    if (M.drag && e.pointerId === M.drag.pointerId) {
      // Movimento 100% LOCAL — nenhuma escrita no Firestore aqui.
      const d = M.drag;
      if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) > 4) {
        d.moved = true;
        d.el.classList.add("is-dragging");
      }
      if (!d.moved) return;
      const t = M.tokens[d.id];
      if (!t) return;
      const { bx, by } = clientToBoard(e.clientX, e.clientY);
      const maxX = boardW() - t.size * CELL;
      const maxY = boardH() - t.size * CELL;
      d.el.style.left = `${Math.max(0, Math.min(maxX, bx - d.grabOffX))}px`;
      d.el.style.top = `${Math.max(0, Math.min(maxY, by - d.grabOffY))}px`;
      return;
    }

    const { bx, by } = clientToBoard(e.clientX, e.clientY);
    const { cx, cy } = boardToCell(bx, by);

    if (M.ruler && M.ruler.pointerId === e.pointerId) {
      if (M.ruler.bx !== cx || M.ruler.by !== cy) {
        M.ruler.bx = cx;
        M.ruler.by = cy;
        renderOverlay();
      }
      return;
    }

    if (M.template && M.template.pointerId === e.pointerId) {
      if (M.template.type === "circle") {
        M.template.cx = cx;
        M.template.cy = cy;
      } else {
        M.template.tx = bx;
        M.template.ty = by;
      }
      renderOverlay();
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
        renderTokens();
        renderSide();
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
      const { bx, by } = clientToBoard(e.clientX, e.clientY);
      const nx = clampInt(Math.round((bx - d.grabOffX) / CELL), 0, M.map.cols - t.size);
      const ny = clampInt(Math.round((by - d.grabOffY) / CELL), 0, M.map.rows - t.size);
      if (nx !== d.origX || ny !== d.origY) {
        // ÚNICA escrita do arraste: acontece só agora, ao soltar o token.
        writeToken(t.id, { x: nx, y: ny });
      } else {
        renderTokens();
      }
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

    if (M.template && M.template.pointerId === e.pointerId) {
      M.template.pointerId = null;
      return;
    }

    if (M.fogPaint && M.fogPaint.pointerId === e.pointerId) {
      const fp = M.fogPaint;
      M.fogPaint = null;
      if (fp.changed) {
        // ÚNICA escrita da pincelada de névoa (ao soltar).
        writeMap({ fogHidden: [...fp.set] });
      } else {
        renderFog();
      }
    }
  }

  function onPointerCancel(e) {
    M.pointers.delete(e.pointerId);
    if (M.drag && M.drag.pointerId === e.pointerId) cancelDrag();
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
  radiusInput.addEventListener("input", renderOverlay);

  $("mapZoomInBtn").addEventListener("click", () => zoomCenter(1.2));
  $("mapZoomOutBtn").addEventListener("click", () => zoomCenter(1 / 1.2));
  $("mapZoomResetBtn").addEventListener("click", fitToViewport);
  $("mapBackMenuBtn").addEventListener("click", () => G.showView("menu"));
  openGmBtn.addEventListener("click", () => G.showView("gm"));
  openSheetBtn.addEventListener("click", () => {
    const id = myCharId();
    if (id) G.openCharacterSheet(id);
  });

  document.addEventListener("keydown", (e) => {
    if (!isMapVisible() || e.key !== "Escape") return;
    M.ruler = null;
    M.template = null;
    if (M.selectedId) {
      M.selectedId = null;
      renderSide();
    }
    renderAll();
  });

  /* ------------------------------------------------------------------------
     15. CRIAÇÃO DE TOKENS (HERÓIS E NPCs)
     ------------------------------------------------------------------------ */
  function isAreaFree(x, y, size, ignoreId) {
    if (x < 0 || y < 0 || x + size > M.map.cols || y + size > M.map.rows) return false;
    return !Object.values(M.tokens).some((t) => {
      if (t.id === ignoreId) return false;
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
        imageUrl: "",
        initId: `init_${charId}`
      });
      created += 1;
    });
    G.showToast(created ? `${created} herói(s) posicionado(s) no mapa.` : "Os heróis já estão no mapa.");
  }

  function nextTokenNumber(refId, baseName) {
    let maxN = 0;
    Object.values(M.tokens).forEach((t) => {
      if (t.refId !== refId && normalizeName(t.label.replace(/#\d+\s*$/, "")) !== normalizeName(baseName)) return;
      const n = parseInt(tokenNumberSuffix(t.label), 10);
      if (n > maxN) maxN = n;
      else if (!n) maxN = Math.max(maxN, 1);
    });
    return maxN + 1;
  }

  // Usado pelo Bestiário: cria uma instância única do NPC no grid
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
    return { id, label, initId: `init_${id}`, hpMax };
  }

  /* ------------------------------------------------------------------------
     16. DANO / CURA EM TOKENS
     ------------------------------------------------------------------------ */
  function applyVitalDelta(tokenId, type, delta, source = "Mesa Tática") {
    const t = M.tokens[tokenId];
    if (!t || !delta) return;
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
      return;
    }

    const key = isHealth ? "hp" : "focus";
    const maxKey = isHealth ? "hpMax" : "focusMax";
    const old = t[key];
    const nextVal = Math.max(-t[maxKey], Math.min(t[maxKey], t[key] + delta));
    if (old === nextVal) return;
    const after = { ...t, [key]: nextVal };
    const conds = computeConditions(getTokenVitals(after));
    writeToken(tokenId, { [key]: nextVal, conditions: conds });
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
    renderTokens();
    renderSide();
  }

  function renderSideIfIdle() {
    const ae = document.activeElement;
    const typing = ae && sidePanel.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName);
    if (!typing) renderSide();
  }

  function refreshSideLive() {
    // Atualiza apenas números/barras marcados com data-live, sem destruir formulários
    const t = M.selectedId ? M.tokens[M.selectedId] : null;
    if (!t) return;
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
      if (isGM()) renderGmTokenPanel(t);
      else renderPlayerTokenPanel(t);
    } else {
      renderOverviewPanel();
    }
    refreshSideLive();
  }

  function tokenListHtml() {
    const list = Object.values(M.tokens)
      .filter(isTokenVisible)
      .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === "player" ? -1 : 1));
    if (!list.length) {
      return `<div class="map-muted">Nenhum token no mapa ainda.</div>`;
    }
    return list
      .map((t) => {
        const v = getTokenVitals(t);
        const showNum = isGM() || (t.kind === "player" && t.refId === myCharId());
        return `
          <button type="button" class="map-token-row${t.hiddenFromPlayers ? " is-hidden" : ""}" data-pick-token="${esc(t.id)}">
            <span class="map-token-row-dot kind-${t.kind}"></span>
            <span class="map-token-row-name">${esc(t.label)}</span>
            <span class="map-token-row-hp">${showNum ? `${v.hp}/${v.hpMax}` : esc(publicHealthLabel(v))}${t.hiddenFromPlayers ? " • oculto" : ""}</span>
          </button>`;
      })
      .join("");
  }

  function bindTokenList() {
    sidePanel.querySelectorAll("[data-pick-token]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = M.tokens[btn.dataset.pickToken];
        if (!t) return;
        selectToken(t.id);
        centerOnToken(t);
      });
    });
  }

  function renderOverviewPanel() {
    const gm = isGM();
    const tools = `
      <div class="map-side-section">
        <div class="gm-section-label">Ferramentas</div>
        <ul class="map-help-list">
          <li><strong>Mover:</strong> arraste ${gm ? "qualquer token" : "o seu token"}; arraste o fundo (ou botão do meio) para navegar.</li>
          <li><strong>Régua:</strong> distância em espaços (maior entre |dx| e |dy|).</li>
          <li><strong>Explosão / Cone:</strong> moldes temporários com contagem de alvos.</li>
          <li><strong>Ping:</strong> sinal pulsante visto por toda a mesa.</li>
          ${gm ? "<li><strong>Névoa:</strong> pincel para ocultar/revelar células.</li>" : ""}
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
                ? `<button type="button" class="small-btn" data-pick-token="${esc(myTok.id)}">Selecionar ${esc(myTok.label)}</button>`
                : `<div class="map-muted">O Mestre ainda não posicionou seu herói no mapa.</div>`
            }
          </div>
          <div class="map-side-section">
            <div class="gm-section-label">Tokens Visíveis</div>
            <div class="map-token-list">${tokenListHtml()}</div>
          </div>
          ${tools}
        </div>`;
      bindTokenList();
      return;
    }

    const presetMatch = AVAILABLE_MAPS.find((m) => m.id === M.map.mapId);
    const options = AVAILABLE_MAPS.map(
      (m) => `<option value="${esc(m.id)}"${presetMatch && presetMatch.id === m.id ? " selected" : ""}>${esc(m.name)}</option>`
    ).join("");

    sidePanel.innerHTML = `
      <div class="map-side-head"><h2>CONTROLE DO MAPA</h2></div>
      <div class="map-side-body">
        <div class="map-side-section">
          <div class="gm-section-label">Tokens</div>
          <div class="map-btn-grid">
            <button type="button" class="small-btn accent" id="mapPlaceHeroesBtn">✦ Posicionar Heróis (Loki, Ciclope, Wanda)</button>
            <button type="button" class="small-btn" id="mapOpenBestiaryBtn">Abrir Bestiário</button>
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
            <label class="map-field span-2">Imagem (./mapas/…)
              <input type="text" id="mapImageInput" class="init-input" maxlength="240" placeholder="./mapas/minha-arena.jpg (vazio = procedural)" value="${esc(M.map.imageUrl)}" />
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
          <button type="button" class="small-btn accent" id="mapApplyBtn">Aplicar Mapa</button>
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
        ${tools}
      </div>`;

    bindTokenList();

    const preset = $("mapPresetSelect");
    preset.addEventListener("change", () => {
      const m = AVAILABLE_MAPS.find((x) => x.id === preset.value);
      if (!m) return;
      $("mapNameInput").value = m.name;
      $("mapImageInput").value = m.imageUrl;
      $("mapColsInput").value = m.cols;
      $("mapRowsInput").value = m.rows;
    });

    $("mapApplyBtn").addEventListener("click", () => {
      const imageUrl = sanitizeAssetPath($("mapImageInput").value);
      const cols = clampInt($("mapColsInput").value, 5, 60, 20);
      const rows = clampInt($("mapRowsInput").value, 5, 60, 14);
      const fogHidden = M.map.fogHidden.filter((k) => {
        const [x, y] = k.split(",").map(Number);
        return x < cols && y < rows;
      });
      if (imageUrl) delete M.imageStatus[imageUrl]; // permite testar de novo após adicionar o arquivo
      M.fitted = false;
      writeMap({
        mapId: preset.value,
        name: ($("mapNameInput").value || "").trim() || "Mapa sem nome",
        imageUrl,
        cols,
        rows,
        scaleNote: ($("mapScaleInput").value || "").trim(),
        fogHidden
      });
      // Reposiciona tokens que ficaram fora do novo grid
      Object.values(M.tokens).forEach((t) => {
        if (t.x + t.size > cols || t.y + t.size > rows) {
          writeToken(t.id, { x: Math.max(0, Math.min(t.x, cols - t.size)), y: Math.max(0, Math.min(t.y, rows - t.size)) });
        }
      });
      fitToViewport();
      G.logSessionEvent("system", `Mestre trocou o mapa para "${M.map.name}" (${cols} × ${rows})`, "Mesa Tática", "Mestre");
      G.showToast("Mapa atualizado para toda a mesa.");
      renderSide();
    });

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
    $("mapFogRevealAllBtn").addEventListener("click", () => writeMap({ fogHidden: [] }));
    $("mapFogCoverAllBtn").addEventListener("click", () => {
      const all = [];
      for (let x = 0; x < M.map.cols; x++) for (let y = 0; y < M.map.rows; y++) all.push(cellKey(x, y));
      writeMap({ fogEnabled: true, fogHidden: all });
      renderSide();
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
          ${
            isMine
              ? vitalsBlockHtml()
              : `<div class="gm-stat-row"><span>ESTADO</span><strong data-live="public-health">—</strong></div>`
          }
          <div class="gm-cond-badges" data-live="conds"></div>
        </div>
        ${
          isMine
            ? `<div class="map-side-section"><button type="button" class="small-btn accent" id="mapOpenMySheetBtn">Abrir Minha Ficha</button>
               <div class="map-muted">Arraste seu token para movê-lo. A posição é salva ao soltar.</div></div>`
            : ""
        }
      </div>`;
    $("mapSideBackBtn").addEventListener("click", () => {
      M.selectedId = null;
      renderTokens();
      renderSide();
    });
    const sheetBtn = $("mapOpenMySheetBtn");
    if (sheetBtn) sheetBtn.addEventListener("click", () => G.openCharacterSheet(t.refId));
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
            <label class="map-field span-2">Imagem do token (./tokens/…)
              <input type="text" id="mapTkImg" class="init-input" maxlength="240" placeholder="${isHero ? "vazio = retrato da ficha" : "./tokens/capanga.png"}" value="${esc(t.imageUrl)}" />
            </label>
          </div>
          <button type="button" class="small-btn accent" id="mapTkSaveBtn">Salvar Alterações</button>
        </div>

        <div class="map-side-section">
          <div class="gm-section-label">Tamanho & Visibilidade</div>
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
          <div class="map-btn-grid">
            ${tpl ? `<button type="button" class="small-btn accent" id="mapTkAttackBtn">🎲 Rolar Ataque d616</button>` : ""}
            ${isHero ? `<button type="button" class="small-btn" id="mapTkSheetBtn">Abrir Ficha</button>` : ""}
            <button type="button" class="small-btn" id="mapTkCenterBtn">Centralizar</button>
            <button type="button" class="small-btn danger" id="mapTkRemoveBtn">Remover do Mapa</button>
          </div>
        </div>
      </div>`;

    $("mapSideBackBtn").addEventListener("click", () => {
      M.selectedId = null;
      renderTokens();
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

      if (isHero) {
        const c = G.charStates[t.refId];
        const def = G.CHARACTERS[t.refId];
        const changed = c.saude !== hp || c.saudeMax !== hpMax || c.focus !== focus || c.focusMax !== focusMax;
        c.saudeMax = hpMax;
        c.focusMax = focusMax;
        c.saude = hp;
        c.focus = focus;
        if (changed) {
          G.logSessionEvent(
            "vital",
            `Mestre ajustou ${def.fullName}: Saúde ${hp}/${hpMax} • Focus ${focus}/${focusMax}`,
            "Ajuste pela Mesa Tática",
            "Mestre"
          );
          G.syncCharUI(t.refId, true);
        }
        if (imageUrl !== t.imageUrl) writeToken(t.id, { imageUrl });
        else renderAll();
      } else {
        const label = ($("mapTkLabel").value || "").trim() || t.label;
        const patch = {
          label,
          hp,
          hpMax,
          focus,
          focusMax,
          drHealth: Math.max(0, parseInt($("mapTkDrH").value, 10) || 0),
          drFocus: Math.max(0, parseInt($("mapTkDrF").value, 10) || 0),
          imageUrl
        };
        patch.conditions = computeConditions({ hp, hpMax, focus, focusMax });
        writeToken(t.id, patch);
        if (label !== t.label) renameInitiative(t.initId, label);
      }
      G.showToast("Token atualizado.");
      renderSide();
    });

    sidePanel.querySelectorAll("[data-tk-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const size = Number(btn.dataset.tkSize);
        if (size === t.size) return;
        const x = Math.max(0, Math.min(t.x, M.map.cols - size));
        const y = Math.max(0, Math.min(t.y, M.map.rows - size));
        writeToken(t.id, { size, x, y });
        renderSide();
      });
    });

    $("mapTkHideBtn").addEventListener("click", () => {
      const hidden = !t.hiddenFromPlayers;
      writeToken(t.id, { hiddenFromPlayers: hidden });
      G.showToast(hidden ? `${t.label} agora está oculto dos jogadores.` : `${t.label} foi revelado aos jogadores.`);
      renderSide();
    });

    const atkBtn = $("mapTkAttackBtn");
    if (atkBtn && tpl) atkBtn.addEventListener("click", () => B.openAttackModal(tpl, t.id));
    const sheetBtn = $("mapTkSheetBtn");
    if (sheetBtn) sheetBtn.addEventListener("click", () => G.openCharacterSheet(t.refId));
    $("mapTkCenterBtn").addEventListener("click", () => centerOnToken(t));
    $("mapTkRemoveBtn").addEventListener("click", () => {
      if (!window.confirm(`Remover "${t.label}" do mapa?`)) return;
      if (t.kind === "npc" && t.initId) removeInitiative(t.initId);
      deleteToken(t.id);
      G.showToast(`${t.label} removido do mapa.`);
    });
  }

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
      .filter((t) => t.id !== excludeId)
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
     19. EVENTOS DO NÚCLEO
     ------------------------------------------------------------------------ */
  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:char-sync", () => {
    renderTokens();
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
      M.pan = null;
      M.pinch = null;
      M.fogPaint = null;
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
     20. API PÚBLICA (usada pelo Bestiário)
     ------------------------------------------------------------------------ */
  window.GrimorioMap = {
    AVAILABLE_MAPS,
    createNpcToken,
    applyVitalDelta,
    getTargetOptions,
    getToken: (id) => (M.tokens[id] ? { ...M.tokens[id] } : null),
    placeHeroes,
    getWriteStats: () => ({ ...M.stats })
  };

  rebuildFogSet();
  setTool("move");
  renderAll();
  renderSide();
  if (cloudOn()) attachListeners();
})();
