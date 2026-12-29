/* ==========================================================================
   GUERRAS SECRETAS — FICHAS AAA, GALERIA TARÔ, EDITOR & COMPÊNDIO OFICIAL
   ========================================================================== */
(function () {
  "use strict";

  const D = window.DoomData;
  const A = window.DoomApp;
  if (!D || !A) return;

  const esc = D.escapeHtml;
  const S = A.state;

  const CMP = {
    cat: "powers", // "powers" | "traits" | "tags" | "items" | "rules"
    query: "",
    subFilter: "all",
    rankFilter: "all",
    targetHeroId: "ciclope"
  };

  /* ------------------------------------------------------------------------
     1. RESOLUÇÃO DE LISTAS DA FICHA A PARTIR DO COMPÊNDIO (POR ID)
     ------------------------------------------------------------------------ */
  function resolveHeroEntries(hero, cat) {
    const idField = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const custField = cat === "powers" ? "customPowers" : cat === "traits" ? "customTraits" : cat === "tags" ? "customTags" : "customItems";
    const ids = Array.isArray(hero[idField]) ? hero[idField] : [];
    const customs = Array.isArray(hero[custField]) ? hero[custField] : [];

    const resolved = ids.map((id) => {
      const found = D.getCompendiumItem(cat, id);
      if (found) return { ...found, _source: "compendium" };
      return { id, name: id.replace(/^(pwr|tr|tag|itm)_/, "").replace(/_/g, " "), desc: "Carregando do Compêndio…", _source: "compendium" };
    });

    customs.forEach((c) => {
      if (c && c.id) resolved.push({ ...c, _source: "custom" });
    });
    return resolved;
  }

  async function toggleCompendiumEntryOnHero(heroId, cat, entryId, label = "") {
    if (!A.canEditHero(heroId)) {
      A.showToast("Edição bloqueada: peça permissão a Lupi (Mestre) para alterar esta ficha.");
      return;
    }
    const hero = S.heroes[heroId];
    if (!hero) return;
    const field = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const list = Array.isArray(hero[field]) ? [...hero[field]] : [];
    const idx = list.indexOf(entryId);
    let added = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(entryId);
      added = true;
    }
    hero[field] = list;
    await A.saveHero(heroId);
    A.logEvent("sheet", `${hero.firstName}: ${added ? "adicionou" : "removeu"} "${label || entryId}"`, `Categoria: ${cat}`);
    A.showToast(added ? `"${label || entryId}" adicionado a ${hero.firstName}!` : `"${label || entryId}" removido de ${hero.firstName}.`);
    renderCompendiumResults();
  }

  async function removeCustomEntry(heroId, cat, entryId) {
    if (!A.canEditHero(heroId)) return;
    const hero = S.heroes[heroId];
    if (!hero) return;
    const field = cat === "powers" ? "customPowers" : cat === "traits" ? "customTraits" : cat === "tags" ? "customTags" : "customItems";
    hero[field] = (hero[field] || []).filter((x) => x && x.id !== entryId);
    await A.saveHero(heroId);
    A.showToast("Entrada customizada removida.");
  }

  /* ------------------------------------------------------------------------
     2. RENDERIZAÇÃO DA TELA DE HERÓIS (GALERIA TARÔ + WORKSPACE 3 ZONAS)
     ------------------------------------------------------------------------ */
  function renderHeroesView() {
    if (!S.sessionUser) return;
    const gm = A.isGM();
    if (!gm && A.myHeroId()) {
      S.activeHeroId = A.myHeroId();
    }

    const tarotBox = document.getElementById("tarotShowcase");
    const workspace = document.getElementById("heroWorkspace");
    tarotBox.classList.toggle("view-hidden", !S.tarotMode);
    workspace.classList.toggle("view-hidden", S.tarotMode);
    workspace.classList.toggle("is-player-solo", !gm);

    if (S.tarotMode) {
      renderTarotFan();
      return;
    }

    if (gm) renderHeroRosterRail();
    renderHeroCenterStage();
    renderHeroDossier();
  }

  function renderTarotFan() {
    const fan = document.getElementById("tarotFan");
    const gm = A.isGM();
    const mine = A.myHeroId();
    if (!fan) return;

    const headSub = document.querySelector("#tarotShowcase .tarot-header p");
    const closeBtn = document.getElementById("closeTarotBtn");
    if (headSub) {
      headSub.textContent = gm
        ? "Clique em qualquer carta para abrir o grimório completo do personagem."
        : "Clique na sua carta destacada para abrir sua ficha. Os demais heróis ficam selados.";
    }
    if (closeBtn) {
      closeBtn.textContent = gm ? "← Voltar para a Visão do Mestre" : "✦ Abrir Minha Ficha";
    }

    fan.innerHTML = D.HERO_IDS.map((hid) => {
      const h = S.heroes[hid];
      const isOwn = mine === hid;
      const canOpen = gm || isOwn;
      const active = gm ? S.activeHeroId === hid : isOwn;
      return `
        <button type="button" class="tarot-card${active ? " is-active" : ""}${isOwn ? " is-player-own" : ""}${!canOpen ? " is-locked" : ""}" data-tarot-hero="${esc(hid)}" ${canOpen ? "" : "disabled aria-disabled=\"true\""}>
          ${isOwn ? `<span class="tarot-own-badge">✦ SUA FICHA</span>` : !canOpen ? `<span class="tarot-lock-badge">🔒 SELADO</span>` : ""}
          <img src="${esc(h.portraitUrl)}" alt="${esc(h.firstName)}" />
          <div class="tarot-card-meta">
            <small>${esc(h.ownerName)} · RANK ${h.rank}</small>
            <strong>${esc(h.firstName)}</strong>
          </div>
        </button>`;
    }).join("");

    fan.querySelectorAll("[data-tarot-hero]:not(:disabled)").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hid = btn.dataset.tarotHero;
        if (!gm && hid !== mine) return;
        S.activeHeroId = hid;
        S.tarotMode = false;
        renderHeroesView();
      });
    });
  }

  function renderHeroRosterRail() {
    const grid = document.getElementById("heroTileGrid");
    const permCard = document.getElementById("rosterPermCard");
    if (!grid) return;

    const mine = A.myHeroId();
    grid.innerHTML = D.HERO_IDS.map((hid) => {
      const h = S.heroes[hid];
      const active = S.activeHeroId === hid;
      const isMine = mine === hid;
      const hpPct = Math.max(0, Math.min(100, (h.saude / Math.max(1, h.saudeMax)) * 100));
      const fpPct = Math.max(0, Math.min(100, (h.focus / Math.max(1, h.focusMax)) * 100));
      return `
        <button type="button" class="hero-tile${active ? " is-active" : ""}${isMine ? " is-mine" : ""}" data-pick-hero="${esc(hid)}">
          <div class="hero-tile-portrait">
            <img src="${esc(h.portraitUrl)}" alt="${esc(h.firstName)}" />
            <span class="hero-tile-rank">R${h.rank}</span>
          </div>
          <div class="hero-tile-meta">
            <span class="hero-tile-name">${esc(h.firstName)}</span>
            <span class="hero-tile-player">${esc(h.ownerName)}</span>
            <div class="hero-tile-bars">
              <div class="mini-bar-track"><div class="mini-bar-fill" style="width:${hpPct}%"></div></div>
              <div class="mini-bar-track"><div class="mini-bar-fill is-focus" style="width:${fpPct}%"></div></div>
            </div>
          </div>
        </button>`;
    }).join("");

    grid.querySelectorAll("[data-pick-hero]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.activeHeroId = btn.dataset.pickHero;
        renderHeroesView();
      });
    });

    if (permCard) {
      if (A.isGM()) {
        permCard.className = "roster-permission-card is-allowed";
        permCard.innerHTML = `<strong>⚔ MODO MESTRE (LUPI)</strong>Você pode alterar todas as fichas e liberar/trancar a edição dos jogadores na Sala do Mestre.`;
      } else {
        const canEditMine = A.canEditHero(mine);
        permCard.className = `roster-permission-card ${canEditMine ? "is-allowed" : "is-locked"}`;
        permCard.innerHTML = canEditMine
          ? `<strong>✦ EDIÇÃO LIBERADA</strong>Lupi liberou a edição da sua ficha. Você pode alterar atributos, vitais e adicionar itens do Compêndio.`
          : `<strong>🔒 SOMENTE LEITURA</strong>Para alterar sua ficha, aguarde Lupi liberar sua permissão na Sala do Mestre.`;
      }
    }
  }

  function renderHeroCenterStage() {
    const h = S.heroes[S.activeHeroId];
    if (!h) return;
    const canEdit = A.canEditHero(h.id);

    document.getElementById("stageOwnerTag").textContent = `JOGADOR: ${h.ownerName.toUpperCase()}`;
    document.getElementById("stageRankBadge").textContent = `RANK ${h.rank}`;

    const img = document.getElementById("heroFigureImg");
    if (img.dataset.currentSrc !== h.portraitUrl) {
      img.src = h.portraitUrl;
      img.alt = h.firstName;
      img.dataset.currentSrc = h.portraitUrl;
    }

    const hpPct = Math.max(0, Math.min(100, (h.saude / Math.max(1, h.saudeMax)) * 100));
    const fpPct = Math.max(0, Math.min(100, (h.focus / Math.max(1, h.focusMax)) * 100));

    const dock = document.getElementById("heroVitalsDock");
    dock.innerHTML = `
      <div class="vital-plate">
        <div class="vital-plate-top">
          <span class="vital-plate-lbl">SAÚDE</span>
          <span class="vital-plate-val">${h.saude} <small style="color:var(--ink-muted);font-size:11px;">/ ${h.saudeMax}</small></span>
        </div>
        <div class="vital-plate-bar"><div class="vital-plate-fill${hpPct <= 25 ? " is-danger" : ""}" style="width:${hpPct}%"></div></div>
        ${
          canEdit
            ? `<div class="vital-step-row">
                 <button type="button" class="vital-step-btn" data-vital="saude" data-d="-10">−10</button>
                 <button type="button" class="vital-step-btn" data-vital="saude" data-d="-5">−5</button>
                 <button type="button" class="vital-step-btn" data-vital="saude" data-d="5">+5</button>
                 <button type="button" class="vital-step-btn" data-vital="saude" data-d="10">+10</button>
               </div>`
            : ""
        }
      </div>

      <div class="vital-plate is-focus">
        <div class="vital-plate-top">
          <span class="vital-plate-lbl">FOCO</span>
          <span class="vital-plate-val">${h.focus} <small style="color:var(--ink-muted);font-size:11px;">/ ${h.focusMax}</small></span>
        </div>
        <div class="vital-plate-bar"><div class="vital-plate-fill${fpPct <= 25 ? " is-danger" : ""}" style="width:${fpPct}%"></div></div>
        ${
          canEdit
            ? `<div class="vital-step-row">
                 <button type="button" class="vital-step-btn" data-vital="focus" data-d="-10">−10</button>
                 <button type="button" class="vital-step-btn" data-vital="focus" data-d="-5">−5</button>
                 <button type="button" class="vital-step-btn" data-vital="focus" data-d="5">+5</button>
                 <button type="button" class="vital-step-btn" data-vital="focus" data-d="10">+10</button>
               </div>`
            : ""
        }
      </div>

      <div class="vital-extras-strip">
        <div class="karma-chip-inline">
          <span>✦ KARMA</span>
          ${canEdit ? `<button type="button" class="btn-ghost-sm" data-karma-d="-1">−</button>` : ""}
          <strong>${h.karma}</strong>
          ${canEdit ? `<button type="button" class="btn-ghost-sm" data-karma-d="1">+</button>` : ""}
        </div>
        <button type="button" class="conc-toggle-btn${h.concentrating ? " is-active" : ""}" id="heroConcBtn" ${canEdit ? "" : "disabled"}>
          <span>${h.concentrating ? "✦ Concentrando" : "○ Concentração"}</span>
        </button>
      </div>
    `;

    dock.querySelectorAll("[data-vital]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!A.canEditHero(h.id)) return;
        const field = btn.dataset.vital;
        const delta = parseInt(btn.dataset.d, 10) || 0;
        const maxField = field === "saude" ? "saudeMax" : "focusMax";
        h[field] = Math.max(-h[maxField], Math.min(h[maxField] + 50, h[field] + delta));
        await A.saveHero(h.id);
      });
    });

    dock.querySelectorAll("[data-karma-d]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!A.canEditHero(h.id)) return;
        h.karma = Math.max(0, h.karma + (parseInt(btn.dataset.karmaD, 10) || 0));
        await A.saveHero(h.id);
      });
    });

    const concBtn = dock.querySelector("#heroConcBtn");
    if (concBtn) {
      concBtn.addEventListener("click", async () => {
        if (!A.canEditHero(h.id)) return;
        h.concentrating = !h.concentrating;
        await A.saveHero(h.id);
      });
    }
  }

  function renderHeroDossier() {
    const h = S.heroes[S.activeHeroId];
    if (!h) return;
    const canEdit = A.canEditHero(h.id);
    const derived = D.computeDerivedBonuses(h);

    document.getElementById("dossierTopCrest").textContent = h.crest || "✦";
    document.getElementById("dossierHeroName").textContent = h.firstName;
    document.getElementById("dossierRealName").textContent =
      `${h.realName} · ${h.origin} · ${h.occupation}` +
      (derived.drHealth || derived.drFocus ? ` · DR ${derived.drHealth}/${derived.drFocus}` : "");
    document.getElementById("dossierQuote").textContent = h.quote || "";

    const headActs = document.getElementById("dossierHeadActions");
    const backGalleryHtml = !A.isGM()
      ? `<button type="button" class="btn-outline-emerald" id="playerBackTarotBtn">← Galeria</button>`
      : "";
    headActs.innerHTML =
      backGalleryHtml +
      (canEdit
        ? `<button type="button" class="btn-solid-emerald" id="editHeroSheetBtn">✎ Editar Ficha</button>`
        : `<span class="lock-status-pill">${A.myHeroId() === h.id ? "🔒 Edição bloqueada pelo Mestre" : "👁 Visualizando aliado"}</span>`);

    const backGalBtn = headActs.querySelector("#playerBackTarotBtn");
    if (backGalBtn) {
      backGalBtn.addEventListener("click", () => {
        S.tarotMode = true;
        renderHeroesView();
      });
    }
    const editBtn = headActs.querySelector("#editHeroSheetBtn");
    if (editBtn) editBtn.addEventListener("click", () => openHeroEditorModal(h.id));

    // 6 Medalhões Circulares M-A-R-V-E-L (Ref 4!)
    const medGrid = document.getElementById("abilityMedallionsGrid");
    medGrid.innerHTML = D.ATTR_META.map((a) => {
      const val = Number(h.attributes[a.id]) || 0;
      const defVal = 10 + val;
      const ncVal = val + (derived.nonCombat[a.id] || 0);
      return `
        <button type="button" class="ability-medallion" data-roll-attr="${esc(a.id)}" title="Clique para rolar ${esc(a.label)} (d616)">
          <div class="medallion-ring">
            <span class="medallion-abbr">${esc(a.abbr)}</span>
            <span class="medallion-score">${val >= 0 ? "+" : ""}${val}</span>
          </div>
          <span class="medallion-sub">DEF ${defVal}${ncVal !== val ? ` · FC +${ncVal}` : ""}</span>
        </button>`;
    }).join("");

    medGrid.querySelectorAll("[data-roll-attr]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const attrId = btn.dataset.rollAttr;
        const meta = D.ATTR_META.find((x) => x.id === attrId);
        const val = Number(h.attributes[attrId]) || 0;
        const mb = derived.multBonus[attrId] || 0;
        A.openDiceRollerModal({
          title: `Teste de ${meta ? meta.label : attrId}`,
          actorName: h.firstName,
          bonus: val,
          rank: h.rank,
          multBonus: mb,
          canDamage: ["melee", "agility", "ego", "logic"].includes(attrId)
        });
      });
    });

    // Contadores das abas
    const powers = resolveHeroEntries(h, "powers");
    const traits = resolveHeroEntries(h, "traits");
    const tags = resolveHeroEntries(h, "tags");
    const items = resolveHeroEntries(h, "items");

    document.getElementById("cntPowers").textContent = String(powers.length);
    document.getElementById("cntTraits").textContent = String(traits.length);
    document.getElementById("cntTags").textContent = String(tags.length);
    document.getElementById("cntItems").textContent = String(items.length);

    document.querySelectorAll("[data-sheet-tab]").forEach((t) => {
      t.classList.toggle("active", t.dataset.sheetTab === S.activeSheetTab);
    });

    const toolbar = document.getElementById("dossierTabToolbar");
    const body = document.getElementById("dossierTabBody");
    const tab = S.activeSheetTab;

    toolbar.innerHTML = canEdit
      ? `<span style="font-size:11px; color:var(--ink-muted);">Salvo por ID oficial do Compêndio</span>
         <div style="display:flex; gap:6px;">
           <button type="button" class="btn-outline-emerald" id="tabAddFromCmpBtn">+ Do Compêndio</button>
           <button type="button" class="btn-ghost-sm" id="tabAddCustomBtn">+ Criar Custom</button>
         </div>`
      : `<span style="font-size:11px; color:var(--ink-muted);">Referência rápida da ficha (${tab})</span>`;

    const addCmp = toolbar.querySelector("#tabAddFromCmpBtn");
    if (addCmp) {
      addCmp.addEventListener("click", () => {
        CMP.cat = tab;
        CMP.targetHeroId = h.id;
        A.showView("compendium");
      });
    }
    const addCust = toolbar.querySelector("#tabAddCustomBtn");
    if (addCust) addCust.addEventListener("click", () => openCustomEntryModal(h.id, tab));

    if (tab === "powers") {
      if (!powers.length) {
        body.innerHTML = `<div style="padding:18px; text-align:center; color:var(--ink-muted);">Nenhum poder na ficha. Use <strong>+ Do Compêndio</strong> para adicionar.</div>`;
        return;
      }
      // Agrupa por Power Set
      const grouped = new Map();
      powers.forEach((p) => {
        const set = p.set || "Custom";
        if (!grouped.has(set)) grouped.set(set, []);
        grouped.get(set).push(p);
      });

      body.innerHTML = [...grouped.entries()]
        .map(([setName, list]) => {
          const ico = D.POWER_SET_ICONS[setName] || "";
          return `
            <div class="power-set-block">
              <div class="power-set-head">
                ${ico ? `<img class="power-set-ico" src="${esc(ico)}" alt="" />` : `<span>✦</span>`}
                <span>${esc(setName.toUpperCase())}</span>
              </div>
              ${list
                .map((p) => {
                  const costTxt = p.costText || (p.cost ? `${p.cost} Foco` : "0 Foco");
                  return `
                    <div class="entry-row-card">
                      <div class="entry-row-top">
                        <span class="entry-row-title">${esc(p.name || p.id)}</span>
                        <div class="entry-badges">
                          ${p.conc ? `<span class="tag-pill is-gold">CONC</span>` : ""}
                          <span class="tag-pill">${esc(costTxt)}</span>
                        </div>
                      </div>
                      <div class="entry-meta-line">${esc(p.action || "Padrão")} · ${esc(p.duration || "Instantânea")} · ${esc(p.range || "Pessoal")}</div>
                      <p class="entry-desc">${esc(p.desc || "")}</p>
                      <div class="entry-row-actions">
                        <button type="button" class="btn-ghost-sm" data-use-power="${esc(p.id)}">✦ Rolar / Usar</button>
                        ${
                          canEdit
                            ? `<button type="button" class="btn-ghost-sm is-danger" data-rm-entry="${esc(p.id)}" data-rm-src="${p._source}">Remover</button>`
                            : ""
                        }
                      </div>
                    </div>`;
                })
                .join("")}
            </div>`;
        })
        .join("");

      body.querySelectorAll("[data-use-power]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const p = powers.find((x) => x.id === btn.dataset.usePower);
          if (!p) return;
          const attrId = (p.attack && p.attack.attr) || "ego";
          const val = Number(h.attributes[attrId]) || 0;
          A.openDiceRollerModal({
            title: p.name || "Poder",
            actorName: h.firstName,
            bonus: val,
            rank: h.rank,
            multBonus: derived.multBonus[attrId] || 0,
            canDamage: true
          });
        });
      });
    } else {
      const list = tab === "traits" ? traits : tab === "tags" ? tags : items;
      if (!list.length) {
        body.innerHTML = `<div style="padding:18px; text-align:center; color:var(--ink-muted);">Nenhum registro nesta aba.</div>`;
        return;
      }
      body.innerHTML = list
        .map((it) => {
          const title = tab === "items" ? it.name : `${it.en || it.name || it.id}${it.pt && it.pt !== it.en ? ` (${it.pt})` : ""}`;
          const badge = tab === "items" ? it.cat || "Item" : it.tag || (tab === "traits" ? "Traço" : "Rótulo");
          return `
            <div class="entry-row-card">
              <div class="entry-row-top">
                <span class="entry-row-title">${esc(title)}</span>
                <span class="tag-pill${it.isTrouble ? " is-trouble" : " is-gold"}">${esc(badge)}</span>
              </div>
              ${it.range || it.bonus ? `<div class="entry-meta-line">${esc([it.bonus, it.range].filter(Boolean).join(" · "))}</div>` : ""}
              <p class="entry-desc">${esc(it.desc || "")}</p>
              ${
                canEdit
                  ? `<div class="entry-row-actions">
                       <button type="button" class="btn-ghost-sm is-danger" data-rm-entry="${esc(it.id)}" data-rm-src="${it._source}">Remover</button>
                     </div>`
                  : ""
              }
            </div>`;
        })
        .join("");
    }

    body.querySelectorAll("[data-rm-entry]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.rmSrc === "custom") removeCustomEntry(h.id, tab, btn.dataset.rmEntry);
        else toggleCompendiumEntryOnHero(h.id, tab, btn.dataset.rmEntry, btn.dataset.rmEntry);
      });
    });
  }

  /* ------------------------------------------------------------------------
     3. EDITOR COMPLETO DA FICHA (LUPI SEMPRE; JOGADOR COM PERMISSÃO DE LUPI)
     ------------------------------------------------------------------------ */
  function openHeroEditorModal(heroId) {
    if (!A.canEditHero(heroId)) {
      A.showToast("Você não tem permissão para editar esta ficha no momento.");
      return;
    }
    const h = S.heroes[heroId];
    if (!h) return;

    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    wrap.innerHTML = `
      <div class="form-grid-3">
        <label class="field-lbl">Codinome / Herói
          <input type="text" id="edFirst" class="editorial-input" maxlength="28" value="${esc(h.firstName)}" />
        </label>
        <label class="field-lbl">Nome Real
          <input type="text" id="edReal" class="editorial-input" maxlength="36" value="${esc(h.realName)}" />
        </label>
        <label class="field-lbl">Patamar (Rank 1–6)
          <select id="edRank" class="editorial-select">
            ${[1, 2, 3, 4, 5, 6].map((r) => `<option value="${r}"${h.rank === r ? " selected" : ""}>Rank ${r} (${r * 5} pts)</option>`).join("")}
          </select>
        </label>
        <label class="field-lbl">Origem
          <select id="edOrigin" class="editorial-select">
            ${D.OFFICIAL_ORIGINS.map((o) => `<option value="${esc(o)}"${h.origin === o ? " selected" : ""}>${esc(o)}</option>`).join("")}
          </select>
        </label>
        <label class="field-lbl">Ocupação
          <select id="edOcc" class="editorial-select">
            ${D.OFFICIAL_OCCUPATIONS.map((o) => `<option value="${esc(o)}"${h.occupation === o ? " selected" : ""}>${esc(o)}</option>`).join("")}
          </select>
        </label>
        <label class="field-lbl">Karma Atual
          <input type="number" id="edKarma" class="editorial-input" min="0" max="20" value="${h.karma}" />
        </label>
      </div>

      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span class="eyebrow-rune">ATRIBUTOS M-A-R-V-E-L</span>
          <span id="edBudgetLbl" style="font-family:var(--font-mono); font-size:11.5px; color:var(--emerald-glow);"></span>
        </div>
        <div class="edit-attr-grid">
          ${D.ATTR_META.map(
            (a) => `
            <div class="edit-attr-box">
              <span>${esc(a.abbr)}</span>
              <input type="number" class="editorial-input" data-ed-attr="${esc(a.id)}" min="-3" max="9" value="${Number(h.attributes[a.id]) || 0}" />
            </div>`
          ).join("")}
        </div>
      </div>

      <div class="form-grid-3">
        <label class="field-lbl">Saúde Máx
          <input type="number" id="edHpMax" class="editorial-input" min="10" max="600" value="${h.saudeMax}" />
        </label>
        <label class="field-lbl">Foco Máx
          <input type="number" id="edFpMax" class="editorial-input" min="10" max="600" value="${h.focusMax}" />
        </label>
        <div class="field-lbl" style="justify-content:flex-end;">
          <button type="button" class="btn-outline-emerald" id="edRecalcVitalsBtn" style="height:38px;">↻ Recalcular (×30)</button>
        </div>
      </div>

      <label class="field-lbl">Frase / Epígrafe do Personagem
        <input type="text" id="edQuote" class="editorial-input" maxlength="140" value="${esc(h.quote || "")}" />
      </label>

      <label class="field-lbl">Link do Retrato (opcional — deixe padrão para usar a arte local da pasta)
        <input type="text" id="edPortrait" class="editorial-input" maxlength="480" value="${esc(h.portraitUrl || "")}" />
      </label>

      <label class="field-lbl">Anotações da Ficha
        <textarea id="edNotes" class="editorial-textarea" rows="3" maxlength="800">${esc(h.notes || "")}</textarea>
      </label>
    `;

    function updateBudget() {
      const rk = parseInt(wrap.querySelector("#edRank").value, 10) || 4;
      let sum = 0;
      wrap.querySelectorAll("[data-ed-attr]").forEach((i) => { sum += parseInt(i.value, 10) || 0; });
      const maxPts = rk * 5;
      const lbl = wrap.querySelector("#edBudgetLbl");
      lbl.textContent = `Soma: ${sum} / ${maxPts} pts (Teto +${rk + 3})`;
      lbl.style.color = sum > maxPts ? "#fb7185" : "var(--emerald-glow)";
    }

    wrap.querySelector("#edRank").addEventListener("change", updateBudget);
    wrap.querySelectorAll("[data-ed-attr]").forEach((i) => i.addEventListener("input", updateBudget));
    updateBudget();

    wrap.querySelector("#edRecalcVitalsBtn").addEventListener("click", () => {
      const res = parseInt(wrap.querySelector('[data-ed-attr="resilience"]').value, 10) || 1;
      const vig = parseInt(wrap.querySelector('[data-ed-attr="vigilance"]').value, 10) || 1;
      wrap.querySelector("#edHpMax").value = String(Math.max(10, res * 30));
      wrap.querySelector("#edFpMax").value = String(Math.max(10, vig * 30));
    });

    A.openModal({
      eyebrow: `EDITAR FICHA · ${h.ownerName.toUpperCase()}`,
      title: h.firstName,
      bodyEl: wrap,
      actions: [
        {
          label: "Salvar Alterações",
          onClick: async () => {
            const firstName = (wrap.querySelector("#edFirst").value || "").trim().toUpperCase() || h.firstName;
            const realName = (wrap.querySelector("#edReal").value || "").trim().toUpperCase();
            const rank = Math.max(1, Math.min(6, parseInt(wrap.querySelector("#edRank").value, 10) || 4));
            const origin = wrap.querySelector("#edOrigin").value;
            const occupation = wrap.querySelector("#edOcc").value;
            const karma = Math.max(0, parseInt(wrap.querySelector("#edKarma").value, 10) || 0);
            const saudeMax = Math.max(10, parseInt(wrap.querySelector("#edHpMax").value, 10) || 60);
            const focusMax = Math.max(10, parseInt(wrap.querySelector("#edFpMax").value, 10) || 90);
            const quote = (wrap.querySelector("#edQuote").value || "").trim();
            const portraitClean = D.sanitizeUrl(wrap.querySelector("#edPortrait").value) || D.DEFAULT_HEROES[heroId].portraitUrl;
            const notes = (wrap.querySelector("#edNotes").value || "").trim();

            const nextAttrs = {};
            wrap.querySelectorAll("[data-ed-attr]").forEach((i) => {
              nextAttrs[i.dataset.edAttr] = Math.max(-3, Math.min(9, parseInt(i.value, 10) || 0));
            });

            if (h.saude === h.saudeMax) h.saude = saudeMax;
            if (h.focus === h.focusMax) h.focus = focusMax;

            Object.assign(h, {
              firstName,
              realName,
              rank,
              origin,
              occupation,
              karma,
              saudeMax,
              focusMax,
              quote,
              portraitUrl: portraitClean,
              notes,
              attributes: nextAttrs
            });

            await A.saveHero(heroId);
            A.logEvent("sheet", `Ficha de ${h.firstName} atualizada`, `Rank ${rank} · Saúde ${saudeMax} · Foco ${focusMax}`);
            A.closeModal();
            A.showToast(`Ficha de ${h.firstName} salva com sucesso!`);
          }
        },
        { label: "Cancelar", secondary: true, onClick: A.closeModal }
      ]
    });
  }

  function openCustomEntryModal(heroId, cat) {
    if (!A.canEditHero(heroId)) return;
    const h = S.heroes[heroId];
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "10px";

    wrap.innerHTML = `
      <div class="form-grid-2">
        <label class="field-lbl">Nome *
          <input type="text" id="ceName" class="editorial-input" maxlength="60" placeholder="Nome do poder, traço ou item" />
        </label>
        <label class="field-lbl">${cat === "powers" ? "Conjunto (Power Set)" : "Etiqueta / Categoria"}
          <input type="text" id="ceSub" class="editorial-input" maxlength="40" value="${cat === "powers" ? "Custom" : "Especial"}" />
        </label>
      </div>
      ${
        cat === "powers"
          ? `<div class="form-grid-3">
               <label class="field-lbl">Custo (Foco)
                 <input type="number" id="ceCost" class="editorial-input" min="0" max="60" value="5" />
               </label>
               <label class="field-lbl">Ação
                 <input type="text" id="ceAction" class="editorial-input" value="Padrão" />
               </label>
               <label class="field-lbl">Alcance
                 <input type="text" id="ceRange" class="editorial-input" value="10 casas" />
               </label>
             </div>`
          : ""
      }
      <label class="field-lbl">Descrição / Efeito Mecânico *
        <textarea id="ceDesc" class="editorial-textarea" rows="3" maxlength="500"></textarea>
      </label>
    `;

    A.openModal({
      eyebrow: `ENTRADA CUSTOMIZADA · ${h.firstName}`,
      title: `ADICIONAR EM ${cat.toUpperCase()}`,
      bodyEl: wrap,
      actions: [
        {
          label: "Salvar na Ficha",
          onClick: async () => {
            const name = (wrap.querySelector("#ceName").value || "").trim();
            const desc = (wrap.querySelector("#ceDesc").value || "").trim();
            if (!name || !desc) return A.showToast("Informe o nome e a descrição.");
            const sub = (wrap.querySelector("#ceSub").value || "").trim();
            const id = `cust_${Date.now().toString(36)}`;

            if (cat === "powers") {
              h.customPowers = [...(h.customPowers || []), {
                id,
                name,
                set: sub || "Custom",
                cost: parseInt(wrap.querySelector("#ceCost").value, 10) || 0,
                action: (wrap.querySelector("#ceAction").value || "Padrão").trim(),
                duration: "Instantânea",
                range: (wrap.querySelector("#ceRange").value || "Pessoal").trim(),
                desc
              }];
            } else if (cat === "traits") {
              h.customTraits = [...(h.customTraits || []), { id, en: name, pt: name, tag: sub || "Traço", desc }];
            } else if (cat === "tags") {
              h.customTags = [...(h.customTags || []), { id, en: name, pt: name, tag: sub || "Rótulo", desc }];
            } else {
              h.customItems = [...(h.customItems || []), { id, name, cat: sub || "Item", desc }];
            }

            await A.saveHero(heroId);
            A.closeModal();
            A.showToast(`"${name}" salvo em ${h.firstName}!`);
          }
        },
        { label: "Cancelar", secondary: true, onClick: A.closeModal }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     4. COMPÊNDIO OFICIAL COMPLETO (806 ENTRADAS — Ref 3 ARCHIVE)
     ------------------------------------------------------------------------ */
  const CAT_TITLES = {
    powers: "PODERES",
    traits: "TRAÇOS",
    tags: "RÓTULOS",
    items: "ITENS & ARMAS",
    rules: "REGRAS D616"
  };

  async function renderCompendiumView() {
    if (!S.sessionUser) return;
    if (!A.isGM() && A.myHeroId()) CMP.targetHeroId = A.myHeroId();

    document.querySelectorAll("[data-cmp-cat]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cmpCat === CMP.cat);
    });
    document.getElementById("cmpBigTitle").textContent = CAT_TITLES[CMP.cat] || "COMPÊNDIO";

    const targetBox = document.getElementById("cmpTargetBox");
    if (CMP.cat === "rules") {
      targetBox.innerHTML = `<span class="tag-pill is-gold">Referência Oficial d616</span>`;
    } else if (A.isGM()) {
      targetBox.innerHTML = `
        <span>FICHA ALVO:</span>
        <select id="cmpTargetSelect" class="editorial-select">
          ${D.HERO_IDS.map((hid) => `<option value="${esc(hid)}"${CMP.targetHeroId === hid ? " selected" : ""}>${esc(S.heroes[hid].firstName)} (${esc(S.heroes[hid].ownerName)})</option>`).join("")}
        </select>`;
      targetBox.querySelector("#cmpTargetSelect").addEventListener("change", (e) => {
        CMP.targetHeroId = e.target.value;
        renderCompendiumResults();
      });
    } else {
      const myH = S.heroes[CMP.targetHeroId];
      const allowed = A.canEditHero(CMP.targetHeroId);
      targetBox.innerHTML = myH
        ? `<span class="tag-pill${allowed ? "" : " is-gold"}">${allowed ? `✦ Editando: ${esc(myH.firstName)}` : `🔒 ${esc(myH.firstName)} (Somente Leitura)`}</span>`
        : "";
    }

    const list = await D.loadCompendiumCategory(CMP.cat);

    // Popula filtro secundário (Power Set / Categoria)
    const subSel = document.getElementById("cmpSubFilter");
    const rankSel = document.getElementById("cmpRankFilter");
    const sets = Array.from(
      new Set(
        list.map((x) => (CMP.cat === "powers" ? x.set : CMP.cat === "items" ? x.cat : CMP.cat === "rules" ? x.cat : x.tag)).filter(Boolean)
      )
    ).sort();

    if (sets.length > 1) {
      subSel.classList.remove("view-hidden");
      subSel.innerHTML = `<option value="all">Todas as categorias (${sets.length})</option>` +
        sets.map((s) => `<option value="${esc(s)}"${CMP.subFilter === s ? " selected" : ""}>${esc(s)}</option>`).join("");
    } else {
      CMP.subFilter = "all";
      subSel.classList.add("view-hidden");
    }
    rankSel.classList.toggle("view-hidden", CMP.cat !== "powers");

    renderCompendiumResults();
  }

  async function renderCompendiumResults() {
    const grid = document.getElementById("cmpResultsGrid");
    const badge = document.getElementById("cmpCountBadge");
    if (!grid) return;

    const list = await D.loadCompendiumCategory(CMP.cat);
    const q = CMP.query.trim().toLowerCase();

    const filtered = list.filter((it) => {
      if (CMP.subFilter !== "all") {
        const sub = CMP.cat === "powers" ? it.set : CMP.cat === "items" ? it.cat : CMP.cat === "rules" ? it.cat : it.tag;
        if (sub !== CMP.subFilter) return false;
      }
      if (CMP.cat === "powers" && CMP.rankFilter !== "all") {
        if ((Number(it.minRank) || 1) > Number(CMP.rankFilter)) return false;
      }
      if (!q) return true;
      const itemsTxt = Array.isArray(it.items) ? it.items.join(" ") : "";
      const badgesTxt = Array.isArray(it.badges) ? it.badges.join(" ") : "";
      const hay = `${it.name || ""} ${it.title || ""} ${it.en || ""} ${it.pt || ""} ${it.set || ""} ${it.cat || ""} ${it.tag || ""} ${it.desc || ""} ${it.text || ""} ${itemsTxt} ${badgesTxt}`.toLowerCase();
      return hay.includes(q);
    });

    badge.textContent = `${filtered.length} de ${list.length} registros`;

    const hero = S.heroes[CMP.targetHeroId];
    const canEditTarget = CMP.cat !== "rules" && hero && A.canEditHero(hero.id);
    const idField = CMP.cat === "powers" ? "powerIds" : CMP.cat === "traits" ? "traitIds" : CMP.cat === "tags" ? "tagIds" : "itemIds";
    const ownedSet = new Set(hero && Array.isArray(hero[idField]) ? hero[idField] : []);

    const slice = filtered.slice(0, 140);
    if (!slice.length) {
      grid.innerHTML = `<div style="grid-column:1/-1; padding:32px; text-align:center; color:var(--ink-muted);">${list.length ? "Nenhuma entrada encontrada para este filtro." : "Carregando acervo oficial do Compêndio…"}</div>`;
      return;
    }

    grid.innerHTML = slice
      .map((it) => {
        const owned = CMP.cat !== "rules" && ownedSet.has(it.id);
        const title = CMP.cat === "traits" || CMP.cat === "tags"
          ? `${it.en || it.name}${it.pt && it.pt !== it.en ? ` (${it.pt})` : ""}`
          : it.name || it.title || it.id;
        const subBadge = CMP.cat === "powers"
          ? `${it.set || "Power"} · R${it.minRank || 1}+`
          : CMP.cat === "items"
            ? it.cat || "Item"
            : CMP.cat === "rules"
              ? it.cat || "Regra"
              : it.tag || "Oficial";
        const bodyTxt = it.desc || it.text || it.summary || "";
        const ruleBadgesHtml =
          CMP.cat === "rules" && Array.isArray(it.badges) && it.badges.length
            ? `<div class="rule-badges-row">${it.badges.map((b) => `<span class="tag-pill">${esc(b)}</span>`).join("")}</div>`
            : "";
        const ruleItemsHtml =
          CMP.cat === "rules" && Array.isArray(it.items) && it.items.length
            ? `<ul class="rule-items-list">${it.items.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>`
            : "";
        const extraMeta =
          CMP.cat === "powers"
            ? `${it.action || "Padrão"} · ${it.costText || (it.cost ? `${it.cost} Foco` : "0 Foco")} · ${it.range || "Pessoal"}`
            : CMP.cat === "items"
              ? [it.bonus, it.range].filter(Boolean).join(" · ")
              : "";

        return `
          <article class="cmp-entry-card${owned ? " is-owned" : ""}${CMP.cat === "rules" ? " is-rule-card" : ""}">
            <div>
              <div class="entry-row-top">
                <span class="entry-row-title">${esc(title)}</span>
                <span class="tag-pill is-gold">${esc(subBadge)}</span>
              </div>
              ${extraMeta ? `<div class="entry-meta-line">${esc(extraMeta)}</div>` : ""}
              ${ruleBadgesHtml}
              ${bodyTxt ? `<p class="entry-desc">${esc(bodyTxt)}</p>` : ""}
              ${ruleItemsHtml}
            </div>
            ${
              CMP.cat !== "rules"
                ? `<div class="cmp-entry-foot">
                     <span style="font-size:10.5px; color:var(--ink-dim); font-family:var(--font-mono);">${esc(it.id)}</span>
                     ${
                       canEditTarget
                         ? `<button type="button" class="${owned ? "btn-outline-emerald" : "btn-solid-emerald"}" data-cmp-toggle="${esc(it.id)}" data-cmp-lbl="${esc(title)}">${owned ? "✓ Na Ficha" : "+ Adicionar"}</button>`
                         : owned
                           ? `<span class="tag-pill">✓ Na Ficha</span>`
                           : `<span style="font-size:10.5px; color:var(--ink-dim);">🔒 Peça permissão ao Mestre</span>`
                     }
                   </div>`
                : ""
            }
          </article>`;
      })
      .join("") +
      (filtered.length > 140
        ? `<div style="grid-column:1/-1; text-align:center; padding:12px; font-size:12px; color:var(--ink-muted);">Exibindo 140 de ${filtered.length} resultados. Use a busca acima para refinar.</div>`
        : "");

    grid.querySelectorAll("[data-cmp-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleCompendiumEntryOnHero(CMP.targetHeroId, CMP.cat, btn.dataset.cmpToggle, btn.dataset.cmpLbl);
      });
    });
  }

  /* ------------------------------------------------------------------------
     5. BINDINGS & LISTENERS
     ------------------------------------------------------------------------ */
  document.getElementById("openTarotBtn").addEventListener("click", () => {
    S.tarotMode = true;
    renderHeroesView();
  });
  document.getElementById("closeTarotBtn").addEventListener("click", () => {
    if (!A.isGM() && A.myHeroId()) S.activeHeroId = A.myHeroId();
    S.tarotMode = false;
    renderHeroesView();
  });

  document.querySelectorAll("[data-sheet-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      S.activeSheetTab = btn.dataset.sheetTab;
      renderHeroDossier();
    });
  });

  document.querySelectorAll("[data-cmp-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      CMP.cat = btn.dataset.cmpCat;
      CMP.subFilter = "all";
      CMP.rankFilter = "all";
      document.getElementById("cmpRankFilter").value = "all";
      renderCompendiumView();
    });
  });

  document.getElementById("cmpSearchInput").addEventListener("input", (e) => {
    CMP.query = e.target.value || "";
    renderCompendiumResults();
  });
  document.getElementById("cmpSubFilter").addEventListener("change", (e) => {
    CMP.subFilter = e.target.value || "all";
    renderCompendiumResults();
  });
  document.getElementById("cmpRankFilter").addEventListener("change", (e) => {
    CMP.rankFilter = e.target.value || "all";
    renderCompendiumResults();
  });

  document.addEventListener("doom:view-changed", (e) => {
    const v = e.detail && e.detail.view;
    if (v === "heroes") renderHeroesView();
    if (v === "compendium") renderCompendiumView();
  });
  document.addEventListener("doom:heroes-updated", () => {
    if (S.activeView === "heroes") renderHeroesView();
    if (S.activeView === "compendium") renderCompendiumResults();
  });
  document.addEventListener("doom:permissions-updated", () => {
    if (S.activeView === "heroes") renderHeroesView();
    if (S.activeView === "compendium") renderCompendiumView();
  });
  document.addEventListener("doom:compendium-ready", () => {
    if (S.activeView === "heroes") renderHeroDossier();
    if (S.activeView === "compendium") renderCompendiumView();
  });

  window.DoomSheets = {
    renderHeroesView,
    renderCompendiumView,
    openHeroEditorModal
  };

  if (S.sessionUser && S.activeView === "heroes") renderHeroesView();
})();
