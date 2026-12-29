/* ==========================================================================
   DIRETOR VTT & EFEITOS HQ — ESTILO FOUNDRY VTT + ROLL20 (MARVEL d616)
   --------------------------------------------------------------------------
   Persistência ultra-leve em 1 ÚNICO documento Firestore:
     mesas/mesa-principal/meta/vtt_director
   Recursos integrados:
     1. Pedir Teste Interativo (Request Roll) com placar ao vivo
     2. Sussurro Secreto (Whisper) confidencial por jogador
     3. Puxar Todos os Jogadores (Pull to View / Cena)
     4. Pausa Tática do Narrador (bloqueia arraste dos players no Grid)
     5. Barra de Macros do Mestre (GM Hotbar retrátil) + Dano/Cura/Karma em Área
     6. Aplicar Dano com 1 Clique (já descontando DR do alvo)
     7. Onomatopeias HQ (FANTASTIC! / KRAKOOM! / K.O.!) + Números Flutuantes + Shake
     8. Banner Cinematográfico de Turno com retrato do herói
     9. Clima Animado no Grid (Chuva, Brasas, Cósmico, Incursão, Tempestade)
    10. VFX de Poderes no Grid (Feixe Óptico, Raio Místico, Pulso Escarlate, Onda, Portal)
    11. Balão de Fala estilo HQ sobre o Token
    12. Relógio de Tensão / Cronômetro Sincronizado (Countdown + Segmentos SVG)
    13. Abertura "Anteriormente em Guerras Secretas..." (Recap HQ)
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Diretor VTT: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const isGM = () => G.state.sessionRole === "gm";
  const myCharId = () => {
    const r = G.state.sessionRole || "";
    return r.startsWith("player_") ? r.slice(7) : null;
  };
  const cloudOn = () => G.isCloudReady();

  const LOCAL_KEY = "grimorio_vtt_director_v1";
  const DOCK_COLLAPSE_KEY = "grimorio_gm_dock_collapsed_v1";

  const ATTRS = [
    { id: "melee", label: "Corpo a Corpo" },
    { id: "agility", label: "Agilidade" },
    { id: "resilience", label: "Resiliência" },
    { id: "vigilance", label: "Vigilância" },
    { id: "ego", label: "Ego" },
    { id: "logic", label: "Lógica" }
  ];

  const WEATHER_PRESETS = [
    { id: "none", label: "Limpo", icon: "◌" },
    { id: "rain", label: "Chuva", icon: "🌧" },
    { id: "embers", label: "Brasas", icon: "🔥" },
    { id: "cosmic", label: "Cósmico", icon: "✦" },
    { id: "incursion", label: "Incursão", icon: "◉" },
    { id: "lightning", label: "Tempestade", icon: "⚡" }
  ];

  /* ------------------------------------------------------------------------
     1. ESTADO CENTRAL SINCRONIZADO (1 DOC: meta/vtt_director)
     ------------------------------------------------------------------------ */
  const V = {
    listenersAttached: false,
    dockCollapsed: localStorage.getItem(DOCK_COLLAPSE_KEY) === "1",
    lastPullAt: 0,
    lastWhisperId: "",
    lastRecapAt: 0,
    lastFxId: "",
    dismissedRollReqId: "",
    burstTimer: null,
    clockInterval: null,
    weatherRaf: null,
    weatherParticles: [],
    weatherFlash: 0,
    data: {
      paused: { active: false, reason: "Aguarde as instruções do Narrador", by: "", at: 0 },
      pull: null,
      rollRequest: null,
      whispers: [],
      clock: {
        active: false,
        mode: "timer", // "timer" | "segments"
        title: "Colapso da Incursão",
        durationSec: 120,
        endsAt: 0,
        pausedRemainingSec: null,
        segments: 6,
        filled: 0,
        at: 0
      },
      recap: null,
      weather: { type: "none", at: 0 },
      fxEvent: null
    }
  };

  async function persistDirector(patch = null) {
    if (patch && typeof patch === "object") {
      Object.assign(V.data, patch);
    }
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(V.data));
    } catch (e) {}
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("meta", "vtt_director"),
        {
          paused: V.data.paused,
          pull: V.data.pull || null,
          rollRequest: V.data.rollRequest || null,
          whispers: Array.isArray(V.data.whispers) ? V.data.whispers.slice(-12) : [],
          clock: V.data.clock,
          recap: V.data.recap || null,
          weather: V.data.weather,
          fxEvent: V.data.fxEvent || null,
          updatedAt: Date.now()
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Diretor VTT: erro ao salvar estado:", err);
    }
  }

  function applyRemoteDirector(raw, isLive = true) {
    if (!raw || typeof raw !== "object") return;
    const prevPaused = Boolean(V.data.paused && V.data.paused.active);

    if (raw.paused && typeof raw.paused === "object") {
      V.data.paused = { ...V.data.paused, ...raw.paused };
    }
    if ("pull" in raw) V.data.pull = raw.pull || null;
    if ("rollRequest" in raw) V.data.rollRequest = raw.rollRequest || null;
    if (Array.isArray(raw.whispers)) V.data.whispers = raw.whispers.slice(-12);
    if (raw.clock && typeof raw.clock === "object") {
      V.data.clock = { ...V.data.clock, ...raw.clock };
    }
    if ("recap" in raw) V.data.recap = raw.recap || null;
    if (raw.weather && typeof raw.weather === "object") {
      V.data.weather = { ...V.data.weather, ...raw.weather };
    }
    if ("fxEvent" in raw) V.data.fxEvent = raw.fxEvent || null;

    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(V.data));
    } catch (e) {}

    renderPauseRibbon();
    renderClockWidget();
    renderRollRequestPopup();
    renderGmDock();
    syncWeatherEngine();
    if (window.GrimorioMap && typeof window.GrimorioMap.refreshSide === "function") {
      window.GrimorioMap.refreshSide();
    }

    if (!isLive || !G.state.sessionRole) return;

    // Pausa alterada ao vivo
    const nowPaused = Boolean(V.data.paused && V.data.paused.active);
    if (nowPaused !== prevPaused && !isGM()) {
      sfx(nowPaused ? "click" : "confirm");
    }

    // Pull Players
    if (V.data.pull && V.data.pull.at && V.data.pull.at > V.lastPullAt) {
      const age = Date.now() - V.data.pull.at;
      V.lastPullAt = V.data.pull.at;
      if (age < 20000 && !isGM()) {
        const targetView = V.data.pull.view || "map";
        if (["menu", "sheet", "map", "board", "compendium", "campaign"].includes(targetView)) {
          G.showView(targetView);
          sfx("spotlight");
          G.showToast(`⚔ O Mestre puxou a mesa para: ${V.data.pull.label || targetView}`);
        }
      }
    }

    // Sussurro Secreto (Whisper)
    if (V.data.whispers.length) {
      const latest = V.data.whispers[V.data.whispers.length - 1];
      if (latest && latest.id && latest.id !== V.lastWhisperId) {
        const age = Date.now() - (latest.at || 0);
        V.lastWhisperId = latest.id;
        if (age < 30000 && !isGM() && latest.toRole === G.state.sessionRole) {
          showWhisperPopup(latest);
        }
      }
    }

    // Recap HQ
    if (V.data.recap && V.data.recap.at && V.data.recap.at > V.lastRecapAt) {
      const age = Date.now() - V.data.recap.at;
      V.lastRecapAt = V.data.recap.at;
      if (age < 30000) {
        showRecapOverlay(V.data.recap);
      }
    }

    // FX Event (VFX, Balão HQ, Onomatopeia, Número Flutuante)
    if (V.data.fxEvent && V.data.fxEvent.id && V.data.fxEvent.id !== V.lastFxId) {
      const age = Date.now() - (V.data.fxEvent.at || 0);
      V.lastFxId = V.data.fxEvent.id;
      if (age < 12000) {
        playFxEvent(V.data.fxEvent);
      }
    }
  }

  function attachListeners() {
    if (V.listenersAttached || !cloudOn()) return;
    V.listenersAttached = true;
    let firstSnap = true;
    G.cloud.fs.onSnapshot(
      G.getCloudDoc("meta", "vtt_director"),
      (snap) => {
        if (!snap.exists()) {
          firstSnap = false;
          return;
        }
        const raw = snap.data();
        if (firstSnap) {
          // Marca eventos antigos como já vistos para não disparar spam ao entrar
          if (raw.pull && raw.pull.at) V.lastPullAt = raw.pull.at;
          if (Array.isArray(raw.whispers) && raw.whispers.length) {
            V.lastWhisperId = raw.whispers[raw.whispers.length - 1].id || "";
          }
          if (raw.recap && raw.recap.at) V.lastRecapAt = raw.recap.at;
          if (raw.fxEvent && raw.fxEvent.id) V.lastFxId = raw.fxEvent.id;
        }
        applyRemoteDirector(raw, !firstSnap);
        firstSnap = false;
      },
      (err) => console.error("Diretor VTT: erro no listener:", err)
    );
  }

  /* ------------------------------------------------------------------------
     2. PAUSA TÁTICA DO NARRADOR (#4)
     ------------------------------------------------------------------------ */
  function isPaused() {
    return Boolean(V.data.paused && V.data.paused.active);
  }

  function renderPauseRibbon() {
    const el = document.getElementById("vttPauseRibbon");
    if (!el) return;
    const active = isPaused() && Boolean(G.state.sessionRole) && G.state.activeView !== "login";
    el.classList.toggle("view-hidden", !active);
    document.body.classList.toggle("vtt-is-paused", active);
    if (!active) return;

    const reasonEl = el.querySelector("#vttPauseReason");
    const resumeBtn = el.querySelector("#vttPauseResumeBtn");
    if (reasonEl) reasonEl.textContent = V.data.paused.reason || "Aguarde o Narrador";
    if (resumeBtn) resumeBtn.classList.toggle("view-hidden", !isGM());
  }

  async function togglePause(customReason = "") {
    if (!isGM()) return;
    const next = !isPaused();
    V.data.paused = {
      active: next,
      reason: customReason || "CENA PAUSADA PELO NARRADOR — Tokens travados",
      by: G.state.sessionDisplayName || "Mestre",
      at: Date.now()
    };
    renderPauseRibbon();
    renderGmDock();
    sfx(next ? "click" : "confirm");
    await persistDirector();
    G.showToast(next ? "⏸ Mesa pausada! Jogadores não podem mover tokens no Grid." : "▶ Pausa encerrada! Jogadores liberados.");
  }

  /* ------------------------------------------------------------------------
     3. PUXAR TODOS OS JOGADORES (#3)
     ------------------------------------------------------------------------ */
  function openPullModal() {
    if (!isGM()) return;
    const scenes =
      window.GrimorioScenes && typeof window.GrimorioScenes.getScenesList === "function"
        ? window.GrimorioScenes.getScenesList()
        : [];

    const wrap = document.createElement("div");
    wrap.className = "vtt-modal-stack";
    wrap.innerHTML = `
      <div class="gm-section-label">Levar todos os jogadores conectados para:</div>
      <div class="vtt-pull-grid">
        <button type="button" class="audio-preset-card" data-pull-view="map" data-pull-lbl="Mesa Tática (Grid)">
          <strong>▦ Mesa Tática</strong>
          <span>Puxa toda a mesa direto para o Grid de Batalha ativo</span>
        </button>
        <button type="button" class="audio-preset-card" data-pull-view="board" data-pull-lbl="Mural de Pistas">
          <strong>▤ Mural de Pistas</strong>
          <span>Abre o quadro de investigação para toda a equipe</span>
        </button>
        <button type="button" class="audio-preset-card" data-pull-view="campaign" data-pull-lbl="Central da Campanha">
          <strong>🏛 Campanha &amp; Dossiê</strong>
          <span>Mostra a Sede (HQ), Dossiê de NPCs e Trilha</span>
        </button>
        <button type="button" class="audio-preset-card" data-pull-view="menu" data-pull-lbl="Menu de Heróis">
          <strong>✦ Menu de Heróis</strong>
          <span>Retorna os jogadores para a tela inicial de fichas</span>
        </button>
      </div>
      ${
        scenes.length
          ? `<div class="gm-section-label" style="margin-top:8px;">Ou ativar Cena + Puxar todos para o Grid:</div>
             <div class="vtt-scene-pull-list">
               ${scenes
                 .map(
                   (sc) =>
                     `<button type="button" class="small-btn accent" data-pull-scene="${esc(sc.id)}">🎬 ${esc(sc.name)}</button>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    wrap.querySelectorAll("[data-pull-view]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const view = btn.dataset.pullView;
        const label = btn.dataset.pullLbl;
        V.lastPullAt = Date.now();
        await persistDirector({
          pull: { view, sceneId: "", label, by: G.state.sessionDisplayName || "Mestre", at: V.lastPullAt }
        });
        G.closeModal();
        G.showView(view);
        sfx("spotlight");
        G.showToast(`🧲 Todos os jogadores foram puxados para: ${label}`);
      });
    });

    wrap.querySelectorAll("[data-pull-scene]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sid = btn.dataset.pullScene;
        const sc = scenes.find((s) => s.id === sid);
        if (!sc) return;
        G.closeModal();
        if (window.GrimorioScenes && typeof window.GrimorioScenes.activateScene === "function") {
          await window.GrimorioScenes.activateScene(sid);
        }
        V.lastPullAt = Date.now();
        await persistDirector({
          pull: { view: "map", sceneId: sid, label: `Cena: ${sc.name}`, by: G.state.sessionDisplayName || "Mestre", at: V.lastPullAt }
        });
        G.showView("map");
        sfx("spotlight");
        G.showToast(`🧲 Cena "${sc.name}" ativada e todos os jogadores puxados!`);
      });
    });

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Diretor de Mesa • Pull Players",
      title: "PUXAR TODOS OS JOGADORES",
      description: "Sincronize a tela de todos os jogadores conectados com 1 clique (estilo Roll20 / Foundry).",
      customEl: wrap,
      actions: []
    });
  }

  /* ------------------------------------------------------------------------
     4. PEDIR TESTE INTERATIVO (REQUEST ROLL — #1)
     ------------------------------------------------------------------------ */
  function openRequestRollModal() {
    if (!isGM()) return;
    const heroOpts = G.CHARACTER_IDS.map((cid) => {
      const def = G.CHARACTERS[cid];
      return `<option value="${esc(cid)}">${esc(def ? def.firstName : cid)}</option>`;
    }).join("");

    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid cols-3">
        <label class="map-field">Atributo d616
          <select id="rrAttr" class="init-input">
            ${ATTRS.map((a) => `<option value="${a.id}">${a.label}</option>`).join("")}
          </select>
        </label>
        <label class="map-field">Dificuldade (NA)
          <input type="number" id="rrTN" class="init-input" min="5" max="35" value="14" />
        </label>
        <label class="map-field">Quem deve rolar?
          <select id="rrTarget" class="init-input">
            <option value="all">Todos os Heróis</option>
            ${heroOpts}
          </select>
        </label>
      </div>
      <div class="cmp-field-grid">
        <label class="map-field">Motivo / Cena do Teste
          <input type="text" id="rrReason" class="init-input" maxlength="80" placeholder="Ex: Perceber emboscada Skrull nos telhados" />
        </label>
        <label class="map-field">Condição Sugerida
          <select id="rrMode" class="init-input">
            <option value="normal">Normal</option>
            <option value="edge">Com Edge (+1 Vantagem)</option>
            <option value="trouble">Com Trouble (+1 Desvantagem)</option>
          </select>
        </label>
      </div>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Controle do Mestre • Request Roll",
      title: "PEDIR TESTE AOS JOGADORES",
      description: "Envia um pop-up interativo na tela dos jogadores selecionados com botão de rolagem instantânea d616 e placar ao vivo.",
      customEl: wrap,
      actions: [
        {
          label: "🎲 Enviar Pedido de Teste",
          onClick: async () => {
            const attrId = wrap.querySelector("#rrAttr").value;
            const attrObj = ATTRS.find((a) => a.id === attrId) || ATTRS[3];
            const tn = Math.max(5, Math.min(35, parseInt(wrap.querySelector("#rrTN").value, 10) || 14));
            const target = wrap.querySelector("#rrTarget").value || "all";
            const reason = (wrap.querySelector("#rrReason").value || "").trim() || `Teste de ${attrObj.label}`;
            const mode = wrap.querySelector("#rrMode").value || "normal";

            const req = {
              id: `rr_${Date.now().toString(36)}`,
              attrId,
              attrLabel: attrObj.label,
              tn,
              target,
              reason,
              mode,
              by: G.state.sessionDisplayName || "Mestre",
              at: Date.now(),
              responses: {}
            };
            V.dismissedRollReqId = "";
            await persistDirector({ rollRequest: req });
            renderRollRequestPopup();
            sfx("confirm");
            G.closeModal();
            G.logSessionEvent(
              "system",
              `Mestre solicitou Teste de ${attrObj.label} (NA ${tn})`,
              `${reason} • Alvo: ${target === "all" ? "Todos os Heróis" : (G.CHARACTERS[target] && G.CHARACTERS[target].firstName) || target}`,
              "Mestre"
            );
          }
        }
      ]
    });
  }

  function renderRollRequestPopup() {
    const el = document.getElementById("vttRollReqPopup");
    if (!el) return;
    const req = V.data.rollRequest;
    const loggedIn = Boolean(G.state.sessionRole) && G.state.activeView !== "login";
    if (!loggedIn || !req || !req.id || req.id === V.dismissedRollReqId) {
      el.classList.add("view-hidden");
      return;
    }

    const gm = isGM();
    const mine = myCharId();
    const isTarget = req.target === "all" || (mine && req.target === mine);
    if (!gm && !isTarget) {
      el.classList.add("view-hidden");
      return;
    }

    el.classList.remove("view-hidden");
    const responses = req.responses && typeof req.responses === "object" ? req.responses : {};
    const myResp = mine ? responses[mine] : null;
    const modeLabel = req.mode === "edge" ? "Com Edge" : req.mode === "trouble" ? "Com Trouble" : "Normal";

    if (gm) {
      const targetIds = req.target === "all" ? G.CHARACTER_IDS : [req.target];
      const rowsHtml = targetIds
        .map((cid) => {
          const def = G.CHARACTERS[cid];
          const nm = def ? def.firstName : cid;
          const r = responses[cid];
          if (!r) {
            return `<div class="vrr-row is-pending"><span>${esc(nm)}</span><span class="vrr-status">Aguardando…</span></div>`;
          }
          const badge = r.ultimate
            ? "✦ ULTIMATE!"
            : r.fantastic
              ? "★ FANTASTIC!"
              : r.passed
                ? "✓ PASSOU"
                : "✗ FALHOU";
          return `
            <div class="vrr-row ${r.passed ? "is-pass" : "is-fail"}">
              <span><strong>${esc(r.name || nm)}</strong></span>
              <span class="vrr-score">[${r.d1}/${r.dM === 1 ? "M" : r.dM}/${r.d3}] = <strong>${r.total}</strong></span>
              <span class="vrr-status">${badge}</span>
            </div>`;
        })
        .join("");

      el.innerHTML = `
        <div class="vrr-head">
          <div>
            <span class="vrr-kicker">PEDIDO DE TESTE ATIVO • NA ${req.tn}</span>
            <h4>${esc(req.attrLabel)} — ${esc(req.reason)}</h4>
          </div>
          <button type="button" class="vrr-close" id="vrrGmClearBtn" title="Encerrar pedido para todos">×</button>
        </div>
        <div class="vrr-list">${rowsHtml}</div>
        <div class="vrr-foot">
          <span class="map-muted">${Object.keys(responses).length} / ${targetIds.length} responderam</span>
          <button type="button" class="small-btn danger" id="vrrGmEndBtn">Encerrar Pedido</button>
        </div>
      `;
      const endFn = async () => {
        await persistDirector({ rollRequest: null });
        renderRollRequestPopup();
      };
      el.querySelector("#vrrGmClearBtn").addEventListener("click", endFn);
      el.querySelector("#vrrGmEndBtn").addEventListener("click", endFn);
      return;
    }

    // Visão do Jogador
    const def = G.CHARACTERS[mine];
    const attrObj = def && Array.isArray(def.attributes) ? def.attributes.find((a) => a.id === req.attrId) : null;
    const mod = attrObj ? Number(attrObj.ability) || 0 : 0;

    el.innerHTML = `
      <div class="vrr-head">
        <div>
          <span class="vrr-kicker">⚔ O MESTRE PEDIU UM TESTE • NA ${req.tn}</span>
          <h4>${esc(req.attrLabel)} (${mod >= 0 ? "+" : ""}${mod}) • ${esc(modeLabel)}</h4>
        </div>
        <button type="button" class="vrr-close" id="vrrPlayerDismissBtn" title="Fechar">×</button>
      </div>
      <p class="vrr-reason">${esc(req.reason)}</p>
      ${
        myResp
          ? `<div class="vrr-done ${myResp.passed ? "is-pass" : "is-fail"}">
               <strong>Seu Resultado: ${myResp.total}</strong>
               <span>${myResp.ultimate ? "✦ ULTIMATE FANTASTIC!" : myResp.fantastic ? "★ FANTASTIC!" : myResp.passed ? "✓ SUCESSO!" : "✗ FALHA"}</span>
             </div>`
          : `<div class="vrr-actions">
               <button type="button" class="action-btn vrr-roll-btn" id="vrrDoRollBtn">🎲 ROLAR ${esc(req.attrLabel.toUpperCase())} AGORA!</button>
             </div>`
      }
    `;

    el.querySelector("#vrrPlayerDismissBtn").addEventListener("click", () => {
      V.dismissedRollReqId = req.id;
      renderRollRequestPopup();
    });

    const rollBtn = el.querySelector("#vrrDoRollBtn");
    if (rollBtn) {
      rollBtn.addEventListener("click", async () => {
        const res = G.roll3d6WithMode(mod, req.mode || "normal", {
          actor: def ? def.fullName : G.state.sessionDisplayName,
          title: `${req.attrLabel} (NA ${req.tn})`
        });
        const passed = res.total >= req.tn || res.isFantastic;
        const nextResponses = { ...(V.data.rollRequest && V.data.rollRequest.responses ? V.data.rollRequest.responses : {}) };
        nextResponses[mine] = {
          name: def ? def.firstName : G.state.sessionDisplayName,
          total: res.total,
          d1: res.d1,
          dM: res.marvel,
          d3: res.d3,
          fantastic: res.isFantastic,
          ultimate: res.isUltimateFantastic,
          passed,
          at: Date.now()
        };
        if (V.data.rollRequest && V.data.rollRequest.id === req.id) {
          V.data.rollRequest.responses = nextResponses;
          await persistDirector();
        }
        G.logSessionEvent(
          "roll",
          `${def ? def.fullName : mine} rolou ${req.attrLabel} (NA ${req.tn}): ${res.total} — ${res.isUltimateFantastic ? "✦ ULTIMATE!" : res.isFantastic ? "★ FANTASTIC!" : passed ? "PASSOU" : "FALHOU"}`,
          `${req.reason} • ${res.formula}${res.extraNote}`,
          def ? def.fullName : G.state.sessionDisplayName
        );
        renderRollRequestPopup();
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. SUSSURRO SECRETO (WHISPER — #2)
     ------------------------------------------------------------------------ */
  function openWhisperModal() {
    if (!isGM()) return;
    const targets = G.CHARACTER_IDS.map((cid) => {
      const def = G.CHARACTERS[cid];
      return { role: `player_${cid}`, label: def ? def.firstName : cid };
    });

    const recent = (V.data.whispers || []).slice(-5).reverse();
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid">
        <label class="map-field">Destinatário Confidencial
          <select id="whTarget" class="init-input">
            ${targets.map((t) => `<option value="${esc(t.role)}">${esc(t.label)}</option>`).join("")}
          </select>
        </label>
        <label class="map-field">Assunto / Título (opcional)
          <input type="text" id="whTitle" class="init-input" maxlength="48" placeholder="Ex: Percepção Secreta / Instinto" />
        </label>
      </div>
      <label class="map-field">Mensagem Privada (só este jogador verá)
        <textarea id="whText" class="init-input" rows="3" maxlength="360" placeholder="Ex: Apenas você percebe que o agente da SHIELD tem olhos verdes sob o reflexo..."></textarea>
      </label>
      ${
        recent.length
          ? `<div class="gm-section-label" style="margin-top:6px;">Últimos Sussurros Enviados</div>
             <div class="vtt-wh-hist">
               ${recent
                 .map(
                   (w) =>
                     `<div class="vtt-wh-hist-row"><strong>Para ${esc(w.toLabel)}:</strong> ${esc(w.text)}</div>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Sigilo do Narrador • Whisper",
      title: "ENVIAR SUSSURRO SECRETO",
      description: "Dispara um card confidencial exclusivamente na tela do jogador escolhido — os outros jogadores não veem nada.",
      customEl: wrap,
      actions: [
        {
          label: "👁 Enviar Sussurro Secreto",
          onClick: async () => {
            const toRole = wrap.querySelector("#whTarget").value;
            const toObj = targets.find((t) => t.role === toRole) || { label: toRole };
            const title = (wrap.querySelector("#whTitle").value || "").trim() || "MENSAGEM CONFIDENCIAL DO MESTRE";
            const text = (wrap.querySelector("#whText").value || "").trim();
            if (!text) {
              G.showToast("Digite a mensagem secreta.");
              wrap.querySelector("#whText").focus();
              return;
            }
            const entry = {
              id: `wh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              toRole,
              toLabel: toObj.label,
              title,
              from: G.state.sessionDisplayName || "Mestre",
              text,
              at: Date.now()
            };
            V.lastWhisperId = entry.id;
            const list = [...(V.data.whispers || []), entry].slice(-12);
            await persistDirector({ whispers: list });
            sfx("ping");
            G.closeModal();
            G.showToast(`👁 Sussurro enviado secretamente para ${toObj.label}!`);
          }
        }
      ]
    });
  }

  function showWhisperPopup(w) {
    const el = document.getElementById("vttWhisperPopup");
    if (!el || !w) return;
    el.innerHTML = `
      <div class="vwh-head">
        <span class="vwh-seal">👁 SIGILO • SOMENTE VOCÊ VÊ ISTO</span>
        <button type="button" class="vrr-close" id="vwhCloseBtn" aria-label="Fechar sussurro">×</button>
      </div>
      <div class="vwh-title">${esc(w.title || "Sussurro do Mestre")}</div>
      <p class="vwh-body">${esc(w.text)}</p>
      <div class="vwh-foot">De: <strong>${esc(w.from || "Mestre")}</strong></div>
    `;
    el.classList.remove("view-hidden");
    sfx("spotlight");
    el.querySelector("#vwhCloseBtn").addEventListener("click", () => {
      el.classList.add("view-hidden");
    });
  }

  /* ------------------------------------------------------------------------
     6. DANO / CURA / KARMA EM MASSA & APLICAR DANO 1-CLIQUE (#5, #6)
     ------------------------------------------------------------------------ */
  function openMassActionModal() {
    if (!isGM()) return;
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="gm-section-label">Ações Rápidas no Grupo Todo</div>
      <div class="vtt-mass-quick-row">
        <button type="button" class="small-btn accent" id="massKarmaAllBtn">✦ +1 Karma para Todos os Heróis</button>
        <button type="button" class="small-btn" id="massFullRestBtn">♥ Recuperação Total do Grupo</button>
      </div>
      <div class="gm-section-label" style="margin-top:8px;">Aplicar Dano ou Cura em Área (Heróis Selecionados)</div>
      <div class="vtt-mass-targets">
        ${G.CHARACTER_IDS.map((cid) => {
          const def = G.CHARACTERS[cid];
          return `<label class="board-toggle-pill"><input type="checkbox" data-mass-hero="${esc(cid)}" checked /><span>${esc(def ? def.firstName : cid)}</span></label>`;
        }).join("")}
      </div>
      <div class="cmp-field-grid cols-3">
        <label class="map-field">Recurso
          <select id="massKind" class="init-input">
            <option value="saude">Saúde (HP)</option>
            <option value="focus">Focus</option>
          </select>
        </label>
        <label class="map-field">Valor (negativo = dano)
          <input type="number" id="massDelta" class="init-input" value="-15" min="-250" max="250" />
        </label>
        <label class="map-field">Rótulo no Log
          <input type="text" id="massReason" class="init-input" maxlength="48" value="Dano em Área" />
        </label>
      </div>
    `;

    wrap.querySelector("#massKarmaAllBtn").addEventListener("click", () => {
      G.CHARACTER_IDS.forEach((cid) => {
        const c = G.charStates[cid];
        if (!c) return;
        c.karma = Math.max(0, (c.karma || 0) + 1);
        G.syncCharUI(cid, true);
      });
      sfx("confirm");
      triggerComicCallout("KARMA +1!", "TODA A EQUIPE RECEBEU +1 KARMA", "gold", true);
      G.logSessionEvent("vital", "Mestre concedeu +1 Karma para toda a equipe!", "Ação em Massa", "Mestre");
      G.closeModal();
    });

    wrap.querySelector("#massFullRestBtn").addEventListener("click", () => {
      if (!window.confirm("Restaurar 100% da Saúde e Focus de todos os heróis?")) return;
      G.CHARACTER_IDS.forEach((cid) => {
        const c = G.charStates[cid];
        if (!c) return;
        c.saude = c.saudeMax;
        c.focus = c.focusMax;
        G.syncCharUI(cid, true);
      });
      sfx("confirm");
      G.logSessionEvent("vital", "Mestre restaurou Saúde e Focus máximos de toda a equipe", "Descanso Completo", "Mestre");
      G.closeModal();
      G.showToast("Grupo totalmente recuperado!");
    });

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Diretor de Mesa • Ação em Massa",
      title: "DANO / CURA / KARMA EM GRUPO",
      description: "Aplique dano em área, cura coletiva ou recompensa de Karma em 1 clique.",
      customEl: wrap,
      actions: [
        {
          label: "Aplicar nos Selecionados",
          onClick: () => {
            const kind = wrap.querySelector("#massKind").value;
            const delta = parseInt(wrap.querySelector("#massDelta").value, 10) || 0;
            const reason = (wrap.querySelector("#massReason").value || "").trim() || "Ajuste em Área";
            if (!delta) return G.showToast("Informe um valor diferente de zero.");
            const picked = [...wrap.querySelectorAll("[data-mass-hero]:checked")].map((i) => i.dataset.massHero);
            if (!picked.length) return G.showToast("Selecione ao menos um herói.");

            picked.forEach((cid) => {
              const c = G.charStates[cid];
              if (!c) return;
              const minB = kind === "saude" ? -c.saudeMax : -c.focusMax;
              c[kind] = Math.max(minB, c[kind] + delta);
              G.syncCharUI(cid, true);
              notifyTokenVitalDelta(`hero_${cid}`, delta, kind === "saude" ? "hp" : "focus", c.saude <= 0);
            });
            sfx(delta < 0 ? "hit" : "confirm");
            if (delta <= -30) triggerComicCallout("KRAKOOM!", `${reason} (${delta})`, "crimson", true);
            G.logSessionEvent(
              "vital",
              `${reason}: ${delta > 0 ? "+" : ""}${delta} ${kind === "saude" ? "SAÚDE" : "FOCUS"} em ${picked.length} herói(s)`,
              picked.map((id) => (G.CHARACTERS[id] ? G.CHARACTERS[id].firstName : id)).join(", "),
              "Mestre"
            );
            G.closeModal();
          }
        }
      ]
    });
  }

  function openQuickDamageModal({ amount = 15, damageType = "health", sourceLabel = "Ataque" } = {}) {
    if (!isGM()) return;
    const M = window.GrimorioMap;
    const mapTargets = M && typeof M.getTargetOptions === "function" ? M.getTargetOptions() : [];
    const heroTargets = G.CHARACTER_IDS.map((cid) => {
      const def = G.CHARACTERS[cid];
      const c = G.charStates[cid];
      const dr =
        window.GrimorioCompendium && typeof window.GrimorioCompendium.computeDerivedBonuses === "function"
          ? window.GrimorioCompendium.computeDerivedBonuses(cid)
          : { drHealth: (def.damageReduction && def.damageReduction.health) || 0, drFocus: (def.damageReduction && def.damageReduction.focus) || 0 };
      return {
        key: `char:${cid}`,
        tokenId: `hero_${cid}`,
        charId: cid,
        label: `${def.firstName} (Ficha • ${c.saude}/${c.saudeMax} HP)`,
        drHealth: dr.drHealth || 0,
        drFocus: dr.drFocus || 0
      };
    });

    const tokenTargets = mapTargets
      .filter((t) => t.kind !== "player")
      .map((t) => ({
        key: `tok:${t.id}`,
        tokenId: t.id,
        charId: "",
        label: `${t.label} (Token Grid • DR ${t.drHealth}/${t.drFocus})`,
        drHealth: t.drHealth || 0,
        drFocus: t.drFocus || 0
      }));

    const allTargets = [...tokenTargets, ...heroTargets];

    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <label class="map-field">Alvo do Dano
        <select id="qdTarget" class="init-input">
          ${allTargets.map((t) => `<option value="${esc(t.key)}">${esc(t.label)}</option>`).join("")}
        </select>
      </label>
      <div class="cmp-field-grid cols-3">
        <label class="map-field">Dano Bruto
          <input type="number" id="qdAmt" class="init-input" min="0" max="500" value="${Math.abs(Number(amount) || 0)}" />
        </label>
        <label class="map-field">Tipo
          <select id="qdType" class="init-input">
            <option value="health"${damageType !== "focus" ? " selected" : ""}>Saúde (HP)</option>
            <option value="focus"${damageType === "focus" ? " selected" : ""}>Focus</option>
          </select>
        </label>
        <label class="map-field">Metade (½)?
          <select id="qdHalf" class="init-input">
            <option value="1">Dano Cheio</option>
            <option value="0.5">Metade (½)</option>
          </select>
        </label>
      </div>
      <div class="vtt-qd-preview" id="qdPreview"></div>
    `;

    const sel = wrap.querySelector("#qdTarget");
    const amtIn = wrap.querySelector("#qdAmt");
    const typeIn = wrap.querySelector("#qdType");
    const halfIn = wrap.querySelector("#qdHalf");
    const prevEl = wrap.querySelector("#qdPreview");

    function updatePreview() {
      const target = allTargets.find((t) => t.key === sel.value);
      const raw = Math.max(0, parseInt(amtIn.value, 10) || 0);
      const isFoc = typeIn.value === "focus";
      const mult = parseFloat(halfIn.value) || 1;
      const eff = Math.floor(raw * mult);
      const dr = target ? (isFoc ? target.drFocus : target.drHealth) : 0;
      prevEl.innerHTML = `Aplicar <strong>−${eff} ${isFoc ? "FOCUS" : "SAÚDE"}</strong> em <strong>${esc(target ? target.label.split(" (")[0] : "")}</strong> ${dr > 0 ? `<span class="cmp-pill is-conc">DR do Alvo: ${dr} (verifique se já descontou na rolagem)</span>` : ""}`;
    }
    [sel, amtIn, typeIn, halfIn].forEach((x) => x.addEventListener("change", updatePreview));
    amtIn.addEventListener("input", updatePreview);
    updatePreview();

    G.openModal({
      iconHtml: G.ICONS.star,
      category: `Aplicação Rápida • ${sourceLabel}`,
      title: "APLICAR DANO NO ALVO (1 CLIQUE)",
      description: "Aplica o dano diretamente no token do Grid ou na ficha sincronizada do herói, disparando número flutuante e alerta de K.O.",
      customEl: wrap,
      actions: [
        {
          label: "⚡ Aplicar Dano Agora",
          onClick: () => {
            const target = allTargets.find((t) => t.key === sel.value);
            if (!target) return;
            const raw = Math.max(0, parseInt(amtIn.value, 10) || 0);
            const mult = parseFloat(halfIn.value) || 1;
            const eff = Math.floor(raw * mult);
            const isFoc = typeIn.value === "focus";
            const delta = -eff;

            if (target.charId && G.charStates[target.charId]) {
              const c = G.charStates[target.charId];
              const field = isFoc ? "focus" : "saude";
              const minB = isFoc ? -c.focusMax : -c.saudeMax;
              c[field] = Math.max(minB, c[field] + delta);
              G.syncCharUI(target.charId, true);
              notifyTokenVitalDelta(target.tokenId, delta, isFoc ? "focus" : "hp", !isFoc && c.saude <= 0);
              G.logSessionEvent(
                "vital",
                `${G.CHARACTERS[target.charId].fullName} sofreu ${eff} de dano (${isFoc ? "Focus" : "Saúde"})`,
                `Origem: ${sourceLabel}`,
                "Mestre"
              );
            } else if (M && typeof M.applyVitalDelta === "function") {
              M.applyVitalDelta(target.tokenId, isFoc ? "focus" : "hp", delta);
            }
            sfx("hit");
            if (eff >= 35) triggerComicCallout("KRAKOOM!", `−${eff} ${isFoc ? "FOCUS" : "HP"}!`, "crimson", true);
            G.closeModal();
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     7. ONOMATOPEIAS HQ, SHAKE, NÚMEROS FLUTUANTES, VFX & BALÕES HQ (#7, #10, #11)
     ------------------------------------------------------------------------ */
  function triggerComicCallout(word = "FANTASTIC!", sub = "", tone = "gold", broadcast = false) {
    showLocalComicCallout(word, sub, tone);
    if (broadcast && isGM()) {
      const fx = {
        id: `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        kind: "callout",
        word: String(word).slice(0, 26),
        sub: String(sub).slice(0, 70),
        tone,
        at: Date.now()
      };
      V.lastFxId = fx.id;
      persistDirector({ fxEvent: fx });
    }
  }

  function showLocalComicCallout(word, sub = "", tone = "gold") {
    const el = document.getElementById("vttComicBurst");
    if (!el) return;
    if (V.burstTimer) clearTimeout(V.burstTimer);
    el.className = `vtt-comic-burst tone-${tone}`;
    el.innerHTML = `
      <div class="vcb-burst-card">
        <div class="vcb-word">${esc(word)}</div>
        ${sub ? `<div class="vcb-sub">${esc(sub)}</div>` : ""}
      </div>
    `;
    void el.offsetWidth;
    el.classList.add("is-pop");

    // Screen shake suave (180ms)
    document.body.classList.remove("vtt-shake");
    void document.body.offsetWidth;
    document.body.classList.add("vtt-shake");
    setTimeout(() => document.body.classList.remove("vtt-shake"), 210);

    V.burstTimer = setTimeout(() => {
      el.classList.add("view-hidden");
      el.classList.remove("is-pop");
    }, 1550);
  }

  function spawnLocalFloatingNumber(tokenId, text, tone = "dmg") {
    const layer = document.getElementById("mapVfxLayer");
    const M = window.GrimorioMap;
    if (!layer || !M || typeof M.getTokenBoardCenter !== "function") return;
    const pos = M.getTokenBoardCenter(tokenId);
    if (!pos) return;
    const numEl = document.createElement("div");
    numEl.className = `vtt-float-num tone-${tone}`;
    numEl.style.left = `${pos.x}px`;
    numEl.style.top = `${pos.y - 16}px`;
    numEl.textContent = text;
    layer.appendChild(numEl);
    setTimeout(() => numEl.remove(), 1450);
  }

  function notifyTokenVitalDelta(tokenId, delta, kind = "hp", knockedOut = false) {
    if (!delta) return;
    const label =
      delta < 0
        ? `${delta}${kind === "focus" ? " FOCUS" : ""}`
        : `+${delta}${kind === "focus" ? " FOCUS" : ""}`;
    const tone = delta < 0 ? (kind === "focus" ? "focus-dmg" : "dmg") : "heal";
    spawnLocalFloatingNumber(tokenId, label, tone);
    if (knockedOut) {
      showLocalComicCallout("K.O.!", "ALVO ABATIDO NO COMBATE", "crimson");
    }
    if (isGM() || (G.state.sessionRole && G.state.sessionRole.startsWith("player_"))) {
      const fx = {
        id: `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        kind: "float",
        tokenId,
        text: label,
        tone,
        ko: Boolean(knockedOut),
        at: Date.now()
      };
      V.lastFxId = fx.id;
      persistDirector({ fxEvent: fx });
    }
  }

  function playFxEvent(fx) {
    if (!fx || !fx.kind) return;
    if (fx.kind === "callout") {
      showLocalComicCallout(fx.word || "FANTASTIC!", fx.sub || "", fx.tone || "gold");
    } else if (fx.kind === "float") {
      spawnLocalFloatingNumber(fx.tokenId, fx.text, fx.tone || "dmg");
      if (fx.ko) showLocalComicCallout("K.O.!", "ALVO ABATIDO", "crimson");
    }
  }

  /* ------------------------------------------------------------------------
     8. CLIMA DINÂMICO NO GRID (WEATHER FX — #9)
     ------------------------------------------------------------------------ */
  function setWeather(type) {
    if (!isGM()) return;
    const valid = WEATHER_PRESETS.some((w) => w.id === type) ? type : "none";
    V.data.weather = { type: valid, at: Date.now() };
    syncWeatherEngine();
    persistDirector();
    if (window.GrimorioMap && typeof window.GrimorioMap.refreshSide === "function") {
      window.GrimorioMap.refreshSide();
    }
    const lbl = (WEATHER_PRESETS.find((w) => w.id === valid) || WEATHER_PRESETS[0]).label;
    G.showToast(valid === "none" ? "Clima do mapa limpo." : `Clima no Grid alterado para: ${lbl}`);
  }

  function syncWeatherEngine() {
    const canvas = document.getElementById("mapWeatherCanvas");
    if (!canvas) return;
    const type = (V.data.weather && V.data.weather.type) || "none";
    const active = type !== "none" && G.state.activeView === "map";
    canvas.classList.toggle("view-hidden", !active);

    if (!active) {
      if (V.weatherRaf) {
        cancelAnimationFrame(V.weatherRaf);
        V.weatherRaf = null;
      }
      return;
    }

    const parent = canvas.parentElement;
    const w = Math.max(320, parent ? parent.clientWidth : 900);
    const h = Math.max(240, parent ? parent.clientHeight : 600);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const count = type === "rain" || type === "lightning" ? 85 : type === "embers" ? 55 : 48;
    V.weatherParticles = [];
    for (let i = 0; i < count; i++) {
      V.weatherParticles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: type === "rain" || type === "lightning" ? -2.2 - Math.random() * 1.4 : (Math.random() - 0.5) * 0.9,
        vy:
          type === "rain" || type === "lightning"
            ? 10 + Math.random() * 6
            : type === "embers"
              ? -0.7 - Math.random() * 1.4
              : (Math.random() - 0.5) * 0.6,
        size: type === "rain" || type === "lightning" ? 12 + Math.random() * 10 : 1.5 + Math.random() * 2.8,
        alpha: 0.22 + Math.random() * 0.55,
        hue: i % 2 === 0 ? "a" : "b"
      });
    }

    if (V.weatherRaf) cancelAnimationFrame(V.weatherRaf);
    const ctx = canvas.getContext("2d");

    function tick() {
      if (G.state.activeView !== "map" || ((V.data.weather && V.data.weather.type) || "none") === "none") {
        V.weatherRaf = null;
        return;
      }
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.clearRect(0, 0, cw, ch);

      const curType = V.data.weather.type;
      if (curType === "lightning") {
        if (V.weatherFlash > 0) {
          ctx.fillStyle = `rgba(210, 245, 255, ${V.weatherFlash.toFixed(3)})`;
          ctx.fillRect(0, 0, cw, ch);
          V.weatherFlash = Math.max(0, V.weatherFlash - 0.032);
        } else if (Math.random() < 0.004) {
          V.weatherFlash = 0.24;
        }
      }

      for (let i = 0; i < V.weatherParticles.length; i++) {
        const p = V.weatherParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.y > ch + 20) { p.y = -15; p.x = Math.random() * cw; }
        if (p.y < -20) { p.y = ch + 15; p.x = Math.random() * cw; }
        if (p.x < -20) p.x = cw + 15;
        if (p.x > cw + 20) p.x = -15;

        if (curType === "rain" || curType === "lightning") {
          ctx.strokeStyle = `rgba(175, 235, 225, ${p.alpha * 0.62})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.4, p.y + p.size);
          ctx.stroke();
        } else if (curType === "embers") {
          ctx.fillStyle = p.hue === "a" ? `rgba(245, 158, 11, ${p.alpha})` : `rgba(244, 63, 94, ${p.alpha * 0.9})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (curType === "incursion") {
          ctx.fillStyle = p.hue === "a" ? `rgba(16, 185, 129, ${p.alpha * 0.85})` : `rgba(225, 29, 72, ${p.alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.15, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // cosmic
          ctx.fillStyle = p.hue === "a" ? `rgba(110, 231, 183, ${p.alpha * 0.75})` : `rgba(186, 230, 253, ${p.alpha * 0.65})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      V.weatherRaf = requestAnimationFrame(tick);
    }
    V.weatherRaf = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
     9. RELÓGIO DE TENSÃO / CRONÔMETRO SINCRONIZADO (#15)
     ------------------------------------------------------------------------ */
  function buildClockPieSvg(segments, filled) {
    const n = Math.max(2, Math.min(12, Number(segments) || 6));
    const f = Math.max(0, Math.min(n, Number(filled) || 0));
    const cx = 24;
    const cy = 24;
    const r = 20;
    let slices = "";
    for (let i = 0; i < n; i++) {
      const a0 = (-90 + (i * 360) / n) * (Math.PI / 180);
      const a1 = (-90 + ((i + 1) * 360) / n) * (Math.PI / 180);
      const x0 = cx + r * Math.cos(a0);
      const y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const large = 360 / n > 180 ? 1 : 0;
      const d = `M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;
      slices += `<path d="${d}" class="vclk-slice${i < f ? " is-filled" : ""}" />`;
    }
    return `<svg class="vclk-svg" viewBox="0 0 48 48" aria-hidden="true">${slices}<circle cx="24" cy="24" r="20" class="vclk-ring" /></svg>`;
  }

  function renderClockWidget() {
    const el = document.getElementById("vttClockWidget");
    if (!el) return;
    const clk = V.data.clock;
    const visible = Boolean(clk && clk.active && G.state.sessionRole && G.state.activeView !== "login");
    el.classList.toggle("view-hidden", !visible);

    if (V.clockInterval) {
      clearInterval(V.clockInterval);
      V.clockInterval = null;
    }
    if (!visible) return;

    const gm = isGM();

    if (clk.mode === "segments") {
      const pct = clk.filled / Math.max(1, clk.segments);
      el.classList.toggle("is-urgent", pct >= 0.75);
      el.innerHTML = `
        <div class="vclk-row">
          ${buildClockPieSvg(clk.segments, clk.filled)}
          <div class="vclk-info">
            <span class="vclk-kicker">RELÓGIO DE TENSÃO</span>
            <strong class="vclk-title">${esc(clk.title)}</strong>
            <span class="vclk-val">${clk.filled} / ${clk.segments} segmentos</span>
          </div>
          ${
            gm
              ? `<div class="vclk-gm-acts">
                   <button type="button" class="gm-mini-btn" id="vclkSegMinus">−</button>
                   <button type="button" class="gm-mini-btn" id="vclkSegPlus">+</button>
                   <button type="button" class="gm-mini-btn" id="vclkStopBtn" title="Fechar relógio">×</button>
                 </div>`
              : ""
          }
        </div>
      `;
      if (gm) {
        el.querySelector("#vclkSegMinus").addEventListener("click", () => {
          V.data.clock.filled = Math.max(0, V.data.clock.filled - 1);
          renderClockWidget();
          persistDirector();
        });
        el.querySelector("#vclkSegPlus").addEventListener("click", () => {
          V.data.clock.filled = Math.min(V.data.clock.segments, V.data.clock.filled + 1);
          sfx(V.data.clock.filled >= V.data.clock.segments ? "hit" : "click");
          if (V.data.clock.filled >= V.data.clock.segments) {
            triggerComicCallout("ALERTA MÁXIMO!", V.data.clock.title, "crimson", true);
          }
          renderClockWidget();
          persistDirector();
        });
        el.querySelector("#vclkStopBtn").addEventListener("click", () => {
          V.data.clock.active = false;
          renderClockWidget();
          persistDirector();
        });
      }
      return;
    }

    // Modo Cronômetro Regressivo
    el.innerHTML = `
      <div class="vclk-row">
        <div class="vclk-timer-readout" id="vclkTimeDisplay">00:00</div>
        <div class="vclk-info">
          <span class="vclk-kicker">CRONÔMETRO DA CENA</span>
          <strong class="vclk-title">${esc(clk.title)}</strong>
          <div class="vclk-bar"><div class="vclk-bar-fill" id="vclkBarFill"></div></div>
        </div>
        ${
          gm
            ? `<div class="vclk-gm-acts">
                 <button type="button" class="gm-mini-btn" id="vclkPauseBtn" title="Pausar/Retomar">${clk.pausedRemainingSec != null ? "▶" : "⏸"}</button>
                 <button type="button" class="gm-mini-btn" id="vclkAdd30Btn" title="+30 segundos">+30s</button>
                 <button type="button" class="gm-mini-btn" id="vclkStopBtn" title="Encerrar">×</button>
               </div>`
            : ""
        }
      </div>
    `;

    const disp = el.querySelector("#vclkTimeDisplay");
    const fill = el.querySelector("#vclkBarFill");

    function updateTick() {
      const c = V.data.clock;
      const remSec =
        c.pausedRemainingSec != null
          ? Math.max(0, c.pausedRemainingSec)
          : Math.max(0, Math.ceil((c.endsAt - Date.now()) / 1000));
      const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
      const ss = String(remSec % 60).padStart(2, "0");
      if (disp) disp.textContent = `${mm}:${ss}`;
      if (fill) fill.style.width = `${Math.max(0, Math.min(100, (remSec / Math.max(1, c.durationSec)) * 100))}%`;
      el.classList.toggle("is-urgent", remSec > 0 && remSec <= 15);
      el.classList.toggle("is-expired", remSec === 0);
    }

    updateTick();
    V.clockInterval = setInterval(updateTick, 500);

    if (gm) {
      el.querySelector("#vclkPauseBtn").addEventListener("click", () => {
        const c = V.data.clock;
        if (c.pausedRemainingSec != null) {
          c.endsAt = Date.now() + c.pausedRemainingSec * 1000;
          c.pausedRemainingSec = null;
        } else {
          c.pausedRemainingSec = Math.max(0, Math.ceil((c.endsAt - Date.now()) / 1000));
        }
        renderClockWidget();
        persistDirector();
      });
      el.querySelector("#vclkAdd30Btn").addEventListener("click", () => {
        const c = V.data.clock;
        c.durationSec += 30;
        if (c.pausedRemainingSec != null) c.pausedRemainingSec += 30;
        else c.endsAt = Math.max(Date.now(), c.endsAt) + 30000;
        renderClockWidget();
        persistDirector();
      });
      el.querySelector("#vclkStopBtn").addEventListener("click", () => {
        V.data.clock.active = false;
        renderClockWidget();
        persistDirector();
      });
    }
  }

  function openClockModal() {
    if (!isGM()) return;
    const c = V.data.clock || {};
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <label class="map-field">Título da Tensão / Contagem
        <input type="text" id="clkTitle" class="init-input" maxlength="48" value="${esc(c.title || "Colapso da Incursão")}" />
      </label>
      <div class="cmp-field-grid cols-3">
        <label class="map-field">Modo
          <select id="clkMode" class="init-input">
            <option value="timer"${c.mode !== "segments" ? " selected" : ""}>Cronômetro (MM:SS)</option>
            <option value="segments"${c.mode === "segments" ? " selected" : ""}>Relógio de Segmentos</option>
          </select>
        </label>
        <label class="map-field">Segundos (Cronômetro)
          <input type="number" id="clkSec" class="init-input" min="10" max="3600" value="${c.durationSec || 120}" />
        </label>
        <label class="map-field">Fatias (Segmentos)
          <select id="clkSegs" class="init-input">
            ${[4, 6, 8, 10].map((n) => `<option value="${n}"${(c.segments || 6) === n ? " selected" : ""}>${n} fatias</option>`).join("")}
          </select>
        </label>
      </div>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Tensão de Sessão • Clock",
      title: "RELÓGIO DE TENSÃO / CRONÔMETRO",
      description: "Exibe um cronômetro regressivo ou um relógio de segmentos sincronizado na tela de todos os jogadores.",
      customEl: wrap,
      actions: [
        {
          label: "⏱ Iniciar para Toda a Mesa",
          onClick: async () => {
            const title = (wrap.querySelector("#clkTitle").value || "").trim() || "Relógio de Tensão";
            const mode = wrap.querySelector("#clkMode").value;
            const durationSec = Math.max(10, Math.min(3600, parseInt(wrap.querySelector("#clkSec").value, 10) || 120));
            const segments = parseInt(wrap.querySelector("#clkSegs").value, 10) || 6;
            V.data.clock = {
              active: true,
              mode,
              title,
              durationSec,
              endsAt: Date.now() + durationSec * 1000,
              pausedRemainingSec: null,
              segments,
              filled: 0,
              at: Date.now()
            };
            renderClockWidget();
            await persistDirector();
            sfx("confirm");
            G.closeModal();
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     10. ABERTURA "ANTERIORMENTE EM GUERRAS SECRETAS..." (RECAP HQ — #16)
     ------------------------------------------------------------------------ */
  function showRecapOverlay(recap) {
    const el = document.getElementById("vttRecapOverlay");
    if (!el || !recap) return;
    const bullets = Array.isArray(recap.bullets) ? recap.bullets.filter(Boolean) : [];
    el.innerHTML = `
      <div class="vrc-card">
        <div class="vrc-strip">
          <span>ANTERIORMENTE EM GUERRAS SECRETAS…</span>
          <span class="vrc-issue">${esc(recap.issue || "EDIÇÃO ATUAL")}</span>
        </div>
        <h2 class="vrc-title">${esc(recap.title || "RESUMO DA MISSÃO")}</h2>
        ${
          bullets.length
            ? `<ul class="vrc-bullets">${bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
            : ""
        }
        ${recap.note ? `<p class="vrc-note">${esc(recap.note)}</p>` : ""}
        <div class="vrc-foot">
          <button type="button" class="action-btn" id="vrcCloseBtn">✦ CONTINUAR PARA A MISSÃO</button>
        </div>
      </div>
    `;
    el.classList.remove("view-hidden");
    sfx("spotlight");
    el.querySelector("#vrcCloseBtn").addEventListener("click", () => {
      el.classList.add("view-hidden");
    });
  }

  function openRecapModal() {
    if (!isGM()) return;
    const prev = V.data.recap || {};
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid">
        <label class="map-field">Número da Edição / Sessão
          <input type="text" id="rcIssue" class="init-input" maxlength="32" value="${esc(prev.issue || "EDIÇÃO #01")}" />
        </label>
        <label class="map-field">Título do Capítulo
          <input type="text" id="rcTitle" class="init-input" maxlength="60" value="${esc(prev.title || "COLISÃO DE REALIDADES")}" />
        </label>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="gm-section-label" style="margin:0;">Destaques (1 por linha)</span>
        <button type="button" class="small-btn" id="rcAutoFillBtn">✦ Puxar do Feed</button>
      </div>
      <textarea id="rcBullets" class="init-input" rows="4" placeholder="Os heróis descobriram a brecha em Doomstadt&#10;Loki fez um pacto inesperado&#10;Os Sentinelas cercaram a base">${esc(Array.isArray(prev.bullets) ? prev.bullets.join("\n") : "")}</textarea>
      <label class="map-field">Gancho Final / Nota do Narrador
        <input type="text" id="rcNote" class="init-input" maxlength="160" placeholder="E agora, com o céu dividido em dois mundos..." value="${esc(prev.note || "")}" />
      </label>
    `;

    wrap.querySelector("#rcAutoFillBtn").addEventListener("click", () => {
      const logs = (G.state.feedLogs || []).slice(0, 6).map((l) => l.summary).filter(Boolean);
      if (!logs.length) return G.showToast("Feed ainda vazio — escreva seus destaques manualmente.");
      wrap.querySelector("#rcBullets").value = logs.join("\n");
    });

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Abertura de Sessão • Estilo HQ Marvel",
      title: "ANTERIORMENTE EM GUERRAS SECRETAS",
      description: "Exibe uma página de abertura cinematográfica na tela de todos os jogadores conectados.",
      customEl: wrap,
      actions: [
        {
          label: "🎬 Disparar Recap para Todos",
          onClick: async () => {
            const issue = (wrap.querySelector("#rcIssue").value || "").trim() || "EDIÇÃO ATUAL";
            const title = (wrap.querySelector("#rcTitle").value || "").trim() || "GUERRAS SECRETAS";
            const bullets = (wrap.querySelector("#rcBullets").value || "")
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 6);
            const note = (wrap.querySelector("#rcNote").value || "").trim();
            const recap = {
              id: `rc_${Date.now().toString(36)}`,
              issue,
              title,
              bullets,
              note,
              by: G.state.sessionDisplayName || "Mestre",
              at: Date.now()
            };
            V.lastRecapAt = recap.at;
            await persistDirector({ recap });
            G.closeModal();
            showRecapOverlay(recap);
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     11. BARRA DE MACROS DO MESTRE (GM HOTBAR — #5)
     ------------------------------------------------------------------------ */
  function renderGmDock() {
    const dock = document.getElementById("gmDirectorDock");
    if (!dock) return;
    const show = isGM() && G.state.activeView !== "login";
    dock.classList.toggle("view-hidden", !show);
    if (!show) return;

    dock.classList.toggle("is-collapsed", V.dockCollapsed);
    const pauseBtn = dock.querySelector("[data-gm-macro='pause']");
    if (pauseBtn) {
      pauseBtn.classList.toggle("is-active", isPaused());
      pauseBtn.innerHTML = isPaused() ? "<span>▶</span><small>Retomar</small>" : "<span>⏸</span><small>Pausar</small>";
    }
    const toggleBtn = dock.querySelector("#gmDockToggleBtn");
    if (toggleBtn) {
      toggleBtn.textContent = V.dockCollapsed ? "⚔ Macros ▴" : "▾";
      toggleBtn.title = V.dockCollapsed ? "Expandir Barra do Mestre" : "Recolher Barra do Mestre";
    }
  }

  function bindGmDock() {
    const dock = document.getElementById("gmDirectorDock");
    if (!dock) return;
    dock.addEventListener("click", (e) => {
      const tog = e.target.closest("#gmDockToggleBtn");
      if (tog) {
        V.dockCollapsed = !V.dockCollapsed;
        localStorage.setItem(DOCK_COLLAPSE_KEY, V.dockCollapsed ? "1" : "0");
        renderGmDock();
        return;
      }
      const btn = e.target.closest("[data-gm-macro]");
      if (!btn || !isGM()) return;
      const m = btn.dataset.gmMacro;
      if (m === "roll-req") openRequestRollModal();
      else if (m === "whisper") openWhisperModal();
      else if (m === "pull") openPullModal();
      else if (m === "pause") togglePause();
      else if (m === "clock") openClockModal();
      else if (m === "mass") openMassActionModal();
      else if (m === "recap") openRecapModal();
      else if (m === "splash" && window.GrimorioCampaign) window.GrimorioCampaign.openSplashModal();
    });

    const resumeBtn = document.getElementById("vttPauseResumeBtn");
    if (resumeBtn) resumeBtn.addEventListener("click", () => togglePause());

    // Atalho Alt+P para Pausar/Retomar Mesa (exclusivo do Mestre)
    document.addEventListener("keydown", (e) => {
      if (!isGM() || G.state.activeView === "login") return;
      if (e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        togglePause();
      }
    });
  }

  /* ------------------------------------------------------------------------
     12. BANNER CINEMATOGRÁFICO DE TURNO (#8)
     ------------------------------------------------------------------------ */
  function showCinematicTurnBanner({ name, charId = "", round = 1, isMyTurn = false } = {}) {
    const banner = document.getElementById("yourTurnBanner");
    if (!banner) return;
    const portraitUrl = charId && G.resolvedAssets && G.resolvedAssets.portraits ? G.resolvedAssets.portraits[charId] : "";
    const def = charId ? G.CHARACTERS[charId] : null;
    const initials = (name || "?").slice(0, 2).toUpperCase();

    banner.className = `your-turn-banner${isMyTurn ? " is-mine" : " is-other"}`;
    banner.innerHTML = `
      <div class="yt-portrait-box">
        ${portraitUrl ? `<img src="${esc(portraitUrl)}" alt="" />` : `<span>${esc(initials)}</span>`}
      </div>
      <div class="yt-copy">
        <div class="yt-title">${isMyTurn ? "⚡ SEU TURNO DE AGIR!" : "▸ TURNO ATUAL"}</div>
        <div class="yt-hero">${esc((def && def.firstName) || name || "Combatente")}</div>
        <div class="yt-sub">Rodada ${round} • Marvel Multiverse d616</div>
      </div>
    `;
    banner.classList.remove("view-hidden");
    if (isMyTurn) sfx("turn");
  }

  /* ------------------------------------------------------------------------
     13. EVENTOS & INICIALIZAÇÃO
     ------------------------------------------------------------------------ */
  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:view", () => {
    renderPauseRibbon();
    renderClockWidget();
    renderRollRequestPopup();
    renderGmDock();
    syncWeatherEngine();
  });
  window.addEventListener("resize", () => {
    if (G.state.activeView === "map" && V.data.weather && V.data.weather.type !== "none") {
      syncWeatherEngine();
    }
  });

  bindGmDock();

  try {
    const cached = localStorage.getItem(LOCAL_KEY);
    if (cached) applyRemoteDirector(JSON.parse(cached), false);
  } catch (e) {}

  window.GrimorioDirector = {
    WEATHER_PRESETS,
    isPaused,
    togglePause,
    openPullModal,
    openRequestRollModal,
    openWhisperModal,
    openMassActionModal,
    openQuickDamageModal,
    openClockModal,
    openRecapModal,
    triggerComicCallout,
    notifyTokenVitalDelta,
    showCinematicTurnBanner,
    setWeather,
    getWeather: () => (V.data.weather && V.data.weather.type) || "none"
  };

  renderPauseRibbon();
  renderClockWidget();
  renderRollRequestPopup();
  renderGmDock();
  if (cloudOn()) attachListeners();
})();
