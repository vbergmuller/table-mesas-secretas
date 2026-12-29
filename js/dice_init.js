/* ==========================================================================
   SISTEMA DE ROLAGEM d616 (DADO MARVEL) + RASTREADOR DE INICIATIVA & LOG
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (./js/core.js) e usa window.GrimorioSfx.
   • Mecânica oficial Marvel Multiverse RPG (d616):
       - 3d6 com Dado Marvel no meio (1 = 6 + Fantastic Success; 6-1-6 = Ultimate Fantastic).
       - Múltiplas Edges e Troubles que se cancelam 1-a-1 (net = edges - troubles),
         com destaque visual de cada dado descartado vs. mantido.
       - Animação leve em CSS/JS no overlay tático na tela (#diceOverlay).
   • Rastreador de Iniciativa completo sincronizado entre Mestre e jogadores:
       - Rolagem automática d616 + modificador, desempate por modificador,
         alerta de empate persistente, Turno Anterior/Próximo, Rodada automática,
         reordenação manual (↑/↓ e drag), condições rápidas, Limpar Combate,
         barra sincronizada para jogadores + aviso visual "SEU TURNO".
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Dados & Iniciativa: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);

  const QUICK_CONDITIONS = [
    { id: "Concentrating", label: "Concentrating" },
    { id: "Stunned", label: "Stunned" },
    { id: "Prone", label: "Prone" },
    { id: "Pinned", label: "Pinned" },
    { id: "Blinded", label: "Blinded" },
    { id: "Trouble", label: "Trouble" }
  ];

  const D = {
    overlayTimer: null,
    rollAnimFrame: null,
    turnBannerTimer: null,
    lastTurnKey: "",
    drawerOpen: false,
    drawerTab: "init", // "init" | "log" | "roller"
    dragInitId: null,
    quickMod: 0,
    quickEdges: 0,
    quickTroubles: 0
  };

  /* ------------------------------------------------------------------------
     1. MOTOR OFICIAL d616 (DADO MARVEL + MÚLTIPLAS EDGES / TROUBLES)
     ------------------------------------------------------------------------ */
  function effVal(val, idx) {
    // No dado do meio (índice 1 = Dado Marvel), o valor 1 vale 6!
    return idx === 1 && val === 1 ? 6 : val;
  }

  function rollD616(bonus = 0, modeOrOpts = "normal") {
    let edges = 0;
    let troubles = 0;
    if (typeof modeOrOpts === "string") {
      if (modeOrOpts === "edge") edges = 1;
      else if (modeOrOpts === "trouble") troubles = 1;
    } else if (modeOrOpts && typeof modeOrOpts === "object") {
      edges = Math.max(0, Math.min(3, parseInt(modeOrOpts.edges, 10) || 0));
      troubles = Math.max(0, Math.min(3, parseInt(modeOrOpts.troubles, 10) || 0));
    }

    const net = edges - troubles; // Cancelamento 1-para-1 oficial do d616
    const raw = [
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1
    ];
    const vals = [...raw];
    const rerolls = []; // { idx, oldVal, newVal, keptNew, kind }
    const usedIdx = new Set();

    if (net > 0) {
      // Edge: rerrola os menores dados (até 1 rerrolagem por dado), mantendo o melhor resultado
      for (let step = 0; step < Math.min(3, net); step++) {
        let pickIdx = -1;
        let pickScore = Infinity;
        for (let i = 0; i < 3; i++) {
          if (usedIdx.has(i)) continue;
          // Nunca desperdiça Edge rerrolando um 1 no Dado Marvel (já é 6 + Fantastic!)
          const sc = i === 1 && vals[i] === 1 ? 99 : effVal(vals[i], i);
          if (sc < pickScore) {
            pickScore = sc;
            pickIdx = i;
          }
        }
        if (pickIdx < 0 || pickScore >= 6) break;
        usedIdx.add(pickIdx);
        const oldVal = vals[pickIdx];
        const newVal = Math.floor(Math.random() * 6) + 1;
        const oldEff = effVal(oldVal, pickIdx);
        const newEff = effVal(newVal, pickIdx);
        const keptNew =
          newEff > oldEff || (pickIdx === 1 && newVal === 1 && oldVal !== 1);
        if (keptNew) vals[pickIdx] = newVal;
        rerolls.push({ idx: pickIdx, oldVal, newVal, keptNew, kind: "edge" });
      }
    } else if (net < 0) {
      // Trouble: rerrola os maiores dados (priorizando quebrar um Fantastic no Dado Marvel!), mantendo o pior resultado
      for (let step = 0; step < Math.min(3, Math.abs(net)); step++) {
        let pickIdx = -1;
        let pickScore = -Infinity;
        for (let i = 0; i < 3; i++) {
          if (usedIdx.has(i)) continue;
          const sc = i === 1 && vals[i] === 1 ? 7 : effVal(vals[i], i);
          if (sc > pickScore) {
            pickScore = sc;
            pickIdx = i;
          }
        }
        if (pickIdx < 0 || pickScore <= 1) break;
        usedIdx.add(pickIdx);
        const oldVal = vals[pickIdx];
        const newVal = Math.floor(Math.random() * 6) + 1;
        const oldEff = effVal(oldVal, pickIdx);
        const newEff = effVal(newVal, pickIdx);
        const keptNew =
          newEff < oldEff || (pickIdx === 1 && oldVal === 1 && newVal !== 1);
        if (keptNew) vals[pickIdx] = newVal;
        rerolls.push({ idx: pickIdx, oldVal, newVal, keptNew, kind: "trouble" });
      }
    }

    const [d1, marvel, d3] = vals;
    const isFantastic = marvel === 1;
    const isUltimateFantastic = d1 === 6 && marvel === 1 && d3 === 6;
    const marvelScore = isFantastic ? 6 : marvel;
    const safeBonus = Number(bonus) || 0;
    const total = d1 + marvelScore + d3 + safeBonus;

    let extraNote = "";
    if (edges > 0 || troubles > 0) {
      if (net === 0) extraNote = ` (${edges}E/${troubles}T cancelados)`;
      else if (net > 0) extraNote = ` (${net} ${net === 1 ? "Edge" : "Edges"})`;
      else extraNote = ` (${Math.abs(net)} ${Math.abs(net) === 1 ? "Trouble" : "Troubles"})`;
    }

    return {
      d1,
      marvel,
      d3,
      raw,
      rerolls,
      edges,
      troubles,
      net,
      bonus: safeBonus,
      marvelScore,
      isFantastic,
      isUltimateFantastic,
      total,
      extraNote,
      formula: `[${d1}] + [${isFantastic ? "M(6)" : marvel}] + [${d3}] ${safeBonus >= 0 ? "+" : "−"} [${Math.abs(safeBonus)}] = ${total}`
    };
  }

  /* ------------------------------------------------------------------------
     2. OVERLAY TÁTICO ANIMADO DE ROLAGEM d616 NA TELA (#diceOverlay)
     ------------------------------------------------------------------------ */
  function dieLabel(val, isMarvel) {
    return isMarvel && val === 1 ? "M" : String(val);
  }

  function showRollOverlay(res, { actor = "", title = "Teste d616", secret = false, damageText = "" } = {}) {
    const overlay = document.getElementById("diceOverlay");
    if (!overlay || !res) return;

    if (D.overlayTimer) clearTimeout(D.overlayTimer);
    if (D.rollAnimFrame) clearInterval(D.rollAnimFrame);

    overlay.classList.remove("view-hidden", "is-fantastic", "is-ultimate", "is-settled");
    overlay.classList.add("is-rolling");

    const titleEl = document.getElementById("diceOvTitle");
    const actorEl = document.getElementById("diceOvActor");
    const badgeEl = document.getElementById("diceOvBadge");
    const calcEl = document.getElementById("diceOvCalc");
    const rerollEl = document.getElementById("diceOvRerolls");
    const d1El = document.getElementById("diceOvD1");
    const dMEl = document.getElementById("diceOvDM");
    const d3El = document.getElementById("diceOvD3");

    actorEl.textContent = (actor || "Mesa").toUpperCase() + (secret ? " • OCULTO" : "");
    titleEl.textContent = title;
    badgeEl.innerHTML = `<span class="dov-rolling-tag">ROLANDO d616...</span>`;
    calcEl.innerHTML = `<span class="dov-calc-pending">Calculando resultado...</span>`;
    rerollEl.innerHTML = "";
    rerollEl.classList.add("view-hidden");

    [d1El, dMEl, d3El].forEach((el) => {
      el.classList.remove("is-marvel-m", "is-rerolled-edge", "is-rerolled-trouble", "is-settled");
    });

    // Animação rápida e leve (cicla números por ~440ms antes de travar)
    let ticks = 0;
    const maxTicks = 8;
    D.rollAnimFrame = setInterval(() => {
      ticks += 1;
      const r1 = Math.floor(Math.random() * 6) + 1;
      const rM = Math.floor(Math.random() * 6) + 1;
      const r3 = Math.floor(Math.random() * 6) + 1;
      d1El.textContent = String(r1);
      dMEl.textContent = rM === 1 ? "M" : String(rM);
      d3El.textContent = String(r3);

      if (ticks >= maxTicks) {
        clearInterval(D.rollAnimFrame);
        D.rollAnimFrame = null;

        // Trava nos valores reais
        d1El.textContent = dieLabel(res.d1, false);
        dMEl.textContent = dieLabel(res.marvel, true);
        d3El.textContent = dieLabel(res.d3, false);

        overlay.classList.remove("is-rolling");
        overlay.classList.add("is-settled");
        if (res.isFantastic) {
          overlay.classList.add("is-fantastic");
          dMEl.classList.add("is-marvel-m");
          if (window.GrimorioComicsBg && typeof window.GrimorioComicsBg.pulse === "function") {
            window.GrimorioComicsBg.pulse(res.isUltimateFantastic ? "ultimate" : "fantastic");
          }
          if (window.GrimorioDirector && typeof window.GrimorioDirector.triggerComicCallout === "function") {
            window.GrimorioDirector.triggerComicCallout(
              res.isUltimateFantastic ? "ULTIMATE FANTASTIC!" : "FANTASTIC!",
              `${actor || "Herói"} • ${title} (${res.total})`,
              res.isUltimateFantastic ? "crimson" : "gold",
              false
            );
          }
          const sh = document.getElementById("sheetStage");
          if (sh && !sh.classList.contains("view-hidden")) {
            sh.classList.remove("is-fantastic-flash");
            void sh.offsetWidth;
            sh.classList.add("is-fantastic-flash");
            setTimeout(() => sh.classList.remove("is-fantastic-flash"), 560);
          }
        }
        if (res.isUltimateFantastic) {
          overlay.classList.add("is-ultimate");
        }

        // Destaca dados rerrolados por Edge / Trouble
        const dieEls = [d1El, dMEl, d3El];
        (res.rerolls || []).forEach((rr) => {
          const el = dieEls[rr.idx];
          if (el) el.classList.add(rr.kind === "edge" ? "is-rerolled-edge" : "is-rerolled-trouble");
        });

        if (res.isUltimateFantastic) {
          badgeEl.innerHTML = `<span class="dov-badge-ultimate">✦ ULTIMATE FANTASTIC! (6-M-6)</span>`;
        } else if (res.isFantastic) {
          badgeEl.innerHTML = `<span class="dov-badge-fantastic">★ FANTASTIC! (M = 6)</span>`;
        } else {
          badgeEl.innerHTML = `<span class="dov-badge-normal">RESULTADO d616</span>`;
        }

        const sign = res.bonus >= 0 ? "+" : "−";
        calcEl.innerHTML = `
          <span class="dov-eq">[${res.d1}] + [${res.isFantastic ? "M(6)" : res.marvel}] + [${res.d3}] ${sign} [${Math.abs(res.bonus)}] =</span>
          <strong class="dov-total">${res.total}</strong>
          ${damageText ? `<span class="dov-dmg-pill">${esc(damageText)}</span>` : ""}
        `;

        if (res.rerolls && res.rerolls.length) {
          rerollEl.classList.remove("view-hidden");
          rerollEl.innerHTML = res.rerolls
            .map((rr) => {
              const name = rr.idx === 1 ? "Marvel" : `D${rr.idx + 1}`;
              const oldTxt = dieLabel(rr.oldVal, rr.idx === 1);
              const newTxt = dieLabel(rr.newVal, rr.idx === 1);
              const kept = rr.keptNew ? newTxt : oldTxt;
              const disc = rr.keptNew ? oldTxt : newTxt;
              const cls = rr.kind === "edge" ? "is-edge" : "is-trouble";
              return `<span class="dov-rr-chip ${cls}">${rr.kind === "edge" ? "Edge" : "Trouble"} (${name}): <del>${disc}</del> → <strong>${kept}</strong></span>`;
            })
            .join("");
        } else if (res.extraNote) {
          rerollEl.classList.remove("view-hidden");
          rerollEl.innerHTML = `<span class="dov-rr-chip">${esc(res.extraNote.trim())}</span>`;
        }
      }
    }, 52);

    D.overlayTimer = setTimeout(() => {
      overlay.classList.add("view-hidden");
    }, 5400);
  }

  /* Helper para montar widget de Edge/Trouble com contagem (0..3) nos modais */
  function createEdgeTroubleControl({ initialEdges = 0, initialTroubles = 0, onChange = null } = {}) {
    let edges = initialEdges;
    let troubles = initialTroubles;

    const el = document.createElement("div");
    el.className = "et-control-bar";

    function render() {
      const net = edges - troubles;
      const summary =
        net === 0
          ? edges > 0
            ? `Cancelado (${edges}E / ${troubles}T → Normal)`
            : "Normal"
          : net > 0
            ? `+${net} ${net === 1 ? "Edge" : "Edges"} (rerrola menor)`
            : `${Math.abs(net)} ${Math.abs(net) === 1 ? "Trouble" : "Troubles"} (rerrola maior)`;
      const sumCls = net > 0 ? "is-edge" : net < 0 ? "is-trouble" : "";

      el.innerHTML = `
        <div class="et-stepper is-edge">
          <span class="et-lbl">EDGE</span>
          <button type="button" class="et-btn" data-et="e-">−</button>
          <strong class="et-val">${edges}</strong>
          <button type="button" class="et-btn" data-et="e+">+</button>
        </div>
        <div class="et-summary ${sumCls}">${summary}</div>
        <div class="et-stepper is-trouble">
          <span class="et-lbl">TROUBLE</span>
          <button type="button" class="et-btn" data-et="t-">−</button>
          <strong class="et-val">${troubles}</strong>
          <button type="button" class="et-btn" data-et="t+">+</button>
        </div>
      `;

      el.querySelectorAll("[data-et]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.dataset.et;
          if (act === "e-") edges = Math.max(0, edges - 1);
          if (act === "e+") edges = Math.min(3, edges + 1);
          if (act === "t-") troubles = Math.max(0, troubles - 1);
          if (act === "t+") troubles = Math.min(3, troubles + 1);
          render();
          if (typeof onChange === "function") onChange({ edges, troubles, net: edges - troubles });
        });
      });
    }

    render();
    return {
      el,
      getValue: () => ({ edges, troubles, net: edges - troubles }),
      reset: () => {
        edges = 0;
        troubles = 0;
        render();
      }
    };
  }

  /* Helper para renderizar o bloco de resultado d616 dentro de modais */
  function renderDiceResultHtml(res, labelPrefix = "Acerto") {
    const sign = res.bonus >= 0 ? "+" : "−";
    const rrMap = {};
    (res.rerolls || []).forEach((r) => {
      rrMap[r.idx] = r;
    });

    function chip(val, idx, isMarvel) {
      const rr = rrMap[idx];
      const cls = [
        "die-chip",
        isMarvel ? "marvel-die" : "",
        isMarvel && val === 1 ? "is-marvel-m" : "",
        rr ? (rr.kind === "edge" ? "is-rerolled-edge" : "is-rerolled-trouble") : ""
      ]
        .filter(Boolean)
        .join(" ");
      const disc = rr ? (rr.keptNew ? rr.oldVal : rr.newVal) : null;
      const discHtml = disc != null ? `<span class="die-discarded">${dieLabel(disc, isMarvel)}</span>` : "";
      return `<div class="${cls}" title="${isMarvel ? "Dado Marvel (1 = 6 + Fantastic)" : `Dado ${idx + 1}`}">${dieLabel(val, isMarvel)}${discHtml}</div>`;
    }

    const badgeHtml = res.isUltimateFantastic
      ? `<span class="roll-fantastic-tag is-ultimate">✦ ULTIMATE FANTASTIC!</span>`
      : res.isFantastic
        ? `<span class="roll-fantastic-tag">★ FANTASTIC!</span>`
        : "";

    return `
      <div class="dice-row">
        ${chip(res.d1, 0, false)}
        ${chip(res.marvel, 1, true)}
        ${chip(res.d3, 2, false)}
      </div>
      <div class="roll-total-line">
        ${esc(labelPrefix)} ([${res.d1}] + [${res.isFantastic ? "M(6)" : res.marvel}] + [${res.d3}] ${sign} [${Math.abs(res.bonus)}]): <strong>${res.total}</strong>
        ${badgeHtml}
        ${res.extraNote ? `<span style="color:var(--text-muted);font-size:11px;">${esc(res.extraNote)}</span>` : ""}
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     3. SISTEMA DE INICIATIVA COMPLETO (DESEMPATE, RODADAS, CONDIÇÕES, REORDENAÇÃO)
     ------------------------------------------------------------------------ */
  function isGM() {
    return G.state.sessionRole === "gm";
  }

  function myCharId() {
    const r = G.state.sessionRole || "";
    return r.startsWith("player_") ? r.slice(7) : null;
  }

  function getCharInitMod(charId) {
    const def = G.CHARACTERS[charId];
    if (!def || !Array.isArray(def.attributes)) return 0;
    const vig = def.attributes.find((a) => a.id === "vigilance");
    return vig ? Number(vig.ability) || 0 : 0;
  }

  function normalizeInitEntry(item) {
    const charId =
      item.charId ||
      (item.id === "init_loki" ? "loki" : item.id === "init_ciclope" ? "ciclope" : item.id === "init_wanda" ? "wanda" : "");
    const defaultMod = charId ? getCharInitMod(charId) : 0;
    return {
      id: String(item.id || `init_${Date.now()}`),
      name: String(item.name || "Combatente").slice(0, 44),
      charId,
      init: Number(item.init) || 0,
      mod: item.mod != null ? Number(item.mod) || 0 : defaultMod,
      hp: item.hp != null ? Number(item.hp) : 60,
      isFantastic: Boolean(item.isFantastic),
      conditions: Array.isArray(item.conditions) ? item.conditions.filter((c) => typeof c === "string") : [],
      manualOrder: typeof item.manualOrder === "number" ? item.manualOrder : null
    };
  }

  // Ordenação oficial: manualOrder (se o Mestre reordenou) -> maior init -> maior mod -> nome
  function getSortedInitiative() {
    const list = (G.state.gmInitiative || []).map(normalizeInitEntry);
    const hasManual = list.some((x) => x.manualOrder != null);
    list.sort((a, b) => {
      if (hasManual && a.manualOrder != null && b.manualOrder != null && a.manualOrder !== b.manualOrder) {
        return a.manualOrder - b.manualOrder;
      }
      if (b.init !== a.init) return b.init - a.init;
      if (b.mod !== a.mod) return b.mod - a.mod;
      return a.name.localeCompare(b.name);
    });
    // Marca empates persistentes (mesmo total E mesmo modificador)
    for (let i = 0; i < list.length; i++) {
      const prev = list[i - 1];
      const next = list[i + 1];
      list[i].isTied =
        (prev && prev.init === list[i].init && prev.mod === list[i].mod) ||
        (next && next.init === list[i].init && next.mod === list[i].mod);
    }
    return list;
  }

  function syncInitListToState(list) {
    G.state.gmInitiative = list;
    G.renderGmInitiative();
    G.pushGmStateToCloud();
  }

  function rollInitiativeForHero(charId, opts = { edges: 0, troubles: 0 }) {
    const def = G.CHARACTERS[charId];
    const c = G.charStates[charId];
    if (!def || !c) return null;
    const mod = getCharInitMod(charId);
    const res = G.roll3d6WithMode(mod, opts, { actor: def.fullName, title: "Iniciativa (d616)" });

    const id = `init_${charId}`;
    const list = (G.state.gmInitiative || []).map(normalizeInitEntry);
    const idx = list.findIndex((i) => i.id === id || i.charId === charId);
    const entry = {
      id,
      name: def.fullName,
      charId,
      init: res.total,
      mod,
      hp: c.saude,
      isFantastic: res.isFantastic,
      conditions: idx >= 0 ? list[idx].conditions : [],
      manualOrder: null
    };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);

    // Reseta ordens manuais para reordenar pela nova rolagem
    list.forEach((x) => { x.manualOrder = null; });
    syncInitListToState(list);

    G.logSessionEvent(
      "roll",
      `${def.fullName} rolou Iniciativa: ${res.total}${res.isUltimateFantastic ? " ✦ ULTIMATE!" : res.isFantastic ? " ★ FANTASTIC!" : ""}`,
      `Dados: ${res.formula}${res.extraNote} | Mod. Iniciativa: +${mod}`,
      def.fullName
    );
    return res;
  }

  function rollAllHeroesInitiative() {
    if (!isGM()) return;
    const list = (G.state.gmInitiative || []).map(normalizeInitEntry);
    G.CHARACTER_IDS.forEach((charId) => {
      const def = G.CHARACTERS[charId];
      const c = G.charStates[charId];
      const mod = getCharInitMod(charId);
      const res = rollD616(mod, "normal");
      const id = `init_${charId}`;
      const idx = list.findIndex((i) => i.id === id || i.charId === charId);
      const entry = {
        id,
        name: def.fullName,
        charId,
        init: res.total,
        mod,
        hp: c.saude,
        isFantastic: res.isFantastic,
        conditions: idx >= 0 ? list[idx].conditions : [],
        manualOrder: null
      };
      if (idx >= 0) list[idx] = entry;
      else list.push(entry);
    });
    list.forEach((x) => { x.manualOrder = null; });
    G.state.gmTurnIndex = 0;
    syncInitListToState(list);
    sfx("dice");
    G.showToast("Iniciativa rolada para todos os heróis!");
  }

  function stepTurn(delta) {
    const sorted = getSortedInitiative();
    if (!sorted.length) return;
    let idx = (G.state.gmTurnIndex || 0) + delta;
    if (idx >= sorted.length) {
      idx = 0;
      G.state.gmRound = (G.state.gmRound || 1) + 1;
    } else if (idx < 0) {
      if ((G.state.gmRound || 1) > 1) {
        G.state.gmRound -= 1;
        idx = sorted.length - 1;
      } else {
        idx = 0;
      }
    }
    G.state.gmTurnIndex = idx;
    sfx("turn");
    G.renderGmInitiative();
    G.pushGmStateToCloud();
  }

  function moveInitItem(id, dir) {
    if (!isGM()) return;
    const sorted = getSortedInitiative();
    const idx = sorted.findIndex((x) => x.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return;
    const [moved] = sorted.splice(idx, 1);
    sorted.splice(targetIdx, 0, moved);
    sorted.forEach((x, i) => { x.manualOrder = i; });
    syncInitListToState(sorted);
  }

  function reorderInitByDrag(fromId, toId) {
    if (!isGM() || !fromId || !toId || fromId === toId) return;
    const sorted = getSortedInitiative();
    const fromIdx = sorted.findIndex((x) => x.id === fromId);
    const toIdx = sorted.findIndex((x) => x.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = sorted.splice(fromIdx, 1);
    sorted.splice(toIdx, 0, moved);
    sorted.forEach((x, i) => { x.manualOrder = i; });
    syncInitListToState(sorted);
  }

  function toggleInitCondition(id, condId) {
    if (!isGM()) return;
    const list = (G.state.gmInitiative || []).map(normalizeInitEntry);
    const item = list.find((x) => x.id === id);
    if (!item) return;
    if (item.conditions.includes(condId)) {
      item.conditions = item.conditions.filter((c) => c !== condId);
    } else {
      item.conditions.push(condId);
    }
    syncInitListToState(list);
  }

  function clearCombatInitiative() {
    if (!isGM()) return;
    if (!window.confirm("Limpar todo o rastreador de combate e voltar para a Rodada 1?")) return;
    G.state.gmInitiative = [];
    G.state.gmRound = 1;
    G.state.gmTurnIndex = 0;
    G.renderGmInitiative();
    G.pushGmStateToCloud();
    sfx("delete");
    G.logSessionEvent("system", "Combate encerrado — Iniciativa limpa para nova cena", "Escudo do Mestre", "Mestre");
    G.showToast("Combate limpo! Rodada resetada para 1.");
  }

  /* ------------------------------------------------------------------------
     4. RENDERIZAÇÃO DO RASTREADOR NO ESCUDO DO MESTRE + DRAWER GLOBAL
     ------------------------------------------------------------------------ */
  function buildInitListHtml(sorted, safeIdx, allowGmControls) {
    if (!sorted.length) {
      return `<div class="bst-empty">Fila de iniciativa vazia.<br />Clique em <strong>⚡ Rolar Iniciativa</strong> ou adicione combatentes.</div>`;
    }
    const mine = myCharId();
    return sorted
      .map((item, idx) => {
        const isCurrent = idx === safeIdx;
        const isMine = Boolean(mine && item.charId === mine);
        const liveHp = item.charId && G.charStates[item.charId] ? G.charStates[item.charId].saude : item.hp;
        const liveConc = item.charId && G.charStates[item.charId] && G.charStates[item.charId].concentrating;
        const conds = [...item.conditions];
        if (liveConc && !conds.includes("Concentrating")) conds.unshift("Concentrating");

        const condChips = allowGmControls
          ? QUICK_CONDITIONS.map((c) => {
              const on = conds.includes(c.id);
              return `<button type="button" class="init-cond-pill${on ? " is-on" : ""}" data-init-cond="${esc(item.id)}" data-cond="${esc(c.id)}">${esc(c.label)}</button>`;
            }).join("")
          : conds.map((c) => `<span class="init-cond-pill is-on">${esc(c)}</span>`).join("");

        return `
          <div class="init-item${isCurrent ? " current-turn" : ""}${isMine ? " is-my-hero" : ""}" data-init-row="${esc(item.id)}" ${allowGmControls ? 'draggable="true"' : ""}>
            <div class="init-item-main">
              <div class="init-score-col">
                <div class="init-score${item.isFantastic ? " is-fantastic" : ""}" title="Total de Iniciativa${item.isFantastic ? " (Fantastic!)" : ""}">${item.init}</div>
                <span class="init-mod-sub">mod ${item.mod >= 0 ? "+" : ""}${item.mod}</span>
              </div>
              <div class="init-info-col">
                <div class="init-name-line">
                  <span class="init-name">${esc(item.name)}</span>
                  ${isCurrent ? `<span class="init-turn-tag">${isMine ? "⚡ SEU TURNO" : "TURNO ATUAL"}</span>` : ""}
                  ${item.isTied ? `<span class="init-tie-tag" title="Empate no total e no modificador! Reordene manualmente.">⚠ EMPATE</span>` : ""}
                </div>
                <div class="init-sub-line">
                  ${allowGmControls || isMine ? `HP: ${liveHp}` : item.charId ? "Herói" : "Combatente"}
                </div>
                ${condChips ? `<div class="init-cond-row">${condChips}</div>` : ""}
              </div>
              ${
                allowGmControls
                  ? `<div class="init-ctrl-col">
                      <button type="button" class="init-mini-act" data-init-up="${esc(item.id)}" title="Subir na ordem">↑</button>
                      <button type="button" class="init-mini-act" data-init-down="${esc(item.id)}" title="Descer na ordem">↓</button>
                      <button type="button" class="init-mini-act is-del" data-remove-init="${esc(item.id)}" title="Remover">×</button>
                    </div>`
                  : ""
              }
            </div>
          </div>`;
      })
      .join("");
  }

  function bindInitListEvents(container, allowGmControls) {
    if (!container) return;

    // Clique duplo em qualquer combatente centraliza o token dele no Grid de Batalha
    container.querySelectorAll("[data-init-row]").forEach((row) => {
      row.title = "Clique duplo para centralizar este token na Mesa Tática";
      row.addEventListener("dblclick", (e) => {
        if (e.target.closest("button")) return;
        const id = row.dataset.initRow;
        const entry = (G.state.gmInitiative || []).find((i) => i.id === id);
        if (!entry) return;
        if (window.GrimorioMap && typeof window.GrimorioMap.focusTokenByName === "function") {
          const ok = window.GrimorioMap.focusTokenByName(entry.name, entry.charId);
          if (!ok) G.showToast(`Nenhum token encontrado no mapa para "${entry.name}".`);
        }
      });
    });

    if (!allowGmControls) return;

    container.querySelectorAll("[data-init-up]").forEach((btn) => {
      btn.addEventListener("click", () => moveInitItem(btn.dataset.initUp, -1));
    });
    container.querySelectorAll("[data-init-down]").forEach((btn) => {
      btn.addEventListener("click", () => moveInitItem(btn.dataset.initDown, 1));
    });
    container.querySelectorAll("[data-remove-init]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.removeInit;
        G.state.gmInitiative = G.state.gmInitiative.filter((i) => i.id !== id);
        G.renderGmInitiative();
        G.pushGmStateToCloud();
      });
    });
    container.querySelectorAll("[data-init-cond]").forEach((btn) => {
      btn.addEventListener("click", () => toggleInitCondition(btn.dataset.initCond, btn.dataset.cond));
    });

    // Drag-and-drop para reordenar
    container.querySelectorAll("[data-init-row]").forEach((row) => {
      row.addEventListener("dragstart", () => {
        D.dragInitId = row.dataset.initRow;
        row.classList.add("is-dragging-init");
      });
      row.addEventListener("dragend", () => {
        D.dragInitId = null;
        row.classList.remove("is-dragging-init");
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
      });
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        reorderInitByDrag(D.dragInitId, row.dataset.initRow);
      });
    });
  }

  function renderEnhancedGmInitiative() {
    const gmInitList = document.getElementById("gmInitList");
    const gmRoundNum = document.getElementById("gmRoundNum");
    const sorted = getSortedInitiative();
    const safeIdx = sorted.length ? ((G.state.gmTurnIndex || 0) % sorted.length + sorted.length) % sorted.length : 0;

    if (gmRoundNum) gmRoundNum.textContent = String(G.state.gmRound || 1);
    if (gmInitList) {
      gmInitList.innerHTML = buildInitListHtml(sorted, safeIdx, true);
      bindInitListEvents(gmInitList, true);
    }

    renderGlobalCombatBar(sorted, safeIdx);
    if (D.drawerOpen) renderDrawerBody();
  }

  /* ------------------------------------------------------------------------
     5. BARRA GLOBAL DE TURNO + AVISO "SEU TURNO" + DRAWER COMPARTILHADO (INICIATIVA / LOG / ROLADOR)
     ------------------------------------------------------------------------ */
  function renderGlobalCombatBar(sorted, safeIdx) {
    const bar = document.getElementById("combatHudBar");
    if (!bar) return;

    const loggedIn = Boolean(G.state.sessionRole);
    bar.classList.toggle("view-hidden", !loggedIn || G.state.activeView === "login");
    if (!loggedIn) return;

    const current = sorted[safeIdx] || null;
    const mine = myCharId();
    const isMyTurn = Boolean(current && mine && current.charId === mine);

    const roundEl = document.getElementById("hudRoundVal");
    const turnEl = document.getElementById("hudTurnName");
    const rollHeroBtn = document.getElementById("hudRollInitBtn");

    if (roundEl) roundEl.textContent = String(G.state.gmRound || 1);
    if (turnEl) {
      turnEl.textContent = current ? current.name : "Sem combate";
    }
    bar.classList.toggle("is-your-turn", isMyTurn);
    if (rollHeroBtn) {
      rollHeroBtn.classList.toggle("view-hidden", !mine);
    }

    // Dispara Banner Cinematográfico com retrato quando o turno mudar
    const turnKey = current ? `${G.state.gmRound}_${current.id}` : "";
    if (turnKey && turnKey !== D.lastTurnKey) {
      const hadPrev = Boolean(D.lastTurnKey);
      D.lastTurnKey = turnKey;
      if (hadPrev && current) {
        triggerYourTurnBanner(current.name, current.charId || "", isMyTurn);
      }
    }
  }

  function triggerYourTurnBanner(charName, charId = "", isMyTurn = true) {
    const banner = document.getElementById("yourTurnBanner");
    if (!banner) return;
    if (window.GrimorioDirector && typeof window.GrimorioDirector.showCinematicTurnBanner === "function") {
      window.GrimorioDirector.showCinematicTurnBanner({
        name: charName,
        charId,
        round: G.state.gmRound || 1,
        isMyTurn
      });
    } else {
      const sub = banner.querySelector(".yt-sub");
      if (sub) sub.textContent = `${charName} • Rodada ${G.state.gmRound || 1}`;
      banner.classList.remove("view-hidden");
      if (isMyTurn) sfx("turn");
    }
    if (D.turnBannerTimer) clearTimeout(D.turnBannerTimer);
    D.turnBannerTimer = setTimeout(() => {
      banner.classList.add("view-hidden");
    }, isMyTurn ? 3400 : 2200);
  }

  function openDrawer(tab) {
    const drawer = document.getElementById("combatDrawer");
    if (!drawer) return;
    if (tab) D.drawerTab = tab;
    D.drawerOpen = true;
    drawer.classList.remove("view-hidden");
    renderDrawerBody();
  }

  function closeDrawer() {
    const drawer = document.getElementById("combatDrawer");
    if (!drawer) return;
    D.drawerOpen = false;
    drawer.classList.add("view-hidden");
  }

  function renderDrawerBody() {
    const drawer = document.getElementById("combatDrawer");
    if (!drawer) return;
    drawer.querySelectorAll("[data-cd-tab]").forEach((b) => b.classList.toggle("active", b.dataset.cdTab === D.drawerTab));
    const body = document.getElementById("combatDrawerBody");
    if (!body) return;

    if (D.drawerTab === "init") {
      const sorted = getSortedInitiative();
      const safeIdx = sorted.length ? ((G.state.gmTurnIndex || 0) % sorted.length + sorted.length) % sorted.length : 0;
      const gm = isGM();
      const mine = myCharId();

      body.innerHTML = `
        <div class="cd-init-top">
          <div class="cd-round-box">RODADA <strong>${G.state.gmRound || 1}</strong></div>
          <div class="cd-turn-btns">
            ${gm ? `<button type="button" class="small-btn" id="cdPrevTurnBtn">◂ Ant.</button>` : ""}
            ${gm ? `<button type="button" class="small-btn accent" id="cdNextTurnBtn">Próx. ▸</button>` : ""}
            ${mine ? `<button type="button" class="small-btn accent" id="cdHeroRollInitBtn">⚡ Rolar Minha Iniciativa</button>` : ""}
            ${gm ? `<button type="button" class="small-btn" id="cdRollAllHeroesBtn">⚡ Heróis</button>` : ""}
          </div>
        </div>
        <div class="cd-init-list" id="cdInitList">${buildInitListHtml(sorted, safeIdx, gm)}</div>
        ${gm ? `<button type="button" class="small-btn danger" id="cdClearCombatBtn" style="width:100%;">🗑 Limpar Combate / Nova Cena</button>` : ""}
      `;

      bindInitListEvents(body.querySelector("#cdInitList"), gm);
      const prevBtn = body.querySelector("#cdPrevTurnBtn");
      const nextBtn = body.querySelector("#cdNextTurnBtn");
      const heroBtn = body.querySelector("#cdHeroRollInitBtn");
      const allBtn = body.querySelector("#cdRollAllHeroesBtn");
      const clrBtn = body.querySelector("#cdClearCombatBtn");
      if (prevBtn) prevBtn.addEventListener("click", () => stepTurn(-1));
      if (nextBtn) nextBtn.addEventListener("click", () => stepTurn(1));
      if (heroBtn && mine) heroBtn.addEventListener("click", () => rollInitiativeForHero(mine));
      if (allBtn) allBtn.addEventListener("click", rollAllHeroesInitiative);
      if (clrBtn) clrBtn.addEventListener("click", clearCombatInitiative);
      return;
    }

    if (D.drawerTab === "log") {
      const logs = (G.state.feedLogs || []).filter((l) => l.type === "roll" || l.type === "power" || l.type === "concentration").slice(0, 35);
      if (!logs.length) {
        body.innerHTML = `<div class="bst-empty">Nenhuma rolagem registrada ainda nesta sessão.</div>`;
        return;
      }
      const gm = isGM();
      body.innerHTML = `<div class="cd-log-list">${logs
        .map((entry) => {
          const ts = new Date(entry.createdAt || Date.now()).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
          const isFant = /FANT[ÁA]STIC|ULTIMATE/i.test(entry.summary || "");
          const txt = `${entry.summary || ""} ${entry.details || ""}`;
          const m = gm ? txt.match(/(?:Dano(?:\s+Final)?[:\s]+|→\s*|causou\s+)(\d+)\s*(Saúde|Health|HP|Focus|Foco)?/i) : null;
          const dVal = m ? parseInt(m[1], 10) : 0;
          const dKind = m && /focus|foco/i.test(m[2] || txt) && !/saúde|health|hp/i.test(m[2] || "") ? "focus" : "health";
          return `
            <div class="feed-entry type-${esc(entry.type || "roll")}${isFant ? " is-log-fantastic" : ""}">
              <div class="feed-entry-top">
                <span class="feed-entry-actor">${esc(entry.actor || "Mesa")}</span>
                <span>${ts}</span>
              </div>
              <div class="feed-entry-summary">${esc(entry.summary || "")}</div>
              ${entry.details ? `<div class="feed-entry-details">${esc(entry.details)}</div>` : ""}
              ${dVal > 0 ? `<button type="button" class="small-btn accent feed-apply-dmg-btn" data-cd-dmg="${dVal}" data-cd-dtype="${dKind}" data-cd-src="${esc(entry.actor || "Ataque")}">⚡ Aplicar ${dVal} ${dKind === "focus" ? "Focus" : "Dano"}</button>` : ""}
            </div>`;
        })
        .join("")}</div>`;
      body.querySelectorAll("[data-cd-dmg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (window.GrimorioDirector && typeof window.GrimorioDirector.openQuickDamageModal === "function") {
            window.GrimorioDirector.openQuickDamageModal({
              amount: Number(btn.dataset.cdDmg) || 0,
              damageType: btn.dataset.cdDtype || "health",
              sourceLabel: btn.dataset.cdSrc || "Ataque"
            });
          }
        });
      });
      return;
    }

    // Aba "roller": Rolador Rápido d616 avulso
    body.innerHTML = `
      <div class="cd-quick-roller">
        <div class="gm-section-label">Rolagem Rápida d616 (Dado Marvel)</div>
        <div class="board-form-grid">
          <label class="map-field span-2">Descrição do Teste
            <input type="text" class="init-input" id="cdQrLabel" maxlength="40" placeholder="Ex: Teste de Agilidade, Percepção..." value="Teste Rápido d616" />
          </label>
          <label class="map-field span-2">Modificador
            <input type="number" class="init-input" id="cdQrMod" min="-10" max="30" value="${D.quickMod}" />
          </label>
        </div>
        <div id="cdQrEtHost"></div>
        <button type="button" class="action-btn" id="cdQrRollBtn" style="width:100%;">🎲 Rolar 3d6 (Dado Marvel)</button>
        <div class="roll-result-area" id="cdQrResult"><span class="roll-total-line">Ajuste modificador, Edges/Troubles e clique para rolar.</span></div>
      </div>
    `;

    const et = createEdgeTroubleControl({
      initialEdges: D.quickEdges,
      initialTroubles: D.quickTroubles,
      onChange: ({ edges, troubles }) => {
        D.quickEdges = edges;
        D.quickTroubles = troubles;
      }
    });
    body.querySelector("#cdQrEtHost").appendChild(et.el);

    body.querySelector("#cdQrRollBtn").addEventListener("click", () => {
      const mod = parseInt(body.querySelector("#cdQrMod").value, 10) || 0;
      D.quickMod = mod;
      const title = (body.querySelector("#cdQrLabel").value || "").trim() || "Teste d616";
      const actor = isGM()
        ? "Mestre"
        : G.CHARACTERS[myCharId()]
          ? G.CHARACTERS[myCharId()].fullName
          : G.state.sessionDisplayName || "Jogador";
      const res = G.roll3d6WithMode(mod, et.getValue(), { actor, title });
      body.querySelector("#cdQrResult").innerHTML = renderDiceResultHtml(res, title);
      G.logSessionEvent(
        "roll",
        `${title}: ${res.total}${res.isUltimateFantastic ? " ✦ ULTIMATE FANTASTIC!" : res.isFantastic ? " ★ FANTASTIC!" : ""}`,
        `Dados: ${res.formula}${res.extraNote}`,
        actor
      );
    });
  }

  /* ------------------------------------------------------------------------
     6. EVENTOS & BINDINGS
     ------------------------------------------------------------------------ */
  function bindGlobalControls() {
    const closeOv = document.getElementById("diceOvCloseBtn");
    if (closeOv) {
      closeOv.addEventListener("click", () => {
        document.getElementById("diceOverlay").classList.add("view-hidden");
      });
    }

    const hudOpenInit = document.getElementById("hudOpenInitBtn");
    const hudOpenLog = document.getElementById("hudOpenLogBtn");
    const hudOpenDice = document.getElementById("hudOpenDiceBtn");
    const hudRollInit = document.getElementById("hudRollInitBtn");
    const drawerClose = document.getElementById("combatDrawerCloseBtn");

    if (hudOpenInit) hudOpenInit.addEventListener("click", () => openDrawer("init"));
    if (hudOpenLog) hudOpenLog.addEventListener("click", () => openDrawer("log"));
    if (hudOpenDice) hudOpenDice.addEventListener("click", () => openDrawer("roller"));
    if (hudRollInit) {
      hudRollInit.addEventListener("click", () => {
        const cid = myCharId();
        if (cid) rollInitiativeForHero(cid);
      });
    }
    if (drawerClose) drawerClose.addEventListener("click", closeDrawer);

    document.querySelectorAll("[data-cd-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        D.drawerTab = btn.dataset.cdTab;
        renderDrawerBody();
      });
    });

    // Botões novos na aba Iniciativa do Escudo do Mestre
    const gmPrevBtn = document.getElementById("gmPrevTurnBtn");
    const gmRollInitAddBtn = document.getElementById("gmRollInitAddBtn");
    const gmRollHeroesBtn = document.getElementById("gmRollHeroesInitBtn");
    const gmClearCombatBtn = document.getElementById("gmClearCombatBtn");
    const sheetRollInitBtn = document.getElementById("sheetRollInitBtn");

    if (gmPrevBtn) gmPrevBtn.addEventListener("click", () => stepTurn(-1));
    if (gmRollHeroesBtn) gmRollHeroesBtn.addEventListener("click", rollAllHeroesInitiative);
    if (gmClearCombatBtn) gmClearCombatBtn.addEventListener("click", clearCombatInitiative);

    if (gmRollInitAddBtn) {
      gmRollInitAddBtn.addEventListener("click", () => {
        const nameIn = document.getElementById("gmInitNameInput");
        const modIn = document.getElementById("gmInitModInput");
        const hpIn = document.getElementById("gmInitHpInput");
        const name = (nameIn.value || "").trim();
        if (!name) {
          G.showToast("Informe o nome do NPC / Vilão.");
          nameIn.focus();
          return;
        }
        const mod = parseInt(modIn ? modIn.value : "2", 10) || 0;
        const hp = parseInt(hpIn ? hpIn.value : "60", 10) || 60;
        const res = G.roll3d6WithMode(mod, "normal", { actor: name, title: "Iniciativa (d616)" });
        const list = (G.state.gmInitiative || []).map(normalizeInitEntry);
        list.push({
          id: `init_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name,
          charId: "",
          init: res.total,
          mod,
          hp,
          isFantastic: res.isFantastic,
          conditions: [],
          manualOrder: null
        });
        list.forEach((x) => { x.manualOrder = null; });
        nameIn.value = "";
        syncInitListToState(list);
        G.logSessionEvent(
          "roll",
          `${name} entrou na Iniciativa: ${res.total}${res.isFantastic ? " ★ FANTASTIC!" : ""}`,
          `Dados: ${res.formula} | Mod.: +${mod}`,
          "Mestre"
        );
      });
    }

    if (sheetRollInitBtn) {
      sheetRollInitBtn.addEventListener("click", () => {
        const cid = G.state.activeCharId;
        if (cid) rollInitiativeForHero(cid);
      });
    }
  }

  document.addEventListener("grimorio:initiative", renderEnhancedGmInitiative);
  document.addEventListener("grimorio:feed", () => {
    if (D.drawerOpen && D.drawerTab === "log") renderDrawerBody();
  });
  document.addEventListener("grimorio:char-sync", () => {
    const sorted = getSortedInitiative();
    const safeIdx = sorted.length ? ((G.state.gmTurnIndex || 0) % sorted.length + sorted.length) % sorted.length : 0;
    renderGlobalCombatBar(sorted, safeIdx);
    if (D.drawerOpen && D.drawerTab === "init") renderDrawerBody();
  });
  document.addEventListener("grimorio:view", () => {
    const sorted = getSortedInitiative();
    const safeIdx = sorted.length ? ((G.state.gmTurnIndex || 0) % sorted.length + sorted.length) % sorted.length : 0;
    renderGlobalCombatBar(sorted, safeIdx);
  });

  window.GrimorioDice = {
    rollD616,
    showRollOverlay,
    createEdgeTroubleControl,
    renderDiceResultHtml,
    getSortedInitiative,
    rollInitiativeForHero,
    stepTurn,
    openDrawer
  };

  bindGlobalControls();
  renderEnhancedGmInitiative();
})();
