/* ==========================================================================
   COMPÊNDIO INTEGRADO & MOTOR DE FICHAS 100% MODULARES (MARVEL d616)
   --------------------------------------------------------------------------
   • Arquitetura ultra-leve para GitHub Pages + Firebase Spark:
     - Carrega ./data/{powers,traits,tags,items,rules}.json sob demanda (lazy)
       e guarda em memória + localStorage com versão (grimorio_cmp_v1_*).
     - Salva no Firestore APENAS IDs (powerIds, traitIds, tagIds, itemIds),
       notas curtas e entradas customizadas — NUNCA duplica descrições longas.
   • Permite pesquisar, filtrar, adicionar/remover com 1 clique, reordenar
     e criar poderes, traços, tags e itens customizados em tempo real.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Compêndio: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const CACHE_PREFIX = "grimorio_cmp_v3_";
  const DATA_VER = "ux11";
  const CATEGORIES = ["powers", "traits", "tags", "items", "rules"];

  /* ------------------------------------------------------------------------
     1. CACHE & LAZY LOADER DOS ARQUIVOS ESTÁTICOS (GitHub Pages + Local file://)
     ------------------------------------------------------------------------ */
  const store = {
    powers: null,
    traits: null,
    tags: null,
    items: null,
    rules: null
  };
  const fallbackUsed = {};
  const maps = {
    powers: new Map(),
    traits: new Map(),
    tags: new Map(),
    items: new Map()
  };
  const inflight = {};
  const chunkWaiters = {};

  window.__CMP_CHUNK = function (cat, data) {
    if (!CATEGORIES.includes(cat) || !Array.isArray(data)) return;
    fallbackUsed[cat] = false;
    indexCategory(cat, data);
    writeLocalCache(cat, data);
    if (Array.isArray(chunkWaiters[cat])) {
      const list = chunkWaiters[cat].splice(0);
      list.forEach((fn) => fn(data));
    }
    document.dispatchEvent(new CustomEvent("grimorio:compendium-loaded", { detail: { category: cat } }));
  };

  function indexCategory(cat, arr) {
    store[cat] = Array.isArray(arr) ? arr : [];
    if (maps[cat]) {
      maps[cat].clear();
      store[cat].forEach((entry) => {
        if (entry && entry.id) maps[cat].set(entry.id, entry);
      });
    }
  }

  function readLocalCache(cat) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + cat);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeLocalCache(cat, arr) {
    try {
      localStorage.setItem(CACHE_PREFIX + cat, JSON.stringify(arr));
    } catch (e) {}
  }

  function loadScriptChunk(cat) {
    return new Promise((resolve, reject) => {
      if (!chunkWaiters[cat]) chunkWaiters[cat] = [];
      let done = false;
      const finish = (data) => {
        if (done) return;
        done = true;
        resolve(data);
      };
      chunkWaiters[cat].push(finish);

      const s = document.createElement("script");
      s.src = `./data/${cat}.js?v=${DATA_VER}`;
      s.async = true;
      s.onload = () => {
        setTimeout(() => {
          if (!done) {
            done = true;
            reject(new Error(`Chunk ${cat}.js carregou sem registrar dados`));
          }
        }, 60);
      };
      s.onerror = () => {
        if (!done) {
          done = true;
          reject(new Error(`Falha ao carregar ./data/${cat}.js`));
        }
      };
      document.head.appendChild(s);
    });
  }

  // Carrega categoria sob demanda: memória → localStorage → fetch JSON (HTTP) ou script chunk (file:// / fallback)
  async function loadCategory(cat, forceNetwork = false) {
    if (!CATEGORIES.includes(cat)) return [];
    if (!forceNetwork && Array.isArray(store[cat]) && !fallbackUsed[cat]) return store[cat];
    if (!forceNetwork) {
      const cached = readLocalCache(cat);
      if (cached) {
        fallbackUsed[cat] = false;
        indexCategory(cat, cached);
        if (/^https?:/i.test(window.location.protocol)) {
          fetchCategoryNetwork(cat).catch(() => {});
        }
        return store[cat];
      }
    }
    if (inflight[cat]) return inflight[cat];
    inflight[cat] = (async () => {
      const isHttp = /^https?:/i.test(window.location.protocol);
      if (isHttp) {
        try {
          return await fetchCategoryNetwork(cat);
        } catch (errJson) {
          try {
            return await loadScriptChunk(cat);
          } catch (errJs) {
            console.warn(`Compêndio: falha ao carregar ./data/${cat}.json/.js:`, errJson, errJs);
          }
        }
      } else {
        // file:// local: usa script chunk diretamente (sem bloqueio de CORS)
        try {
          return await loadScriptChunk(cat);
        } catch (errLocal) {
          console.warn(`Compêndio: falha ao carregar ./data/${cat}.js localmente:`, errLocal);
        }
      }
      fallbackUsed[cat] = true;
      if (!Array.isArray(store[cat])) indexCategory(cat, buildFallbackCategory(cat));
      return store[cat];
    })().finally(() => {
      delete inflight[cat];
    });
    return inflight[cat];
  }

  async function fetchCategoryNetwork(cat) {
    const res = await fetch(`./data/${cat}.json?v=${DATA_VER}`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("JSON inválido");
    fallbackUsed[cat] = false;
    indexCategory(cat, data);
    writeLocalCache(cat, data);
    document.dispatchEvent(new CustomEvent("grimorio:compendium-loaded", { detail: { category: cat } }));
    return store[cat];
  }

  // Fallback instantâneo caso o usuário abra index.html direto via file:// (bloqueado por CORS)
  function buildFallbackCategory(cat) {
    const out = [];
    const seen = new Set();
    if (cat === "powers") {
      G.CHARACTER_IDS.forEach((cid) => {
        const def = G.CHARACTERS[cid];
        (def.powerGroups || []).forEach((grp) => {
          (grp.powers || []).forEach((p) => {
            if (p.id && !seen.has(p.id)) {
              seen.add(p.id);
              out.push({ ...p, set: p.set || grp.title, iconKey: p.iconKey || grp.iconKey || "star" });
            }
          });
        });
      });
    } else if (cat === "traits" || cat === "tags") {
      G.CHARACTER_IDS.forEach((cid) => {
        const def = G.CHARACTERS[cid];
        (def[cat] || []).forEach((t) => {
          if (t.id && !seen.has(t.id)) {
            seen.add(t.id);
            out.push({ ...t });
          }
        });
      });
    } else if (cat === "items") {
      out.push({
        id: "itm_quartz_visor",
        name: "Visor de Quartzo-Rubi (Ciclope)",
        cat: "Equipamento Especial",
        range: "Pessoal",
        bonus: "Controle de Rajadas Ópticas",
        desc: "Contém e modula as rajadas de força de Scott Summers."
      });
    }
    return out;
  }

  // Pré-carrega em segundo plano os catálogos usados pelas fichas (sem travar renderização inicial)
  function warmSheetCatalogs() {
    Promise.all(["powers", "traits", "tags", "items"].map((c) => loadCategory(c))).then(() => {
      if (typeof G.refreshActiveSheetModular === "function") {
        G.refreshActiveSheetModular();
      }
    });
  }

  /* ------------------------------------------------------------------------
     2. RESOLUÇÃO MODULAR DE FICHAS (IDs → OBJETOS COMPLETOS)
     ------------------------------------------------------------------------ */
  function getById(cat, id) {
    if (!id) return null;
    if (maps[cat] && maps[cat].has(id)) return maps[cat].get(id);
    // Fallback em CHARACTERS embutidos enquanto JSON ainda carrega
    if (cat === "powers") {
      for (const cid of G.CHARACTER_IDS) {
        const def = G.CHARACTERS[cid];
        for (const grp of def.powerGroups || []) {
          const found = (grp.powers || []).find((p) => p.id === id);
          if (found) return { ...found, set: found.set || grp.title, iconKey: found.iconKey || grp.iconKey || "star" };
        }
      }
    } else if (cat === "traits" || cat === "tags") {
      for (const cid of G.CHARACTER_IDS) {
        const found = (G.CHARACTERS[cid][cat] || []).find((x) => x.id === id);
        if (found) return found;
      }
    }
    return null;
  }

  function ensureModularArrays(charId) {
    const c = G.charStates[charId];
    const def = G.CHARACTERS[charId];
    if (!c || !def) return null;
    if (!Array.isArray(c.powerIds)) c.powerIds = [...(def.defaultPowerIds || [])];
    if (!Array.isArray(c.traitIds)) c.traitIds = [...(def.defaultTraitIds || [])];
    if (!Array.isArray(c.tagIds)) c.tagIds = [...(def.defaultTagIds || [])];
    if (!Array.isArray(c.itemIds)) c.itemIds = [...(def.defaultItemIds || [])];
    if (!Array.isArray(c.customPowers)) c.customPowers = [];
    if (!Array.isArray(c.customTraits)) c.customTraits = [];
    if (!Array.isArray(c.customTags)) c.customTags = [];
    if (!Array.isArray(c.customItems)) c.customItems = [];
    if (!c.powerNotes || typeof c.powerNotes !== "object") c.powerNotes = {};
    return c;
  }

  function resolveCharPowers(charId) {
    const c = ensureModularArrays(charId);
    if (!c) return [];
    const customMap = new Map(c.customPowers.map((p) => [p.id, p]));
    const list = [];
    c.powerIds.forEach((id) => {
      const base = customMap.get(id) || getById("powers", id);
      if (!base) return;
      const note = c.powerNotes[id] || "";
      list.push({
        ...base,
        usesConcentration: Boolean(base.conc || base.usesConcentration),
        isCustom: customMap.has(id),
        personalNote: note
      });
    });
    // Qualquer poder customizado que porventura não esteja em powerIds também entra
    c.customPowers.forEach((cp) => {
      if (!c.powerIds.includes(cp.id)) {
        list.push({
          ...cp,
          usesConcentration: Boolean(cp.conc || cp.usesConcentration),
          isCustom: true,
          personalNote: c.powerNotes[cp.id] || ""
        });
      }
    });
    return list;
  }

  function resolveCharPowerGroups(charId) {
    const powers = resolveCharPowers(charId);
    const groupsMap = new Map();
    const order = [];
    powers.forEach((p) => {
      const title = (p.set || "PODERES").toUpperCase();
      if (!groupsMap.has(title)) {
        groupsMap.set(title, { title, iconKey: p.iconKey || "star", powers: [] });
        order.push(title);
      }
      groupsMap.get(title).powers.push(p);
    });
    return order.map((k) => groupsMap.get(k));
  }

  function resolveCharList(charId, cat) {
    const c = ensureModularArrays(charId);
    if (!c) return [];
    const idKey = cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const customKey = cat === "traits" ? "customTraits" : cat === "tags" ? "customTags" : "customItems";
    const customMap = new Map(c[customKey].map((x) => [x.id, x]));
    const out = [];
    c[idKey].forEach((id) => {
      const obj = customMap.get(id) || getById(cat, id);
      if (obj) out.push({ ...obj, isCustom: customMap.has(id) });
    });
    c[customKey].forEach((cx) => {
      if (!c[idKey].includes(cx.id)) out.push({ ...cx, isCustom: true });
    });
    return out;
  }

  // Recalcula bônus passivos (Accuracy, Brilliance, Mighty, Discipline, Sturdy, Uncanny) dinamicamente!
  function computeDerivedBonuses(charId) {
    const powers = resolveCharPowers(charId);
    const multBonus = { melee: 0, agility: 0, ego: 0, logic: 0 };
    const nonCombatBonus = { melee: 0, agility: 0, ego: 0, logic: 0 };
    let drHealth = 0;
    let drFocus = 0;

    powers.forEach((p) => {
      const pas = p.passive;
      if (!pas) return;
      if (pas.multBonus && pas.multBonus.attr) {
        const a = pas.multBonus.attr;
        multBonus[a] = Math.max(multBonus[a] || 0, Number(pas.multBonus.value) || 0);
      }
      if (pas.nonCombat && pas.nonCombat.attr) {
        const a = pas.nonCombat.attr;
        nonCombatBonus[a] = Math.max(nonCombatBonus[a] || 0, Number(pas.nonCombat.value) || 0);
      }
      if (pas.drHealth) drHealth = Math.max(drHealth, Number(pas.drHealth) || 0);
      if (pas.drFocus) drFocus = Math.max(drFocus, Number(pas.drFocus) || 0);
    });

    const concPowers = powers.filter((p) => p.conc || p.usesConcentration).map((p) => p.name);
    if (!concPowers.includes("Outro efeito contínuo")) concPowers.push("Outro efeito contínuo");

    return { multBonus, nonCombatBonus, drHealth, drFocus, concPowers };
  }

  /* ------------------------------------------------------------------------
     3. OPERAÇÕES MODULARES (ADICIONAR / REMOVER / REORDENAR / NOTAS / CUSTOM)
     ------------------------------------------------------------------------ */
  function canEditChar(charId) {
    if (!charId || !G.CHARACTERS[charId]) return false;
    if (G.state.sessionRole === "gm") return true;
    return G.state.sessionRole === `player_${charId}`;
  }

  function hasEntry(charId, cat, id) {
    const c = ensureModularArrays(charId);
    if (!c) return false;
    const key = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    return c[key].includes(id);
  }

  function toggleEntryOnChar(charId, cat, id, entryName = "") {
    if (!canEditChar(charId)) {
      G.showToast("Você só pode editar a sua própria ficha.");
      return false;
    }
    const c = ensureModularArrays(charId);
    const key = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const customKey =
      cat === "powers" ? "customPowers" : cat === "traits" ? "customTraits" : cat === "tags" ? "customTags" : "customItems";

    const idx = c[key].indexOf(id);
    const def = G.CHARACTERS[charId];
    let added = false;

    if (idx >= 0) {
      c[key].splice(idx, 1);
      c[customKey] = c[customKey].filter((x) => x.id !== id);
      if (cat === "powers" && c.powerNotes[id]) delete c.powerNotes[id];
    } else {
      c[key].push(id);
      added = true;
    }

    sfx(added ? "confirm" : "click");
    G.syncCharUI(charId, true);
    if (typeof G.refreshActiveSheetModular === "function") G.refreshActiveSheetModular();

    const label = entryName || (getById(cat, id) && (getById(cat, id).name || getById(cat, id).en)) || id;
    const catLabel = cat === "powers" ? "Poder" : cat === "traits" ? "Traço" : cat === "tags" ? "Tag" : "Item";
    G.showToast(`${catLabel} "${label}" ${added ? "adicionado à" : "removido da"} ficha de ${def.firstName}.`);
    G.logSessionEvent(
      "system",
      `${added ? "+" : "−"} ${catLabel} em ${def.fullName}: ${label}`,
      "Ficha modular atualizada (sincronizada por ID)",
      G.state.sessionRole === "gm" ? "Mestre" : def.fullName
    );
    return added;
  }

  function moveEntryOrder(charId, cat, id, delta) {
    if (!canEditChar(charId)) return;
    const c = ensureModularArrays(charId);
    const key = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const arr = c[key];
    const idx = arr.indexOf(id);
    if (idx < 0) return;
    const next = idx + delta;
    if (next < 0 || next >= arr.length) return;
    const [moved] = arr.splice(idx, 1);
    arr.splice(next, 0, moved);
    sfx("click");
    G.syncCharUI(charId, true);
    if (typeof G.refreshActiveSheetModular === "function") G.refreshActiveSheetModular();
  }

  function setPowerNote(charId, powerId, text) {
    if (!canEditChar(charId)) return;
    const c = ensureModularArrays(charId);
    const clean = String(text || "").trim().slice(0, 240);
    if (clean) c.powerNotes[powerId] = clean;
    else delete c.powerNotes[powerId];
    G.syncCharUI(charId, true);
  }

  function addCustomEntry(charId, cat, entry) {
    if (!canEditChar(charId)) {
      G.showToast("Sem permissão para editar esta ficha.");
      return null;
    }
    const c = ensureModularArrays(charId);
    const idKey = cat === "powers" ? "powerIds" : cat === "traits" ? "traitIds" : cat === "tags" ? "tagIds" : "itemIds";
    const customKey =
      cat === "powers" ? "customPowers" : cat === "traits" ? "customTraits" : cat === "tags" ? "customTags" : "customItems";

    const id = `cust_${cat.slice(0, 3)}_${Date.now().toString(36)}`;
    const cleanEntry = { ...entry, id };
    c[customKey].push(cleanEntry);
    c[idKey].push(id);
    sfx("confirm");
    G.syncCharUI(charId, true);
    if (typeof G.refreshActiveSheetModular === "function") G.refreshActiveSheetModular();

    const def = G.CHARACTERS[charId];
    G.showToast(`Entrada customizada adicionada à ficha de ${def.firstName}!`);
    return cleanEntry;
  }

  function openCustomEntryModal(charId, defaultCat = "powers") {
    if (!canEditChar(charId)) {
      G.showToast("Você só pode criar entradas na sua própria ficha.");
      return;
    }
    const def = G.CHARACTERS[charId];
    let cat = defaultCat;

    const wrap = document.createElement("div");
    wrap.className = "cmp-custom-form";

    const catRow = document.createElement("div");
    catRow.className = "roll-mode-row";
    [
      { id: "powers", label: "Poder" },
      { id: "traits", label: "Traço" },
      { id: "tags", label: "Tag" },
      { id: "items", label: "Item" }
    ].forEach((opt) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `mode-pill${cat === opt.id ? " active" : ""}`;
      b.textContent = opt.label;
      b.addEventListener("click", () => {
        cat = opt.id;
        catRow.querySelectorAll(".mode-pill").forEach((x) => x.classList.toggle("active", x === b));
        renderFields();
      });
      catRow.appendChild(b);
    });
    wrap.appendChild(catRow);

    const fieldsBox = document.createElement("div");
    fieldsBox.className = "cmp-form-fields";
    wrap.appendChild(fieldsBox);

    function renderFields() {
      if (cat === "powers") {
        fieldsBox.innerHTML = `
          <div class="cmp-field-grid">
            <label class="map-field">Nome do Poder
              <input type="text" id="custName" class="init-input" maxlength="60" placeholder="Ex: Escudo Rúnico de Asgard" />
            </label>
            <label class="map-field">Power Set / Grupo
              <input type="text" id="custSet" class="init-input" maxlength="40" value="Customizado" />
            </label>
          </div>
          <div class="cmp-field-grid cols-3">
            <label class="map-field">Custo (Focus)
              <input type="number" id="custCost" class="init-input" min="0" max="50" value="5" />
            </label>
            <label class="map-field">Ação
              <select id="custAction" class="init-input">
                <option value="Padrão">Padrão</option>
                <option value="Reação">Reação</option>
                <option value="Movimento">Movimento</option>
                <option value="Padrão ou Reação">Padrão ou Reação</option>
                <option value="Permanente">Permanente</option>
              </select>
            </label>
            <label class="map-field">Alcance (casas)
              <input type="number" id="custRangeSp" class="init-input" min="0" max="200" value="10" />
            </label>
          </div>
          <div class="cmp-field-grid cols-3">
            <label class="map-field">Área (raio casas, 0 = alvo)
              <input type="number" id="custAreaRad" class="init-input" min="0" max="40" value="0" />
            </label>
            <label class="map-field">Ataque d616 (opcional)
              <select id="custAtkAttr" class="init-input">
                <option value="">Sem rolagem de ataque</option>
                <option value="melee">Corpo a Corpo</option>
                <option value="agility">Agilidade</option>
                <option value="ego">Ego</option>
                <option value="logic">Lógica</option>
              </select>
            </label>
            <label class="map-field">Defesa Alvo
              <select id="custAtkDef" class="init-input">
                <option value="Agilidade">Agilidade</option>
                <option value="Corpo a Corpo">Corpo a Corpo</option>
                <option value="Resiliência">Resiliência</option>
                <option value="Vigilância">Vigilância</option>
                <option value="Ego">Ego</option>
                <option value="Lógica">Lógica</option>
              </select>
            </label>
          </div>
          <label class="board-toggle-pill" style="margin-top:2px;">
            <input type="checkbox" id="custConc" />
            <span>Exige Concentração</span>
          </label>
          <label class="map-field">Descrição &amp; Efeito Mecânico
            <textarea id="custDesc" class="gm-notes-area" style="min-height:74px;" maxlength="420" placeholder="Descreva o efeito normal e o efeito em Sucesso Fantástico (SF)..."></textarea>
          </label>
        `;
      } else if (cat === "traits" || cat === "tags") {
        fieldsBox.innerHTML = `
          <div class="cmp-field-grid">
            <label class="map-field">Nome (${cat === "traits" ? "Traço" : "Tag"})
              <input type="text" id="custEn" class="init-input" maxlength="50" placeholder="Ex: Battle Tactics" />
            </label>
            <label class="map-field">Tradução / Subtítulo
              <input type="text" id="custPt" class="init-input" maxlength="50" placeholder="Ex: Táticas de Batalha" />
            </label>
          </div>
          <div class="cmp-field-grid">
            <label class="map-field">Etiqueta (Badge)
              <input type="text" id="custTag" class="init-input" maxlength="28" value="${cat === "traits" ? "Custom" : "Narrativo"}" />
            </label>
            <label class="board-toggle-pill" style="align-self:end; height:36px;">
              <input type="checkbox" id="custTrouble" />
              <span>Desafiador / Trouble</span>
            </label>
          </div>
          <label class="map-field">Efeito
            <textarea id="custDesc" class="gm-notes-area" style="min-height:74px;" maxlength="340" placeholder="Descreva o efeito mecânico ou narrativo..."></textarea>
          </label>
        `;
      } else {
        fieldsBox.innerHTML = `
          <div class="cmp-field-grid">
            <label class="map-field">Nome do Item / Equipamento
              <input type="text" id="custName" class="init-input" maxlength="60" placeholder="Ex: Adagas Asgardianas" />
            </label>
            <label class="map-field">Categoria
              <select id="custItemCat" class="init-input">
                <option value="Arma Corpo a Corpo">Arma Corpo a Corpo</option>
                <option value="Arma à Distância">Arma à Distância</option>
                <option value="Proteção">Proteção</option>
                <option value="Equipamento Especial">Equipamento Especial</option>
                <option value="Item Icônico">Item Icônico</option>
                <option value="Veículo">Veículo</option>
              </select>
            </label>
          </div>
          <div class="cmp-field-grid">
            <label class="map-field">Alcance
              <input type="text" id="custRange" class="init-input" maxlength="40" value="Reach (1 casa)" />
            </label>
            <label class="map-field">Bônus / Regra
              <input type="text" id="custBonus" class="init-input" maxlength="50" placeholder="Ex: +1 Mult. Corpo a Corpo" />
            </label>
          </div>
          <label class="map-field">Descrição
            <textarea id="custDesc" class="gm-notes-area" style="min-height:74px;" maxlength="340" placeholder="Detalhes do item, propriedades e restrições..."></textarea>
          </label>
        `;
      }
    }

    renderFields();

    G.openModal({
      iconHtml: G.ICONS.star,
      category: `Ficha Modular • ${def.fullName}`,
      title: "CRIAR ENTRADA CUSTOMIZADA",
      description: "Crie um poder, traço, tag ou item fora do compêndio oficial. Ele é salvo de forma enxuta apenas nesta ficha.",
      customEl: wrap,
      actions: [
        {
          label: "Salvar na Ficha",
          onClick: () => {
            if (cat === "powers") {
              const name = (fieldsBox.querySelector("#custName").value || "").trim();
              if (!name) return G.showToast("Informe o nome do poder.");
              const rangeSp = Math.max(0, parseInt(fieldsBox.querySelector("#custRangeSp").value, 10) || 0);
              const areaRad = Math.max(0, parseInt(fieldsBox.querySelector("#custAreaRad").value, 10) || 0);
              const atkAttr = fieldsBox.querySelector("#custAtkAttr").value;
              const atkDef = fieldsBox.querySelector("#custAtkDef").value;
              const conc = Boolean(fieldsBox.querySelector("#custConc").checked);
              const grid = {};
              if (rangeSp > 0) {
                grid.rangeSpaces = rangeSp;
                grid.los = true;
              }
              if (areaRad > 0) {
                grid.areaType = "circle";
                grid.areaRadius = areaRad;
                grid.areaSelf = rangeSp === 0;
              }
              addCustomEntry(charId, "powers", {
                name,
                set: (fieldsBox.querySelector("#custSet").value || "Customizado").trim(),
                iconKey: "star",
                minRank: 1,
                pre: "Customizado",
                action: fieldsBox.querySelector("#custAction").value,
                duration: conc ? "Concentração" : "Instantânea",
                range: areaRad > 0 ? `Área raio ${areaRad} casas${rangeSp ? ` • Alc. ${rangeSp} casas` : ""}` : rangeSp ? `${rangeSp} casas (${(rangeSp * 1.5).toFixed(0)} m)` : "Pessoal",
                cost: Math.max(0, parseInt(fieldsBox.querySelector("#custCost").value, 10) || 0),
                conc,
                grid: Object.keys(grid).length ? grid : undefined,
                attack: atkAttr ? { attr: atkAttr, vsDefense: atkDef, damageType: "health", damageLabel: "Saúde", fantasticEffect: "Dano dobrado + efeito especial." } : undefined,
                desc: (fieldsBox.querySelector("#custDesc").value || "Poder customizado da campanha.").trim()
              });
            } else if (cat === "traits" || cat === "tags") {
              const en = (fieldsBox.querySelector("#custEn").value || "").trim();
              if (!en) return G.showToast("Informe o nome.");
              addCustomEntry(charId, cat, {
                en,
                pt: (fieldsBox.querySelector("#custPt").value || en).trim(),
                tag: (fieldsBox.querySelector("#custTag").value || "Custom").trim(),
                isTrouble: Boolean(fieldsBox.querySelector("#custTrouble").checked),
                desc: (fieldsBox.querySelector("#custDesc").value || "Rótulo customizado da campanha.").trim()
              });
            } else {
              const name = (fieldsBox.querySelector("#custName").value || "").trim();
              if (!name) return G.showToast("Informe o nome do item.");
              addCustomEntry(charId, "items", {
                name,
                cat: fieldsBox.querySelector("#custItemCat").value,
                range: (fieldsBox.querySelector("#custRange").value || "Pessoal").trim(),
                bonus: (fieldsBox.querySelector("#custBonus").value || "Especial").trim(),
                desc: (fieldsBox.querySelector("#custDesc").value || "Item customizado da campanha.").trim()
              });
            }
            G.closeModal();
            renderCompendium();
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     4. INTERFACE DO COMPÊNDIO (#compendiumStage)
     ------------------------------------------------------------------------ */
  const stage = document.getElementById("compendiumStage");
  if (!stage) {
    warmSheetCatalogs();
    return;
  }

  const UI = {
    tab: "powers",
    search: "",
    setFilter: "all",
    rankFilter: "all",
    noPreOnly: false,
    subFilter: "all",
    targetCharId: "loki"
  };

  const tabsEl = document.getElementById("cmpTabs");
  const searchIn = document.getElementById("cmpSearchInput");
  const setSel = document.getElementById("cmpSetSelect");
  const rankSel = document.getElementById("cmpRankSelect");
  const noPreChk = document.getElementById("cmpNoPreChk");
  const noPreWrap = document.getElementById("cmpNoPreWrap");
  const subSel = document.getElementById("cmpSubSelect");
  const targetSel = document.getElementById("cmpTargetCharSelect");
  const targetWrap = document.getElementById("cmpTargetWrap");
  const statsEl = document.getElementById("cmpStatsLine");
  const gridEl = document.getElementById("cmpGrid");
  const customBtn = document.getElementById("cmpNewCustomBtn");
  const backMenuBtn = document.getElementById("cmpBackMenuBtn");
  const openSheetBtn = document.getElementById("cmpOpenSheetBtn");
  const openMapBtn = document.getElementById("cmpOpenMapBtn");
  const openGmBtn = document.getElementById("cmpOpenGmBtn");

  function syncTargetCharPermission() {
    const role = G.state.sessionRole || "";
    const isGM = role === "gm";
    if (openGmBtn) openGmBtn.classList.toggle("view-hidden", !isGM);
    if (targetSel) {
      const existingVals = [...targetSel.options].map((o) => o.value).join(",");
      const desiredVals = G.CHARACTER_IDS.join(",");
      if (existingVals !== desiredVals) {
        targetSel.innerHTML = G.CHARACTER_IDS.map((cid) => {
          const def = G.CHARACTERS[cid];
          return `<option value="${esc(cid)}">${esc(def.fullName)}</option>`;
        }).join("");
      }
    }
    if (!isGM && role.startsWith("player_")) {
      UI.targetCharId = role.slice(7);
      if (targetSel) {
        targetSel.value = UI.targetCharId;
        targetSel.disabled = true;
      }
    } else if (isGM && targetSel) {
      targetSel.disabled = false;
      if (!G.CHARACTERS[UI.targetCharId]) UI.targetCharId = G.state.activeCharId || "loki";
      targetSel.value = UI.targetCharId;
    }
    if (targetWrap) targetWrap.classList.toggle("view-hidden", !role);
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function formatGridBadges(power, rank) {
    const g = power.grid;
    if (!g) return "";
    const pills = [];
    const effRange = g.rangePerRank ? g.rangePerRank * rank : g.rangeSpaces || 0;
    if (effRange > 0) {
      const m = (effRange * 1.5).toFixed(effRange % 2 === 0 ? 0 : 1).replace(".", ",");
      pills.push(`<span class="cmp-grid-pill">▦ Alcance: ${effRange} casas (${m} m)</span>`);
      if (!g.earshot && effRange <= 60) {
        pills.push(`<span class="cmp-grid-pill is-warn">Trouble até ${effRange * 2} casas</span>`);
      }
    }
    if (g.areaType) {
      const rad = g.areaRadiusPerRank ? g.areaRadiusPerRank * rank : g.areaRadius || 0;
      const lbl = g.areaType === "circle" ? `Explosão Raio ${rad} casas` : g.areaType === "cone" ? `Cone ${rad} casas` : "Barreira/Linha";
      pills.push(`<span class="cmp-grid-pill is-area">◎ ${lbl}</span>`);
    }
    if (g.los) pills.push(`<span class="cmp-grid-pill">👁 Linha de Visão</span>`);
    if (g.earshot) pills.push(`<span class="cmp-grid-pill">🔊 Alcance Auditivo</span>`);
    if (g.pushPerRank) pills.push(`<span class="cmp-grid-pill is-area">⇢ Empurrão: ${g.pushPerRank * rank} casas</span>`);
    if (Array.isArray(g.conditions)) {
      g.conditions.forEach((cond) => pills.push(`<span class="cmp-grid-pill is-cond">⚡ ${esc(cond)}</span>`));
    }
    return pills.length ? `<div class="cmp-grid-row">${pills.join("")}</div>` : "";
  }

  function populateDynamicSelects(cat, data) {
    if (cat === "powers") {
      const sets = Array.from(new Set(data.map((p) => p.set).filter(Boolean))).sort();
      const prev = UI.setFilter;
      setSel.innerHTML = `<option value="all">Todos os Power Sets (${sets.length})</option>` + sets.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
      setSel.value = sets.includes(prev) ? prev : "all";
      UI.setFilter = setSel.value;
    } else if (cat === "items") {
      const cats = Array.from(new Set(data.map((i) => i.cat).filter(Boolean)));
      const prev = UI.subFilter;
      subSel.innerHTML = `<option value="all">Todas Categorias (${cats.length})</option>` + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
      subSel.value = cats.includes(prev) ? prev : "all";
      UI.subFilter = subSel.value;
    } else if (cat === "traits" || cat === "tags") {
      const prev = UI.subFilter;
      subSel.innerHTML = `
        <option value="all">Todos</option>
        <option value="char">Personagem</option>
        <option value="standard">Padrão / Benefícios</option>
        <option value="trouble">Desafiadores / Trouble</option>
        <option value="hq">Sede (HQ)</option>
        <option value="ship">Nave Estelar</option>
      `;
      subSel.value = ["all", "char", "standard", "trouble", "hq", "ship"].includes(prev) ? prev : "all";
      UI.subFilter = subSel.value;
    } else if (cat === "rules") {
      const cats = Array.from(new Set(data.map((r) => r.cat).filter(Boolean)));
      const prev = UI.subFilter;
      subSel.innerHTML = `<option value="all">Todos os Tópicos</option>` + cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
      subSel.value = cats.includes(prev) ? prev : "all";
      UI.subFilter = subSel.value;
    }

    const isPowers = cat === "powers";
    setSel.classList.toggle("view-hidden", !isPowers);
    rankSel.classList.toggle("view-hidden", !isPowers);
    noPreWrap.classList.toggle("view-hidden", !isPowers);
    subSel.classList.toggle("view-hidden", isPowers);
  }

  let renderSeq = 0;

  async function renderCompendium() {
    if (stage.classList.contains("view-hidden")) return;
    const seq = ++renderSeq;
    syncTargetCharPermission();

    const cat = UI.tab;
    gridEl.innerHTML = `<div class="cmp-loading">Carregando compêndio oficial (${cat})...</div>`;
    let data = [];
    try {
      data = await loadCategory(cat);
    } catch (err) {
      console.error("Compêndio: erro ao carregar categoria", cat, err);
      gridEl.innerHTML = `<div class="cmp-empty">Erro ao carregar dados do Compêndio (${esc(cat)}). Verifique se a pasta <code>data/</code> foi enviada ao GitHub Pages.</div>`;
      return;
    }
    if (seq !== renderSeq || stage.classList.contains("view-hidden")) return;
    populateDynamicSelects(cat, data);

    const q = norm(UI.search);
    const charId = UI.targetCharId;
    const charRank = (G.charStates[charId] && G.charStates[charId].rank) || 4;
    const charName = (G.CHARACTERS[charId] && G.CHARACTERS[charId].firstName) || "Ficha";
    const editable = canEditChar(charId);

    let filtered = data.filter((item) => {
      if (q) {
        const hay = norm(
          [item.name, item.en, item.pt, item.set, item.cat, item.tag, item.pre, item.desc, item.bonus, item.title, (item.items || []).join(" ")].join(" ")
        );
        if (!hay.includes(q)) return false;
      }
      if (cat === "powers") {
        if (UI.setFilter !== "all" && item.set !== UI.setFilter) return false;
        if (UI.rankFilter !== "all" && Number(item.minRank || 1) > Number(UI.rankFilter)) return false;
        if (UI.noPreOnly && item.pre && norm(item.pre) !== "nenhum") return false;
      } else if (cat === "traits" || cat === "tags") {
        if (UI.subFilter === "trouble" && !item.isTrouble) return false;
        if (UI.subFilter === "standard" && item.isTrouble) return false;
        if (UI.subFilter === "hq" && item.tag !== "Sede (HQ)") return false;
        if (UI.subFilter === "ship" && item.tag !== "Nave Estelar") return false;
        if (UI.subFilter === "char" && (item.tag === "Sede (HQ)" || item.tag === "Nave Estelar")) return false;
      } else if (cat === "items" || cat === "rules") {
        if (UI.subFilter !== "all" && item.cat !== UI.subFilter) return false;
      }
      return true;
    });

    statsEl.textContent =
      `${filtered.length} de ${data.length} registro(s) • Cache local ativo • Ficha alvo: ${charName} (Rank ${charRank})` +
      (fallbackUsed[cat] ? " • ⚠ Pasta ./data/ não encontrada — envie a pasta data/ ao GitHub Pages!" : "");

    if (!filtered.length) {
      gridEl.innerHTML = `<div class="cmp-empty">Nenhum resultado encontrado para os filtros atuais.</div>`;
      return;
    }

    gridEl.innerHTML = "";
    const frag = document.createDocumentFragment();

    filtered.forEach((item) => {
      const card = document.createElement("article");
      card.className = "cmp-card";

      if (cat === "powers") {
        const equipped = hasEntry(charId, "powers", item.id);
        if (equipped) card.classList.add("is-equipped");
        const costLbl = item.costText || (item.cost > 0 ? `${item.cost} Foco` : "0 Foco");
        card.innerHTML = `
          <div class="cmp-card-head">
            <div>
              <div class="cmp-card-set">${esc(item.set)} • P ${item.minRank || 1}+</div>
              <h3 class="cmp-card-title">${esc(item.name)}</h3>
            </div>
            <div class="cmp-head-right">
              ${item.conc ? `<span class="cmp-pill is-conc">CONC</span>` : ""}
              <span class="cmp-pill">${esc(costLbl)}</span>
            </div>
          </div>
          <div class="cmp-card-meta">
            <span><strong>Ação:</strong> ${esc(item.action || "Padrão")}</span>
            <span><strong>Dur:</strong> ${esc(item.duration || "Inst")}</span>
            <span><strong>Pre:</strong> ${esc(item.pre || "Nenhum")}</span>
            ${item.range ? `<span><strong>Alc:</strong> ${esc(item.range)}</span>` : ""}
          </div>
          ${formatGridBadges(item, charRank)}
          <p class="cmp-card-desc">${esc(item.desc)}</p>
          <div class="cmp-card-actions">
            ${
              editable
                ? `<button type="button" class="small-btn ${equipped ? "danger" : "accent"}" data-cmp-toggle="${esc(item.id)}">${equipped ? `✓ Na Ficha (${esc(charName)}) • Remover` : `+ Adicionar à Ficha (${esc(charName)})`}</button>`
                : ""
            }
            ${
              item.grid && window.GrimorioMap && typeof window.GrimorioMap.projectPowerOnGrid === "function"
                ? `<button type="button" class="small-btn" data-cmp-grid="${esc(item.id)}">▦ Ver no Grid</button>`
                : ""
            }
          </div>
        `;
        const tBtn = card.querySelector("[data-cmp-toggle]");
        if (tBtn) {
          tBtn.addEventListener("click", () => {
            toggleEntryOnChar(charId, "powers", item.id, item.name);
            renderCompendium();
          });
        }
        const gBtn = card.querySelector("[data-cmp-grid]");
        if (gBtn) {
          gBtn.addEventListener("click", () => {
            window.GrimorioMap.projectPowerOnGrid({ charId, power: item });
          });
        }
      } else if (cat === "traits" || cat === "tags") {
        const equipped = hasEntry(charId, cat, item.id);
        if (equipped) card.classList.add("is-equipped");
        if (item.isTrouble) card.classList.add("is-trouble");
        card.innerHTML = `
          <div class="cmp-card-head">
            <div>
              <div class="cmp-card-set">${esc(item.tag || (cat === "traits" ? "TRAÇO" : "TAG"))}${item.restriction ? ` • Restrição: ${esc(item.restriction)}` : ""}</div>
              <h3 class="cmp-card-title">${esc(item.en)} <span class="cmp-title-pt">(${esc(item.pt)})</span></h3>
            </div>
            ${item.isTrouble ? `<span class="cmp-pill is-alert">DESAFIADOR</span>` : ""}
          </div>
          <p class="cmp-card-desc">${esc(item.desc)}</p>
          <div class="cmp-card-actions">
            ${
              editable
                ? `<button type="button" class="small-btn ${equipped ? "danger" : "accent"}" data-cmp-toggle="${esc(item.id)}">${equipped ? `✓ Na Ficha • Remover` : `+ Adicionar à Ficha (${esc(charName)})`}</button>`
                : ""
            }
          </div>
        `;
        const tBtn = card.querySelector("[data-cmp-toggle]");
        if (tBtn) {
          tBtn.addEventListener("click", () => {
            toggleEntryOnChar(charId, cat, item.id, item.en);
            renderCompendium();
          });
        }
      } else if (cat === "items") {
        const equipped = hasEntry(charId, "items", item.id);
        if (equipped) card.classList.add("is-equipped");
        card.innerHTML = `
          <div class="cmp-card-head">
            <div>
              <div class="cmp-card-set">${esc(item.cat)}${item.origin ? ` • ${esc(item.origin)}` : ""}</div>
              <h3 class="cmp-card-title">${esc(item.name)}</h3>
            </div>
            ${item.powerValue ? `<span class="cmp-pill is-conc">PV ${item.powerValue}</span>` : ""}
          </div>
          <div class="cmp-card-meta">
            ${item.range ? `<span><strong>Alcance:</strong> ${esc(item.range)}</span>` : ""}
            ${item.bonus ? `<span><strong>Regra:</strong> ${esc(item.bonus)}</span>` : ""}
          </div>
          <p class="cmp-card-desc">${esc(item.desc)}</p>
          <div class="cmp-card-actions">
            ${
              editable
                ? `<button type="button" class="small-btn ${equipped ? "danger" : "accent"}" data-cmp-toggle="${esc(item.id)}">${equipped ? `✓ Equipado • Remover` : `+ Equipar na Ficha (${esc(charName)})`}</button>`
                : ""
            }
          </div>
        `;
        const tBtn = card.querySelector("[data-cmp-toggle]");
        if (tBtn) {
          tBtn.addEventListener("click", () => {
            toggleEntryOnChar(charId, "items", item.id, item.name);
            renderCompendium();
          });
        }
      } else if (cat === "rules") {
        card.classList.add("cmp-rule-card");
        card.innerHTML = `
          <div class="cmp-card-head">
            <div>
              <div class="cmp-card-set">${esc(item.cat)}</div>
              <h3 class="cmp-card-title">${esc(item.title)}</h3>
            </div>
          </div>
          ${
            Array.isArray(item.badges) && item.badges.length
              ? `<div class="cmp-grid-row">${item.badges.map((b) => `<span class="cmp-grid-pill">${esc(b)}</span>`).join("")}</div>`
              : ""
          }
          <ul class="cmp-rule-list">
            ${(item.items || []).map((line) => `<li>${esc(line)}</li>`).join("")}
          </ul>
        `;
      }

      frag.appendChild(card);
    });

    gridEl.appendChild(frag);
  }

  function openCompendium(options = {}) {
    if (options.tab && CATEGORIES.includes(options.tab)) UI.tab = options.tab;
    if (options.charId && G.CHARACTERS[options.charId]) UI.targetCharId = options.charId;
    else if (G.state.activeCharId) UI.targetCharId = G.state.activeCharId;
    if (typeof options.search === "string") {
      UI.search = options.search;
      if (searchIn) searchIn.value = UI.search;
    }

    tabsEl.querySelectorAll("[data-cmp-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.cmpTab === UI.tab);
    });
    const wasHidden = stage.classList.contains("view-hidden");
    G.showView("compendium");
    if (!wasHidden) renderCompendium();
  }

  /* ------------------------------------------------------------------------
     5. EVENTOS DE INTERFACE
     ------------------------------------------------------------------------ */
  tabsEl.querySelectorAll("[data-cmp-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      UI.tab = btn.dataset.cmpTab;
      UI.subFilter = "all";
      tabsEl.querySelectorAll("[data-cmp-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      sfx("click");
      renderCompendium();
    });
  });

  if (searchIn) {
    searchIn.addEventListener("input", () => {
      UI.search = searchIn.value;
      renderCompendium();
    });
  }
  if (setSel) {
    setSel.addEventListener("change", () => {
      UI.setFilter = setSel.value;
      renderCompendium();
    });
  }
  if (rankSel) {
    rankSel.addEventListener("change", () => {
      UI.rankFilter = rankSel.value;
      renderCompendium();
    });
  }
  if (noPreChk) {
    noPreChk.addEventListener("change", () => {
      UI.noPreOnly = noPreChk.checked;
      renderCompendium();
    });
  }
  if (subSel) {
    subSel.addEventListener("change", () => {
      UI.subFilter = subSel.value;
      renderCompendium();
    });
  }
  if (targetSel) {
    targetSel.addEventListener("change", () => {
      UI.targetCharId = targetSel.value;
      renderCompendium();
    });
  }
  if (customBtn) {
    customBtn.addEventListener("click", () => {
      const cat = ["powers", "traits", "tags", "items"].includes(UI.tab) ? UI.tab : "powers";
      openCustomEntryModal(UI.targetCharId, cat);
    });
  }
  if (backMenuBtn) backMenuBtn.addEventListener("click", () => G.showView("menu"));
  if (openSheetBtn) {
    openSheetBtn.addEventListener("click", () => {
      const role = G.state.sessionRole || "";
      const cid = role.startsWith("player_") ? role.slice(7) : UI.targetCharId || G.state.activeCharId || "loki";
      G.openCharacterSheet(cid);
    });
  }
  if (openMapBtn) openMapBtn.addEventListener("click", () => G.showView("map"));
  if (openGmBtn) openGmBtn.addEventListener("click", () => G.showView("gm"));

  document.addEventListener("grimorio:view", (e) => {
    if (e.detail && e.detail.view === "compendium") {
      renderCompendium();
    }
  });
  document.addEventListener("grimorio:char-sync", () => {
    if (!stage.classList.contains("view-hidden")) renderCompendium();
  });

  /* ------------------------------------------------------------------------
     6. API PÚBLICA
     ------------------------------------------------------------------------ */
  window.GrimorioCompendium = {
    loadCategory,
    getById,
    ensureModularArrays,
    resolveCharPowers,
    resolveCharPowerGroups,
    resolveCharList,
    computeDerivedBonuses,
    canEditChar,
    hasEntry,
    toggleEntryOnChar,
    moveEntryOrder,
    setPowerNote,
    addCustomEntry,
    openCustomEntryModal,
    openCompendium,
    formatGridBadges
  };

  warmSheetCatalogs();
})();
