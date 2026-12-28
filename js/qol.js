/* ==========================================================================
   QUALIDADE DE VIDA — AÇÕES DO TURNO, DESCANSO & BUSCA GLOBAL (Ctrl+K)
   --------------------------------------------------------------------------
   • Rastreador de Ações do Turno (Padrão · Mov. · Reação) com reset automático
     ao virar o turno/rodada na Iniciativa (0 escritas extras no Firestore).
   • Descanso Curto / Longo em 1 clique (na Ficha e no Escudo do Mestre).
   • Paleta de Busca Rápida Global (Ctrl+K) pesquisando Compêndio (806 itens),
     Heróis, Atributos (rolar direto), Cenas e Ações da Mesa.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) return;

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const isGM = () => G.state.sessionRole === "gm";

  /* ------------------------------------------------------------------------
     1. RASTREADOR DE AÇÕES DO TURNO (Padrão · Mov. · Reação)
     ------------------------------------------------------------------------ */
  const turnActions = {}; // { charId: { standard: bool, move: bool, reaction: bool } }
  let lastTurnKey = "";

  function getActionsFor(charId) {
    if (!turnActions[charId]) {
      turnActions[charId] = { standard: false, move: false, reaction: false };
    }
    return turnActions[charId];
  }

  function renderTurnActions() {
    const bar = document.getElementById("sheetActionBar");
    if (!bar) return;
    const cid = G.state.activeCharId || "loki";
    const st = getActionsFor(cid);
    bar.querySelectorAll("[data-act-slot]").forEach((btn) => {
      const k = btn.dataset.actSlot;
      const spent = Boolean(st[k]);
      btn.classList.toggle("is-spent", spent);
      btn.setAttribute("aria-pressed", spent ? "true" : "false");
    });
  }

  function resetAllTurnActions() {
    Object.keys(turnActions).forEach((cid) => {
      turnActions[cid] = { standard: false, move: false, reaction: false };
    });
    renderTurnActions();
  }

  const actionBar = document.getElementById("sheetActionBar");
  if (actionBar) {
    actionBar.querySelectorAll("[data-act-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cid = G.state.activeCharId || "loki";
        const st = getActionsFor(cid);
        const k = btn.dataset.actSlot;
        st[k] = !st[k];
        sfx("click");
        renderTurnActions();
      });
    });
  }

  document.addEventListener("grimorio:initiative", () => {
    const key = `${G.state.gmRound || 1}:${G.state.gmTurnIndex || 0}`;
    if (lastTurnKey && key !== lastTurnKey) {
      resetAllTurnActions();
    }
    lastTurnKey = key;
  });

  document.addEventListener("grimorio:view", (e) => {
    if (e.detail && e.detail.view === "sheet") renderTurnActions();
  });

  /* ------------------------------------------------------------------------
     2. DESCANSO CURTO / LONGO (FICHA & GRUPO NO MESTRE)
     ------------------------------------------------------------------------ */
  function applyRestToChar(charId, kind) {
    const c = G.charStates[charId];
    const def = G.CHARACTERS[charId];
    if (!c || !def) return;
    if (kind === "short") {
      const heal = Math.max(1, c.rank || 4);
      c.saude = Math.min(c.saudeMax, Math.max(0, c.saude) + heal);
      c.focus = Math.min(c.focusMax, Math.max(0, c.focus) + heal);
    } else {
      c.saude = c.saudeMax;
      c.focus = c.focusMax;
      c.karma = Math.max(1, c.rank || 4);
      c.concentrating = false;
    }
    G.syncCharUI(charId, true);
  }

  function openRestModal(targetCharId = null, groupDefault = false) {
    const gm = isGM();
    const cid = targetCharId || G.state.activeCharId || "loki";
    const def = G.CHARACTERS[cid];
    const c = G.charStates[cid];
    if (!def || !c) return;
    if (!gm && G.state.sessionRole !== `player_${cid}`) {
      G.showToast("Você só pode aplicar descanso na sua própria ficha.");
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "rest-modal-box";
    wrap.innerHTML = `
      <div class="rest-options-grid">
        <button type="button" class="audio-preset-card" id="restShortBtn">
          <strong>Descanso Curto (1 hora)</strong>
          <span>Recupera +${c.rank} Saúde e +${c.rank} Focus (taxa padrão 1×Rank/hora).</span>
        </button>
        <button type="button" class="audio-preset-card" id="restLongBtn">
          <strong>Descanso Longo / Nova Sessão</strong>
          <span>Restaura 100% Saúde e Focus, encerra Concentração e redefine Karma para ${c.rank} (= Rank).</span>
        </button>
      </div>
      ${
        gm
          ? `<label class="board-toggle-pill" style="margin-top:8px;">
              <input type="checkbox" id="restAllPartyChk" ${groupDefault ? "checked" : ""} />
              <span>Aplicar para todos os ${G.CHARACTER_IDS.length} heróis da mesa</span>
            </label>`
          : ""
      }
    `;

    const runRest = (kind) => {
      const all = gm && wrap.querySelector("#restAllPartyChk") && wrap.querySelector("#restAllPartyChk").checked;
      const targets = all ? [...G.CHARACTER_IDS] : [cid];
      targets.forEach((id) => applyRestToChar(id, kind));
      resetAllTurnActions();
      sfx("heal");
      G.closeModal();
      const label = kind === "short" ? "Descanso Curto" : "Descanso Longo / Nova Sessão";
      const who = all ? "toda a equipe" : def.fullName;
      G.logSessionEvent("vital", `${label} aplicado em ${who}`, kind === "long" ? "Saúde/Focus 100% e Karma redefinido ao Rank." : "Recuperação de 1×Rank em Saúde e Focus.", gm ? "Mestre" : def.fullName);
      G.showToast(`${label} concluído para ${who}.`);
    };

    wrap.querySelector("#restShortBtn").addEventListener("click", () => runRest("short"));
    wrap.querySelector("#restLongBtn").addEventListener("click", () => runRest("long"));

    G.openModal({
      iconHtml: G.ICONS.heal || G.ICONS.star,
      category: `Recuperação • ${groupDefault && gm ? "Toda a Equipe" : def.fullName}`,
      title: "Descanso",
      description: "Escolha o tipo de descanso conforme as regras do Marvel Multiverse RPG.",
      customEl: wrap,
      actions: []
    });
  }

  const sheetRestBtn = document.getElementById("sheetRestBtn");
  if (sheetRestBtn) sheetRestBtn.addEventListener("click", () => openRestModal(G.state.activeCharId, false));
  const gmGroupRestBtn = document.getElementById("gmGroupRestBtn");
  if (gmGroupRestBtn) gmGroupRestBtn.addEventListener("click", () => openRestModal(null, true));

  /* ------------------------------------------------------------------------
     3. PALETA DE BUSCA RÁPIDA GLOBAL (Ctrl + K)
     ------------------------------------------------------------------------ */
  const palBackdrop = document.getElementById("cmdPaletteBackdrop");
  const palInput = document.getElementById("cmdPaletteInput");
  const palList = document.getElementById("cmdPaletteList");

  let palOpen = false;
  let palItems = [];
  let palActiveIdx = 0;
  let cmpCache = null;

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  async function ensureCompendiumIndex() {
    if (cmpCache) return cmpCache;
    const Cmp = window.GrimorioCompendium;
    if (!Cmp || typeof Cmp.loadCategory !== "function") return [];
    const [powers, traits, tags, items, rules] = await Promise.all([
      Cmp.loadCategory("powers"),
      Cmp.loadCategory("traits"),
      Cmp.loadCategory("tags"),
      Cmp.loadCategory("items"),
      Cmp.loadCategory("rules")
    ]);
    cmpCache = [
      ...powers.map((p) => ({ kind: "Poder", tab: "powers", title: p.name, sub: `${p.set} · P${p.minRank || 1}+ · ${p.cost ? p.cost + "F" : "0F"}`, search: norm(`${p.name} ${p.set} ${p.desc}`), entry: p })),
      ...traits.map((t) => ({ kind: "Traço", tab: "traits", title: `${t.en} (${t.pt})`, sub: t.tag || "Traço", search: norm(`${t.en} ${t.pt} ${t.desc}`), entry: t })),
      ...tags.map((g) => ({ kind: "Tag", tab: "tags", title: `${g.en} (${g.pt})`, sub: g.tag || "Tag", search: norm(`${g.en} ${g.pt} ${g.desc}`), entry: g })),
      ...items.map((it) => ({ kind: "Item", tab: "items", title: it.name, sub: it.cat || "Equipamento", search: norm(`${it.name} ${it.cat} ${it.desc}`), entry: it })),
      ...rules.map((r) => ({ kind: "Regra", tab: "rules", title: r.title, sub: r.cat || "Regras", search: norm(`${r.title} ${r.cat} ${(r.items || []).join(" ")}`), entry: r }))
    ];
    return cmpCache;
  }

  function buildStaticCommands() {
    const cmds = [];
    const gm = isGM();

    // Heróis
    G.CHARACTER_IDS.forEach((cid) => {
      const def = G.CHARACTERS[cid];
      if (!gm && G.state.sessionRole !== `player_${cid}`) return;
      cmds.push({
        kind: "Ficha",
        title: def.fullName,
        sub: `Abrir ficha · Rank ${(G.charStates[cid] && G.charStates[cid].rank) || def.rank}`,
        search: norm(`ficha heroi ${def.fullName} ${def.firstName}`),
        run: () => G.openCharacterSheet(cid)
      });
    });

    // Atributos do herói ativo (rolar direto!)
    const actDef = G.CHARACTERS[G.state.activeCharId];
    if (actDef && Array.isArray(actDef.attributes) && typeof G.openAttributeModal === "function") {
      actDef.attributes.forEach((a) => {
        cmds.push({
          kind: "Rolar",
          title: `${a.label} (+${a.ability})`,
          sub: `Rolar d616 de ${actDef.firstName} · Defesa ${a.defense}`,
          search: norm(`rolar teste atributo ${a.label} ${a.id} d616`),
          run: () => {
            if (G.state.activeView !== "sheet") G.openCharacterSheet(actDef.id);
            G.openAttributeModal(a);
          }
        });
      });
    }

    // Navegação & Ações
    const navs = [
      { title: "Heróis (Menu)", sub: "Ir para galeria de fichas", view: "menu", kw: "menu herois inicio" },
      { title: "Mesa Tática (Grid)", sub: "Abrir grid de batalha", view: "map", kw: "mapa mesa tatica grid tokens" },
      { title: "Mural de Investigação", sub: "Abrir quadro de pistas e imagens", view: "board", kw: "mural pistas imagens quadro" },
      { title: "Compêndio Oficial", sub: "Abrir busca completa (806 registros)", view: "compendium", kw: "compendio poderes regras itens" },
      { title: "Campanha (Sede · Dossiê · Áudio)", sub: "Abrir central da campanha", view: "campaign", kw: "campanha sede hq nave dossie audio trilha" }
    ];
    if (gm) navs.push({ title: "Escudo do Mestre", sub: "Painel de controle da campanha", view: "gm", kw: "mestre escudo gm iniciativa bestiario" });
    navs.forEach((n) => {
      cmds.push({
        kind: "Tela",
        title: n.title,
        sub: n.sub,
        search: norm(`${n.title} ${n.kw}`),
        run: () => G.showView(n.view)
      });
    });

    cmds.push({
      kind: "Ação",
      title: "Descanso (Curto / Longo)",
      sub: "Recuperar Saúde, Focus e Karma",
      search: norm("descanso curto longo curar recuperar karma sessao"),
      run: () => openRestModal(G.state.activeCharId, gm)
    });

    if (window.GrimorioCampaign && window.GrimorioCampaign.openTeamManeuversModal) {
      cmds.push({
        kind: "Ação",
        title: "Manobras de Equipe",
        sub: "Ativar manobra Ofensiva, Defensiva ou Rally",
        search: norm("manobra equipe team maneuver combo"),
        run: () => window.GrimorioCampaign.openTeamManeuversModal()
      });
    }

    if (gm && window.GrimorioCampaign && window.GrimorioCampaign.openSplashModal) {
      cmds.push({
        kind: "Mestre",
        title: "Vinheta de Cena (Nova Edição)",
        sub: "Exibir capa cinematográfica na tela de todos",
        search: norm("vinheta cena edicao ato splash capa anunciar"),
        run: () => window.GrimorioCampaign.openSplashModal()
      });
    }

    return cmds;
  }

  async function refreshPaletteList() {
    if (!palList || !palInput) return;
    const q = norm(palInput.value.trim());
    const statics = buildStaticCommands();
    let results = [];

    if (!q) {
      results = statics.slice(0, 12);
    } else {
      const staticHits = statics.filter((c) => c.search.includes(q));
      const cmp = await ensureCompendiumIndex();
      const cmpHits = cmp
        .filter((c) => c.search.includes(q))
        .slice(0, 14)
        .map((c) => ({
          kind: c.kind,
          title: c.title,
          sub: c.sub,
          run: () => {
            if (window.GrimorioCompendium && window.GrimorioCompendium.openCompendium) {
              window.GrimorioCompendium.openCompendium({ tab: c.tab, search: c.entry.name || c.entry.en || c.entry.title || "" });
            }
          }
        }));
      results = [...staticHits, ...cmpHits].slice(0, 18);
    }

    palItems = results;
    palActiveIdx = Math.min(palActiveIdx, Math.max(0, palItems.length - 1));

    if (!palItems.length) {
      palList.innerHTML = `<div class="cmd-empty">Nenhum resultado para "${esc(palInput.value)}".</div>`;
      return;
    }

    palList.innerHTML = palItems
      .map(
        (it, idx) => `
        <button type="button" class="cmd-item${idx === palActiveIdx ? " active" : ""}" data-cmd-idx="${idx}">
          <span class="cmd-kind">${esc(it.kind)}</span>
          <span class="cmd-main">
            <strong>${esc(it.title)}</strong>
            <small>${esc(it.sub)}</small>
          </span>
        </button>`
      )
      .join("");

    palList.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.cmdIdx);
        executePaletteIdx(idx);
      });
    });
  }

  function executePaletteIdx(idx) {
    const it = palItems[idx];
    if (!it || typeof it.run !== "function") return;
    closePalette();
    sfx("click");
    it.run();
  }

  function openPalette() {
    if (!palBackdrop || !G.state.sessionRole || G.state.activeView === "login") return;
    palOpen = true;
    palActiveIdx = 0;
    palBackdrop.classList.remove("view-hidden");
    if (palInput) {
      palInput.value = "";
      palInput.focus();
    }
    refreshPaletteList();
    ensureCompendiumIndex();
  }

  function closePalette() {
    if (!palBackdrop) return;
    palOpen = false;
    palBackdrop.classList.add("view-hidden");
  }

  if (palInput) {
    palInput.addEventListener("input", () => {
      palActiveIdx = 0;
      refreshPaletteList();
    });
    palInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (palItems.length) {
          palActiveIdx = (palActiveIdx + 1) % palItems.length;
          refreshPaletteList();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (palItems.length) {
          palActiveIdx = (palActiveIdx - 1 + palItems.length) % palItems.length;
          refreshPaletteList();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        executePaletteIdx(palActiveIdx);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closePalette();
      }
    });
  }

  if (palBackdrop) {
    palBackdrop.addEventListener("click", (e) => {
      if (e.target === palBackdrop) closePalette();
    });
  }

  const shellSearchBtn = document.getElementById("shellSearchBtn");
  if (shellSearchBtn) shellSearchBtn.addEventListener("click", openPalette);

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      if (!G.state.sessionRole || G.state.activeView === "login") return;
      e.preventDefault();
      if (palOpen) closePalette();
      else openPalette();
    } else if (e.key === "Escape" && palOpen) {
      closePalette();
    }
  });

  window.GrimorioQoL = {
    openRestModal,
    openPalette,
    closePalette,
    resetAllTurnActions
  };
})();
