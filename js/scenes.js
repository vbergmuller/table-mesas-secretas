/* ==========================================================================
   CENAS DE BATALHA & BIBLIOTECA DE MAPAS (ESTILO FOUNDRY / OWLBEAR / ROLL20)
   --------------------------------------------------------------------------
   • Depende de window.Grimorio (./js/core.js) e window.GrimorioMap (./js/battlemap.js).
   • Economia extrema no Firebase Spark (grátis):
       - mesas/mesa-principal/battle_maps/library  -> 1 ÚNICO documento guarda
         todos os links de mapas salvos (apenas URLs HTTPS ou ./mapas/...).
       - mesas/mesa-principal/battle_scenes/{id}   -> 1 documento compacto por
         cena com mapa, dimensões, névoa e snapshot da distribuição dos tokens.
       - Zero base64! Troca de cena usa 1 único writeBatch atômico.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  const MapAPI = window.GrimorioMap;
  if (!G || !MapAPI) {
    console.warn("Cenas: núcleo ou Mesa Tática não encontrados.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const MAX_LIBRARY_MAPS = 60;

  /* ------------------------------------------------------------------------
     1. ESTADO LOCAL
     ------------------------------------------------------------------------ */
  const S = {
    library: [], // mapas salvos pelo Mestre (1 doc: battle_maps/library)
    scenes: {}, // cenas salvas (coleção: battle_scenes/{sceneId})
    listenersAttached: false
  };

  function isGM() {
    return G.state.sessionRole === "gm";
  }

  function cloudOn() {
    return G.isCloudReady();
  }

  function num(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clampInt(v, min, max, fallback = min) {
    const n = Math.round(num(v, fallback));
    return Math.max(min, Math.min(max, n));
  }

  function sanitizeMapUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^(data|blob|javascript):/i.test(s)) return "";
    if (s.length > 500) return "";
    if (s.startsWith("./") || /^https:\/\//i.test(s)) return s;
    return "";
  }

  function normalizeLibMap(raw) {
    const d = raw || {};
    return {
      id: String(d.id || `mlib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`),
      name: String(d.name || "Mapa Salvo").trim().slice(0, 60),
      imageUrl: sanitizeMapUrl(d.imageUrl),
      cols: clampInt(d.cols, 5, 60, 20),
      rows: clampInt(d.rows, 5, 60, 14),
      scaleNote: String(d.scaleNote || "1 espaço ≈ 2 m").slice(0, 40),
      createdAt: num(d.createdAt, Date.now()),
      isLibrary: true
    };
  }

  function normalizeScene(id, raw) {
    const d = raw || {};
    const cols = clampInt(d.cols, 5, 60, 20);
    const rows = clampInt(d.rows, 5, 60, 14);
    return {
      id: id || d.id || `scn_${Date.now().toString(36)}`,
      name: String(d.name || "Cena sem nome").trim().slice(0, 60),
      order: num(d.order, 99),
      mapId: String(d.mapId || "custom"),
      mapName: String(d.mapName || d.name || "Grid Procedural").trim().slice(0, 60),
      imageUrl: sanitizeMapUrl(d.imageUrl),
      cols,
      rows,
      scaleNote: String(d.scaleNote || "1 espaço ≈ 2 m").slice(0, 40),
      audioPreset: String(d.audioPreset || "").slice(0, 32),
      audioUrl: sanitizeMapUrl(d.audioUrl || ""),
      fogEnabled: Boolean(d.fogEnabled),
      fogHidden: Array.isArray(d.fogHidden) ? d.fogHidden.filter((k) => typeof k === "string").slice(0, 3600) : [],
      tokens: Array.isArray(d.tokens) ? d.tokens.slice(0, 80) : [],
      updatedAt: num(d.updatedAt, Date.now())
    };
  }

  function getAllMaps() {
    const presets = (MapAPI.AVAILABLE_MAPS || []).map((m) => ({ ...m, isLibrary: false }));
    const saved = S.library.map((m) => ({ ...m, isLibrary: true }));
    return [...saved, ...presets];
  }

  function getSortedScenes() {
    return Object.values(S.scenes).sort((a, b) => (a.order || 99) - (b.order || 99) || (a.updatedAt || 0) - (b.updatedAt || 0));
  }

  /* ------------------------------------------------------------------------
     2. PERSISTÊNCIA NO FIRESTORE (ULTRA LEVE PARA O PLANO SPARK)
     ------------------------------------------------------------------------ */
  async function persistLibrary() {
    MapAPI.refreshSide();
    if (!cloudOn()) return;
    try {
      const compact = S.library.slice(0, MAX_LIBRARY_MAPS).map((m) => ({
        id: m.id,
        name: m.name,
        imageUrl: m.imageUrl,
        cols: m.cols,
        rows: m.rows,
        scaleNote: m.scaleNote,
        createdAt: m.createdAt
      }));
      await G.cloud.fs.setDoc(
        G.getCloudDoc("battle_maps", "library"),
        { maps: compact, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.error("Cenas: erro ao salvar biblioteca de mapas:", err);
      G.showToast("Erro ao salvar Biblioteca de Mapas na nuvem.");
    }
  }

  async function saveMapToLibrary(entry, existingId = null) {
    if (!isGM()) return null;
    if (!existingId && S.library.length >= MAX_LIBRARY_MAPS) {
      G.showToast(`Limite de ${MAX_LIBRARY_MAPS} mapas atingido. Remova um antigo para adicionar outro.`);
      return null;
    }
    const clean = normalizeLibMap({ ...entry, id: existingId || undefined });
    if (!clean.imageUrl) {
      G.showToast("Link inválido. Use https://... ou ./mapas/... (base64 não é permitido).");
      return null;
    }
    if (existingId) {
      const idx = S.library.findIndex((m) => m.id === existingId);
      if (idx >= 0) S.library[idx] = clean;
      else S.library.unshift(clean);
    } else {
      S.library.unshift(clean);
    }
    await persistLibrary();
    sfx("drop");
    G.showToast(`Mapa "${clean.name}" salvo na Biblioteca!`);
    return clean;
  }

  async function deleteMapFromLibrary(id) {
    if (!isGM()) return;
    S.library = S.library.filter((m) => m.id !== id);
    await persistLibrary();
    sfx("delete");
    G.showToast("Mapa removido da Biblioteca.");
  }

  async function persistScene(scene) {
    const clean = normalizeScene(scene.id, { ...scene, updatedAt: Date.now() });
    S.scenes[clean.id] = clean;
    MapAPI.refreshSide();
    if (!cloudOn()) return clean;
    try {
      await G.cloud.fs.setDoc(G.getCloudDoc("battle_scenes", clean.id), clean, { merge: true });
    } catch (err) {
      console.error("Cenas: erro ao salvar cena:", err);
      G.showToast("Erro ao salvar cena na nuvem.");
    }
    return clean;
  }

  async function deleteScene(id) {
    if (!isGM()) return;
    const sc = S.scenes[id];
    delete S.scenes[id];
    const curMap = MapAPI.getMapState();
    if (curMap.activeSceneId === id) {
      MapAPI.applyMapPatch({ activeSceneId: "", activeSceneName: "" });
    }
    MapAPI.refreshSide();
    if (cloudOn()) {
      try {
        await G.cloud.fs.deleteDoc(G.getCloudDoc("battle_scenes", id));
      } catch (err) {
        console.error("Cenas: erro ao excluir cena:", err);
      }
    }
    sfx("delete");
    if (sc) G.showToast(`Cena "${sc.name}" excluída.`);
  }

  /* Salva o estado atual do tabuleiro (mapa + névoa + distribuição dos tokens) na cena ativa */
  async function saveCurrentToActiveScene(silent = false) {
    if (!isGM()) return null;
    const cur = MapAPI.getMapState();
    const tokens = MapAPI.getTokensSnapshot();

    if (cur.activeSceneId && S.scenes[cur.activeSceneId]) {
      const existing = S.scenes[cur.activeSceneId];
      const updated = await persistScene({
        ...existing,
        mapId: cur.mapId,
        mapName: cur.name,
        imageUrl: cur.imageUrl,
        cols: cur.cols,
        rows: cur.rows,
        scaleNote: cur.scaleNote,
        fogEnabled: cur.fogEnabled,
        fogHidden: cur.fogHidden,
        tokens
      });
      if (!silent) {
        sfx("drop");
        G.showToast(`Cena "${updated.name}" salva (${tokens.length} itens).`);
      }
      return updated;
    }

    if (silent) return null;
    // Se nenhuma cena estava ativa ainda, abre o modal já pré-preenchido com o tabuleiro atual!
    openSceneModal(null, { cloneCurrent: true });
    return null;
  }

  async function activateScene(sceneId) {
    if (!isGM()) return;
    const target = S.scenes[sceneId];
    if (!target) return;

    // Auto-salva a cena anterior antes de trocar (para o Mestre nunca perder o posicionamento!)
    const cur = MapAPI.getMapState();
    if (cur.activeSceneId && cur.activeSceneId !== sceneId && S.scenes[cur.activeSceneId]) {
      await saveCurrentToActiveScene(true);
    }

    await MapAPI.loadSceneToBoard(target);
    if (
      (target.audioPreset || target.audioUrl) &&
      window.GrimorioCampaign &&
      typeof window.GrimorioCampaign.applySceneAudio === "function"
    ) {
      window.GrimorioCampaign.applySceneAudio(target);
    }
    G.showToast(`Cena "${target.name}" ativada para toda a mesa!`);
  }

  async function duplicateScene(sceneId) {
    if (!isGM()) return;
    const src = S.scenes[sceneId];
    if (!src) return;
    const copyId = `scn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const copy = await persistScene({
      ...src,
      id: copyId,
      name: `${src.name} (Cópia)`,
      order: getSortedScenes().length + 1,
      tokens: (src.tokens || []).map((t) => ({ ...t }))
    });
    sfx("drop");
    G.showToast(`Cena "${copy.name}" duplicada.`);
  }

  /* ------------------------------------------------------------------------
     3. LISTENERS EM TEMPO REAL (SOMENTE QUANDO NUVEM PRONTA)
     ------------------------------------------------------------------------ */
  function attachListeners() {
    if (S.listenersAttached || !cloudOn()) return;
    S.listenersAttached = true;
    const fs = G.cloud.fs;

    // 1 única leitura para toda a Biblioteca de Mapas
    fs.onSnapshot(
      G.getCloudDoc("battle_maps", "library"),
      (snap) => {
        if (!snap.exists()) {
          S.library = [];
        } else {
          const data = snap.data() || {};
          S.library = Array.isArray(data.maps) ? data.maps.map(normalizeLibMap).filter((m) => m.imageUrl) : [];
        }
        MapAPI.refreshSide();
      },
      (err) => console.error("Cenas: erro no listener da biblioteca:", err)
    );

    // 1 doc compacto por cena cadastrada
    fs.onSnapshot(
      G.getCloudCollection("battle_scenes"),
      (snap) => {
        const next = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = normalizeScene(docSnap.id, docSnap.data());
        });
        S.scenes = next;
        MapAPI.refreshSide();
      },
      (err) => console.error("Cenas: erro no listener de cenas:", err)
    );
  }

  /* ------------------------------------------------------------------------
     4. RENDERIZAÇÃO DA ABA "CENAS" NO PAINEL LATERAL DO MAPA
     ------------------------------------------------------------------------ */
  function thumbStyle(url) {
    return url ? `background-image: url('${esc(url.replace(/'/g, "%27"))}')` : "";
  }

  function renderScenesTab(container) {
    const cur = MapAPI.getMapState();
    const list = getSortedScenes();

    const cardsHtml = list.length
      ? list
          .map((sc) => {
            const isActive = cur.activeSceneId === sc.id;
            const tkCount = (sc.tokens || []).filter((t) => t.kind !== "template").length;
            const tplCount = (sc.tokens || []).filter((t) => t.kind === "template").length;
            const stats =
              `${sc.cols}×${sc.rows} • ${tkCount} ${tkCount === 1 ? "token" : "tokens"}` +
              (tplCount ? ` • ${tplCount} ${tplCount === 1 ? "molde" : "moldes"}` : "") +
              (sc.fogEnabled ? " • Névoa" : "");
            return `
              <div class="scene-card${isActive ? " is-active" : ""}">
                <div class="scene-thumb${sc.imageUrl ? "" : " is-procedural"}" style="${thumbStyle(sc.imageUrl)}">
                  ${isActive ? `<span class="scene-active-badge">ATIVA</span>` : ""}
                  <span class="scene-dims-badge">${sc.cols}×${sc.rows}</span>
                </div>
                <div class="scene-card-body">
                  <div class="scene-card-name" title="${esc(sc.name)}">${esc(sc.name)}</div>
                  <div class="scene-card-sub">${esc(sc.mapName)}</div>
                  <div class="scene-card-stats">${esc(stats)}</div>
                  <div class="scene-card-actions">
                    ${
                      isActive
                        ? `<button type="button" class="small-btn accent" data-sc-save="${esc(sc.id)}" title="Salvar distribuição atual dos tokens nesta cena">💾 Salvar</button>`
                        : `<button type="button" class="small-btn accent" data-sc-activate="${esc(sc.id)}" title="Carregar mapa, névoa e tokens desta cena para toda a mesa">▶ Ativar</button>`
                    }
                    <button type="button" class="small-btn" data-sc-edit="${esc(sc.id)}" title="Editar cena">✎</button>
                    <button type="button" class="small-btn" data-sc-dup="${esc(sc.id)}" title="Duplicar cena">⧉</button>
                    <button type="button" class="small-btn danger" data-sc-del="${esc(sc.id)}" title="Excluir cena">×</button>
                  </div>
                </div>
              </div>`;
          })
          .join("")
      : `<div class="bst-empty">Nenhuma cena salva ainda.<br />Crie cenas com mapas e distribuições próprias de tokens (como no Foundry/Roll20) e alterne entre elas com 1 clique!</div>`;

    container.innerHTML = `
      <div class="map-side-section">
        <div class="map-btn-grid">
          <button type="button" class="small-btn accent" id="scNewBtn">+ Nova Cena</button>
          <button type="button" class="small-btn" id="scSaveCurrentBtn" title="Salva o mapa e tokens atuais">${cur.activeSceneId ? "💾 Salvar Ativa" : "💾 Salvar Atual"}</button>
        </div>
        <div class="map-muted">Trocar de cena salva automaticamente a cena ativa e atualiza o grid para toda a mesa.</div>
      </div>
      <div class="scene-list">${cardsHtml}</div>
    `;

    container.querySelector("#scNewBtn").addEventListener("click", () => openSceneModal(null));
    container.querySelector("#scSaveCurrentBtn").addEventListener("click", () => saveCurrentToActiveScene(false));

    container.querySelectorAll("[data-sc-activate]").forEach((btn) => {
      btn.addEventListener("click", () => activateScene(btn.dataset.scActivate));
    });
    container.querySelectorAll("[data-sc-save]").forEach((btn) => {
      btn.addEventListener("click", () => saveCurrentToActiveScene(false));
    });
    container.querySelectorAll("[data-sc-edit]").forEach((btn) => {
      btn.addEventListener("click", () => openSceneModal(S.scenes[btn.dataset.scEdit]));
    });
    container.querySelectorAll("[data-sc-dup]").forEach((btn) => {
      btn.addEventListener("click", () => duplicateScene(btn.dataset.scDup));
    });
    container.querySelectorAll("[data-sc-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sc = S.scenes[btn.dataset.scDel];
        if (!sc) return;
        if (!window.confirm(`Excluir a cena "${sc.name}"?`)) return;
        deleteScene(sc.id);
      });
    });
  }

  /* ------------------------------------------------------------------------
     5. RENDERIZAÇÃO DA ABA "BIBLIOTECA" (LINKS DE MAPAS ARMAZENADOS)
     ------------------------------------------------------------------------ */
  function renderLibraryTab(container) {
    const savedHtml = S.library.length
      ? S.library
          .map(
            (m) => `
            <div class="maplib-card">
              <div class="maplib-thumb" style="${thumbStyle(m.imageUrl)}">
                <span class="scene-dims-badge">${m.cols}×${m.rows}</span>
              </div>
              <div class="maplib-info">
                <div class="scene-card-name" title="${esc(m.name)}">${esc(m.name)}</div>
                <div class="scene-card-stats" title="${esc(m.imageUrl)}">${esc(m.imageUrl.replace(/^https?:\/\//i, "").slice(0, 38))}</div>
                <div class="scene-card-actions">
                  <button type="button" class="small-btn accent" data-ml-use="${esc(m.id)}" title="Aplicar este mapa agora">Usar</button>
                  <button type="button" class="small-btn" data-ml-scene="${esc(m.id)}" title="Criar nova cena usando este mapa">+ Cena</button>
                  <button type="button" class="small-btn" data-ml-edit="${esc(m.id)}" title="Editar mapa">✎</button>
                  <button type="button" class="small-btn danger" data-ml-del="${esc(m.id)}" title="Remover da biblioteca">×</button>
                </div>
              </div>
            </div>`
          )
          .join("")
      : `<div class="bst-empty">Nenhum link salvo ainda.<br />Clique em <strong>+ Adicionar Mapa</strong> para armazenar links HTTPS ou caminhos <code>./mapas/...</code> sem pesar no banco gratuito.</div>`;

    container.innerHTML = `
      <div class="map-side-section">
        <button type="button" class="small-btn accent" id="mlAddBtn" style="width:100%;">+ Adicionar Link de Mapa</button>
        <div class="map-muted">Salvo em 1 único documento leve no Firebase (${S.library.length}/${MAX_LIBRARY_MAPS} mapas • sem base64).</div>
      </div>
      <div class="maplib-list">${savedHtml}</div>
    `;

    container.querySelector("#mlAddBtn").addEventListener("click", () => openLibraryMapModal(null));

    container.querySelectorAll("[data-ml-use]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = S.library.find((x) => x.id === btn.dataset.mlUse);
        if (!m) return;
        MapAPI.applyMapPatch({ mapId: m.id, name: m.name, imageUrl: m.imageUrl, cols: m.cols, rows: m.rows, scaleNote: m.scaleNote });
      });
    });
    container.querySelectorAll("[data-ml-scene]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = S.library.find((x) => x.id === btn.dataset.mlScene);
        if (m) openSceneModal(null, { prefillMap: m });
      });
    });
    container.querySelectorAll("[data-ml-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = S.library.find((x) => x.id === btn.dataset.mlEdit);
        if (m) openLibraryMapModal(m);
      });
    });
    container.querySelectorAll("[data-ml-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = S.library.find((x) => x.id === btn.dataset.mlDel);
        if (!m) return;
        if (!window.confirm(`Remover "${m.name}" da Biblioteca de Mapas?`)) return;
        deleteMapFromLibrary(m.id);
      });
    });
  }

  /* ------------------------------------------------------------------------
     6. MODAIS (+ ADICIONAR LINK DE MAPA & + NOVA / EDITAR CENA)
     ------------------------------------------------------------------------ */
  function bindPreview(urlInput, previewBox) {
    const update = () => {
      const raw = (urlInput.value || "").trim();
      if (!raw) {
        previewBox.innerHTML = `<span class="map-muted">Sem link — usará o Grid Tático Procedural.</span>`;
        return;
      }
      if (/^(data|blob|javascript):/i.test(raw)) {
        previewBox.innerHTML = `<span class="map-muted">⚠ Base64 não permitido (protege cota grátis). Use link <code>https://...</code> ou <code>./mapas/...</code>.</span>`;
        return;
      }
      const clean = sanitizeMapUrl(raw);
      if (!clean) {
        previewBox.innerHTML = `<span class="map-muted">Use um link começando com <code>https://</code> ou <code>./mapas/</code>.</span>`;
        return;
      }
      const img = document.createElement("img");
      img.src = clean;
      img.className = "board-preview-img fit-contain";
      img.alt = "Pré-visualização do mapa";
      img.onerror = () => {
        previewBox.innerHTML = `<span class="map-muted">Não foi possível pré-visualizar <code>${esc(clean.slice(0, 60))}</code> (verifique se o link é direto para a imagem).</span>`;
      };
      previewBox.innerHTML = "";
      previewBox.appendChild(img);
    };
    urlInput.addEventListener("input", update);
    update();
    return update;
  }

  function openLibraryMapModal(existing = null) {
    const isEdit = Boolean(existing);
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="board-form-grid">
        <label class="map-field span-2">Nome do Mapa
          <input type="text" class="init-input" id="mlName" maxlength="60" placeholder="Ex: Arena de Latvéria, Avenida Nova York..." value="${esc(existing ? existing.name : "")}" />
        </label>
        <label class="map-field span-2">Link Direto da Imagem (https://... ou ./mapas/...)
          <input type="text" class="init-input" id="mlUrl" maxlength="500" placeholder="https://i.imgur.com/exemplo.jpg ou ./mapas/arena.jpg" value="${esc(existing ? existing.imageUrl : "")}" />
        </label>
        <div class="span-2 board-preview-box" id="mlPreview"></div>
        <label class="map-field">Colunas Padrão
          <input type="number" class="init-input" id="mlCols" min="5" max="60" value="${existing ? existing.cols : 22}" />
        </label>
        <label class="map-field">Linhas Padrão
          <input type="number" class="init-input" id="mlRows" min="5" max="60" value="${existing ? existing.rows : 14}" />
        </label>
        <label class="map-field span-2">Escala
          <input type="text" class="init-input" id="mlScale" maxlength="40" value="${esc(existing ? existing.scaleNote : "1 espaço ≈ 2 m")}" />
        </label>
      </div>
    `;

    bindPreview(wrap.querySelector("#mlUrl"), wrap.querySelector("#mlPreview"));

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Biblioteca de Mapas • Link Armazenado",
      title: isEdit ? "Editar Mapa Salvo" : "Salvar Novo Link de Mapa",
      wide: true,
      customEl: wrap,
      actions: [
        {
          label: isEdit ? "Salvar Alterações" : "Guardar na Biblioteca",
          onClick: async () => {
            const name = (wrap.querySelector("#mlName").value || "").trim();
            if (!name) {
              G.showToast("Informe um nome para o mapa.");
              wrap.querySelector("#mlName").focus();
              return;
            }
            const res = await saveMapToLibrary(
              {
                name,
                imageUrl: wrap.querySelector("#mlUrl").value,
                cols: clampInt(wrap.querySelector("#mlCols").value, 5, 60, 22),
                rows: clampInt(wrap.querySelector("#mlRows").value, 5, 60, 14),
                scaleNote: (wrap.querySelector("#mlScale").value || "").trim() || "1 espaço ≈ 2 m"
              },
              existing ? existing.id : null
            );
            if (res) G.closeModal();
          }
        }
      ]
    });
  }

  function openSceneModal(existing = null, opts = {}) {
    const isEdit = Boolean(existing);
    const cur = MapAPI.getMapState();
    const allMaps = getAllMaps();
    const base = existing
      ? existing
      : opts.prefillMap
        ? {
            name: opts.prefillMap.name,
            mapId: opts.prefillMap.id,
            mapName: opts.prefillMap.name,
            imageUrl: opts.prefillMap.imageUrl,
            cols: opts.prefillMap.cols,
            rows: opts.prefillMap.rows,
            scaleNote: opts.prefillMap.scaleNote || "1 espaço ≈ 2 m"
          }
        : opts.cloneCurrent
          ? {
              name: cur.name || "Nova Cena",
              mapId: cur.mapId,
              mapName: cur.name,
              imageUrl: cur.imageUrl,
              cols: cur.cols,
              rows: cur.rows,
              scaleNote: cur.scaleNote
            }
          : {
              name: "",
              mapId: allMaps[0] ? allMaps[0].id : "procedural",
              mapName: allMaps[0] ? allMaps[0].name : "Grid Tático Procedural",
              imageUrl: allMaps[0] ? allMaps[0].imageUrl : "",
              cols: allMaps[0] ? allMaps[0].cols : 20,
              rows: allMaps[0] ? allMaps[0].rows : 14,
              scaleNote: "1 espaço ≈ 2 m"
            };

    const matchMap = allMaps.find((m) => m.id === base.mapId);
    const mapOptions = allMaps
      .map(
        (m) => `<option value="${esc(m.id)}"${matchMap && matchMap.id === m.id ? " selected" : ""}>${m.isLibrary ? "★ " : ""}${esc(m.name)} (${m.cols}×${m.rows})</option>`
      )
      .join("");

    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="board-form-grid">
        <label class="map-field span-2">Nome da Cena
          <input type="text" class="init-input" id="scName" maxlength="60" placeholder="Ex: Emboscada na Ponte, Base HIDRA Piso 2..." value="${esc(base.name)}" />
        </label>
        <label class="map-field span-2">Escolher Mapa da Biblioteca
          <select class="init-input" id="scMapSelect">
            ${mapOptions}
            <option value="custom"${matchMap ? "" : " selected"}>Link personalizado…</option>
          </select>
        </label>
        <label class="map-field span-2">Link da Imagem do Mapa (https://... ou ./mapas/...)
          <input type="text" class="init-input" id="scUrl" maxlength="500" placeholder="Deixe vazio para Grid Procedural ou cole link https://..." value="${esc(base.imageUrl)}" />
        </label>
        <div class="span-2 board-preview-box" id="scPreview"></div>
        <label class="map-field">Colunas
          <input type="number" class="init-input" id="scCols" min="5" max="60" value="${base.cols}" />
        </label>
        <label class="map-field">Linhas
          <input type="number" class="init-input" id="scRows" min="5" max="60" value="${base.rows}" />
        </label>
        <label class="map-field span-2">Escala
          <input type="text" class="init-input" id="scScale" maxlength="40" value="${esc(base.scaleNote || "1 espaço ≈ 2 m")}" />
        </label>
        <label class="map-field">Trilha / Clima da Cena
          <select class="init-input" id="scAudioPreset">
            <option value=""${!base.audioPreset ? " selected" : ""}>Sem mudança de áudio</option>
            <option value="battle"${base.audioPreset === "battle" ? " selected" : ""}>⚔ Batalha Épica</option>
            <option value="investigation"${base.audioPreset === "investigation" ? " selected" : ""}>🔍 Investigação Sombria</option>
            <option value="doomstadt"${base.audioPreset === "doomstadt" ? " selected" : ""}>👑 Doomstadt / Tensão</option>
            <option value="battleworld"${base.audioPreset === "battleworld" ? " selected" : ""}>🌌 Espaço / Battleworld</option>
            <option value="custom"${base.audioPreset === "custom" ? " selected" : ""}>🎵 Link customizado (MP3/YouTube)</option>
          </select>
        </label>
        <label class="map-field">Link de Áudio (opcional)
          <input type="text" class="init-input" id="scAudioUrl" maxlength="320" placeholder="https://... (MP3 ou YouTube)" value="${esc(base.audioUrl || "")}" />
        </label>
        ${
          !isEdit
            ? `<label class="map-field span-2">Distribuição Inicial de Tokens
                <select class="init-input" id="scTokensMode">
                  <option value="heroes"${!opts.cloneCurrent ? " selected" : ""}>Já incluir Heróis (Loki, Ciclope, Wanda)</option>
                  <option value="clone"${opts.cloneCurrent ? " selected" : ""}>Clonar distribuição atual do tabuleiro</option>
                  <option value="empty">Cena vazia (0 tokens)</option>
                </select>
              </label>
              <label class="bst-secret-toggle span-2"><input type="checkbox" id="scSaveLinkChk" /> <span>Também salvar este link na Biblioteca de Mapas</span></label>
              <label class="bst-secret-toggle span-2"><input type="checkbox" id="scActivateNowChk"${opts.cloneCurrent ? " checked" : ""} /> <span>Ativar esta cena agora para toda a mesa</span></label>`
            : ""
        }
      </div>
    `;

    const sel = wrap.querySelector("#scMapSelect");
    const urlIn = wrap.querySelector("#scUrl");
    const colsIn = wrap.querySelector("#scCols");
    const rowsIn = wrap.querySelector("#scRows");
    const scaleIn = wrap.querySelector("#scScale");
    const refreshPrev = bindPreview(urlIn, wrap.querySelector("#scPreview"));

    sel.addEventListener("change", () => {
      const m = allMaps.find((x) => x.id === sel.value);
      if (!m) return;
      urlIn.value = m.imageUrl || "";
      colsIn.value = m.cols;
      rowsIn.value = m.rows;
      if (m.scaleNote) scaleIn.value = m.scaleNote;
      const nameIn = wrap.querySelector("#scName");
      if (!nameIn.value.trim()) nameIn.value = m.name;
      refreshPrev();
    });

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Cenas da Mesa Tática",
      title: isEdit ? `Editar Cena: ${existing.name}` : "Nova Cena de Batalha",
      wide: true,
      customEl: wrap,
      actions: [
        {
          label: isEdit ? "Salvar Cena" : "Criar Cena",
          onClick: async () => {
            const name = (wrap.querySelector("#scName").value || "").trim();
            if (!name) {
              G.showToast("Informe o nome da cena.");
              wrap.querySelector("#scName").focus();
              return;
            }
            const rawUrl = (urlIn.value || "").trim();
            if (/^(data|blob|javascript):/i.test(rawUrl)) {
              G.showToast("Base64 não é permitido. Use um link https://... ou ./mapas/...");
              return;
            }
            const imageUrl = sanitizeMapUrl(rawUrl);
            const cols = clampInt(colsIn.value, 5, 60, 20);
            const rows = clampInt(rowsIn.value, 5, 60, 14);
            const scaleNote = (scaleIn.value || "").trim() || "1 espaço ≈ 2 m";
            const audioPreset = (wrap.querySelector("#scAudioPreset").value || "").trim();
            const audioUrl = (wrap.querySelector("#scAudioUrl").value || "").trim();
            const picked = allMaps.find((x) => x.id === sel.value);
            const mapName = picked && picked.imageUrl === imageUrl ? picked.name : name;

            if (isEdit) {
              const saved = await persistScene({
                ...existing,
                name,
                mapId: sel.value,
                mapName,
                imageUrl,
                cols,
                rows,
                scaleNote,
                audioPreset,
                audioUrl
              });
              // Se a cena editada for a cena ativa, atualiza o mapa ao vivo também
              if (MapAPI.getMapState().activeSceneId === saved.id) {
                MapAPI.applyMapPatch({
                  mapId: saved.mapId,
                  name: saved.mapName,
                  imageUrl: saved.imageUrl,
                  cols: saved.cols,
                  rows: saved.rows,
                  scaleNote: saved.scaleNote,
                  activeSceneId: saved.id,
                  activeSceneName: saved.name
                });
              }
              G.closeModal();
              G.showToast(`Cena "${saved.name}" atualizada.`);
              return;
            }

            let mapId = sel.value;
            if (wrap.querySelector("#scSaveLinkChk").checked && imageUrl) {
              const libItem = await saveMapToLibrary({ name: mapName, imageUrl, cols, rows, scaleNote });
              if (libItem) mapId = libItem.id;
            }

            const mode = wrap.querySelector("#scTokensMode").value;
            const tokens =
              mode === "clone"
                ? MapAPI.getTokensSnapshot()
                : mode === "heroes"
                  ? MapAPI.buildDefaultHeroesSnapshot(cols, rows)
                  : [];

            const sceneId = `scn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
            const created = await persistScene({
              id: sceneId,
              name,
              order: getSortedScenes().length + 1,
              mapId,
              mapName,
              imageUrl,
              cols,
              rows,
              scaleNote,
              audioPreset,
              audioUrl,
              fogEnabled: mode === "clone" ? cur.fogEnabled : false,
              fogHidden: mode === "clone" ? cur.fogHidden : [],
              tokens
            });

            const activateNow = wrap.querySelector("#scActivateNowChk").checked;
            G.closeModal();

            if (activateNow) {
              await activateScene(created.id);
            } else {
              sfx("drop");
              G.showToast(`Cena "${created.name}" criada! Clique em "▶ Ativar" quando quiser carregá-la.`);
            }
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     7. INICIALIZAÇÃO & API PÚBLICA
     ------------------------------------------------------------------------ */
  document.addEventListener("grimorio:cloud-ready", attachListeners);

  window.GrimorioScenes = {
    getAllMaps,
    getScenesList: () => getSortedScenes(),
    renderScenesTab,
    renderLibraryTab,
    saveMapToLibrary,
    saveCurrentToActiveScene,
    activateScene,
    openSceneModal,
    openLibraryMapModal,
    exportBackup: () => ({
      maps: [...S.library],
      scenes: Object.values(S.scenes)
    }),
    importBackup: async (data) => {
      if (!data || !isGM()) return;
      if (Array.isArray(data.maps)) {
        for (const m of data.maps) {
          if (!m || !m.id) continue;
          await saveMapToLibrary(m, m.id);
        }
      }
      if (Array.isArray(data.scenes)) {
        for (const sc of data.scenes) {
          if (!sc || !sc.id) continue;
          await persistScene(sc);
        }
      }
    }
  };

  if (cloudOn()) attachListeners();
})();
