/* ==========================================================================
   GUERRAS SECRETAS — NÚCLEO, SINCRONIZAÇÃO FIREBASE, PERMISSÕES & MODAIS
   ========================================================================== */
(function () {
  "use strict";

  const D = window.DoomData;
  if (!D) return;

  const esc = D.escapeHtml;
  const LOCAL_CACHE_KEY = "doom_grimoire_cache_v2";
  const SESSION_KEY = "doom_grimoire_session_v2";

  /* ------------------------------------------------------------------------
     1. ESTADO GLOBAL
     ------------------------------------------------------------------------ */
  const state = {
    sessionUser: null, // objeto de USERS
    selectedLoginUserId: "salty",
    activeView: "login", // "login" | "heroes" | "compendium" | "mural" | "master"
    activeHeroId: "ciclope",
    activeSheetTab: "powers",
    tarotMode: false,

    heroes: {},
    permissions: {
      allowAll: false,
      byHero: { ciclope: false, wanda: false, mercurio: false, gambit: false, loki: false },
      updatedAt: 0
    },

    muralBoards: {},
    muralItems: {},
    activeBoardId: "geral",
    muralViewMode: "gallery", // "gallery" | "canvas"
    spotlight: null,
    lastSpotlightAt: 0,

    feedLogs: [],
    onlineUsers: [],
    compendiumLoaded: false
  };

  // Inicializa os 5 heróis padrão em memória
  D.HERO_IDS.forEach((hid) => {
    state.heroes[hid] = JSON.parse(JSON.stringify(D.DEFAULT_HEROES[hid]));
  });

  // Carrega cache local imediatamente (útil se estiver offline ou antes do snapshot)
  function loadLocalCache() {
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.heroes && typeof parsed.heroes === "object") {
        D.HERO_IDS.forEach((hid) => {
          if (parsed.heroes[hid]) {
            state.heroes[hid] = mergeHeroRecord(D.DEFAULT_HEROES[hid], parsed.heroes[hid]);
          }
        });
      }
      if (parsed.permissions && typeof parsed.permissions === "object") {
        state.permissions = {
          allowAll: Boolean(parsed.permissions.allowAll),
          byHero: { ...state.permissions.byHero, ...(parsed.permissions.byHero || {}) },
          updatedAt: parsed.permissions.updatedAt || 0
        };
      }
      if (parsed.muralBoards && typeof parsed.muralBoards === "object") {
        state.muralBoards = parsed.muralBoards;
      }
      if (parsed.muralItems && typeof parsed.muralItems === "object") {
        state.muralItems = parsed.muralItems;
      }
    } catch (e) {}
  }

  function saveLocalCache() {
    try {
      localStorage.setItem(
        LOCAL_CACHE_KEY,
        JSON.stringify({
          heroes: state.heroes,
          permissions: state.permissions,
          muralBoards: state.muralBoards,
          muralItems: state.muralItems
        })
      );
    } catch (e) {}
  }

  function mergeHeroRecord(base, remote) {
    if (!remote || typeof remote !== "object") return JSON.parse(JSON.stringify(base));
    const h = JSON.parse(JSON.stringify(base));
    const strFields = ["firstName", "realName", "origin", "occupation", "quote", "concentrationPower", "notes"];
    strFields.forEach((k) => {
      if (typeof remote[k] === "string" && (k === "notes" || k === "quote" || remote[k].trim())) {
        h[k] = remote[k];
      }
    });
    if (typeof remote.portraitUrl === "string" && D.sanitizeUrl(remote.portraitUrl)) {
      h.portraitUrl = D.sanitizeUrl(remote.portraitUrl);
    }
    if (typeof remote.rank === "number") h.rank = Math.max(1, Math.min(6, Math.round(remote.rank)));
    if (typeof remote.saudeMax === "number") h.saudeMax = Math.max(10, Math.round(remote.saudeMax));
    if (typeof remote.focusMax === "number") h.focusMax = Math.max(10, Math.round(remote.focusMax));
    if (typeof remote.saude === "number") h.saude = Math.max(-h.saudeMax, Math.round(remote.saude));
    if (typeof remote.focus === "number") h.focus = Math.max(-h.focusMax, Math.round(remote.focus));
    if (typeof remote.karma === "number") h.karma = Math.max(0, Math.round(remote.karma));
    if (typeof remote.concentrating === "boolean") h.concentrating = remote.concentrating;

    if (remote.attributes && typeof remote.attributes === "object") {
      D.ATTR_META.forEach((a) => {
        if (remote.attributes[a.id] != null) {
          h.attributes[a.id] = Math.max(-3, Math.min(9, Math.round(Number(remote.attributes[a.id]) || 0)));
        }
      });
    }

    ["powerIds", "traitIds", "tagIds", "itemIds"].forEach((k) => {
      if (Array.isArray(remote[k])) h[k] = remote[k].filter((x) => typeof x === "string");
    });
    ["customPowers", "customTraits", "customTags", "customItems"].forEach((k) => {
      if (Array.isArray(remote[k])) h[k] = remote[k];
    });
    return h;
  }

  /* ------------------------------------------------------------------------
     2. PERMISSÕES (CRUCIAL: MESTRE SEMPRE PODE; PLAYERS SÓ COM PERMISSÃO DE LUPI)
     ------------------------------------------------------------------------ */
  function isGM() {
    return Boolean(state.sessionUser && state.sessionUser.role === "gm");
  }

  function myHeroId() {
    return state.sessionUser && state.sessionUser.heroId ? state.sessionUser.heroId : null;
  }

  function canEditHero(heroId) {
    if (!state.sessionUser || !heroId) return false;
    if (isGM()) return true;
    if (myHeroId() !== heroId) return false;
    return Boolean(state.permissions.allowAll || (state.permissions.byHero && state.permissions.byHero[heroId]));
  }

  /* ------------------------------------------------------------------------
     3. CONEXÃO FIREBASE FIRESTORE (SPARK GRATUITO — MESMO PROJETO)
     ------------------------------------------------------------------------ */
  const cloud = {
    ready: false,
    db: null,
    fs: null,
    user: null,
    presenceId: null,
    heartbeatTimer: null
  };

  function getDocRef(...segs) {
    return cloud.fs.doc(cloud.db, "mesas", D.MESA_ID, ...segs);
  }

  function getColRef(...segs) {
    return cloud.fs.collection(cloud.db, "mesas", D.MESA_ID, ...segs);
  }

  function setConnUI(online, msg = "") {
    const d1 = document.getElementById("loginConnDot");
    const d2 = document.getElementById("topbarConnDot");
    const t1 = document.getElementById("loginConnText");
    if (d1) d1.classList.toggle("local", !online);
    if (d2) d2.classList.toggle("local", !online);
    if (t1) t1.textContent = msg || (online ? "Online · Tempo Real" : "Modo Local (Offline)");
  }

  function emit(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(`doom:${name}`, { detail }));
  }

  async function initFirebase() {
    if (window.location.protocol === "file:") {
      setConnUI(false, "Offline (abra via GitHub Pages ou .bat local)");
      return;
    }
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js")
      ]);
      const app = appMod.initializeApp(D.FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      const cred = await authMod.signInAnonymously(auth);

      cloud.db = db;
      cloud.fs = fsMod;
      cloud.user = cred.user;
      cloud.presenceId = `${cred.user.uid}_${Math.random().toString(36).slice(2, 6)}`;
      cloud.ready = true;
      setConnUI(true, "Online · Tempo Real");

      attachCloudListeners();
      pushPresence();
      if (cloud.heartbeatTimer) clearInterval(cloud.heartbeatTimer);
      cloud.heartbeatTimer = setInterval(pushPresence, 28000);
      window.addEventListener("pagehide", removePresenceBestEffort);
      emit("cloud-ready");
    } catch (err) {
      console.warn("Firebase offline fallback:", err);
      setConnUI(false, "Modo Local (Offline)");
    }
  }

  function attachCloudListeners() {
    if (!cloud.ready) return;
    const fs = cloud.fs;

    // 1. As 5 fichas em tempo real (apenas IDs do compêndio + atributos + identidade)
    D.HERO_IDS.forEach((hid) => {
      fs.onSnapshot(
        getDocRef("characters", hid),
        (snap) => {
          if (!snap.exists()) return;
          state.heroes[hid] = mergeHeroRecord(D.DEFAULT_HEROES[hid], snap.data());
          saveLocalCache();
          emit("heroes-updated", { heroId: hid });
        },
        (e) => console.warn(`Listener ${hid}:`, e)
      );
    });

    // 2. Permissões de edição (Lupi -> todos os jogadores instantaneamente)
    fs.onSnapshot(
      getDocRef("meta", "sheet_permissions"),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        state.permissions = {
          allowAll: Boolean(d.allowAll),
          byHero: {
            ciclope: false,
            wanda: false,
            mercurio: false,
            gambit: false,
            loki: false,
            ...(d.byHero || {})
          },
          updatedAt: d.updatedAt || 0
        };
        saveLocalCache();
        emit("permissions-updated");
      },
      (e) => console.warn("Listener permissions:", e)
    );

    // 3. Quadros & Itens do Mural (reaproveita coleções leves)
    fs.onSnapshot(
      getColRef("boards"),
      (snap) => {
        const map = {};
        snap.forEach((docSnap) => {
          map[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        state.muralBoards = map;
        saveLocalCache();
        emit("mural-updated");
      },
      (e) => console.warn("Listener boards:", e)
    );

    fs.onSnapshot(
      getColRef("board_items"),
      (snap) => {
        const map = {};
        snap.forEach((docSnap) => {
          map[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        state.muralItems = map;
        saveLocalCache();
        emit("mural-updated");
      },
      (e) => console.warn("Listener board_items:", e)
    );

    // 4. Exposição / Spotlight em Tela Cheia do Mestre
    let firstSpot = true;
    fs.onSnapshot(
      getDocRef("board_state", "main"),
      (snap) => {
        if (!snap.exists()) { firstSpot = false; return; }
        const d = snap.data();
        state.spotlight = d.spotlightItemId
          ? {
              itemId: d.spotlightItemId,
              by: d.spotlightBy || "Lupi",
              at: d.spotlightAt || 0
            }
          : null;
        if (firstSpot && state.spotlight) {
          state.lastSpotlightAt = state.spotlight.at;
        } else if (!firstSpot) {
          if (state.spotlight && state.spotlight.at > state.lastSpotlightAt) {
            state.lastSpotlightAt = state.spotlight.at;
            if (state.sessionUser && Date.now() - state.spotlight.at < 25000) {
              const it = state.muralItems[state.spotlight.itemId];
              if (it) openSpotlight(it, true);
            }
          } else if (!state.spotlight) {
            closeSpotlight();
          }
        }
        firstSpot = false;
        emit("mural-updated");
      },
      (e) => console.warn("Listener spotlight:", e)
    );

    // 5. Feed de rolagens e alterações
    fs.onSnapshot(
      getColRef("session_logs"),
      (snap) => {
        const arr = [];
        snap.forEach((docSnap) => arr.push({ id: docSnap.id, ...docSnap.data() }));
        arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        state.feedLogs = arr.slice(0, 45);
        emit("feed-updated");
      },
      (e) => console.warn("Listener logs:", e)
    );

    // 6. Presença online
    fs.onSnapshot(
      getColRef("online_users"),
      (snap) => {
        const now = Date.now();
        const list = [];
        snap.forEach((docSnap) => {
          const data = { presenceId: docSnap.id, ...docSnap.data() };
          if (now - (data.lastSeen || 0) <= 95000) list.push(data);
        });
        state.onlineUsers = list;
        emit("presence-updated");
      },
      (e) => console.warn("Listener presence:", e)
    );
  }

  /* ------------------------------------------------------------------------
     4. ESCRITAS NO FIRESTORE (SPARK ULTRA-ECONOMIA)
     ------------------------------------------------------------------------ */
  async function saveHero(heroId) {
    const h = state.heroes[heroId];
    if (!h) return;
    saveLocalCache();
    emit("heroes-updated", { heroId });
    if (!cloud.ready) return;
    try {
      await cloud.fs.setDoc(
        getDocRef("characters", heroId),
        {
          firstName: h.firstName,
          realName: h.realName,
          origin: h.origin,
          occupation: h.occupation,
          quote: h.quote || "",
          portraitUrl: D.sanitizeUrl(h.portraitUrl) || D.DEFAULT_HEROES[heroId].portraitUrl,
          rank: h.rank,
          saude: h.saude,
          saudeMax: h.saudeMax,
          focus: h.focus,
          focusMax: h.focusMax,
          karma: h.karma,
          concentrating: Boolean(h.concentrating),
          concentrationPower: h.concentrationPower || "",
          attributes: h.attributes,
          powerIds: Array.isArray(h.powerIds) ? h.powerIds : [],
          traitIds: Array.isArray(h.traitIds) ? h.traitIds : [],
          tagIds: Array.isArray(h.tagIds) ? h.tagIds : [],
          itemIds: Array.isArray(h.itemIds) ? h.itemIds : [],
          customPowers: Array.isArray(h.customPowers) ? h.customPowers : [],
          customTraits: Array.isArray(h.customTraits) ? h.customTraits : [],
          customTags: Array.isArray(h.customTags) ? h.customTags : [],
          customItems: Array.isArray(h.customItems) ? h.customItems : [],
          notes: h.notes || "",
          updatedBy: state.sessionUser ? state.sessionUser.username : "local",
          updatedAt: Date.now()
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Erro ao salvar ficha:", err);
      showToast("Erro ao sincronizar ficha na nuvem.");
    }
  }

  async function savePermissions() {
    if (!isGM()) return;
    state.permissions.updatedAt = Date.now();
    saveLocalCache();
    emit("permissions-updated");
    if (!cloud.ready) return;
    try {
      await cloud.fs.setDoc(getDocRef("meta", "sheet_permissions"), state.permissions, { merge: true });
    } catch (err) {
      console.error("Erro ao salvar permissões:", err);
    }
  }

  async function logEvent(type, summary, details = "") {
    const actor = state.sessionUser ? `${state.sessionUser.username} (${state.sessionUser.subtitle})` : "Mesa";
    const entry = {
      id: `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      type,
      actor,
      summary,
      details,
      createdAt: Date.now()
    };
    state.feedLogs = [entry, ...state.feedLogs].slice(0, 45);
    emit("feed-updated");
    if (!cloud.ready) return;
    try {
      await cloud.fs.setDoc(getDocRef("session_logs", entry.id), entry);
    } catch (e) {}
  }

  async function pushPresence() {
    if (!cloud.ready || !cloud.presenceId || !state.sessionUser) return;
    const viewLabels = { heroes: "Fichas", compendium: "Compêndio", mural: "Mural", master: "Sala do Mestre" };
    try {
      await cloud.fs.setDoc(
        getDocRef("online_users", cloud.presenceId),
        {
          displayName: state.sessionUser.username,
          role: state.sessionUser.role,
          roleLabel: state.sessionUser.subtitle,
          location: viewLabels[state.activeView] || "Arquivo",
          lastSeen: Date.now()
        },
        { merge: true }
      );
    } catch (e) {}
  }

  function removePresenceBestEffort() {
    if (!cloud.ready || !cloud.presenceId) return;
    try { cloud.fs.deleteDoc(getDocRef("online_users", cloud.presenceId)); } catch (e) {}
  }

  /* ------------------------------------------------------------------------
     5. NAVEGAÇÃO, LOGIN & SESSÃO
     ------------------------------------------------------------------------ */
  function showView(viewName) {
    if (!state.sessionUser && viewName !== "login") viewName = "login";
    if (viewName === "master" && !isGM()) viewName = "heroes";
    state.activeView = viewName;

    const loggedIn = Boolean(state.sessionUser) && viewName !== "login";
    document.getElementById("viewLogin").classList.toggle("view-hidden", viewName !== "login");
    document.getElementById("appHeader").classList.toggle("view-hidden", !loggedIn);
    document.getElementById("appMain").classList.toggle("view-hidden", !loggedIn);
    document.getElementById("mobileNav").classList.toggle("view-hidden", !loggedIn);

    ["heroes", "compendium", "mural", "master"].forEach((v) => {
      const el = document.getElementById("view" + v.charAt(0).toUpperCase() + v.slice(1));
      if (el) el.classList.toggle("view-hidden", viewName !== v);
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nav === viewName);
    });

    if (loggedIn) {
      const gm = isGM();
      document.getElementById("navMasterBtn").classList.toggle("view-hidden", !gm);
      document.getElementById("mobMasterBtn").classList.toggle("view-hidden", !gm);
      document.getElementById("topbarUserText").textContent = `${state.sessionUser.username} · ${state.sessionUser.subtitle}`;
      pushPresence();
    }

    emit("view-changed", { view: viewName });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderLoginUserGrid() {
    const grid = document.getElementById("loginUserGrid");
    if (!grid) return;
    grid.innerHTML = D.USERS.map((u) => {
      const sel = state.selectedLoginUserId === u.id;
      return `
        <button type="button" class="user-crest-btn${sel ? " selected" : ""}${u.role === "gm" ? " is-gm" : ""}" data-login-uid="${esc(u.id)}" role="radio" aria-checked="${sel}">
          <span class="user-crest-avatar"><img src="${esc(u.avatar)}" alt="${esc(u.username)}" /></span>
          <span class="user-crest-info">
            <span class="user-crest-name">${esc(u.username)}</span>
            <span class="user-crest-role">${esc(u.subtitle)}</span>
          </span>
        </button>`;
    }).join("");

    const activeU = D.USERS.find((u) => u.id === state.selectedLoginUserId) || D.USERS[0];
    const lbl = document.getElementById("loginPassLabel");
    if (lbl && activeU) lbl.textContent = `SENHA DE ${activeU.username.toUpperCase()} (${activeU.subtitle.toUpperCase()})`;

    grid.querySelectorAll("[data-login-uid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedLoginUserId = btn.dataset.loginUid;
        document.getElementById("loginError").textContent = "";
        renderLoginUserGrid();
        document.getElementById("loginPassInput").focus();
      });
    });
  }

  function startSessionForUser(user) {
    state.sessionUser = user;
    state.activeHeroId = user.heroId || "ciclope";
    state.tarotMode = user.role !== "gm";
    try { sessionStorage.setItem(SESSION_KEY, user.id); } catch (e) {}
    showView("heroes");
    showToast(`Bem-vindo(a), ${user.username}!`);
    D.preloadCoreCompendium().then(() => {
      state.compendiumLoaded = true;
      emit("compendium-ready");
    });
  }

  function logout() {
    removePresenceBestEffort();
    state.sessionUser = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    const inp = document.getElementById("loginPassInput");
    if (inp) inp.value = "";
    document.getElementById("loginError").textContent = "";
    showView("login");
    showToast("Sessão encerrada.");
  }

  /* ------------------------------------------------------------------------
     6. TOAST, MODAL UNIVERSAL & LIGHTBOX DE EXPOSIÇÃO
     ------------------------------------------------------------------------ */
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toastBox");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("view-hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("view-hidden"), 3400);
  }

  function openModal({ eyebrow = "ARQUIVO", title = "", bodyEl = null, bodyHtml = "", actions = [] }) {
    const bd = document.getElementById("modalBackdrop");
    const ey = document.getElementById("modalEyebrow");
    const ti = document.getElementById("modalTitle");
    const bo = document.getElementById("modalBody");
    const fo = document.getElementById("modalFoot");

    ey.textContent = eyebrow;
    ti.textContent = title;
    bo.innerHTML = "";
    if (bodyEl) bo.appendChild(bodyEl);
    else if (bodyHtml) bo.innerHTML = bodyHtml;

    fo.innerHTML = "";
    if (!actions.length) {
      fo.classList.add("view-hidden");
    } else {
      fo.classList.remove("view-hidden");
      actions.forEach((act) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = act.secondary ? "btn-outline-emerald" : "btn-solid-emerald";
        b.textContent = act.label;
        b.addEventListener("click", act.onClick);
        fo.appendChild(b);
      });
    }
    bd.classList.remove("view-hidden");
  }

  function closeModal() {
    document.getElementById("modalBackdrop").classList.add("view-hidden");
  }

  function openSpotlight(item, isLiveBroadcast = false) {
    if (!item) return;
    const bd = document.getElementById("spotlightBackdrop");
    const badge = document.getElementById("spotlightBadge");
    const title = document.getElementById("spotlightTitle");
    const body = document.getElementById("spotlightBody");
    const endBtn = document.getElementById("spotlightEndAllBtn");

    badge.textContent = isLiveBroadcast ? "✦ NOVA REVELAÇÃO DO MESTRE" : "✦ EXPOSIÇÃO DO MURAL";
    title.textContent = item.title || "Registro do Arquivo";
    body.innerHTML = `
      ${item.imageUrl ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.title || "")}" />` : ""}
      ${item.text ? `<div class="spotlight-caption">${esc(item.text)}</div>` : ""}
    `;
    endBtn.classList.toggle("view-hidden", !(isGM() && state.spotlight));
    bd.classList.remove("view-hidden");
  }

  function closeSpotlight() {
    document.getElementById("spotlightBackdrop").classList.add("view-hidden");
  }

  /* ------------------------------------------------------------------------
     7. ROLADOR d616 / DADO MARVEL INTERATIVO (COM EDGE, TROUBLE & DANO)
     ------------------------------------------------------------------------ */
  function openDiceRollerModal({
    title = "Teste d616 (Dado Marvel)",
    actorName = "",
    bonus = 0,
    rank = 4,
    multBonus = 0,
    canDamage = false
  } = {}) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "12px";

    let edges = 0;
    let troubles = 0;

    wrap.innerHTML = `
      <div class="form-grid-3">
        <label class="field-lbl">Modificador
          <input type="number" id="drBonus" class="editorial-input" value="${Number(bonus) || 0}" min="-10" max="30" />
        </label>
        <label class="field-lbl">Edges (Vantagem)
          <input type="number" id="drEdges" class="editorial-input" value="0" min="0" max="3" />
        </label>
        <label class="field-lbl">Troubles (Desvantagem)
          <input type="number" id="drTroubles" class="editorial-input" value="0" min="0" max="3" />
        </label>
      </div>
      ${
        canDamage
          ? `<div class="form-grid-3">
               <label class="field-lbl">Rank Base
                 <input type="number" id="drRank" class="editorial-input" value="${rank}" min="1" max="6" />
               </label>
               <label class="field-lbl">Bônus Multiplicador
                 <input type="number" id="drMultB" class="editorial-input" value="${multBonus}" min="0" max="6" />
               </label>
               <label class="field-lbl">DR do Alvo
                 <input type="number" id="drTargetDR" class="editorial-input" value="0" min="0" max="10" />
               </label>
             </div>`
          : ""
      }
      <div class="dice-stage-row">
        <div class="die-cube" id="drD1">—</div>
        <div class="die-cube is-marvel" id="drDM" title="Dado Marvel (1 = 6 + Fantastic!)">M</div>
        <div class="die-cube" id="drD3">—</div>
      </div>
      <div class="roll-banner-result" id="drResultBox">
        <span style="color:var(--ink-muted); font-size:13px;">Clique em <strong>Rolar d616</strong> para lançar os dados.</span>
      </div>
    `;

    function doRoll() {
      const mod = parseInt(wrap.querySelector("#drBonus").value, 10) || 0;
      edges = parseInt(wrap.querySelector("#drEdges").value, 10) || 0;
      troubles = parseInt(wrap.querySelector("#drTroubles").value, 10) || 0;

      const d1El = wrap.querySelector("#drD1");
      const dMEl = wrap.querySelector("#drDM");
      const d3El = wrap.querySelector("#drD3");
      const resBox = wrap.querySelector("#drResultBox");

      let ticks = 0;
      const timer = setInterval(() => {
        ticks += 1;
        d1El.textContent = String(Math.floor(Math.random() * 6) + 1);
        const rm = Math.floor(Math.random() * 6) + 1;
        dMEl.textContent = rm === 1 ? "M" : String(rm);
        d3El.textContent = String(Math.floor(Math.random() * 6) + 1);

        if (ticks >= 7) {
          clearInterval(timer);
          const res = D.rollD616(mod, { edges, troubles });
          d1El.textContent = String(res.d1);
          dMEl.textContent = res.isFantastic ? "M" : String(res.marvel);
          d3El.textContent = String(res.d3);
          dMEl.classList.toggle("is-fantastic", res.isFantastic);

          let dmgLine = "";
          if (canDamage) {
            const rk = parseInt(wrap.querySelector("#drRank").value, 10) || rank;
            const mb = parseInt(wrap.querySelector("#drMultB").value, 10) || 0;
            const tdr = parseInt(wrap.querySelector("#drTargetDR").value, 10) || 0;
            const dmg = D.calculateDamage({ marvelDie: res.marvel, rank: rk, multBonus: mb, abilityScore: mod, targetDR: tdr });
            dmgLine = `<div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--line-subtle); color:var(--gold-pale); font-size:13px;">Dano d616: <strong>${dmg.total}</strong> · <span style="font-family:var(--font-mono); font-size:11.5px;">${esc(dmg.text)}</span></div>`;
          }

          const badge = res.isUltimate
            ? `<div class="tag-pill is-gold" style="margin-bottom:6px;">✦ ULTIMATE FANTASTIC! (6-M-6)</div>`
            : res.isFantastic
              ? `<div class="tag-pill" style="margin-bottom:6px;">★ FANTASTIC SUCCESS! (M = 6)</div>`
              : "";

          resBox.innerHTML = `
            ${badge}
            <div><strong>${res.total}</strong></div>
            <div style="font-family:var(--font-mono); font-size:12px; color:var(--ink-muted); margin-top:4px;">${esc(res.formula)}</div>
            ${dmgLine}
          `;

          logEvent(
            "roll",
            `${actorName || state.sessionUser.username} rolou ${title}: ${res.total}${res.isUltimate ? " ✦ ULTIMATE!" : res.isFantastic ? " ★ FANTASTIC!" : ""}`,
            res.formula
          );
        }
      }, 48);
    }

    openModal({
      eyebrow: `ROLAGEM MARVEL MULTIVERSE · ${(actorName || "MESA").toUpperCase()}`,
      title,
      bodyEl: wrap,
      actions: [
        { label: "✦ Rolar d616", onClick: doRoll },
        { label: "Fechar", secondary: true, onClick: closeModal }
      ]
    });

    if (actorName) doRoll();
  }

  /* ------------------------------------------------------------------------
     8. BINDINGS GLOBAIS & BOOTSTRAP
     ------------------------------------------------------------------------ */
  function bindShellEvents() {
    document.getElementById("loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const uid = state.selectedLoginUserId;
      const pw = document.getElementById("loginPassInput").value;
      if (!D.verifyUserPassword(uid, pw)) {
        document.getElementById("loginError").textContent = "Senha incorreta. Verifique sua chave pessoal.";
        return;
      }
      const user = D.USERS.find((u) => u.id === uid);
      if (user) startSessionForUser(user);
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => showView(btn.dataset.nav));
    });
    document.getElementById("brandHomeBtn").addEventListener("click", () => showView("heroes"));
    document.getElementById("logoutBtn").addEventListener("click", logout);
    document.getElementById("quickDiceBtn").addEventListener("click", () => {
      const h = state.heroes[state.activeHeroId];
      openDiceRollerModal({
        title: "Rolagem Rápida d616",
        actorName: isGM() ? "Lupi (Mestre)" : h ? h.firstName : state.sessionUser.username,
        bonus: 0,
        rank: h ? h.rank : 4,
        canDamage: true
      });
    });

    document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    document.getElementById("modalBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "modalBackdrop") closeModal();
    });
    document.getElementById("spotlightCloseBtn").addEventListener("click", closeSpotlight);
    document.getElementById("spotlightBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "spotlightBackdrop") closeSpotlight();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeSpotlight();
      }
    });
  }

  loadLocalCache();
  bindShellEvents();
  renderLoginUserGrid();

  // Restaura sessão ativa na mesma aba (recarregamento rápido sem perder tela)
  try {
    const savedUid = sessionStorage.getItem(SESSION_KEY);
    const found = savedUid && D.USERS.find((u) => u.id === savedUid);
    if (found) {
      startSessionForUser(found);
    } else {
      showView("login");
    }
  } catch (e) {
    showView("login");
  }

  initFirebase();

  window.DoomApp = {
    state,
    cloud,
    isGM,
    myHeroId,
    canEditHero,
    getDocRef,
    getColRef,
    saveHero,
    savePermissions,
    saveLocalCache,
    logEvent,
    showView,
    showToast,
    openModal,
    closeModal,
    openSpotlight,
    closeSpotlight,
    openDiceRollerModal,
    emit
  };
})();
