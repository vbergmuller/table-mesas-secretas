/* ==========================================================================
   BESTIÁRIO DO MESTRE (NPCs / VILÕES / CHEFES / ALIADOS — MARVEL d616)
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (./js/core.js) e integra com window.GrimorioMap.
   • Firestore (Spark): mesas/mesa-principal/bestiary/{enemyId}
   • Sem base64: caminhos de token sempre relativos (./tokens/...) com fallback.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Bestiário: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const ATTR_KEYS = ["melee", "agility", "resilience", "vigilance", "ego", "logic"];
  const OFFENSIVE_KEYS = ["melee", "agility", "ego", "logic"];
  const ATTR_LABELS = {
    melee: "Corpo a Corpo",
    agility: "Agilidade",
    resilience: "Resiliência",
    vigilance: "Vigilância",
    ego: "Ego",
    logic: "Lógica"
  };
  const ATTR_SHORT = {
    melee: "C",
    agility: "A",
    resilience: "R",
    vigilance: "V",
    ego: "E",
    logic: "L"
  };
  const NPC_TYPES = ["Capanga", "Vilão", "Chefe", "Aliado"];

  /* ------------------------------------------------------------------------
     1. 3 INIMIGOS DE EXEMPLO PRÉ-CADASTRADOS (só criados se vazio)
     ------------------------------------------------------------------------ */
  const DEFAULT_BESTIARY = [
    {
      id: "bst_capanga_hidra",
      name: "Recruta da HIDRA",
      type: "Capanga",
      rank: 1,
      size: 1,
      tokenPath: "",
      attributes: { melee: 1, agility: 2, resilience: 1, vigilance: 1, ego: 0, logic: 0 },
      defenses: { melee: 11, agility: 12, resilience: 11, vigilance: 11, ego: 10, logic: 10 },
      hpMax: 30,
      focusMax: 30,
      drHealth: 0,
      drFocus: 0,
      multBonus: { melee: 0, agility: 0, ego: 0, logic: 0 },
      attacks: [
        {
          name: "Rifle de Pulso HIDRA",
          attr: "agility",
          targetDef: "agility",
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: "Alvo fica Atordoado até o fim do próximo turno."
        },
        {
          name: "Bastão de Choque",
          attr: "melee",
          targetDef: "melee",
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: "Derruba o alvo (Caído)."
        }
      ],
      notes: "Tropa padrão de reconhecimento. Ataca em grupos de 3 a 4 e recua se o comandante cair."
    },
    {
      id: "bst_agente_elite",
      name: "Agente de Choque IMA",
      type: "Vilão",
      rank: 3,
      size: 1,
      tokenPath: "",
      attributes: { melee: 3, agility: 4, resilience: 3, vigilance: 3, ego: 2, logic: 3 },
      defenses: { melee: 13, agility: 14, resilience: 13, vigilance: 13, ego: 12, logic: 13 },
      hpMax: 90,
      focusMax: 90,
      drHealth: 1,
      drFocus: 0,
      multBonus: { melee: 0, agility: 1, ego: 0, logic: 0 },
      attacks: [
        {
          name: "Canhão Sônico",
          attr: "agility",
          targetDef: "agility",
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: "Empurra o alvo 4 espaços e impõe Trouble na próxima ação."
        },
        {
          name: "Pulso Disruptor Mental",
          attr: "logic",
          targetDef: "vigilance",
          dmgType: "focus",
          halfOnNormal: false,
          fantasticEffect: "Quebra Concentração automaticamente se o alvo falhar em Vigilância (NA 14)."
        }
      ],
      notes: "Possui armadura leve (Sturdy 1 -> DR Saúde 1) e mira assistida (Accuracy 1)."
    },
    {
      id: "bst_chefe_sentinela",
      name: "Sentinela Mark IV",
      type: "Chefe",
      rank: 4,
      size: 2,
      tokenPath: "",
      attributes: { melee: 5, agility: 4, resilience: 5, vigilance: 4, ego: 1, logic: 4 },
      defenses: { melee: 15, agility: 14, resilience: 15, vigilance: 14, ego: 11, logic: 14 },
      hpMax: 150,
      focusMax: 120,
      drHealth: 2,
      drFocus: 1,
      multBonus: { melee: 2, agility: 1, ego: 0, logic: 0 },
      attacks: [
        {
          name: "Rajada de Plasma",
          attr: "agility",
          targetDef: "agility",
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: "Incendeia o alvo (10 de dano contínuo até apagar)."
        },
        {
          name: "Esmagamento Titânico",
          attr: "melee",
          targetDef: "melee",
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: "Alvo arremessado 6 espaços e fica Caído."
        },
        {
          name: "Varredura de Contenção (Área)",
          attr: "logic",
          targetDef: "agility",
          dmgType: "health",
          halfOnNormal: true,
          fantasticEffect: "Dano cheio em todos na área e trava movimentação por 1 turno."
        }
      ],
      notes: "Chefe tamanho 2x2. Sturdy 2 (DR Saúde 2), Uncanny 1 (DR Focus 1), Mighty 2, Accuracy 1. Prioriza mutantes e usuários de magia."
    }
  ];

  /* ------------------------------------------------------------------------
     2. ESTADO & DOM
     ------------------------------------------------------------------------ */
  const B = {
    items: {},
    filter: "all",
    search: "",
    listenersAttached: false,
    seededCloud: false
  };

  const $ = (id) => document.getElementById(id);
  const bstList = $("bstList");
  const bstSearchInput = $("bstSearchInput");
  const bstNewBtn = $("bstNewBtn");
  const bstFilters = $("bstFilters");
  if (!bstList) return;

  function num(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clampInt(v, min, max, fallback = min) {
    const n = Math.round(num(v, fallback));
    return Math.max(min, Math.min(max, n));
  }

  function sanitizePath(p) {
    const s = String(p || "").trim();
    if (!s || /^(data|javascript|blob):/i.test(s) || s.length > 500) return "";
    if (s.startsWith("./") || /^https:\/\//i.test(s)) return s;
    return "";
  }

  function normalizeNpc(id, raw) {
    const d = raw || {};
    const attrs = {};
    const defs = {};
    ATTR_KEYS.forEach((k) => {
      attrs[k] = clampInt(d.attributes && d.attributes[k], -5, 15, 0);
      const defRaw = d.defenses && d.defenses[k];
      defs[k] = defRaw == null || defRaw === "" ? 10 + attrs[k] : clampInt(defRaw, 5, 35, 10 + attrs[k]);
    });
    const multBonus = {};
    OFFENSIVE_KEYS.forEach((k) => {
      multBonus[k] = clampInt(d.multBonus && d.multBonus[k], 0, 10, 0);
    });
    const attacks = Array.isArray(d.attacks)
      ? d.attacks
          .filter((a) => a && typeof a.name === "string" && a.name.trim())
          .map((a) => ({
            name: a.name.trim().slice(0, 60),
            attr: OFFENSIVE_KEYS.includes(a.attr) ? a.attr : "melee",
            targetDef: ATTR_KEYS.includes(a.targetDef) ? a.targetDef : "melee",
            dmgType: a.dmgType === "focus" ? "focus" : "health",
            halfOnNormal: Boolean(a.halfOnNormal),
            fantasticEffect: String(a.fantasticEffect || "").trim().slice(0, 180)
          }))
      : [];

    return {
      id: id || d.id || `bst_${Date.now().toString(36)}`,
      name: String(d.name || "NPC sem nome").trim().slice(0, 50),
      type: NPC_TYPES.includes(d.type) ? d.type : "Capanga",
      rank: clampInt(d.rank, 1, 6, 1),
      size: [1, 2, 3].includes(Number(d.size)) ? Number(d.size) : 1,
      tokenPath: sanitizePath(d.tokenPath),
      attributes: attrs,
      defenses: defs,
      hpMax: Math.max(1, num(d.hpMax, 30)),
      focusMax: Math.max(1, num(d.focusMax, 30)),
      drHealth: Math.max(0, num(d.drHealth, 0)),
      drFocus: Math.max(0, num(d.drFocus, 0)),
      multBonus,
      attacks,
      notes: String(d.notes || "").slice(0, 1000),
      updatedAt: num(d.updatedAt, Date.now())
    };
  }

  /* ------------------------------------------------------------------------
     3. PERSISTÊNCIA NO FIRESTORE (mesas/mesa-principal/bestiary/{enemyId})
     ------------------------------------------------------------------------ */
  async function saveNpc(npc) {
    const clean = normalizeNpc(npc.id, npc);
    B.items[clean.id] = clean;
    renderList();
    if (!G.isCloudReady()) return clean;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("bestiary", clean.id),
        { ...clean, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Bestiário: erro ao salvar NPC:", err);
      G.showToast("Erro ao salvar NPC na nuvem.");
    }
    return clean;
  }

  async function removeNpc(id) {
    delete B.items[id];
    renderList();
    if (!G.isCloudReady()) return;
    try {
      await G.cloud.fs.deleteDoc(G.getCloudDoc("bestiary", id));
    } catch (err) {
      console.error("Bestiário: erro ao excluir NPC:", err);
    }
  }

  function seedLocalDefaults() {
    if (Object.keys(B.items).length) return;
    DEFAULT_BESTIARY.forEach((tpl) => {
      B.items[tpl.id] = normalizeNpc(tpl.id, tpl);
    });
    renderList();
  }

  async function seedCloudDefaultsIfEmpty() {
    if (B.seededCloud || !G.isCloudReady()) return;
    B.seededCloud = true;
    for (const tpl of DEFAULT_BESTIARY) {
      await saveNpc(tpl);
    }
  }

  function attachListeners() {
    if (B.listenersAttached || !G.isCloudReady()) return;
    B.listenersAttached = true;

    const colRef = G.getCloudCollection("bestiary");
    G.cloud.fs.onSnapshot(
      colRef,
      (snap) => {
        if (snap.empty) {
          if (G.state.sessionRole === "gm" && !B.seededCloud) {
            seedCloudDefaultsIfEmpty();
          } else if (!Object.keys(B.items).length) {
            seedLocalDefaults();
          }
          return;
        }
        B.seededCloud = true;
        const next = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = normalizeNpc(docSnap.id, docSnap.data());
        });
        B.items = next;
        renderList();
      },
      (err) => console.error("Bestiário: erro no listener:", err)
    );
  }

  /* ------------------------------------------------------------------------
     4. RENDERIZAÇÃO DA LISTA DE NPCs NO ESCUDO DO MESTRE
     ------------------------------------------------------------------------ */
  function renderList() {
    const q = B.search.trim().toLowerCase();
    const list = Object.values(B.items)
      .filter((npc) => {
        if (B.filter !== "all" && npc.type !== B.filter) return false;
        if (!q) return true;
        return (
          npc.name.toLowerCase().includes(q) ||
          npc.type.toLowerCase().includes(q) ||
          (npc.notes || "").toLowerCase().includes(q) ||
          npc.attacks.some((a) => a.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    bstList.innerHTML = "";
    if (!list.length) {
      bstList.innerHTML = `<div class="bst-empty">Nenhum NPC encontrado neste filtro. Clique em <strong>+ Novo</strong> para criar.</div>`;
      return;
    }

    list.forEach((npc) => {
      const card = document.createElement("div");
      card.className = "bst-card";
      const statsStr = ATTR_KEYS.map((k) => `${ATTR_SHORT[k]}:${npc.attributes[k]}`).join(" • ");
      const drStr = npc.drHealth || npc.drFocus ? ` • DR ${npc.drHealth}/${npc.drFocus}` : "";
      const atkCount = npc.attacks.length;

      const thumbHtml = npc.tokenPath
        ? `<div class="gm-token-mini has-img"><img src="${esc(npc.tokenPath)}" alt="" /></div>`
        : `<div class="gm-token-mini">${esc(npc.name.slice(0, 2).toUpperCase())}</div>`;

      const inDossier =
        window.GrimorioCampaign && typeof window.GrimorioCampaign.isNpcInDossier === "function"
          ? window.GrimorioCampaign.isNpcInDossier(npc.id)
          : false;

      card.innerHTML = `
        <div class="bst-card-top">
          <div style="display:flex; align-items:center; gap:9px; min-width:0;">
            ${thumbHtml}
            <div class="bst-card-title-wrap">
              <div class="bst-card-name">${esc(npc.name)}</div>
              <div class="bst-card-meta">
                <span class="bst-type-pill">${esc(npc.type)}</span>
                <span>Rank ${npc.rank}</span>
                <span>${npc.size}×${npc.size}</span>
                <span>HP ${npc.hpMax} • FP ${npc.focusMax}${esc(drStr)}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="bst-card-stats">${esc(statsStr)}${atkCount ? ` • ${atkCount} ${atkCount === 1 ? "ataque" : "ataques"}` : ""}</div>
        <div class="bst-card-actions">
          <button type="button" class="small-btn accent" data-bst-spawn="${esc(npc.id)}" title="Criar token único no mapa e adicionar à Iniciativa">+ Mapa &amp; Init</button>
          <button type="button" class="small-btn" data-bst-roll="${esc(npc.id)}" title="Rolar ataque d616 com cálculo de dano">Atacar</button>
          <button type="button" class="small-btn ${inDossier ? "accent" : ""}" data-bst-dossier="${esc(npc.id)}" title="Revelar/Ocultar resumo público deste NPC no Dossiê do Grupo">${inDossier ? "No Dossiê" : "Dossiê"}</button>
          <button type="button" class="small-btn" data-bst-edit="${esc(npc.id)}" title="Editar ficha">Editar</button>
          <button type="button" class="small-btn" data-bst-dup="${esc(npc.id)}" title="Duplicar NPC">Copiar</button>
          <button type="button" class="small-btn danger" data-bst-del="${esc(npc.id)}" title="Excluir NPC">×</button>
        </div>
      `;
      bstList.appendChild(card);
    });

    bstList.querySelectorAll("[data-bst-spawn]").forEach((btn) => {
      btn.addEventListener("click", () => spawnNpcToMapAndInit(B.items[btn.dataset.bstSpawn]));
    });
    bstList.querySelectorAll("[data-bst-roll]").forEach((btn) => {
      btn.addEventListener("click", () => openAttackModal(B.items[btn.dataset.bstRoll]));
    });
    bstList.querySelectorAll("[data-bst-dossier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const npc = B.items[btn.dataset.bstDossier];
        if (npc && window.GrimorioCampaign && typeof window.GrimorioCampaign.toggleNpcDossier === "function") {
          window.GrimorioCampaign.toggleNpcDossier(npc);
          renderList();
        }
      });
    });
    bstList.querySelectorAll("[data-bst-edit]").forEach((btn) => {
      btn.addEventListener("click", () => openEditorModal(B.items[btn.dataset.bstEdit]));
    });
    bstList.querySelectorAll("[data-bst-dup]").forEach((btn) => {
      btn.addEventListener("click", () => duplicateNpc(B.items[btn.dataset.bstDup]));
    });
    bstList.querySelectorAll("[data-bst-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const npc = B.items[btn.dataset.bstDel];
        if (!npc) return;
        if (!window.confirm(`Excluir "${npc.name}" do Bestiário?`)) return;
        removeNpc(npc.id);
        G.showToast(`"${npc.name}" removido do Bestiário.`);
      });
    });
  }

  /* ------------------------------------------------------------------------
     5. AÇÃO RÁPIDA: COLOCAR NO MAPA + INICIATIVA
     ------------------------------------------------------------------------ */
  function spawnNpcToMapAndInit(npc) {
    if (!npc) return;
    const M = window.GrimorioMap;
    const vig = num(npc.attributes && npc.attributes.vigilance, 0);
    const initRoll = G.roll3d6WithMode(vig, "normal");

    let label = npc.name;
    let initId = `init_${Date.now().toString(36)}`;
    if (M && typeof M.createNpcToken === "function") {
      const created = M.createNpcToken(npc);
      label = created.label;
      initId = created.initId;
    }

    G.state.gmInitiative.push({
      id: initId,
      name: label,
      charId: "",
      init: initRoll.total,
      mod: vig,
      hp: npc.hpMax,
      isFantastic: initRoll.isFantastic,
      conditions: [],
      manualOrder: null
    });
    G.state.gmInitiative.forEach((x) => { x.manualOrder = null; });
    G.renderGmInitiative();
    G.pushGmStateToCloud();

    G.showToast(`${label} adicionado ao mapa e à Iniciativa (${initRoll.total})!`, () => {
      G.showView("map");
    }, "Ver Mapa");
  }

  function duplicateNpc(npc) {
    if (!npc) return;
    const copy = normalizeNpc(`bst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, {
      ...npc,
      name: `${npc.name} (Cópia)`
    });
    saveNpc(copy);
    G.showToast(`"${copy.name}" duplicado.`);
  }

  /* ------------------------------------------------------------------------
     6. FORMULÁRIO DE CRIAR / EDITAR NPC (MODAL)
     ------------------------------------------------------------------------ */
  function openEditorModal(existing = null) {
    const isEdit = Boolean(existing);
    const npc = existing
      ? normalizeNpc(existing.id, existing)
      : normalizeNpc(`bst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, {
          name: "",
          type: "Capanga",
          rank: 2,
          size: 1,
          hpMax: 60,
          focusMax: 60,
          attacks: [
            { name: "Ataque Básico", attr: "melee", targetDef: "melee", dmgType: "health", halfOnNormal: false, fantasticEffect: "" }
          ]
        });

    const form = document.createElement("div");
    form.className = "bst-form";

    const attrInputsHtml = ATTR_KEYS.map(
      (k) => `
        <div class="bst-attr-cell">
          <div class="bst-attr-name">${ATTR_LABELS[k]}</div>
          <div class="bst-attr-pair">
            <label>Atrib.
              <input type="number" class="init-input" data-f-attr="${k}" value="${npc.attributes[k]}" min="-5" max="15" />
            </label>
            <label>Defesa
              <input type="number" class="init-input" data-f-def="${k}" value="${npc.defenses[k]}" min="5" max="35" />
            </label>
          </div>
        </div>`
    ).join("");

    const multInputsHtml = OFFENSIVE_KEYS.map(
      (k) => `
        <label class="map-field">+Mult ${ATTR_SHORT[k]} (${ATTR_LABELS[k].split(" ")[0]})
          <input type="number" class="init-input" data-f-mult="${k}" value="${npc.multBonus[k]}" min="0" max="10" />
        </label>`
    ).join("");

    form.innerHTML = `
      <div class="bst-form-grid">
        <label class="map-field span-2">Nome do NPC / Vilão
          <input type="text" class="init-input" id="bstFName" maxlength="50" placeholder="Ex: Sentinela Mark IV" value="${esc(npc.name)}" />
        </label>
        <label class="map-field">Tipo
          <select class="init-input" id="bstFType">
            ${NPC_TYPES.map((t) => `<option value="${t}"${npc.type === t ? " selected" : ""}>${t}</option>`).join("")}
          </select>
        </label>
        <label class="map-field">Rank (1–6)
          <input type="number" class="init-input" id="bstFRank" min="1" max="6" value="${npc.rank}" />
        </label>
        <label class="map-field">Tamanho
          <select class="init-input" id="bstFSize">
            <option value="1"${npc.size === 1 ? " selected" : ""}>1×1 (Normal)</option>
            <option value="2"${npc.size === 2 ? " selected" : ""}>2×2 (Grande)</option>
            <option value="3"${npc.size === 3 ? " selected" : ""}>3×3 (Enorme)</option>
          </select>
        </label>
        <label class="map-field span-3">Link do Token (https://... ou ./tokens/...)
          <input type="text" class="init-input" id="bstFToken" maxlength="500" placeholder="https://... ou ./tokens/sentinela.png" value="${esc(npc.tokenPath)}" />
        </label>
        <div class="span-4 token-preview-wrap">
          <div class="token-preview-square" id="bstFTokenPreview"></div>
          <div class="map-muted" id="bstFTokenHint">Pré-visualização do token quadrado no Grid de Batalha.</div>
        </div>
      </div>

      <div class="gm-section-label">Atributos &amp; Defesas (Defesa = 10 + Atributo automaticamente)</div>
      <div class="bst-attr-grid">${attrInputsHtml}</div>

      <div class="gm-section-label">Recursos, DR &amp; Bônus de Multiplicador</div>
      <div class="bst-form-grid">
        <label class="map-field">Saúde Máx
          <input type="number" class="init-input" id="bstFHp" min="1" value="${npc.hpMax}" />
        </label>
        <label class="map-field">Focus Máx
          <input type="number" class="init-input" id="bstFFp" min="1" value="${npc.focusMax}" />
        </label>
        <label class="map-field">DR Saúde (Sturdy)
          <input type="number" class="init-input" id="bstFDrH" min="0" max="10" value="${npc.drHealth}" />
        </label>
        <label class="map-field">DR Focus (Uncanny)
          <input type="number" class="init-input" id="bstFDrF" min="0" max="10" value="${npc.drFocus}" />
        </label>
        ${multInputsHtml}
      </div>

      <div class="bst-attacks-head">
        <div class="gm-section-label">Ataques &amp; Poderes Resumidos</div>
        <button type="button" class="small-btn" id="bstAddAtkRowBtn">+ Adicionar Ataque</button>
      </div>
      <div class="bst-attacks-list" id="bstAttacksEditor"></div>

      <label class="map-field">Notas Secretas do Mestre
        <textarea class="gm-notes-area bst-notes-input" id="bstFNotes" placeholder="Táticas, fraquezas, falas, segredos...">${esc(npc.notes)}</textarea>
      </label>
    `;

    // Pré-visualização imediata do token quadrado no Bestiário
    const tokIn = form.querySelector("#bstFToken");
    const tokPrev = form.querySelector("#bstFTokenPreview");
    const tokHint = form.querySelector("#bstFTokenHint");
    function updateBstTokenPreview() {
      const raw = (tokIn.value || "").trim();
      if (!raw) {
        tokPrev.innerHTML = `<span>${esc((form.querySelector("#bstFName").value || "NP").slice(0, 2).toUpperCase())}</span>`;
        tokHint.textContent = "Sem link — usará iniciais no token quadrado.";
        return;
      }
      if (/^(data|blob|javascript):/i.test(raw)) {
        tokPrev.innerHTML = `<span>⚠</span>`;
        tokHint.textContent = "Base64 não é permitido. Use link https://... ou ./tokens/...";
        return;
      }
      const clean = sanitizePath(raw);
      if (!clean) {
        tokPrev.innerHTML = `<span>?</span>`;
        tokHint.textContent = "Informe um link começando com https:// ou ./tokens/...";
        return;
      }
      const img = document.createElement("img");
      img.src = clean;
      img.alt = "Token";
      img.onerror = () => {
        tokPrev.innerHTML = `<span>!</span>`;
        tokHint.textContent = "Não foi possível carregar este link (verifique se aponta direto para a imagem).";
      };
      img.onload = () => {
        tokHint.textContent = "Pré-visualização carregada! Será usada no token quadrado desta criatura.";
      };
      tokPrev.innerHTML = "";
      tokPrev.appendChild(img);
    }
    tokIn.addEventListener("input", updateBstTokenPreview);
    updateBstTokenPreview();

    // Cálculo automático de Defesa = 10 + Atributo quando a defesa ainda não foi alterada manualmente
    ATTR_KEYS.forEach((k) => {
      const aIn = form.querySelector(`[data-f-attr="${k}"]`);
      const dIn = form.querySelector(`[data-f-def="${k}"]`);
      let lastAuto = 10 + num(aIn.value, 0);
      let customDef = num(dIn.value, lastAuto) !== lastAuto;
      dIn.addEventListener("input", () => {
        customDef = num(dIn.value, lastAuto) !== 10 + num(aIn.value, 0);
      });
      aIn.addEventListener("input", () => {
        const val = num(aIn.value, 0);
        lastAuto = 10 + val;
        if (!customDef) dIn.value = lastAuto;
      });
    });

    const atkContainer = form.querySelector("#bstAttacksEditor");
    function addAttackRow(atk = {}) {
      const row = document.createElement("div");
      row.className = "bst-atk-row";
      row.innerHTML = `
        <input type="text" class="init-input" data-a-name placeholder="Nome do ataque/poder" maxlength="60" value="${esc(atk.name || "")}" />
        <select class="init-input" data-a-attr title="Atributo usado">
          ${OFFENSIVE_KEYS.map((k) => `<option value="${k}"${(atk.attr || "melee") === k ? " selected" : ""}>${ATTR_LABELS[k]}</option>`).join("")}
        </select>
        <select class="init-input" data-a-def title="Defesa alvo">
          ${ATTR_KEYS.map((k) => `<option value="${k}"${(atk.targetDef || "melee") === k ? " selected" : ""}>vs ${ATTR_LABELS[k]}</option>`).join("")}
        </select>
        <select class="init-input" data-a-dmg title="Tipo de dano">
          <option value="health"${atk.dmgType !== "focus" ? " selected" : ""}>Saúde</option>
          <option value="focus"${atk.dmgType === "focus" ? " selected" : ""}>Focus</option>
        </select>
        <button type="button" class="small-btn danger" data-a-del title="Remover ataque">×</button>
        <input type="text" class="init-input bst-atk-eff" data-a-eff placeholder="Efeito Fantástico (opcional)" maxlength="180" value="${esc(atk.fantasticEffect || "")}" />
        <label class="bst-atk-half"><input type="checkbox" data-a-half${atk.halfOnNormal ? " checked" : ""} /> Área (½ normal / cheio em Fantástico)</label>
      `;
      row.querySelector("[data-a-del]").addEventListener("click", () => row.remove());
      atkContainer.appendChild(row);
    }

    (npc.attacks.length ? npc.attacks : [{ name: "Ataque Básico", attr: "melee", targetDef: "melee", dmgType: "health" }]).forEach(addAttackRow);
    form.querySelector("#bstAddAtkRowBtn").addEventListener("click", () => addAttackRow());

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Bestiário do Mestre • d616",
      title: isEdit ? `Editar: ${npc.name}` : "Novo NPC / Vilão",
      wide: true,
      customEl: form,
      actions: [
        {
          label: isEdit ? "Salvar Alterações" : "Criar NPC",
          onClick: () => {
            const name = (form.querySelector("#bstFName").value || "").trim();
            if (!name) {
              G.showToast("Informe o nome do NPC.");
              form.querySelector("#bstFName").focus();
              return;
            }
            const attributes = {};
            const defenses = {};
            ATTR_KEYS.forEach((k) => {
              attributes[k] = num(form.querySelector(`[data-f-attr="${k}"]`).value, 0);
              defenses[k] = num(form.querySelector(`[data-f-def="${k}"]`).value, 10 + attributes[k]);
            });
            const multBonus = {};
            OFFENSIVE_KEYS.forEach((k) => {
              multBonus[k] = Math.max(0, num(form.querySelector(`[data-f-mult="${k}"]`).value, 0));
            });
            const attacks = [];
            atkContainer.querySelectorAll(".bst-atk-row").forEach((row) => {
              const aName = (row.querySelector("[data-a-name]").value || "").trim();
              if (!aName) return;
              attacks.push({
                name: aName,
                attr: row.querySelector("[data-a-attr]").value,
                targetDef: row.querySelector("[data-a-def]").value,
                dmgType: row.querySelector("[data-a-dmg]").value,
                halfOnNormal: row.querySelector("[data-a-half]").checked,
                fantasticEffect: (row.querySelector("[data-a-eff]").value || "").trim()
              });
            });

            const rawTok = (form.querySelector("#bstFToken").value || "").trim();
            if (/^(data|blob|javascript):/i.test(rawTok)) {
              G.showToast("Base64 não é permitido no token. Use link https://... ou ./tokens/...");
              return;
            }
            if (rawTok && !sanitizePath(rawTok)) {
              G.showToast("Link do token inválido. Use https://... ou ./tokens/...");
              return;
            }

            saveNpc({
              id: npc.id,
              name,
              type: form.querySelector("#bstFType").value,
              rank: num(form.querySelector("#bstFRank").value, 1),
              size: num(form.querySelector("#bstFSize").value, 1),
              tokenPath: form.querySelector("#bstFToken").value,
              attributes,
              defenses,
              hpMax: num(form.querySelector("#bstFHp").value, 30),
              focusMax: num(form.querySelector("#bstFFp").value, 30),
              drHealth: num(form.querySelector("#bstFDrH").value, 0),
              drFocus: num(form.querySelector("#bstFDrF").value, 0),
              multBonus,
              attacks,
              notes: form.querySelector("#bstFNotes").value
            });
            G.closeModal();
            G.showToast(`"${name}" salvo no Bestiário.`);
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     7. ROLADOR DE ATAQUE d616 DO BESTIÁRIO (usa calculateDamage existente)
     ------------------------------------------------------------------------ */
  function openAttackModal(npc, sourceTokenId = null) {
    if (!npc) return;
    const M = window.GrimorioMap;
    const sourceTok = sourceTokenId && M ? M.getToken(sourceTokenId) : null;
    const actorLabel = sourceTok ? sourceTok.label : npc.name;

    const attacks = npc.attacks.length
      ? npc.attacks
      : OFFENSIVE_KEYS.map((k) => ({
          name: `Ataque (${ATTR_LABELS[k]})`,
          attr: k,
          targetDef: k,
          dmgType: "health",
          halfOnNormal: false,
          fantasticEffect: ""
        }));

    const targets = M && typeof M.getTargetOptions === "function" ? M.getTargetOptions(sourceTokenId) : [];

    const wrap = document.createElement("div");
    wrap.className = "roller-box";
    wrap.innerHTML = `
      <div class="bst-roll-grid">
        <label class="map-field">Ataque / Poder
          <select class="init-input" id="bstAtkSelect">
            ${attacks.map((a, i) => `<option value="${i}">${esc(a.name)} (${ATTR_SHORT[a.attr]} vs ${ATTR_SHORT[a.targetDef]} • ${a.dmgType === "focus" ? "Focus" : "Saúde"})</option>`).join("")}
          </select>
        </label>
        <label class="map-field">Alvo no Mapa (opcional)
          <select class="init-input" id="bstTargetSelect">
            <option value="">— Manual —</option>
            ${targets.map((t) => `<option value="${esc(t.id)}">${esc(t.label)} (DR ${t.drHealth}/${t.drFocus})</option>`).join("")}
          </select>
        </label>
      </div>

      <div class="roll-mode-row" id="bstRollModes"></div>

      <div class="damage-controls-row">
        <span id="bstFormulaHint">Fórmula: —</span>
        <label class="dr-inline-wrap">
          <span>DR do Alvo:</span>
          <input type="number" id="bstTargetDrInput" class="dr-mini-input" value="0" min="0" max="20" />
        </label>
      </div>

      <label class="bst-secret-toggle">
        <input type="checkbox" id="bstSecretCheck" />
        <span>Rolagem Oculta (não envia para o Feed ao Vivo)</span>
      </label>

      <div class="roll-result-area" id="bstRollResult">
        <span class="roll-total-line">Escolha o ataque e clique em <strong>Rolar Ataque d616</strong>.</span>
      </div>
    `;

    const atkSel = wrap.querySelector("#bstAtkSelect");
    const tgtSel = wrap.querySelector("#bstTargetSelect");
    const drIn = wrap.querySelector("#bstTargetDrInput");
    const secretChk = wrap.querySelector("#bstSecretCheck");
    const modeRow = wrap.querySelector("#bstRollModes");
    const formulaHint = wrap.querySelector("#bstFormulaHint");
    const resultArea = wrap.querySelector("#bstRollResult");

    let mode = "normal";
    let lastRoll = null;

    function currentAttack() {
      return attacks[Number(atkSel.value) || 0] || attacks[0];
    }

    function currentTarget() {
      return targets.find((t) => t.id === tgtSel.value) || null;
    }

    function updateFormulaHint() {
      const a = currentAttack();
      const score = num(npc.attributes[a.attr], 0);
      const mult = npc.rank + num(npc.multBonus[a.attr], 0);
      const tgt = currentTarget();
      const defVal = tgt && tgt.defenses ? tgt.defenses[a.targetDef] : null;
      formulaHint.innerHTML =
        `Fórmula: <strong style="color:var(--accent-bright);">(dM × ${mult}) + ${score}</strong>` +
        (defVal != null ? ` • Def. alvo (${ATTR_LABELS[a.targetDef]}): <strong>${defVal}</strong>` : "");
    }

    function syncTargetDr() {
      const a = currentAttack();
      const tgt = currentTarget();
      if (tgt) {
        drIn.value = a.dmgType === "focus" ? tgt.drFocus : tgt.drHealth;
      }
      updateFormulaHint();
      if (lastRoll) renderResult(lastRoll);
    }

    const bstEt =
      window.GrimorioDice && typeof window.GrimorioDice.createEdgeTroubleControl === "function"
        ? window.GrimorioDice.createEdgeTroubleControl()
        : null;
    if (bstEt) {
      modeRow.replaceWith(bstEt.el);
    }

    function renderModes() {
      if (bstEt) return;
      modeRow.innerHTML = "";
      [
        { id: "trouble", label: "Trouble (Desv.)" },
        { id: "normal", label: "Normal" },
        { id: "edge", label: "Edge (Vant.)" }
      ].forEach((m) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `mode-pill${mode === m.id ? " active" : ""}`;
        b.textContent = m.label;
        b.addEventListener("click", () => {
          mode = m.id;
          renderModes();
        });
        modeRow.appendChild(b);
      });
    }

    function computeDmg(rollRes) {
      const a = currentAttack();
      return G.calculateDamage({
        marvelDie: rollRes.marvel,
        rank: npc.rank,
        multBonus: num(npc.multBonus[a.attr], 0),
        abilityScore: num(npc.attributes[a.attr], 0),
        focusBoost: 0,
        targetDR: Math.max(0, parseInt(drIn.value, 10) || 0),
        halfOnNormal: Boolean(a.halfOnNormal)
      });
    }

    function renderResult(rollRes) {
      const a = currentAttack();
      const dmg = computeDmg(rollRes);
      const dmgLabel = a.dmgType === "focus" ? "Focus" : "Saúde";
      const tgt = currentTarget();
      const defVal = tgt && tgt.defenses ? tgt.defenses[a.targetDef] : null;
      const hitBadge =
        defVal != null
          ? rollRes.total >= defVal
            ? `<span class="roll-fantastic-tag">ACERTOU (≥ ${defVal})</span>`
            : `<span class="bst-miss-tag">ERROU (&lt; ${defVal})</span>`
          : "";

      const diceHtml =
        window.GrimorioDice && typeof window.GrimorioDice.renderDiceResultHtml === "function"
          ? window.GrimorioDice.renderDiceResultHtml(rollRes, "Acerto")
          : `<div class="dice-row"><div class="die-chip">${rollRes.d1}</div><div class="die-chip marvel-die">${rollRes.isFantastic ? "M" : rollRes.marvel}</div><div class="die-chip">${rollRes.d3}</div></div>
             <div class="roll-total-line">Acerto: <strong>${rollRes.total}</strong></div>`;

      resultArea.innerHTML = `
        ${diceHtml}
        ${hitBadge ? `<div style="margin-top:-4px;">${hitBadge}</div>` : ""}
        ${G.renderDamageCardHtml(dmg, dmgLabel, a.fantasticEffect || "")}
        ${
          tgt && dmg.finalDamage > 0 && M
            ? `<button type="button" class="small-btn accent" id="bstApplyDmgBtn" style="width:100%;margin-top:4px;">Aplicar −${dmg.finalDamage} ${dmgLabel} em ${esc(tgt.label)}</button>`
            : ""
        }
      `;

      const applyBtn = resultArea.querySelector("#bstApplyDmgBtn");
      if (applyBtn && tgt && M) {
        applyBtn.addEventListener("click", () => {
          M.applyVitalDelta(tgt.id, a.dmgType, -dmg.finalDamage, `Ataque de ${actorLabel}`);
          applyBtn.disabled = true;
          applyBtn.textContent = `✓ −${dmg.finalDamage} ${dmgLabel} aplicado em ${tgt.label}`;
        });
      }
    }

    function executeRoll() {
      const a = currentAttack();
      const score = num(npc.attributes[a.attr], 0);
      const res = G.roll3d6WithMode(score, bstEt ? bstEt.getValue() : mode);
      lastRoll = res;
      renderResult(res);

      const dmg = computeDmg(res);
      const dmgLabel = a.dmgType === "focus" ? "Focus" : "Saúde";
      const tgt = currentTarget();
      const fantLabel = res.isUltimateFantastic ? " ✦ ULTIMATE FANTASTIC!" : res.isFantastic ? " ★ FANTASTIC!" : "";

      if (window.GrimorioDice && typeof window.GrimorioDice.showRollOverlay === "function") {
        window.GrimorioDice.showRollOverlay(res, {
          actor: actorLabel,
          title: a.name,
          secret: secretChk.checked,
          damageText: `Dano (${dmgLabel}): ${dmg.finalDamage}`
        });
      }

      if (!secretChk.checked) {
        G.logSessionEvent(
          "roll",
          `${actorLabel} usou ${a.name}${tgt ? ` em ${tgt.label}` : ""}: ${res.total}${fantLabel} • Dano: ${dmg.finalDamage} (${dmgLabel})`,
          `Dados: [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${score}${res.extraNote} | Fórmula: ${dmg.formulaText} | DR alvo: ${dmg.targetDR}${res.isFantastic && a.fantasticEffect ? ` | Efeito: ${a.fantasticEffect}` : ""}`,
          actorLabel
        );
      } else {
        G.showToast(`Rolagem oculta (${actorLabel}): Acerto ${res.total} • Dano ${dmg.finalDamage}`);
      }
    }

    atkSel.addEventListener("change", syncTargetDr);
    tgtSel.addEventListener("change", syncTargetDr);
    drIn.addEventListener("input", () => {
      if (lastRoll) renderResult(lastRoll);
    });

    renderModes();
    updateFormulaHint();

    const badges = [
      { label: "Tipo", value: npc.type },
      { label: "Rank", value: npc.rank },
      { label: "Saúde", value: npc.hpMax },
      { label: "DR", value: `${npc.drHealth}/${npc.drFocus}` }
    ];

    G.openModal({
      iconHtml: G.ICONS.dice,
      category: `Ataque de NPC • Bestiário d616`,
      title: actorLabel,
      badges,
      description: npc.notes || "Selecione um ataque e role 3d6 com cálculo automático de dano d616.",
      customEl: wrap,
      actions: [{ label: "Rolar Ataque d616", onClick: executeRoll }]
    });
  }

  /* ------------------------------------------------------------------------
     8. EVENTOS
     ------------------------------------------------------------------------ */
  bstSearchInput.addEventListener("input", () => {
    B.search = bstSearchInput.value || "";
    renderList();
  });

  bstFilters.querySelectorAll("[data-bst-filter]").forEach((pill) => {
    pill.addEventListener("click", () => {
      B.filter = pill.dataset.bstFilter;
      bstFilters.querySelectorAll("[data-bst-filter]").forEach((p) => p.classList.toggle("active", p === pill));
      renderList();
    });
  });

  bstNewBtn.addEventListener("click", () => openEditorModal(null));

  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:view", (e) => {
    if (e.detail && e.detail.view === "gm" && G.state.sessionRole === "gm" && G.isCloudReady() && !B.seededCloud && !Object.keys(B.items).length) {
      seedCloudDefaultsIfEmpty();
    }
  });

  window.GrimorioBestiary = {
    getTemplate: (id) => (B.items[id] ? { ...B.items[id] } : null),
    openAttackModal,
    openEditorModal,
    refreshList: renderList,
    exportBackup: () => Object.values(B.items),
    importBackup: async (arr) => {
      if (!Array.isArray(arr) || G.state.sessionRole !== "gm") return;
      for (const raw of arr) {
        if (!raw || !raw.id) continue;
        const clean = normalizeNpc(raw.id, raw);
        await saveNpc(clean);
      }
      renderList();
    }
  };

  seedLocalDefaults();
  if (G.isCloudReady()) attachListeners();
})();
