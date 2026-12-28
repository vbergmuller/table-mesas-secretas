/* ==========================================================================
   FERRAMENTAS DE CAMPANHA — MARVEL MULTIVERSE RPG (GUERRAS SECRETAS)
   --------------------------------------------------------------------------
   Módulo único ultra-leve (1 único documento Firestore: meta/campaign_extras):
   1. Slots 04 & 05 Dinâmicos + Assistente Criador de Herói d616 (Compêndio)
   2. Manobras de Equipe (Team Maneuvers) + Tramas Sinistras (Sinister Plots)
      & Monólogo de Vilão (+1 Karma)
   3. Sede da Equipe (HQ) / Nave Estelar + Traços/Tags por ID + Atividade
      de Intervalo (1 Karma)
   4. Dossiê Público de NPCs Conhecidos (sem expor atributos ou notas do GM)
   5. Trilha Sonora & Clima Sincronizado por Cena (4 ambiências procedurais
      Web Audio + MP3 direto + YouTube + volume individual local)
   6. Backup & Restauração Completa da Campanha (.json)
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) {
    console.warn("Campanha: núcleo (js/core.js) não encontrado.");
    return;
  }

  const esc = G.escapeHtml;
  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const VOL_KEY = "grimorio_bgm_vol_v1";
  const MUTE_KEY = "grimorio_bgm_mute_v1";
  const LOCAL_EXTRAS_KEY = "grimorio_camp_extras_v1";

  const isGM = () => G.state.sessionRole === "gm";
  const cloudOn = () => G.isCloudReady();

  /* ------------------------------------------------------------------------
     1. ESTADO CENTRAL DA CAMPANHA (Sincronizado em 1 doc: meta/campaign_extras)
     ------------------------------------------------------------------------ */
  const C = {
    tab: "hq", // "hq" | "dossier" | "audio" | "backup"
    listenersAttached: false,
    data: {
      playerUsers: {
        // slot4 / slot5 / usr_xxx: { id, slotLabel, playerName, pin, createdAt }
      },
      customSlots: {
        // slot4 / slot5 / usr_xxx: { ... }
      },
      heroOverrides: {
        // loki / ciclope / wanda: { firstName, lastName, rank, origin, occupation, attributes, ... }
      },
      hq: {
        name: "Base Tática — Battleworld",
        kind: "Sede (HQ)",
        teamRank: 4,
        funding: "Patron / Recursos de Equipe",
        location: "Setor Oculto • Guerras Secretas",
        damageRounds: 0,
        traitIds: ["tr_hq_comms", "tr_hq_situation_room", "tr_hq_medical_bay"],
        tagIds: ["tag_hq_secret", "tag_hq_hightech"],
        downtimeLog: [],
        notes: ""
      },
      dossier: {
        // npcId: { id, name, type, faction, status, publicSummary, imageUrl, revealedAt }
      },
      audio: {
        preset: "", // "" | "battle" | "investigation" | "doomstadt" | "battleworld" | "custom"
        url: "",
        label: "Silêncio",
        playing: false,
        updatedAt: 0
      },
      activeTeamManeuver: null // { name, level, type, by, round, at }
    },
    localVolume: Math.max(0, Math.min(1, parseFloat(localStorage.getItem(VOL_KEY) || "0.35") || 0.35)),
    localMuted: localStorage.getItem(MUTE_KEY) === "1"
  };

  /* ------------------------------------------------------------------------
     2. MOTOR DE TRILHA SONORA & AMBIÊNCIA (Web Audio Procedural + MP3 + YouTube)
     ------------------------------------------------------------------------ */
  const AUDIO_PRESETS = {
    battle: {
      id: "battle",
      label: "Batalha Épica",
      desc: "Pulso grave tático e percussão sintética contínua",
      baseHz: 73.42, // D2
      chord: [110, 146.83, 174.61],
      pulseMs: 420
    },
    investigation: {
      id: "investigation",
      label: "Investigação Sombria",
      desc: "Drone misterioso de baixa frequência e eco sutil",
      baseHz: 65.41, // C2
      chord: [98, 123.47, 155.56],
      pulseMs: 1450
    },
    doomstadt: {
      id: "doomstadt",
      label: "Doomstadt · Tensão",
      desc: "Órgão sombrio imperial com tensão crescente",
      baseHz: 55.0, // A1
      chord: [82.41, 110, 130.81],
      pulseMs: 920
    },
    battleworld: {
      id: "battleworld",
      label: "Espaço · Battleworld",
      desc: "Atmosfera cósmica etérea de múltiplas realidades",
      baseHz: 61.74, // B1
      chord: [123.47, 185.0, 246.94],
      pulseMs: 1800
    }
  };

  const AudioEngine = {
    ctx: null,
    masterGain: null,
    nodes: [],
    pulseTimer: null,
    htmlAudio: null,
    activeKey: "",

    stopAll() {
      if (this.pulseTimer) {
        clearInterval(this.pulseTimer);
        this.pulseTimer = null;
      }
      this.nodes.forEach((n) => {
        try {
          if (typeof n.stop === "function") n.stop();
          if (typeof n.disconnect === "function") n.disconnect();
        } catch (e) {}
      });
      this.nodes = [];
      if (this.htmlAudio) {
        try {
          this.htmlAudio.pause();
          this.htmlAudio.src = "";
        } catch (e) {}
        this.htmlAudio = null;
      }
      const ytWrap = document.getElementById("bgmYoutubeHolder");
      if (ytWrap) ytWrap.innerHTML = "";
      this.activeKey = "";
    },

    applyVolume() {
      const vol = C.localMuted ? 0 : C.localVolume;
      if (this.masterGain && this.ctx) {
        try {
          this.masterGain.gain.setTargetAtTime(vol * 0.24, this.ctx.currentTime, 0.08);
        } catch (e) {}
      }
      if (this.htmlAudio) {
        this.htmlAudio.volume = vol;
      }
    },

    startProcedural(presetId) {
      const p = AUDIO_PRESETS[presetId];
      if (!p) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});

      const master = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = presetId === "battle" ? 420 : 310;
      master.gain.value = (C.localMuted ? 0 : C.localVolume) * 0.24;
      filter.connect(master);
      master.connect(this.ctx.destination);
      this.masterGain = master;
      this.nodes.push(master, filter);

      // Drone base
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = presetId === "doomstadt" ? "sawtooth" : "triangle";
      sub.frequency.value = p.baseHz;
      subGain.gain.value = 0.42;
      sub.connect(subGain);
      subGain.connect(filter);
      sub.start();
      this.nodes.push(sub, subGain);

      // Acorde suave
      p.chord.forEach((hz, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? "sine" : "triangle";
        osc.frequency.value = hz;
        osc.detune.value = (idx - 1) * 7;
        g.gain.value = 0.14;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        this.nodes.push(osc, g);
      });

      // Pulso rítmico sutil
      let step = 0;
      this.pulseTimer = setInterval(() => {
        if (!this.ctx || C.localMuted) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = presetId === "battle" ? "triangle" : "sine";
          const mult = step % 4 === 0 ? 1 : 1.5;
          osc.frequency.setValueAtTime(p.baseHz * mult * (presetId === "battleworld" ? 4 : 2), now);
          osc.frequency.exponentialRampToValueAtTime(p.baseHz, now + 0.26);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(presetId === "battle" ? 0.3 : 0.14, now + 0.03);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
          osc.connect(g);
          g.connect(filter);
          osc.start(now);
          osc.stop(now + 0.35);
          step++;
        } catch (e) {}
      }, p.pulseMs);
    },

    extractYoutubeId(url) {
      const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      return m ? m[1] : null;
    },

    syncWithState() {
      const a = C.data.audio || {};
      const key = `${a.playing ? 1 : 0}|${a.preset || ""}|${a.url || ""}`;
      renderBgmBar();
      if (!a.playing || C.localMuted) {
        this.stopAll();
        return;
      }
      if (key === this.activeKey) {
        this.applyVolume();
        return;
      }
      this.stopAll();
      this.activeKey = key;

      if (a.preset === "custom" && a.url) {
        const ytId = this.extractYoutubeId(a.url);
        if (ytId) {
          let holder = document.getElementById("bgmYoutubeHolder");
          if (!holder) {
            holder = document.createElement("div");
            holder.id = "bgmYoutubeHolder";
            holder.style.cssText = "position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;bottom:0;left:0;overflow:hidden;";
            document.body.appendChild(holder);
          }
          holder.innerHTML = `<iframe width="200" height="120" src="https://www.youtube.com/embed/${ytId}?autoplay=1&loop=1&playlist=${ytId}" allow="autoplay" title="Trilha Sonora"></iframe>`;
        } else if (/^https:\/\//i.test(a.url) || a.url.startsWith("./")) {
          const aud = new Audio(a.url);
          aud.loop = true;
          aud.volume = C.localMuted ? 0 : C.localVolume;
          aud.play().catch(() => {});
          this.htmlAudio = aud;
        }
      } else if (AUDIO_PRESETS[a.preset]) {
        this.startProcedural(a.preset);
      }
    }
  };

  function renderBgmBar() {
    const bar = document.getElementById("bgmBar");
    if (!bar) return;
    const a = C.data.audio || {};
    const loggedIn = Boolean(G.state.sessionRole);
    const show = loggedIn && Boolean(a.playing && (a.preset || a.url));
    bar.classList.toggle("view-hidden", !show);
    if (!show) return;

    const lbl = document.getElementById("bgmBarLabel");
    const volIn = document.getElementById("bgmVolSlider");
    const muteBtn = document.getElementById("bgmMuteBtn");
    const stopBtn = document.getElementById("bgmStopGmBtn");

    if (lbl) lbl.textContent = a.label || (AUDIO_PRESETS[a.preset] ? AUDIO_PRESETS[a.preset].label : "Trilha Ativa");
    if (volIn && document.activeElement !== volIn) volIn.value = String(Math.round(C.localVolume * 100));
    if (muteBtn) {
      muteBtn.classList.toggle("is-muted", C.localMuted);
      muteBtn.title = C.localMuted ? "Ativar trilha local" : "Silenciar trilha local";
    }
    if (stopBtn) stopBtn.classList.toggle("view-hidden", !isGM());
  }

  async function setTableAudio({ preset = "", url = "", label = "", playing = false }, silent = false) {
    if (!isGM()) return;
    const cleanUrl = String(url || "").trim();
    if (/^(data|blob|javascript):/i.test(cleanUrl)) {
      G.showToast("URL de áudio inválida.");
      return;
    }
    const finalLabel = label || (AUDIO_PRESETS[preset] ? AUDIO_PRESETS[preset].label : cleanUrl ? "Faixa Customizada" : "Silêncio");
    C.data.audio = {
      preset,
      url: cleanUrl,
      label: finalLabel,
      playing: Boolean(playing && (preset || cleanUrl)),
      updatedAt: Date.now()
    };
    AudioEngine.syncWithState();
    await persistExtras();
    if (!silent) {
      G.showToast(C.data.audio.playing ? `Trilha ativa para toda a mesa: ${finalLabel}` : "Trilha sonora pausada para a mesa.");
    }
    renderCampaignView();
  }

  function applySceneAudio(scene) {
    if (!isGM() || !scene) return;
    if (!scene.audioPreset && !scene.audioUrl) return;
    const preset = scene.audioPreset || (scene.audioUrl ? "custom" : "");
    setTableAudio(
      {
        preset,
        url: scene.audioUrl || "",
        label: AUDIO_PRESETS[preset] ? AUDIO_PRESETS[preset].label : `Cena: ${scene.name}`,
        playing: true
      },
      true
    );
  }

  /* ------------------------------------------------------------------------
     3. PERSISTÊNCIA EM 1 ÚNICO DOCUMENTO FIRESTORE (meta/campaign_extras)
     ------------------------------------------------------------------------ */
  async function persistExtras() {
    try {
      localStorage.setItem(LOCAL_EXTRAS_KEY, JSON.stringify(C.data));
    } catch (e) {}
    if (!cloudOn()) return;
    try {
      await G.cloud.fs.setDoc(
        G.getCloudDoc("meta", "campaign_extras"),
        {
          playerUsers: C.data.playerUsers || {},
          customSlots: C.data.customSlots || {},
          heroOverrides: C.data.heroOverrides || {},
          hq: C.data.hq,
          dossier: C.data.dossier || {},
          audio: C.data.audio,
          activeTeamManeuver: C.data.activeTeamManeuver || null,
          splash: C.data.splash || null,
          updatedAt: Date.now()
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Erro ao salvar extras da campanha:", err);
    }
  }

  function applyRemoteExtras(raw, saveLocal = true) {
    if (!raw || typeof raw !== "object") return;
    let rosterChanged = false;
    if (raw.playerUsers && typeof raw.playerUsers === "object") {
      C.data.playerUsers = raw.playerUsers;
      rosterChanged = true;
    }
    if (raw.customSlots && typeof raw.customSlots === "object") {
      C.data.customSlots = raw.customSlots;
      rosterChanged = true;
    }
    if ("heroOverrides" in raw) {
      C.data.heroOverrides = raw.heroOverrides && typeof raw.heroOverrides === "object" ? raw.heroOverrides : {};
      const coreIds = Array.isArray(G.CORE_CHAR_IDS) ? G.CORE_CHAR_IDS : ["loki", "ciclope", "wanda"];
      coreIds.forEach((cid) => {
        const ov = C.data.heroOverrides[cid];
        if (ov && typeof ov === "object" && typeof G.applyHeroOverride === "function") {
          G.applyHeroOverride(cid, ov, true);
        } else if (typeof G.resetHeroOverride === "function") {
          G.resetHeroOverride(cid, true);
        }
      });
      rosterChanged = true;
    }
    if (rosterChanged) {
      syncDynamicSlotsToCore();
      renderGmUsersManager();
      if (G.state.activeView === "sheet" && G.state.activeCharId) {
        G.renderActiveSheet();
      }
    }
    if (raw.hq && typeof raw.hq === "object") {
      C.data.hq = { ...C.data.hq, ...raw.hq };
    }
    if (raw.dossier && typeof raw.dossier === "object") {
      C.data.dossier = raw.dossier;
    }
    if (raw.audio && typeof raw.audio === "object") {
      C.data.audio = { ...C.data.audio, ...raw.audio };
      AudioEngine.syncWithState();
    }
    if ("activeTeamManeuver" in raw) {
      C.data.activeTeamManeuver = raw.activeTeamManeuver || null;
      renderTeamManeuverBadge();
    }
    if (raw.splash && typeof raw.splash === "object" && raw.splash.at) {
      C.data.splash = raw.splash;
      maybePlayComicSplash(raw.splash);
    }
    if (saveLocal) {
      try {
        localStorage.setItem(LOCAL_EXTRAS_KEY, JSON.stringify(C.data));
      } catch (e) {}
    }
    renderCampaignView();
    if (window.GrimorioBestiary && typeof window.GrimorioBestiary.refreshList === "function") {
      window.GrimorioBestiary.refreshList();
    }
  }

  function attachListeners() {
    if (C.listenersAttached || !cloudOn()) return;
    C.listenersAttached = true;
    G.cloud.fs.onSnapshot(
      G.getCloudDoc("meta", "campaign_extras"),
      (snap) => {
        if (!snap.exists()) return;
        applyRemoteExtras(snap.data());
      },
      (err) => console.error("Erro no listener de campanha:", err)
    );
  }

  /* ------------------------------------------------------------------------
     4. SLOTS 04 & 05 DINÂMICOS + ASSISTENTE CRIADOR DE HERÓI (d616)
     ------------------------------------------------------------------------ */
  const OFFICIAL_ORIGINS = [
    { id: "Mutant", label: "Mutant (Mutante)", tags: ["tag_x_gene", "tag_hounded"], traits: [] },
    { id: "High Tech: Battle Suit", label: "High Tech: Battle Suit", tags: [], traits: ["tr_tech_reliance"] },
    { id: "Magic: Sorcery", label: "Magic: Sorcery (Feitiçaria)", tags: ["tag_supernatural", "tag_sorcerous"], traits: [] },
    { id: "Magic: Chaos", label: "Magic: Chaos Magic", tags: ["tag_supernatural", "tag_chaotic"], traits: [] },
    { id: "Mythic: Asgardian", label: "Mythic: Asgardian", tags: ["tag_supernatural", "tag_worshipped", "tag_allspeak"], traits: ["tr_enhanced_physique", "tr_god_heritage"] },
    { id: "Weird Science", label: "Weird Science (Ciência Estranha)", tags: [], traits: ["tr_weird"] },
    { id: "Weird Science: Gamma Mutate", label: "Weird Science: Gamma Mutate", tags: ["tag_green_door", "tag_radioactive"], traits: ["tr_weird"] },
    { id: "Special Training", label: "Special Training (Treinamento Especial)", tags: [], traits: ["tr_determination"] },
    { id: "Alien", label: "Alien (Alienígena)", tags: ["tag_alien_heritage"], traits: [] },
    { id: "Symbiote", label: "Symbiote (Simbionte)", tags: [], traits: ["tr_berserker", "tr_anathema"] },
    { id: "Inhuman", label: "Inhuman (Inumano)", tags: ["tag_inhuman_genes"], traits: [] }
  ];

  const OFFICIAL_OCCUPATIONS = [
    { id: "Adventurer", label: "Adventurer (Aventureiro)", tags: ["tag_black_market_access"], traits: ["tr_fearless"] },
    { id: "Scientist", label: "Scientist (Cientista)", tags: ["tag_lab_access"], traits: ["tr_inventor", "tr_scientific_expertise"] },
    { id: "Engineer", label: "Engineer (Engenheiro)", tags: ["tag_lab_access"], traits: ["tr_gearhead", "tr_inventor"] },
    { id: "Leader", label: "Leader (Líder)", tags: ["tag_authority", "tag_powerful"], traits: ["tr_presence"] },
    { id: "Military", label: "Military (Militar)", tags: ["tag_obligation"], traits: ["tr_battle_ready", "tr_situational_awareness"] },
    { id: "Spy", label: "Spy (Espião)", tags: ["tag_black_market_access"], traits: ["tr_leverage"] },
    { id: "Investigator", label: "Investigator (Investigador)", tags: [], traits: ["tr_interrogation", "tr_investigation"] },
    { id: "Student", label: "Student (Estudante)", tags: ["tag_mentor", "tag_obligation"], traits: ["tr_quick_learner"] },
    { id: "Tycoon", label: "Tycoon (Magnata)", tags: ["tag_rich"], traits: ["tr_famous"] },
    { id: "Outsider", label: "Outsider (Forasteiro)", tags: [], traits: ["tr_fresh_eyes", "tr_stranger"] }
  ];

  const ATTR_DEFS = [
    { id: "melee", label: "CORPO A CORPO", desc: "Força física e ataques corpo a corpo (d616)." },
    { id: "agility", label: "AGILIDADE", desc: "Destreza, reflexos, esquiva e ataques à distância." },
    { id: "resilience", label: "RESILIÊNCIA", desc: "Resistência física e base de Saúde (Resiliência × 30)." },
    { id: "vigilance", label: "VIGILÂNCIA", desc: "Percepção, Iniciativa e base de Focus (Vigilância × 30)." },
    { id: "ego", label: "EGO", desc: "Força de vontade, carisma e ataques de Ego/Magia." },
    { id: "logic", label: "LÓGICA", desc: "Intelecto, estratégia, ciência e ataques mentais." }
  ];

  function buildCharDefFromSlot(slotKey, raw) {
    const rank = Math.max(1, Math.min(6, Number(raw.rank) || 4));
    const attrs = raw.attributes || {};
    const attributes = ATTR_DEFS.map((a) => {
      const ab = Math.max(-3, Math.min(9, Number(attrs[a.id]) || 0));
      return {
        id: a.id,
        label: a.label,
        ability: ab,
        defense: 10 + ab,
        nonCombat: ab,
        desc: a.desc
      };
    });
    const resVal = (attributes.find((a) => a.id === "resilience") || { ability: 1 }).ability;
    const vigVal = (attributes.find((a) => a.id === "vigilance") || { ability: 1 }).ability;
    const saudeMax = Math.max(10, Number(raw.saudeMax) || Math.max(10, resVal * 30));
    const focusMax = Math.max(10, Number(raw.focusMax) || Math.max(10, vigVal * 30));

    const firstName = String(raw.firstName || "HERÓI").trim().toUpperCase().slice(0, 22);
    const lastName = String(raw.lastName || "").trim().toUpperCase().slice(0, 28);
    const fullName = lastName ? `${firstName} ${lastName}` : firstName;
    const shortStats = attributes.map((a) => `${a.label.slice(0, 3)} ${a.ability >= 0 ? "+" : ""}${a.ability}`).join(" • ");

    return {
      id: slotKey,
      isDynamicSlot: true,
      firstName,
      lastName,
      fullName,
      gmTitle: fullName,
      menuSub: String(raw.menuSub || `${raw.origin || "Herói"} • ${raw.occupation || "Aventureiro"}`).toUpperCase().slice(0, 48),
      shortStats,
      rank,
      origin: raw.origin || "Mutant",
      occupation: raw.occupation || "Adventurer",
      loginPin: String(raw.loginPin || (slotKey === "slot4" ? "HERO4" : "HERO5")).trim().toUpperCase().slice(0, 20),
      portraitUrl: G.sanitizeTokenUrl(raw.portraitUrl || ""),
      portraitZoom: Math.max(100, Math.min(220, Number(raw.portraitZoom) || 100)),
      portraitPosY: Math.max(0, Math.min(70, Number(raw.portraitPosY != null ? raw.portraitPosY : 16))),
      defaultVitals: { saude: saudeMax, saudeMax, focus: focusMax, focusMax, karma: rank },
      defaultConcPower: "Outro efeito contínuo",
      concentrationOptions: ["Outro efeito contínuo"],
      damageMultipliers: { melee: 0, agility: 0, ego: 0, logic: 0 },
      damageReduction: { health: 0, focus: 0 },
      defaultPowerIds: Array.isArray(raw.powerIds) ? [...raw.powerIds] : [],
      defaultTraitIds: Array.isArray(raw.traitIds) ? [...raw.traitIds] : [],
      defaultTagIds: Array.isArray(raw.tagIds) ? [...raw.tagIds] : ["tag_heroic"],
      defaultItemIds: Array.isArray(raw.itemIds) ? [...raw.itemIds] : [],
      attributes,
      powerGroups: [],
      traits: [],
      tags: []
    };
  }

  function getPlayerUser(id) {
    return (C.data.playerUsers && C.data.playerUsers[id]) || null;
  }

  function getPendingPlayerUsers() {
    const users = C.data.playerUsers || {};
    const slots = C.data.customSlots || {};
    return Object.values(users)
      .filter((u) => u && u.id && !(slots[u.id] && slots[u.id].firstName))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function getExpectedPinForRole(role) {
    if (!role || !role.startsWith("player_")) return null;
    const id = role.slice(7);
    const u = getPlayerUser(id);
    if (u && u.pin) return String(u.pin).trim().toUpperCase();
    const s = C.data.customSlots && C.data.customSlots[id];
    if (s && s.loginPin) return String(s.loginPin).trim().toUpperCase();
    return null;
  }

  function allocateNextUserId(preferredSlotNum = null) {
    const used = new Set([
      ...Object.keys(C.data.playerUsers || {}),
      ...Object.keys(C.data.customSlots || {})
    ]);
    if (preferredSlotNum && !used.has(`slot${preferredSlotNum}`)) {
      return { id: `slot${preferredSlotNum}`, slotLabel: `SLOT 0${preferredSlotNum}` };
    }
    if (!used.has("slot4")) return { id: "slot4", slotLabel: "SLOT 04" };
    if (!used.has("slot5")) return { id: "slot5", slotLabel: "SLOT 05" };
    let idx = 6;
    while (used.has(`slot${idx}`)) idx += 1;
    return { id: `slot${idx}`, slotLabel: `SLOT ${String(idx).padStart(2, "0")}` };
  }

  function syncDynamicSlotsToCore() {
    const slots = C.data.customSlots || {};
    const desiredIds = Object.keys(slots).filter((k) => slots[k] && slots[k].firstName);

    // Remove dinâmicos que deixaram de existir
    [...G.CHARACTER_IDS].forEach((cid) => {
      if (!["loki", "ciclope", "wanda"].includes(cid) && !desiredIds.includes(cid)) {
        G.unregisterDynamicCharacter(cid);
      }
    });

    desiredIds.forEach((key) => {
      const raw = slots[key];
      const def = buildCharDefFromSlot(key, raw);
      G.registerDynamicCharacter(key, def, {
        rank: def.rank,
        saudeMax: def.defaultVitals.saudeMax,
        focusMax: def.defaultVitals.focusMax,
        tokenUrl: raw.tokenUrl || "",
        powerIds: def.defaultPowerIds,
        traitIds: def.defaultTraitIds,
        tagIds: def.defaultTagIds
      });
    });

    G.buildMenuRoster();
    G.buildGmPartyCards();
    G.updateMenuRestrictions();
    G.CHARACTER_IDS.forEach((cid) => G.syncCharUI(cid, false));
    syncLoginSlotButtons();
    renderGmUsersManager();
    syncSheetEditHeroBtn();
  }

  function syncLoginSlotButtons() {
    const grid = document.getElementById("loginRolesGrid");
    if (!grid) return;
    grid.querySelectorAll("[data-dynamic-login-slot]").forEach((el) => el.remove());

    const placeholder = grid.querySelector(".role-option-btn.span-full");
    const users = C.data.playerUsers || {};
    const slots = C.data.customSlots || {};
    const allIds = Array.from(new Set([...Object.keys(users), ...Object.keys(slots)])).sort();

    allIds.forEach((key) => {
      const u = users[key] || null;
      const s = slots[key] || null;
      const def = G.CHARACTERS[key] || null;
      if (!u && !def) return;

      const slotTag = u
        ? u.slotLabel || key.toUpperCase()
        : key === "slot4"
          ? "SLOT 04"
          : key === "slot5"
            ? "SLOT 05"
            : key.toUpperCase();
      const title = def ? def.firstName : u.playerName.toUpperCase();
      const sub = def
        ? u
          ? `${u.playerName} • ${def.lastName || def.origin || "Ficha própria"}`
          : def.lastName || def.origin || "Ficha própria"
        : "Novo jogador • Criar própria ficha d616";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "role-option-btn" + (G.state.selectedLoginRole === `player_${key}` ? " selected" : "");
      btn.dataset.role = `player_${key}`;
      btn.dataset.dynamicLoginSlot = key;
      btn.innerHTML = `
        <span class="role-option-tag">JOGADOR • ${esc(slotTag)}</span>
        <span class="role-option-name">${esc(title)}</span>
        <span class="role-option-sub">${esc(sub)}</span>
      `;
      if (placeholder) grid.insertBefore(btn, placeholder);
      else grid.appendChild(btn);
    });

    if (placeholder) {
      const remaining = [4, 5].filter((n) => !allIds.includes(`slot${n}`));
      placeholder.classList.toggle("view-hidden", remaining.length === 0);
      if (remaining.length === 1) {
        placeholder.innerHTML = `
          <span class="role-option-tag">SLOT 0${remaining[0]} • DISPONÍVEL</span>
          <span class="role-option-sub">O Mestre pode criar novos usuários no Escudo do Mestre</span>
        `;
      }
    }

    const hintBar = document.getElementById("loginHintBar");
    if (hintBar && allIds.length) {
      const extraHints = allIds
        .map((key) => {
          const u = users[key];
          const def = G.CHARACTERS[key];
          const label = def ? def.firstName : u ? u.playerName : key;
          const pin = getExpectedPinForRole(`player_${key}`) || "HERO";
          return `${esc(label)}: <code>${esc(pin)}</code>`;
        })
        .join(" &nbsp;|&nbsp; ");
      hintBar.innerHTML = `Chaves — Loki: <code>LOKI</code> &nbsp;|&nbsp; Ciclope: <code>CICLOPE</code> &nbsp;|&nbsp; Wanda: <code>WANDA</code> &nbsp;|&nbsp; ${extraHints} &nbsp;|&nbsp; Mestre: <code>MESTRE2026</code><br />O Mestre pode criar novos usuários e alterar chaves no Escudo do Mestre.`;
    }
  }

  function openSlotChoiceModal(slotNum = 4) {
    if (!isGM()) return;
    const wrap = document.createElement("div");
    wrap.className = "slot-choice-grid";
    wrap.innerHTML = `
      <button type="button" class="audio-preset-card" id="scCreateUserBtn">
        <strong>👤 Criar Usuário (Player cria a própria ficha)</strong>
        <span>Gera login e chave de acesso no Slot 0${slotNum}. Quando o jogador entrar, o Assistente d616 abre para ele montar o próprio herói!</span>
      </button>
      <button type="button" class="audio-preset-card" id="scCreateHeroBtn">
        <strong>⚡ Criar Herói Agora (Mestre monta a ficha)</strong>
        <span>Abre o Assistente d616 imediatamente para você montar a ficha e definir a chave de acesso.</span>
      </button>
    `;
    wrap.querySelector("#scCreateUserBtn").addEventListener("click", () => {
      G.closeModal();
      openCreateUserModal(null, slotNum);
    });
    wrap.querySelector("#scCreateHeroBtn").addEventListener("click", () => {
      G.closeModal();
      openHeroWizard(`slot${slotNum}`);
    });

    G.openModal({
      iconHtml: G.ICONS.star,
      category: `Gerenciamento da Mesa • Slot 0${slotNum}`,
      title: `LIBERAR SLOT 0${slotNum}`,
      description: "Escolha se deseja criar uma conta para o jogador montar a própria ficha ou montar o herói agora mesmo.",
      customEl: wrap,
      actions: []
    });
  }

  function openCreateUserModal(existingUser = null, preferredSlotNum = null) {
    if (!isGM()) return;
    const isEdit = Boolean(existingUser);
    const alloc = isEdit ? { id: existingUser.id, slotLabel: existingUser.slotLabel } : allocateNextUserId(preferredSlotNum);
    const defaultPin = isEdit ? existingUser.pin : alloc.id.replace("slot", "HERO").toUpperCase();

    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid">
        <label class="map-field">Nome do Novo Jogador / Usuário *
          <input type="text" id="usrName" class="init-input" maxlength="28" placeholder="Ex: João, Maria, Lucas..." value="${esc(isEdit ? existingUser.playerName : "")}" />
        </label>
        <label class="map-field">Chave de Login (PIN) *
          <input type="text" id="usrPin" class="init-input" maxlength="20" placeholder="Ex: JOAO2026" value="${esc(defaultPin)}" />
        </label>
      </div>
      <div class="map-muted">
        Slot atribuído: <strong>${esc(alloc.slotLabel)}</strong>. Assim que salvar, este jogador já aparece na tela de Login e, ao entrar, poderá montar a própria ficha completa d616 com poderes do Compêndio!
      </div>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Usuários & Acesso • Exclusivo do Mestre",
      title: isEdit ? `EDITAR USUÁRIO: ${existingUser.playerName}` : "CRIAR NOVO USUÁRIO (PLAYER)",
      description: "Crie um acesso exclusivo para um novo jogador entrar na mesa e montar sua própria ficha.",
      customEl: wrap,
      actions: [
        {
          label: isEdit ? "Salvar Usuário" : "Criar Usuário & Liberar Login",
          onClick: async () => {
            const playerName = (wrap.querySelector("#usrName").value || "").trim();
            const pin = (wrap.querySelector("#usrPin").value || "").trim().toUpperCase();
            if (!playerName) {
              G.showToast("Informe o nome do jogador.");
              wrap.querySelector("#usrName").focus();
              return;
            }
            if (!pin) {
              G.showToast("Informe uma chave de login (PIN).");
              wrap.querySelector("#usrPin").focus();
              return;
            }
            if (!C.data.playerUsers) C.data.playerUsers = {};
            C.data.playerUsers[alloc.id] = {
              id: alloc.id,
              slotLabel: alloc.slotLabel,
              playerName,
              pin,
              createdAt: isEdit ? existingUser.createdAt : Date.now()
            };
            if (C.data.customSlots && C.data.customSlots[alloc.id]) {
              C.data.customSlots[alloc.id].loginPin = pin;
            }
            if (alloc.id === "slot4") G.state.pinPlayerSlot4 = pin;
            if (alloc.id === "slot5") G.state.pinPlayerSlot5 = pin;

            syncDynamicSlotsToCore();
            G.pushGmStateToCloud();
            await persistExtras();
            sfx("confirm");
            G.closeModal();
            G.logSessionEvent(
              "system",
              `Mestre ${isEdit ? "atualizou" : "criou"} o usuário "${playerName}" (${alloc.slotLabel})`,
              `Chave de acesso definida. O jogador já pode entrar e criar/acessar sua ficha.`,
              "Mestre"
            );
            G.showToast(`Usuário "${playerName}" salvo! Login liberado com a chave: ${pin}`);
          }
        }
      ]
    });
  }

  function renderGmUsersManager() {
    const host = document.getElementById("gmUsersBox");
    if (!host) return;
    const users = Object.values(C.data.playerUsers || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const slots = C.data.customSlots || {};

    host.innerHTML = `
      <div class="gm-users-head">
        <div class="gm-section-label" style="margin:0;">Usuários / Novos Jogadores (${users.length})</div>
        <button type="button" class="small-btn accent" id="gmNewUserBtn">+ Novo Usuário</button>
      </div>
      <div class="gm-users-list">
        ${
          users.length
            ? users
                .map((u) => {
                  const hero = slots[u.id];
                  const statusTxt = hero && hero.firstName ? `Ficha: ${hero.firstName} (P${hero.rank || 4})` : "Aguardando criar ficha";
                  return `
                    <div class="gm-user-row">
                      <div class="gm-user-info">
                        <strong>${esc(u.playerName)}</strong> <span class="cmp-pill">${esc(u.slotLabel || u.id)}</span>
                        <div class="map-muted">Chave: <code>${esc(u.pin)}</code> • ${esc(statusTxt)}</div>
                      </div>
                      <div class="gm-user-acts">
                        <button type="button" class="small-btn" data-usr-edit="${esc(u.id)}" title="Editar nome ou chave">✎</button>
                        <button type="button" class="small-btn" data-usr-hero="${esc(u.id)}" title="Abrir Assistente da ficha">⚡</button>
                        <button type="button" class="small-btn danger" data-usr-del="${esc(u.id)}" title="Remover usuário">×</button>
                      </div>
                    </div>
                  `;
                })
                .join("")
            : `<div class="map-muted">Nenhum usuário extra criado ainda. Clique em <strong>+ Novo Usuário</strong> para liberar novos players entrarem e criarem suas fichas.</div>`
        }
      </div>
    `;

    host.querySelector("#gmNewUserBtn").addEventListener("click", () => openCreateUserModal(null, null));
    host.querySelectorAll("[data-usr-edit]").forEach((b) => {
      b.addEventListener("click", () => openCreateUserModal(C.data.playerUsers[b.dataset.usrEdit]));
    });
    host.querySelectorAll("[data-usr-hero]").forEach((b) => {
      b.addEventListener("click", () => openHeroWizard(b.dataset.usrHero));
    });
    host.querySelectorAll("[data-usr-del]").forEach((b) => {
      b.addEventListener("click", async () => {
        const uid = b.dataset.usrDel;
        const u = C.data.playerUsers[uid];
        if (!u) return;
        if (!window.confirm(`Remover o usuário "${u.playerName}" (${u.slotLabel}) e sua ficha customizada (se houver)?`)) return;
        delete C.data.playerUsers[uid];
        if (C.data.customSlots && C.data.customSlots[uid]) delete C.data.customSlots[uid];
        syncDynamicSlotsToCore();
        await persistExtras();
        G.showToast(`Usuário "${u.playerName}" removido.`);
      });
    });
  }

  function syncSheetEditHeroBtn() {
    const btn = document.getElementById("sheetEditHeroBtn");
    if (!btn) return;
    const cid = G.state.activeCharId;
    const def = G.CHARACTERS[cid];
    const canEdit = Boolean(def) && (isGM() || G.state.sessionRole === `player_${cid}`);
    btn.classList.toggle("view-hidden", !canEdit);
  }

  const CORE_DEFAULTS_META = {
    loki: { origin: "Mythic: Asgardian", occupation: "Outsider", pinProp: "pinPlayerLoki", pinInputId: "gmPlayerPinInput" },
    ciclope: { origin: "Mutant", occupation: "Leader", pinProp: "pinPlayerCiclope", pinInputId: "gmPinCiclopeInput" },
    wanda: { origin: "Magic: Chaos", occupation: "Adventurer", pinProp: "pinPlayerWanda", pinInputId: "gmPinWandaInput" }
  };

  async function openHeroWizard(slotKeyOrNum = "slot4") {
    const slotKey = typeof slotKeyOrNum === "number" ? `slot${slotKeyOrNum}` : String(slotKeyOrNum || "slot4");
    const gmMode = isGM();
    const isSelfOwner = G.state.sessionRole === `player_${slotKey}`;
    if (!gmMode && !isSelfOwner) {
      G.showToast("Você só pode criar ou editar a sua própria ficha.");
      return;
    }
    const isCoreChar = Boolean(CORE_DEFAULTS_META[slotKey]);
    const existingOverride = isCoreChar ? (C.data.heroOverrides && C.data.heroOverrides[slotKey]) || null : null;
    const existing = isCoreChar ? existingOverride : (C.data.customSlots && C.data.customSlots[slotKey]) || null;
    const userRec = getPlayerUser(slotKey);
    const liveDef = G.CHARACTERS[slotKey] || null;
    const liveState = G.charStates[slotKey] || null;
    const slotLabel = isCoreChar
      ? `HERÓI PRINCIPAL • ${((liveDef && liveDef.firstName) || slotKey).toUpperCase()}`
      : (userRec && userRec.slotLabel) || slotKey.replace("slot", "SLOT 0").toUpperCase();

    // Garante que o catálogo de poderes esteja pronto para seleção rápida
    let allPowers = [];
    if (window.GrimorioCompendium && typeof window.GrimorioCompendium.loadCategory === "function") {
      allPowers = await window.GrimorioCompendium.loadCategory("powers");
    }

    let draft;
    if (isCoreChar && liveDef) {
      const meta = CORE_DEFAULTS_META[slotKey];
      const attrMap = {};
      (liveDef.attributes || []).forEach((a) => {
        attrMap[a.id] = Number(a.ability) || 0;
      });
      draft = {
        firstName: liveDef.firstName || "",
        lastName: liveDef.lastName || "",
        menuSub: liveDef.menuSub || "",
        rank: (liveState && liveState.rank) || liveDef.rank || 4,
        origin: (existingOverride && existingOverride.origin) || liveDef.origin || meta.origin,
        occupation: (existingOverride && existingOverride.occupation) || liveDef.occupation || meta.occupation,
        loginPin: G.state[meta.pinProp] || slotKey.toUpperCase(),
        portraitUrl: liveDef.portraitUrl || "",
        portraitZoom: liveDef.portraitZoom || 100,
        portraitPosY: liveDef.portraitPosY != null ? liveDef.portraitPosY : 16,
        hasCustomFraming: Boolean(liveDef.hasCustomFraming),
        tokenUrl: (liveState && liveState.tokenUrl) || "",
        attributes: {
          melee: attrMap.melee || 0,
          agility: attrMap.agility || 0,
          resilience: attrMap.resilience || 0,
          vigilance: attrMap.vigilance || 0,
          ego: attrMap.ego || 0,
          logic: attrMap.logic || 0
        },
        powerIds: liveState && Array.isArray(liveState.powerIds) ? [...liveState.powerIds] : [...(liveDef.defaultPowerIds || [])],
        traitIds: liveState && Array.isArray(liveState.traitIds) ? [...liveState.traitIds] : [...(liveDef.defaultTraitIds || [])],
        tagIds: liveState && Array.isArray(liveState.tagIds) ? [...liveState.tagIds] : [...(liveDef.defaultTagIds || [])]
      };
    } else if (existing) {
      draft = JSON.parse(JSON.stringify(existing));
    } else {
      draft = {
        firstName: "",
        lastName: "",
        menuSub: "",
        rank: 4,
        origin: "Mutant",
        occupation: "Adventurer",
        loginPin: (userRec && userRec.pin) || slotKey.replace("slot", "HERO").toUpperCase(),
        portraitUrl: "",
        tokenUrl: "",
        attributes: { melee: 3, agility: 4, resilience: 3, vigilance: 4, ego: 3, logic: 3 },
        powerIds: [],
        traitIds: [],
        tagIds: ["tag_heroic"]
      };
    }

    let framingTouched = Boolean(draft.hasCustomFraming);

    const wrap = document.createElement("div");
    wrap.className = "hero-wizard";

    wrap.innerHTML = `
      <div class="wiz-section">
        <div class="wiz-sec-title">1. IDENTIDADE &amp; ACESSO (${esc(slotLabel)})</div>
        <div class="cmp-field-grid cols-3">
          <label class="map-field">Codinome / Herói *
            <input type="text" id="wzFirst" class="init-input" maxlength="22" placeholder="Ex: HOMEM-ARANHA" value="${esc(draft.firstName)}" />
          </label>
          <label class="map-field">Nome Real / Sobrenome
            <input type="text" id="wzLast" class="init-input" maxlength="28" placeholder="Ex: PETER PARKER" value="${esc(draft.lastName)}" />
          </label>
          <label class="map-field">Rank (P1–P6)
            <select id="wzRank" class="init-input">
              ${[1, 2, 3, 4, 5, 6].map((r) => `<option value="${r}"${draft.rank === r ? " selected" : ""}>Rank ${r} (${r * 5} pts • ${r * 4} poderes)</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="cmp-field-grid ${gmMode ? "cols-3" : ""}">
          <label class="map-field">Origem Oficial
            <select id="wzOrigin" class="init-input">
              ${OFFICIAL_ORIGINS.map((o) => `<option value="${esc(o.id)}"${draft.origin === o.id ? " selected" : ""}>${esc(o.label)}</option>`).join("")}
            </select>
          </label>
          <label class="map-field">Ocupação Oficial
            <select id="wzOcc" class="init-input">
              ${OFFICIAL_OCCUPATIONS.map((o) => `<option value="${esc(o.id)}"${draft.occupation === o.id ? " selected" : ""}>${esc(o.label)}</option>`).join("")}
            </select>
          </label>
          ${
            gmMode
              ? `<label class="map-field">Chave de Login
                  <input type="text" id="wzPin" class="init-input" maxlength="20" value="${esc(draft.loginPin)}" />
                </label>`
              : ""
          }
        </div>
        <div class="map-muted" id="wzAutoPortraitHint">
          Imagem automática: será buscado <code>Imagem do Personagem (H).png</code> na pasta do site (ou informe um link opcional abaixo).
        </div>
        <div class="cmp-field-grid">
          <label class="map-field">Link Retrato Extra (opcional — deixe vazio para busca automática pela inicial)
            <input type="text" id="wzPortrait" class="init-input" maxlength="500" placeholder="Vazio = busca automática Imagem do Personagem (Inicial).png" value="${esc(draft.portraitUrl || "")}" />
          </label>
          <label class="map-field">Link Token Quadrado no Grid (opcional)
            <input type="text" id="wzToken" class="init-input" maxlength="500" placeholder="Opcional (https://... ou ./tokens/...)" value="${esc(draft.tokenUrl || "")}" />
          </label>
        </div>
        <div class="cmp-field-grid">
          <label class="map-field">Zoom do Retrato: <strong id="wzZoomVal">${draft.portraitZoom || 100}%</strong>
            <input type="range" id="wzZoom" min="100" max="220" step="5" value="${draft.portraitZoom || 100}" />
          </label>
          <label class="map-field">Altura do Enquadramento (Y): <strong id="wzPosYVal">${draft.portraitPosY != null ? draft.portraitPosY : 16}%</strong>
            <input type="range" id="wzPosY" min="0" max="70" step="2" value="${draft.portraitPosY != null ? draft.portraitPosY : 16}" />
          </label>
        </div>
      </div>

      <div class="wiz-section">
        <div class="wiz-sec-head">
          <div class="wiz-sec-title">2. ATRIBUTOS M-A-R-V-E-L</div>
          <div class="wiz-budget" id="wzAttrBudget">Pontos: 20 / 20</div>
        </div>
        <div class="wiz-attr-grid" id="wzAttrGrid"></div>
        <div class="wiz-derived-line" id="wzDerivedLine"></div>
      </div>

      <div class="wiz-section">
        <div class="wiz-sec-head">
          <div class="wiz-sec-title">3. PODERES DO COMPÊNDIO (SALVOS POR ID)</div>
          <div class="wiz-budget" id="wzPwrBudget">0 / 16 selecionados</div>
        </div>
        <input type="search" id="wzPwrSearch" class="init-input" placeholder="Filtrar entre os ${allPowers.length} poderes oficiais (ex: Webcasting, Flight, Mighty, Shield...)" />
        <div class="wiz-pwr-selected" id="wzPwrSelected"></div>
        <div class="wiz-pwr-results" id="wzPwrResults"></div>
      </div>
    `;

    const attrGrid = wrap.querySelector("#wzAttrGrid");
    const budgetEl = wrap.querySelector("#wzAttrBudget");
    const derivedEl = wrap.querySelector("#wzDerivedLine");
    const rankSel = wrap.querySelector("#wzRank");
    const pwrBudgetEl = wrap.querySelector("#wzPwrBudget");
    const pwrSearch = wrap.querySelector("#wzPwrSearch");
    const pwrSelBox = wrap.querySelector("#wzPwrSelected");
    const pwrResBox = wrap.querySelector("#wzPwrResults");

    const selectedPowers = new Set(Array.isArray(draft.powerIds) ? draft.powerIds : []);

    function renderAttrInputs() {
      const rank = Number(rankSel.value) || 4;
      const cap = 3 + rank;
      const maxPts = rank * 5;
      let used = 0;
      ATTR_DEFS.forEach((a) => (used += Number(draft.attributes[a.id]) || 0));

      budgetEl.textContent = `Pontos: ${used} / ${maxPts} (Teto: +${cap})`;
      budgetEl.classList.toggle("is-over", used > maxPts);

      const res = Number(draft.attributes.resilience) || 0;
      const vig = Number(draft.attributes.vigilance) || 0;
      const hp = Math.max(10, res * 30);
      const fp = Math.max(10, vig * 30);
      derivedEl.innerHTML = `Saúde: <strong>${hp}</strong> • Focus: <strong>${fp}</strong> • Karma inicial: <strong>${rank}</strong> • Iniciativa: <strong>+${vig}</strong> • Mult. Base: <strong>×${rank}</strong>`;

      attrGrid.innerHTML = ATTR_DEFS.map((a) => {
        const val = Number(draft.attributes[a.id]) || 0;
        return `
          <div class="wiz-attr-cell">
            <span class="wiz-attr-lbl">${a.label}</span>
            <div class="wiz-attr-step">
              <button type="button" class="gm-mini-btn" data-wz-a="${a.id}" data-d="-1">−</button>
              <strong>${val >= 0 ? "+" : ""}${val}</strong>
              <button type="button" class="gm-mini-btn" data-wz-a="${a.id}" data-d="1">+</button>
            </div>
            <span class="wiz-attr-def">Def ${10 + val}</span>
          </div>
        `;
      }).join("");

      attrGrid.querySelectorAll("[data-wz-a]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.wzA;
          const d = Number(btn.dataset.d);
          const next = Math.max(-3, Math.min(cap, (Number(draft.attributes[k]) || 0) + d));
          draft.attributes[k] = next;
          renderAttrInputs();
        });
      });
    }

    function renderPowerPicker() {
      const rank = Number(rankSel.value) || 4;
      const maxPwr = rank * 4;
      pwrBudgetEl.textContent = `${selectedPowers.size} / ${maxPwr} poderes`;
      pwrBudgetEl.classList.toggle("is-over", selectedPowers.size > maxPwr);

      const pMap = new Map(allPowers.map((p) => [p.id, p]));
      pwrSelBox.innerHTML = selectedPowers.size
        ? [...selectedPowers]
            .map((id) => {
              const p = pMap.get(id);
              return `<button type="button" class="wiz-pwr-chip" data-rm-pwr="${esc(id)}">${esc(p ? p.name : id)} ×</button>`;
            })
            .join("")
        : `<span class="map-muted">Nenhum poder escolhido ainda (você também pode adicionar depois pelo Compêndio).</span>`;

      pwrSelBox.querySelectorAll("[data-rm-pwr]").forEach((b) => {
        b.addEventListener("click", () => {
          selectedPowers.delete(b.dataset.rmPwr);
          renderPowerPicker();
        });
      });

      const q = (pwrSearch.value || "").trim().toLowerCase();
      const hits = allPowers
        .filter((p) => {
          if (selectedPowers.has(p.id)) return false;
          if (!q) return (p.minRank || 1) <= rank;
          return p.name.toLowerCase().includes(q) || (p.set || "").toLowerCase().includes(q);
        })
        .slice(0, 24);

      pwrResBox.innerHTML = hits
        .map(
          (p) =>
            `<button type="button" class="wiz-pwr-opt" data-add-pwr="${esc(p.id)}"><strong>+ ${esc(p.name)}</strong><span>${esc(p.set)} • P${p.minRank || 1}+</span></button>`
        )
        .join("");

      pwrResBox.querySelectorAll("[data-add-pwr]").forEach((b) => {
        b.addEventListener("click", () => {
          selectedPowers.add(b.dataset.addPwr);
          renderPowerPicker();
        });
      });
    }

    const firstInput = wrap.querySelector("#wzFirst");
    const autoHint = wrap.querySelector("#wzAutoPortraitHint");
    const updateAutoPortraitHint = () => {
      if (slotKey === "wanda") {
        if (autoHint) {
          autoHint.innerHTML = `Imagem automática: para a Feiticeira Escarlate o site mantém a busca por <code>Imagem do Personagem (W).png</code> (ou informe um link opcional abaixo).`;
        }
        return;
      }
      const raw = (firstInput.value || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, "");
      const letter = raw ? raw.charAt(0).toUpperCase() : "H";
      if (autoHint) {
        autoHint.innerHTML = `Imagem automática: o site procurará <code>Imagem do Personagem (${letter}).png</code> (ou <code>Imagem do personagem (${letter}).png</code>) na pasta do projeto.`;
      }
    };
    firstInput.addEventListener("input", updateAutoPortraitHint);
    updateAutoPortraitHint();

    const wzZoom = wrap.querySelector("#wzZoom");
    const wzPosY = wrap.querySelector("#wzPosY");
    if (wzZoom) {
      wzZoom.addEventListener("input", () => {
        framingTouched = true;
        wrap.querySelector("#wzZoomVal").textContent = `${wzZoom.value}%`;
      });
    }
    if (wzPosY) {
      wzPosY.addEventListener("input", () => {
        framingTouched = true;
        wrap.querySelector("#wzPosYVal").textContent = `${wzPosY.value}%`;
      });
    }

    rankSel.addEventListener("change", () => {
      draft.rank = Number(rankSel.value) || 4;
      renderAttrInputs();
      renderPowerPicker();
    });
    pwrSearch.addEventListener("input", renderPowerPicker);

    renderAttrInputs();
    renderPowerPicker();

    const actions = [
      {
        label: isCoreChar ? `Salvar Alterações (${liveDef ? liveDef.firstName : slotKey.toUpperCase()})` : existing ? `Salvar Herói (${slotLabel})` : `Criar Minha Ficha (${slotLabel})`,
        onClick: async () => {
          const firstName = (wrap.querySelector("#wzFirst").value || "").trim();
          if (!firstName) {
            G.showToast("Informe o codinome / nome de herói.");
            wrap.querySelector("#wzFirst").focus();
            return;
          }
          const lastName = (wrap.querySelector("#wzLast").value || "").trim();
          const rank = Number(rankSel.value) || 4;
          const originId = wrap.querySelector("#wzOrigin").value;
          const occId = wrap.querySelector("#wzOcc").value;
          const pinInput = wrap.querySelector("#wzPin");
          const loginPin = pinInput
            ? (pinInput.value || draft.loginPin).trim().toUpperCase()
            : (userRec && userRec.pin) || draft.loginPin;
          const portraitUrl = G.sanitizeTokenUrl(wrap.querySelector("#wzPortrait").value || "");
          const tokenUrl = G.sanitizeTokenUrl(wrap.querySelector("#wzToken").value || "");

          const resVal = Number(draft.attributes.resilience) || 0;
          const vigVal = Number(draft.attributes.vigilance) || 0;
          const saudeMax = Math.max(10, resVal * 30);
          const focusMax = Math.max(10, vigVal * 30);

          if (isCoreChar) {
            const meta = CORE_DEFAULTS_META[slotKey];
            const origChar = (G.ORIGINAL_CORE_CHARS && G.ORIGINAL_CORE_CHARS[slotKey]) || liveDef;
            const changedOriginOrOcc = originId !== draft.origin || occId !== draft.occupation || lastName.toUpperCase() !== (draft.lastName || "").toUpperCase();
            const overrideRecord = {
              firstName: firstName.toUpperCase(),
              lastName: lastName.toUpperCase(),
              menuSub: changedOriginOrOcc
                ? `${lastName ? lastName.toUpperCase() + " • " : ""}${originId.toUpperCase()} • ${occId.toUpperCase()}`
                : (liveDef && liveDef.menuSub) || (origChar && origChar.menuSub) || "",
              rank,
              origin: originId,
              occupation: occId,
              portraitUrl,
              portraitZoom: wzZoom ? Number(wzZoom.value) || 100 : 100,
              portraitPosY: wzPosY ? Number(wzPosY.value) : 16,
              hasCustomFraming: framingTouched,
              saudeMax,
              focusMax,
              attributes: { ...draft.attributes }
            };

            if (!C.data.heroOverrides) C.data.heroOverrides = {};
            C.data.heroOverrides[slotKey] = overrideRecord;

            if (liveState) {
              if (liveState.saude === liveState.saudeMax) liveState.saude = saudeMax;
              if (liveState.focus === liveState.focusMax) liveState.focus = focusMax;
              liveState.saudeMax = saudeMax;
              liveState.focusMax = focusMax;
              liveState.rank = rank;
              liveState.tokenUrl = tokenUrl;
              liveState.powerIds = [...selectedPowers];
            }

            if (gmMode && pinInput && loginPin && meta) {
              G.state[meta.pinProp] = loginPin;
              const gmIn = document.getElementById(meta.pinInputId);
              if (gmIn) gmIn.value = loginPin;
              G.pushGmStateToCloud();
            }

            if (typeof G.applyHeroOverride === "function") {
              G.applyHeroOverride(slotKey, overrideRecord, false);
            }
            G.syncCharUI(slotKey, true);
            await persistExtras();
            if (G.state.activeView === "sheet" && G.state.activeCharId === slotKey) {
              G.renderActiveSheet();
            }
            sfx("confirm");
            G.closeModal();
            const actorName = gmMode ? "Mestre" : G.state.sessionDisplayName || overrideRecord.firstName;
            G.logSessionEvent(
              "system",
              `${actorName} atualizou a ficha de "${overrideRecord.firstName}" (Rank ${rank})`,
              `Origem: ${originId} | Ocupação: ${occId} | ${selectedPowers.size} poderes`,
              actorName
            );
            G.showToast(`Ficha de "${overrideRecord.firstName}" atualizada e sincronizada!`);
            return;
          }

          const origObj = OFFICIAL_ORIGINS.find((o) => o.id === originId) || OFFICIAL_ORIGINS[0];
          const occObj = OFFICIAL_OCCUPATIONS.find((o) => o.id === occId) || OFFICIAL_OCCUPATIONS[0];

          const traitIds = existing
            ? [...(G.charStates[slotKey] ? G.charStates[slotKey].traitIds : draft.traitIds || [])]
            : Array.from(new Set([...origObj.traits, ...occObj.traits]));
          const tagIds = existing
            ? [...(G.charStates[slotKey] ? G.charStates[slotKey].tagIds : draft.tagIds || [])]
            : Array.from(new Set(["tag_heroic", ...origObj.tags, ...occObj.tags]));

          const slotRecord = {
            firstName: firstName.toUpperCase(),
            lastName: lastName.toUpperCase(),
            menuSub: `${originId} • ${occId}`.toUpperCase(),
            rank,
            origin: originId,
            occupation: occId,
            loginPin,
            portraitUrl,
            portraitZoom: wzZoom ? Number(wzZoom.value) || 100 : 100,
            portraitPosY: wzPosY ? Number(wzPosY.value) : 16,
            tokenUrl,
            saudeMax,
            focusMax,
            attributes: { ...draft.attributes },
            powerIds: [...selectedPowers],
            traitIds,
            tagIds
          };

          if (!C.data.customSlots) C.data.customSlots = {};
          C.data.customSlots[slotKey] = slotRecord;
          if (C.data.playerUsers && C.data.playerUsers[slotKey] && gmMode) {
            C.data.playerUsers[slotKey].pin = loginPin;
          }
          if (slotKey === "slot4") G.state.pinPlayerSlot4 = loginPin;
          if (slotKey === "slot5") G.state.pinPlayerSlot5 = loginPin;

          syncDynamicSlotsToCore();
          G.syncCharUI(slotKey, true);
          if (gmMode) G.pushGmStateToCloud();
          await persistExtras();
          sfx("confirm");
          G.closeModal();
          const actorName = gmMode ? "Mestre" : G.state.sessionDisplayName || slotRecord.firstName;
          G.logSessionEvent(
            "system",
            `${actorName} ${existing ? "atualizou" : "criou"} o Herói "${slotRecord.firstName}" (${slotLabel} • Rank ${rank})`,
            `Origem: ${originId} | Ocupação: ${occId}`,
            actorName
          );
          if (!gmMode) {
            G.openCharacterSheet(slotKey);
            G.showToast(`Ficha de "${slotRecord.firstName}" pronta! Você pode adicionar mais poderes pelo Compêndio.`);
          } else {
            G.showToast(`Herói "${slotRecord.firstName}" salvo em ${slotLabel}! Chave de login: ${loginPin}`);
          }
        }
      }
    ];

    if (isCoreChar && existingOverride && gmMode) {
      actions.push({
        label: "Restaurar Padrão Original",
        secondary: true,
        onClick: async () => {
          if (!window.confirm(`Restaurar os atributos, nome, rank e retrato originais de ${slotKey.toUpperCase()}?`)) return;
          delete C.data.heroOverrides[slotKey];
          if (typeof G.resetHeroOverride === "function") {
            G.resetHeroOverride(slotKey, false);
          }
          const orig = G.ORIGINAL_CORE_CHARS && G.ORIGINAL_CORE_CHARS[slotKey];
          if (orig && liveState) {
            liveState.powerIds = [...(orig.defaultPowerIds || [])];
            liveState.saude = orig.defaultVitals.saudeMax;
            liveState.focus = orig.defaultVitals.focusMax;
          }
          G.syncCharUI(slotKey, true);
          await persistExtras();
          G.closeModal();
          G.showToast(`Ficha de ${slotKey.toUpperCase()} restaurada para o padrão original.`);
        }
      });
    } else if (!isCoreChar && existing && gmMode) {
      actions.push({
        label: `Excluir Ficha (${slotLabel})`,
        secondary: true,
        onClick: async () => {
          if (!window.confirm(`Remover a ficha "${existing.firstName}" de ${slotLabel}?`)) return;
          delete C.data.customSlots[slotKey];
          syncDynamicSlotsToCore();
          await persistExtras();
          G.closeModal();
          G.showToast(`Ficha removida de ${slotLabel}.`);
        }
      });
    }

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Assistente de Criação • Marvel Multiverse RPG",
      title: isCoreChar || existing ? `EDITAR FICHA — ${slotLabel}` : `CRIAR NOVO HERÓI — ${slotLabel}`,
      description: "Edite nome, Rank, atributos M-A-R-V-E-L, origem, ocupação, retrato, token e poderes do Compêndio (sincronizado em tempo real).",
      customEl: wrap,
      actions
    });
  }

  /* ------------------------------------------------------------------------
     5. MANOBRAS DE EQUIPE (TEAM MANEUVERS) & TRAMAS SINISTRAS (SINISTER PLOTS)
     ------------------------------------------------------------------------ */
  const TEAM_MANEUVERS = [
    { id: "off_1", type: "Ofensiva", lvl: 1, name: "Ataque Coordenado (Nível 1)", cost: "Ação Padrão (2+ heróis)", desc: "Aliados atacam o mesmo alvo em conjunto: cada participante extra concede +1 Edge no ataque principal (ou divide dano/defesa conforme regra do Narrador)." },
    { id: "off_2", type: "Ofensiva", lvl: 2, name: "Combo Heroico / Fastball Special (Nível 2)", cost: "Ação Padrão (Rank 2+)", desc: "Um herói lança ou impulsiona um aliado contra o alvo: o aliado ganha movimento extra + Edge no ataque e +1 no multiplicador de dano em Sucesso Fantástico." },
    { id: "off_3", type: "Ofensiva", lvl: 3, name: "Investida Suprema dos Vingadores (Nível 3)", cost: "Ação Padrão (Rank 4+)", desc: "Todos os participantes fazem um ataque sincronizado contra 1 alvo ou área; se pelo menos um tirar SF, o alvo fica Atordoado e sofre Trouble na próxima rodada." },
    { id: "def_1", type: "Defensiva", lvl: 1, name: "Cobertura Tática (Nível 1)", cost: "Reação (2+ heróis)", desc: "Heróis adjacentes ou em linha de visão impõem Trouble no ataque inimigo contra um membro da equipe." },
    { id: "def_2", type: "Defensiva", lvl: 2, name: "Formação de Escudo (Nível 2)", cost: "Ação Padrão / Reação (Rank 2+)", desc: "Reduz em 1 nível de multiplicador (DR +1 temporário) o dano recebido pela equipe até o início da próxima rodada." },
    { id: "def_3", type: "Defensiva", lvl: 3, name: "Bastião Impenetrável (Nível 3)", cost: "Reação Coletiva (Rank 4+)", desc: "Um golpe devastador ou ataque em área contra a equipe tem o dano dividido ou reduzido pela metade com proteção combinada." },
    { id: "ral_1", type: "Rally", lvl: 1, name: "Reagrupar! (Nível 1)", cost: "Ação Padrão", desc: "Líder inspira a equipe: todos os aliados que ouvirem recebem +1 Edge no próximo teste de resistência ou recuperação de condição." },
    { id: "ral_2", type: "Rally", lvl: 2, name: "Avante, Equipe! (Nível 2)", cost: "Ação Padrão (Rank 2+)", desc: "Todos os aliados recuperam imediatamente Saúde ou Focus igual a dM × Rank do líder (ou limpam uma condição menor)." },
    { id: "ral_3", type: "Rally", lvl: 3, name: "Virada das Guerras Secretas (Nível 3)", cost: "Ação Padrão (Rank 4+)", desc: "Cada membro da equipe recebe +1 Karma temporário para a rodada e pode agir com +1 Edge em sua próxima ação decisiva." }
  ];

  function renderTeamManeuverBadge() {
    const el = document.getElementById("hudTeamManeuverPill");
    if (!el) return;
    const tm = C.data.activeTeamManeuver;
    if (!tm) {
      el.classList.add("view-hidden");
      return;
    }
    el.classList.remove("view-hidden");
    el.textContent = `🤝 ${tm.name} (R${tm.round})`;
  }

  function openTeamManeuversModal() {
    const wrap = document.createElement("div");
    wrap.className = "tm-modal-wrap";

    const active = C.data.activeTeamManeuver;
    wrap.innerHTML = `
      ${
        active
          ? `<div class="tm-active-banner">
              <div>
                <strong>MANOBRA ATIVA (RODADA ${active.round}):</strong> ${esc(active.name)}
                <div class="map-muted">Ativada por ${esc(active.by)}</div>
              </div>
              <button type="button" class="small-btn danger" id="tmClearBtn">Encerrar</button>
            </div>`
          : ""
      }
      <div class="tm-list">
        ${TEAM_MANEUVERS.map(
          (m) => `
          <div class="tm-card">
            <div class="tm-card-top">
              <div>
                <span class="cmp-pill ${m.type === "Ofensiva" ? "is-alert" : m.type === "Rally" ? "is-conc" : ""}">${esc(m.type)} • N${m.lvl}</span>
                <h4>${esc(m.name)}</h4>
              </div>
              <button type="button" class="small-btn accent" data-tm-act="${esc(m.id)}">Ativar na Rodada</button>
            </div>
            <p>${esc(m.desc)}</p>
          </div>
        `
        ).join("")}
      </div>
    `;

    const clr = wrap.querySelector("#tmClearBtn");
    if (clr) {
      clr.addEventListener("click", async () => {
        C.data.activeTeamManeuver = null;
        renderTeamManeuverBadge();
        await persistExtras();
        G.closeModal();
        G.showToast("Manobra de Equipe encerrada.");
      });
    }

    wrap.querySelectorAll("[data-tm-act]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const m = TEAM_MANEUVERS.find((x) => x.id === btn.dataset.tmAct);
        if (!m) return;
        const actor = G.state.sessionDisplayName || (isGM() ? "Mestre" : "Equipe");
        C.data.activeTeamManeuver = {
          id: m.id,
          name: m.name,
          type: m.type,
          level: m.lvl,
          by: actor,
          round: G.state.gmRound || 1,
          at: Date.now()
        };
        renderTeamManeuverBadge();
        await persistExtras();
        sfx("confirm");
        G.logSessionEvent(
          "power",
          `🤝 Manobra de Equipe ativada: ${m.name}`,
          `${m.type} Nível ${m.lvl} — ${m.desc}`,
          actor
        );
        G.closeModal();
        G.showToast(`Manobra de Equipe "${m.name}" ativada para a mesa!`);
      });
    });

    G.openModal({
      iconHtml: G.ICONS.tactics || G.ICONS.star,
      category: "Combate Cooperativo • Marvel Multiverse RPG",
      title: "MANOBRAS DE EQUIPE (TEAM MANEUVERS)",
      description: "Combine ações dos heróis em manobras Ofensivas, Defensivas ou Rally. Ativar sincroniza o alerta no HUD e no Feed da mesa.",
      customEl: wrap,
      actions: []
    });
  }

  /* Tramas Sinistras (Sinister Plots) & Monólogo do Vilão no Escudo do Mestre */
  const SINISTER_SPENDS = [
    { cost: 1, label: "1 pt • Trouble", desc: "Impõe Trouble em 1 teste/ataque de um herói nesta rodada." },
    { cost: 2, label: "2 pts • Edge / Ação Extra", desc: "Concede Edge por 1 rodada, Reação extra, Ação Padrão extra ou Recuperação + limpar condição." },
    { cost: 3, label: "3 pts • Virar dM → M", desc: "Transforma o Dado Marvel do vilão em 1 (Sucesso Fantástico automático!)." },
    { cost: 4, label: "4 pts • Curar Tudo (HP ou FP)", desc: "Restaura toda a Saúde OU todo o Focus do vilão." },
    { cost: 6, label: "6 pts • Virada Suprema", desc: "Limpa todas as condições e restaura toda a Saúde E Focus do vilão!" }
  ];

  const SINISTER_COLLAPSE_KEY = "grimorio_sinister_collapsed_v1";
  let sinisterCollapsed = localStorage.getItem(SINISTER_COLLAPSE_KEY) === "1";

  function renderSinisterPlotsWidget() {
    const host = document.getElementById("gmSinisterWidget");
    if (!host) return;
    const pts = G.state.sinisterPlots || 0;
    const maxPts = G.state.sinisterMax || 4;
    host.classList.toggle("is-collapsed", sinisterCollapsed);

    host.innerHTML = `
      <div class="sinister-head">
        <button type="button" class="sinister-toggle-btn" id="sinToggleBtn" title="Expandir ou recolher Tramas Sinistras">
          <span class="sinister-title">Tramas Sinistras</span>
          <span class="sinister-sub"><strong>${pts}/${maxPts}</strong></span>
          <span class="sinister-chev">${sinisterCollapsed ? "▸" : "▾"}</span>
        </button>
        <div class="sinister-step">
          <button type="button" class="gm-mini-btn" id="sinMinus">−</button>
          <button type="button" class="gm-mini-btn" id="sinPlus">+</button>
          <button type="button" class="small-btn accent" id="sinMonologueBtn" title="Vilão faz monólogo dramático e ganha +1 Karma / Ponto de Trama">Monólogo +1</button>
        </div>
      </div>
      ${
        sinisterCollapsed
          ? ""
          : `<div class="sinister-spends">
              ${SINISTER_SPENDS.map(
                (s) =>
                  `<button type="button" class="sinister-spend-btn" data-sin-cost="${s.cost}" ${pts < s.cost ? "disabled" : ""} title="${esc(s.desc)}">${esc(s.label)}</button>`
              ).join("")}
            </div>`
      }
    `;

    host.querySelector("#sinToggleBtn").addEventListener("click", () => {
      sinisterCollapsed = !sinisterCollapsed;
      localStorage.setItem(SINISTER_COLLAPSE_KEY, sinisterCollapsed ? "1" : "0");
      renderSinisterPlotsWidget();
    });

    host.querySelector("#sinMinus").addEventListener("click", () => {
      G.state.sinisterPlots = Math.max(0, (G.state.sinisterPlots || 0) - 1);
      G.pushGmStateToCloud();
      renderSinisterPlotsWidget();
    });
    host.querySelector("#sinPlus").addEventListener("click", () => {
      G.state.sinisterPlots = Math.min(12, (G.state.sinisterPlots || 0) + 1);
      G.state.sinisterMax = Math.max(G.state.sinisterMax || 4, G.state.sinisterPlots);
      G.pushGmStateToCloud();
      renderSinisterPlotsWidget();
    });
    host.querySelector("#sinMonologueBtn").addEventListener("click", () => {
      G.state.sinisterPlots = Math.min(12, (G.state.sinisterPlots || 0) + 1);
      G.pushGmStateToCloud();
      renderSinisterPlotsWidget();
      sfx("confirm");
      G.logSessionEvent(
        "power",
        `🎤 MONÓLOGO DO VILÃO! (+1 Karma / Trama Sinistra — Total: ${G.state.sinisterPlots})`,
        "Regra MMRPG: O vilão revela seu plano para ganhar Karma (heróis podem tentar interromper!).",
        "Mestre"
      );
      G.showToast("Monólogo registrado no Feed! +1 Ponto de Trama Sinistra.");
    });

    host.querySelectorAll("[data-sin-cost]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cost = Number(btn.dataset.sinCost);
        const item = SINISTER_SPENDS.find((x) => x.cost === cost);
        if (!item || (G.state.sinisterPlots || 0) < cost) return;
        G.state.sinisterPlots -= cost;
        G.pushGmStateToCloud();
        renderSinisterPlotsWidget();
        sfx("roll");
        G.logSessionEvent(
          "power",
          `☠ Trama Sinistra gasta (−${cost} pts): ${item.label}`,
          `${item.desc} | Pontos restantes: ${G.state.sinisterPlots}`,
          "Mestre"
        );
        G.showToast(`Trama Sinistra acionada: ${item.label}`);
      });
    });
  }

  /* ------------------------------------------------------------------------
     5b. VINHETA CINEMATOGRÁFICA DE CENA ("NOVA EDIÇÃO / ATO") PARA TODA A MESA
     ------------------------------------------------------------------------ */
  let lastSplashAt = 0;
  let splashTimer = null;

  function maybePlayComicSplash(splash, force = false) {
    if (!splash || !splash.title || !splash.at) return;
    if (!force && splash.at === lastSplashAt) return;
    if (!force && Date.now() - splash.at > 12000) {
      lastSplashAt = splash.at;
      return;
    }
    lastSplashAt = splash.at;
    const ov = document.getElementById("comicSplashOverlay");
    if (!ov) return;

    ov.querySelector("#csKicker").textContent = splash.kicker || "GUERRAS SECRETAS";
    ov.querySelector("#csTitle").textContent = splash.title;
    ov.querySelector("#csSub").textContent = splash.sub || "";
    ov.querySelector("#csSub").classList.toggle("view-hidden", !splash.sub);

    ov.classList.remove("view-hidden", "is-leaving");
    void ov.offsetWidth;
    ov.classList.add("is-showing");
    sfx("fantastic");
    if (window.GrimorioComicsBg && typeof window.GrimorioComicsBg.pulse === "function") {
      window.GrimorioComicsBg.pulse("splash");
    }

    if (splashTimer) clearTimeout(splashTimer);
    splashTimer = setTimeout(() => dismissComicSplash(), 3900);
  }

  function dismissComicSplash() {
    const ov = document.getElementById("comicSplashOverlay");
    if (!ov || ov.classList.contains("view-hidden")) return;
    ov.classList.remove("is-showing");
    ov.classList.add("is-leaving");
    setTimeout(() => {
      ov.classList.add("view-hidden");
      ov.classList.remove("is-leaving");
    }, 340);
  }

  function openSplashModal() {
    if (!isGM()) return;
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <label class="map-field">Edição / Ato (linha superior)
        <input type="text" id="spKicker" class="init-input" maxlength="44" placeholder="Ex: EDIÇÃO #04 · ATO II" value="GUERRAS SECRETAS · ATO I" />
      </label>
      <label class="map-field">Título da Cena *
        <input type="text" id="spTitle" class="init-input" maxlength="60" placeholder="Ex: O CERCO A DOOMSTADT" />
      </label>
      <label class="map-field">Local / Subtítulo (opcional)
        <input type="text" id="spSub" class="init-input" maxlength="80" placeholder="Ex: Domínio de Latvéria — Battleworld" />
      </label>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Apresentação • Exclusivo do Mestre",
      title: "Vinheta de Cena",
      description: "Exibe por 4 segundos uma capa de edição cinematográfica na tela de todos os jogadores conectados.",
      customEl: wrap,
      actions: [
        {
          label: "Exibir para Toda a Mesa",
          onClick: async () => {
            const title = (wrap.querySelector("#spTitle").value || "").trim();
            if (!title) return G.showToast("Informe o título da cena.");
            const splash = {
              kicker: (wrap.querySelector("#spKicker").value || "GUERRAS SECRETAS").trim().slice(0, 44),
              title: title.slice(0, 60),
              sub: (wrap.querySelector("#spSub").value || "").trim().slice(0, 80),
              at: Date.now()
            };
            C.data.splash = splash;
            G.closeModal();
            maybePlayComicSplash(splash, true);
            await persistExtras();
            G.logSessionEvent("system", `Nova Cena: ${splash.title}`, splash.kicker + (splash.sub ? ` — ${splash.sub}` : ""), "Mestre");
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     6. DOSSIÊ PÚBLICO DE NPCs CONHECIDOS (Toggle no Bestiário → Visão do Grupo)
     ------------------------------------------------------------------------ */
  function isNpcInDossier(npcId) {
    return Boolean(C.data.dossier && C.data.dossier[npcId]);
  }

  async function toggleNpcDossier(npc) {
    if (!isGM() || !npc || !npc.id) return;
    if (!C.data.dossier) C.data.dossier = {};
    if (C.data.dossier[npc.id]) {
      delete C.data.dossier[npc.id];
      await persistExtras();
      G.showToast(`"${npc.name}" ocultado do Dossiê Público do grupo.`);
      renderCampaignView();
      return;
    }
    // Copia SOMENTE dados públicos — NUNCA atributos, HP, DR ou notas secretas!
    C.data.dossier[npc.id] = {
      id: npc.id,
      name: npc.name,
      type: npc.type || "Vilão",
      faction: npc.type === "Aliado" ? "Aliado da Mesa" : "Ameaça Conhecida",
      status: "Ativo",
      publicSummary: "Identificado pelo grupo durante a campanha Guerras Secretas.",
      imageUrl: G.sanitizeTokenUrl(npc.tokenPath || ""),
      revealedAt: Date.now()
    };
    await persistExtras();
    sfx("confirm");
    G.logSessionEvent("system", `📂 Novo arquivo liberado no Dossiê do Grupo: ${npc.name}`, "Informações públicas disponíveis em Campanha → Dossiê de NPCs.", "Mestre");
    G.showToast(`"${npc.name}" revelado no Dossiê Público do grupo! Você pode editar o resumo lá.`);
    renderCampaignView();
  }

  function openDossierEditModal(entry = null) {
    if (!isGM()) return;
    const isEdit = Boolean(entry);
    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid">
        <label class="map-field">Nome do NPC / Facção
          <input type="text" id="dosName" class="init-input" maxlength="60" value="${esc(entry ? entry.name : "")}" placeholder="Ex: Doutor Destino, Barão Zemo..." />
        </label>
        <label class="map-field">Classificação
          <select id="dosType" class="init-input">
            ${["Aliado", "Vilão", "Chefe", "Capanga", "Neutro"].map((t) => `<option value="${t}"${entry && entry.type === t ? " selected" : ""}>${t}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="cmp-field-grid">
        <label class="map-field">Facção / Domínio
          <input type="text" id="dosFaction" class="init-input" maxlength="50" value="${esc(entry ? entry.faction : "")}" placeholder="Ex: Doomstadt, S.H.I.E.L.D., Hydra..." />
        </label>
        <label class="map-field">Status Atual
          <select id="dosStatus" class="init-input">
            ${["Ativo", "Desaparecido", "Capturado", "Aliado", "Derrotado", "Desconhecido"].map((s) => `<option value="${s}"${entry && entry.status === s ? " selected" : ""}>${s}</option>`).join("")}
          </select>
        </label>
      </div>
      <label class="map-field">Link da Imagem (https://... ou ./tokens/...)
        <input type="text" id="dosImg" class="init-input" maxlength="500" value="${esc(entry ? entry.imageUrl : "")}" placeholder="Opcional" />
      </label>
      <label class="map-field">Resumo Público (o que os jogadores sabem — sem estatísticas secretas)
        <textarea id="dosSummary" class="gm-notes-area" style="min-height:84px;" maxlength="600" placeholder="O que a equipe descobriu sobre este personagem...">${esc(entry ? entry.publicSummary : "")}</textarea>
      </label>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Dossiê Público • Guerras Secretas",
      title: isEdit ? `EDITAR DOSSIÊ: ${entry.name}` : "ADICIONAR NPC AO DOSSIÊ PÚBLICO",
      description: "Jogadores veem apenas os campos abaixo. Atributos, HP, DR e notas do Mestre continuam 100% secretos.",
      customEl: wrap,
      actions: [
        {
          label: "Salvar no Dossiê",
          onClick: async () => {
            const name = (wrap.querySelector("#dosName").value || "").trim();
            if (!name) return G.showToast("Informe o nome.");
            const id = entry ? entry.id : `dos_${Date.now().toString(36)}`;
            if (!C.data.dossier) C.data.dossier = {};
            C.data.dossier[id] = {
              id,
              name,
              type: wrap.querySelector("#dosType").value,
              faction: (wrap.querySelector("#dosFaction").value || "").trim() || "Desconhecida",
              status: wrap.querySelector("#dosStatus").value,
              imageUrl: G.sanitizeTokenUrl(wrap.querySelector("#dosImg").value || ""),
              publicSummary: (wrap.querySelector("#dosSummary").value || "").trim(),
              revealedAt: entry ? entry.revealedAt : Date.now()
            };
            await persistExtras();
            G.closeModal();
            renderCampaignView();
            G.showToast(`Dossiê de "${name}" salvo.`);
          }
        }
      ]
    });
  }

  /* ------------------------------------------------------------------------
     7. BACKUP & EXPORTAÇÃO COMPLETA DA CAMPANHA (.json)
     ------------------------------------------------------------------------ */
  function exportFullCampaignBackup() {
    const chars = {};
    G.CHARACTER_IDS.forEach((cid) => {
      const c = G.charStates[cid];
      if (!c) return;
      chars[cid] = {
        rank: c.rank,
        saude: c.saude,
        saudeMax: c.saudeMax,
        focus: c.focus,
        focusMax: c.focusMax,
        karma: c.karma,
        concentrating: c.concentrating,
        concentrationPower: c.concentrationPower,
        tokenUrl: c.tokenUrl || "",
        powerIds: c.powerIds || [],
        traitIds: c.traitIds || [],
        tagIds: c.tagIds || [],
        itemIds: c.itemIds || [],
        customPowers: c.customPowers || [],
        customTraits: c.customTraits || [],
        customTags: c.customTags || [],
        customItems: c.customItems || [],
        powerNotes: c.powerNotes || {}
      };
    });

    const payload = {
      format: "grimorio-marvel-backup-v1",
      exportedAt: new Date().toISOString(),
      gmState: {
        gmRound: G.state.gmRound,
        gmTurnIndex: G.state.gmTurnIndex,
        gmInitiative: G.state.gmInitiative,
        gmNotes: G.state.gmNotes,
        pinPlayerLoki: G.state.pinPlayerLoki,
        pinPlayerCiclope: G.state.pinPlayerCiclope,
        pinPlayerWanda: G.state.pinPlayerWanda,
        pinPlayerSlot4: G.state.pinPlayerSlot4,
        pinPlayerSlot5: G.state.pinPlayerSlot5,
        pinGM: G.state.pinGM,
        sinisterPlots: G.state.sinisterPlots,
        sinisterMax: G.state.sinisterMax
      },
      characters: chars,
      campaignExtras: C.data,
      bestiary: window.GrimorioBestiary && window.GrimorioBestiary.exportBackup ? window.GrimorioBestiary.exportBackup() : [],
      scenes: window.GrimorioScenes && window.GrimorioScenes.exportBackup ? window.GrimorioScenes.exportBackup() : { maps: [], scenes: [] },
      battleMap: window.GrimorioMap
        ? { map: window.GrimorioMap.getMapState(), tokens: window.GrimorioMap.getTokensSnapshot() }
        : null,
      mural: window.GrimorioBoard && window.GrimorioBoard.exportBackup ? window.GrimorioBoard.exportBackup() : null
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `grimorio-guerras-secretas-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    sfx("confirm");
    G.showToast("Backup completo (.json) baixado com sucesso!");
  }

  async function importFullCampaignBackup(file) {
    if (!isGM() || !file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || data.format !== "grimorio-marvel-backup-v1") {
        G.showToast("Arquivo inválido. Selecione um backup gerado por este Grimório (.json).");
        return;
      }
      if (!window.confirm("Restaurar este backup? Os dados atuais da mesa (fichas, notas, HQ, bestiário, cenas e mural) serão atualizados com os do arquivo.")) {
        return;
      }

      if (data.campaignExtras) {
        applyRemoteExtras(data.campaignExtras);
        await persistExtras();
      }
      if (data.gmState) {
        const gs = data.gmState;
        if (typeof gs.gmRound === "number") G.state.gmRound = gs.gmRound;
        if (typeof gs.gmTurnIndex === "number") G.state.gmTurnIndex = gs.gmTurnIndex;
        if (Array.isArray(gs.gmInitiative)) G.state.gmInitiative = gs.gmInitiative;
        if (typeof gs.gmNotes === "string") {
          G.state.gmNotes = gs.gmNotes;
          const ta = document.getElementById("gmNotesTextarea");
          if (ta) ta.value = gs.gmNotes;
        }
        if (gs.pinPlayerLoki) G.state.pinPlayerLoki = gs.pinPlayerLoki;
        if (gs.pinPlayerCiclope) G.state.pinPlayerCiclope = gs.pinPlayerCiclope;
        if (gs.pinPlayerWanda) G.state.pinPlayerWanda = gs.pinPlayerWanda;
        if (gs.pinPlayerSlot4) G.state.pinPlayerSlot4 = gs.pinPlayerSlot4;
        if (gs.pinPlayerSlot5) G.state.pinPlayerSlot5 = gs.pinPlayerSlot5;
        if (gs.pinGM) G.state.pinGM = gs.pinGM;
        if (typeof gs.sinisterPlots === "number") G.state.sinisterPlots = gs.sinisterPlots;
        if (typeof gs.sinisterMax === "number") G.state.sinisterMax = gs.sinisterMax;
        G.renderGmInitiative();
        G.pushGmStateToCloud();
        renderSinisterPlotsWidget();
      }
      if (data.characters && typeof data.characters === "object") {
        Object.entries(data.characters).forEach(([cid, snap]) => {
          const c = G.charStates[cid];
          if (!c || !snap) return;
          Object.assign(c, snap);
          G.syncCharUI(cid, true);
        });
      }
      if (Array.isArray(data.bestiary) && window.GrimorioBestiary && window.GrimorioBestiary.importBackup) {
        await window.GrimorioBestiary.importBackup(data.bestiary);
      }
      if (data.scenes && window.GrimorioScenes && window.GrimorioScenes.importBackup) {
        await window.GrimorioScenes.importBackup(data.scenes);
      }
      if (data.mural && window.GrimorioBoard && window.GrimorioBoard.importBackup) {
        await window.GrimorioBoard.importBackup(data.mural);
      }
      sfx("confirm");
      G.showToast("Backup restaurado e sincronizado com sucesso!");
      renderCampaignView();
    } catch (err) {
      console.error("Erro ao restaurar backup:", err);
      G.showToast("Falha ao ler arquivo de backup JSON.");
    }
  }

  /* ------------------------------------------------------------------------
     8. RENDERIZAÇÃO DA TELA UNIFICADA #campaignStage (HQ, DOSSIÊ, ÁUDIO, BACKUP)
     ------------------------------------------------------------------------ */
  const stage = document.getElementById("campaignStage");

  async function renderCampaignView() {
    if (!stage || stage.classList.contains("view-hidden")) return;
    const body = document.getElementById("campBody");
    const gmBtn = document.getElementById("campOpenGmBtn");
    const tabs = document.getElementById("campTabs");
    if (gmBtn) gmBtn.classList.toggle("view-hidden", !isGM());
    if (tabs) {
      tabs.querySelectorAll("[data-camp-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.campTab === C.tab);
        if (b.dataset.campTab === "backup") b.classList.toggle("view-hidden", !isGM());
      });
    }
    if (!body) return;

    if (C.tab === "hq") {
      await renderHqTab(body);
    } else if (C.tab === "dossier") {
      renderDossierTab(body);
    } else if (C.tab === "audio") {
      renderAudioTab(body);
    } else if (C.tab === "backup") {
      renderBackupTab(body);
    }
  }

  async function renderHqTab(body) {
    const hq = C.data.hq;
    let hqTraitsCatalog = [];
    let hqTagsCatalog = [];
    if (window.GrimorioCompendium && typeof window.GrimorioCompendium.loadCategory === "function") {
      const [allTr, allTg] = await Promise.all([
        window.GrimorioCompendium.loadCategory("traits"),
        window.GrimorioCompendium.loadCategory("tags")
      ]);
      hqTraitsCatalog = allTr.filter((x) => x.tag === "Sede (HQ)" || x.tag === "Nave Estelar");
      hqTagsCatalog = allTg.filter((x) => x.tag === "Sede (HQ)" || x.tag === "Nave Estelar");
    }

    const trMap = new Map(hqTraitsCatalog.map((t) => [t.id, t]));
    const tgMap = new Map(hqTagsCatalog.map((t) => [t.id, t]));
    const activeTraits = (hq.traitIds || []).map((id) => trMap.get(id)).filter(Boolean);
    const activeTags = (hq.tagIds || []).map((id) => tgMap.get(id)).filter(Boolean);

    const avgRank = Math.ceil(
      G.CHARACTER_IDS.reduce((acc, id) => acc + ((G.charStates[id] && G.charStates[id].rank) || 4), 0) /
        Math.max(1, G.CHARACTER_IDS.length)
    );
    const maxTraits = (hq.teamRank || avgRank) * 3;
    const damageCap = Math.max(1, activeTraits.length);
    const destroyCap = damageCap * 2;
    const dmg = Math.max(0, Number(hq.damageRounds) || 0);
    const integrityPct = Math.max(0, Math.min(100, Math.round(((destroyCap - dmg) / destroyCap) * 100)));

    const myCharId = G.state.sessionRole && G.state.sessionRole.startsWith("player_") ? G.state.sessionRole.slice(7) : G.state.activeCharId || "loki";
    const myChar = G.charStates[myCharId];
    const myDef = G.CHARACTERS[myCharId];

    body.innerHTML = `
      <div class="camp-two-col">
        <div class="camp-panel">
          <div class="camp-panel-head">
            <div>
              <span class="cmp-pill">${esc(hq.kind || "Sede (HQ)")} • P EQUIPE ${hq.teamRank || avgRank}</span>
              <h3>${esc(hq.name)}</h3>
              <div class="map-muted">${esc(hq.location || "")} • ${esc(hq.funding || "")}</div>
            </div>
            ${isGM() ? `<button type="button" class="small-btn accent" id="hqEditBtn">✎ Configurar Sede</button>` : ""}
          </div>

          <div class="hq-integrity-box">
            <div class="gm-stat-row">
              <span>INTEGRIDADE ESTRUTURAL (Dano: ${dmg} / ${damageCap} rod. • Destruição: ${destroyCap})</span>
              <strong>${integrityPct}%</strong>
            </div>
            <div class="roster-mini-track" style="height:8px;">
              <div class="roster-mini-fill" style="width:${integrityPct}%;"></div>
            </div>
            ${
              isGM()
                ? `<div class="hq-dmg-btns">
                    <button type="button" class="small-btn danger" id="hqDmgPlus">+1 Rodada Dano</button>
                    <button type="button" class="small-btn accent" id="hqDmgMinus">−1 Reparar</button>
                    <button type="button" class="small-btn" id="hqDmgReset">Restaurar 100%</button>
                  </div>`
                : ""
            }
          </div>

          <div class="hq-block">
            <div class="gm-section-label">Tags da Sede / Nave (${activeTags.length})</div>
            <div class="hq-tags-row">
              ${activeTags.length ? activeTags.map((t) => `<span class="cmp-grid-pill" title="${esc(t.desc)}">${esc(t.en)} (${esc(t.pt)})</span>`).join("") : `<span class="map-muted">Nenhuma tag selecionada.</span>`}
            </div>
          </div>

          <div class="hq-block">
            <div class="gm-section-label">Traços Instalados (${activeTraits.length} / ${maxTraits} recomendados)</div>
            <div class="hq-traits-list">
              ${
                activeTraits.length
                  ? activeTraits
                      .map(
                        (t) => `
                        <div class="hq-trait-card">
                          <div class="hq-trait-top">
                            <strong>${esc(t.en)} <span class="cmp-title-pt">(${esc(t.pt)})</span></strong>
                            <button type="button" class="small-btn accent" data-hq-downtime="${esc(t.id)}" title="Gastar 1 Karma na Atividade de Intervalo desta sala">✦ Atividade (1 Karma)</button>
                          </div>
                          <p>${esc(t.desc)}</p>
                        </div>`
                      )
                      .join("")
                  : `<div class="map-muted">Nenhum traço instalado. O Mestre pode escolher traços oficiais do Compêndio clicando em Configurar Sede.</div>`
              }
            </div>
          </div>
        </div>

        <div class="camp-panel">
          <div class="camp-panel-head">
            <div>
              <h3>ATIVIDADES DE INTERVALO &amp; NOTAS DA BASE</h3>
              <div class="map-muted">Gaste 1 Karma em um traço da sede para receber o benefício na próxima missão.</div>
            </div>
          </div>
          ${
            myChar && myDef
              ? `<div class="hq-karma-pill">Personagem ativo: <strong>${esc(myDef.fullName)}</strong> • Karma disponível: <strong>✦ ${myChar.karma}</strong></div>`
              : ""
          }
          <div class="hq-downtime-list">
            ${
              (hq.downtimeLog || []).length
                ? (hq.downtimeLog || [])
                    .slice(0, 12)
                    .map(
                      (entry) => `
                      <div class="hq-dt-item">
                        <strong>${esc(entry.actor)}</strong> usou <em>${esc(entry.trait)}</em>
                        <span>${new Date(entry.at).toLocaleDateString("pt-BR")}</span>
                      </div>`
                    )
                    .join("")
                : `<div class="map-muted">Nenhuma atividade de intervalo registrada ainda.</div>`
            }
          </div>
          ${
            isGM() && (hq.downtimeLog || []).length
              ? `<button type="button" class="small-btn" id="hqClearLogBtn" style="align-self:flex-start;">Limpar Registro de Intervalo</button>`
              : ""
          }
          <div class="hq-block" style="margin-top:8px;">
            <div class="gm-section-label">Notas Compartilhadas da Sede / Veículo</div>
            ${
              isGM()
                ? `<textarea id="hqNotesArea" class="gm-notes-area" style="min-height:90px;" placeholder="Veículos estacionados no hangar, prisioneiros nas celas, recursos extras...">${esc(hq.notes || "")}</textarea>
                   <button type="button" class="small-btn accent" id="hqSaveNotesBtn" style="margin-top:6px;">Salvar Notas da Sede</button>`
                : `<div class="ref-card">${esc(hq.notes || "Sem anotações públicas da base.")}</div>`
            }
          </div>
        </div>
      </div>
    `;

    const editBtn = body.querySelector("#hqEditBtn");
    if (editBtn) editBtn.addEventListener("click", () => openHqConfigModal(hqTraitsCatalog, hqTagsCatalog, avgRank));

    const dmgPlus = body.querySelector("#hqDmgPlus");
    const dmgMinus = body.querySelector("#hqDmgMinus");
    const dmgReset = body.querySelector("#hqDmgReset");
    if (dmgPlus) {
      dmgPlus.addEventListener("click", async () => {
        C.data.hq.damageRounds = Math.min(destroyCap, (C.data.hq.damageRounds || 0) + 1);
        await persistExtras();
        renderCampaignView();
      });
    }
    if (dmgMinus) {
      dmgMinus.addEventListener("click", async () => {
        C.data.hq.damageRounds = Math.max(0, (C.data.hq.damageRounds || 0) - 1);
        await persistExtras();
        renderCampaignView();
      });
    }
    if (dmgReset) {
      dmgReset.addEventListener("click", async () => {
        C.data.hq.damageRounds = 0;
        await persistExtras();
        renderCampaignView();
      });
    }

    const clrLog = body.querySelector("#hqClearLogBtn");
    if (clrLog) {
      clrLog.addEventListener("click", async () => {
        C.data.hq.downtimeLog = [];
        await persistExtras();
        renderCampaignView();
      });
    }

    const saveNotes = body.querySelector("#hqSaveNotesBtn");
    if (saveNotes) {
      saveNotes.addEventListener("click", async () => {
        C.data.hq.notes = (body.querySelector("#hqNotesArea").value || "").trim().slice(0, 1000);
        await persistExtras();
        G.showToast("Notas da Sede salvas!");
      });
    }

    body.querySelectorAll("[data-hq-downtime]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = trMap.get(btn.dataset.hqDowntime);
        if (!tr) return;
        const cid = myCharId;
        const c = G.charStates[cid];
        const def = G.CHARACTERS[cid];
        if (!c || !def) return;
        if (!isGM() && G.state.sessionRole !== `player_${cid}`) {
          G.showToast("Entre com seu personagem para realizar atividade de intervalo.");
          return;
        }
        if (c.karma < 1) {
          G.showToast(`${def.firstName} precisa de 1 Karma para realizar atividade de intervalo.`);
          return;
        }
        c.karma -= 1;
        G.syncCharUI(cid, true);
        if (!Array.isArray(C.data.hq.downtimeLog)) C.data.hq.downtimeLog = [];
        C.data.hq.downtimeLog.unshift({ actor: def.fullName, trait: tr.en, at: Date.now() });
        C.data.hq.downtimeLog = C.data.hq.downtimeLog.slice(0, 20);
        await persistExtras();
        sfx("confirm");
        G.logSessionEvent("vital", `${def.fullName} gastou 1 Karma na Sede (${tr.en})`, tr.desc, def.fullName);
        G.showToast(`Atividade "${tr.en}" registrada! (−1 Karma de ${def.firstName})`);
        renderCampaignView();
      });
    });
  }

  function openHqConfigModal(traitsCatalog, tagsCatalog, avgRank) {
    const hq = C.data.hq;
    const selTr = new Set(hq.traitIds || []);
    const selTg = new Set(hq.tagIds || []);

    const wrap = document.createElement("div");
    wrap.className = "bst-form";
    wrap.innerHTML = `
      <div class="cmp-field-grid">
        <label class="map-field">Nome da Sede / Nave
          <input type="text" id="hqName" class="init-input" maxlength="60" value="${esc(hq.name)}" />
        </label>
        <label class="map-field">Tipo
          <select id="hqKind" class="init-input">
            ${["Sede (HQ)", "Nave Estelar", "Base Móvel / Veículo"].map((k) => `<option value="${k}"${hq.kind === k ? " selected" : ""}>${k}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="cmp-field-grid cols-3">
        <label class="map-field">Rank da Equipe
          <input type="number" id="hqRank" class="init-input" min="1" max="6" value="${hq.teamRank || avgRank}" />
        </label>
        <label class="map-field">Localização
          <input type="text" id="hqLoc" class="init-input" maxlength="60" value="${esc(hq.location || "")}" />
        </label>
        <label class="map-field">Financiamento
          <input type="text" id="hqFund" class="init-input" maxlength="60" value="${esc(hq.funding || "")}" />
        </label>
      </div>
      <div class="gm-section-label">Traços de Sede &amp; Nave (Compêndio Oficial — salvos por ID)</div>
      <div class="hq-pick-grid" id="hqTrPick">
        ${traitsCatalog
          .map(
            (t) => `<label class="hq-pick-item"><input type="checkbox" value="${esc(t.id)}" ${selTr.has(t.id) ? "checked" : ""} /><span>${esc(t.en)} <small>(${esc(t.tag)})</small></span></label>`
          )
          .join("")}
      </div>
      <div class="gm-section-label">Tags de Sede &amp; Nave (Compêndio Oficial — salvos por ID)</div>
      <div class="hq-pick-grid" id="hqTgPick">
        ${tagsCatalog
          .map(
            (t) => `<label class="hq-pick-item"><input type="checkbox" value="${esc(t.id)}" ${selTg.has(t.id) ? "checked" : ""} /><span>${esc(t.en)} <small>(${esc(t.tag)})</small></span></label>`
          )
          .join("")}
      </div>
    `;

    G.openModal({
      iconHtml: G.ICONS.star,
      category: "Configuração da Base • Guerras Secretas",
      title: "CONFIGURAR SEDE (HQ) / NAVE DA EQUIPE",
      description: "Escolha nome, patamar da equipe, traços e tags oficiais do Compêndio (3 traços por Patamar da Equipe).",
      customEl: wrap,
      actions: [
        {
          label: "Salvar Sede / Nave",
          onClick: async () => {
            C.data.hq = {
              ...C.data.hq,
              name: (wrap.querySelector("#hqName").value || "Base da Equipe").trim().slice(0, 60),
              kind: wrap.querySelector("#hqKind").value,
              teamRank: Math.max(1, Math.min(6, parseInt(wrap.querySelector("#hqRank").value, 10) || avgRank)),
              location: (wrap.querySelector("#hqLoc").value || "").trim().slice(0, 60),
              funding: (wrap.querySelector("#hqFund").value || "").trim().slice(0, 60),
              traitIds: [...wrap.querySelectorAll("#hqTrPick input:checked")].map((i) => i.value),
              tagIds: [...wrap.querySelectorAll("#hqTgPick input:checked")].map((i) => i.value)
            };
            await persistExtras();
            G.closeModal();
            renderCampaignView();
            G.showToast("Sede / Nave atualizada para toda a mesa!");
          }
        }
      ]
    });
  }

  function renderDossierTab(body) {
    const entries = Object.values(C.data.dossier || {}).sort((a, b) => (b.revealedAt || 0) - (a.revealedAt || 0));
    body.innerHTML = `
      <div class="camp-panel">
        <div class="camp-panel-head">
          <div>
            <h3>DOSSIÊ PÚBLICO DE NPCs &amp; FACÇÕES CONHECIDAS</h3>
            <div class="map-muted">${entries.length} arquivo(s) liberado(s) pelo Mestre • Atributos e notas secretas permanecem ocultos.</div>
          </div>
          ${isGM() ? `<button type="button" class="small-btn accent" id="dosNewBtn">+ Adicionar NPC ao Dossiê</button>` : ""}
        </div>
        <div class="dossier-grid">
          ${
            entries.length
              ? entries
                  .map(
                    (d) => `
                    <article class="dossier-card">
                      <div class="dossier-head">
                        <div class="dossier-avatar">${d.imageUrl ? `<img src="${esc(d.imageUrl)}" alt="${esc(d.name)}" />` : `<span>${esc(d.name.slice(0, 2).toUpperCase())}</span>`}</div>
                        <div>
                          <div class="dossier-badges">
                            <span class="cmp-pill ${d.type === "Vilão" || d.type === "Chefe" ? "is-alert" : ""}">${esc(d.type)}</span>
                            <span class="cmp-pill is-conc">${esc(d.status || "Ativo")}</span>
                          </div>
                          <h4>${esc(d.name)}</h4>
                          <div class="map-muted">${esc(d.faction || "")}</div>
                        </div>
                      </div>
                      <p class="dossier-summary">${esc(d.publicSummary || "Sem observações adicionais.")}</p>
                      ${
                        isGM()
                          ? `<div class="dossier-gm-actions">
                              <button type="button" class="small-btn" data-dos-edit="${esc(d.id)}">✎ Editar</button>
                              <button type="button" class="small-btn danger" data-dos-del="${esc(d.id)}">Ocultar</button>
                            </div>`
                          : ""
                      }
                    </article>`
                  )
                  .join("")
              : `<div class="cmp-empty">Nenhum NPC foi liberado no Dossiê ainda.${isGM() ? ' Use o botão <strong>"👁 Dossiê"</strong> no Bestiário ou clique em <strong>+ Adicionar NPC</strong>.' : ""}</div>`
          }
        </div>
      </div>
    `;

    const addBtn = body.querySelector("#dosNewBtn");
    if (addBtn) addBtn.addEventListener("click", () => openDossierEditModal(null));
    body.querySelectorAll("[data-dos-edit]").forEach((b) => {
      b.addEventListener("click", () => openDossierEditModal(C.data.dossier[b.dataset.dosEdit]));
    });
    body.querySelectorAll("[data-dos-del]").forEach((b) => {
      b.addEventListener("click", async () => {
        delete C.data.dossier[b.dataset.dosDel];
        await persistExtras();
        renderCampaignView();
        if (window.GrimorioBestiary && window.GrimorioBestiary.refreshList) window.GrimorioBestiary.refreshList();
      });
    });
  }

  function renderAudioTab(body) {
    const a = C.data.audio || {};
    body.innerHTML = `
      <div class="camp-two-col">
        <div class="camp-panel">
          <div class="camp-panel-head">
            <div>
              <h3>TRILHA SONORA &amp; CLIMA DA MESA</h3>
              <div class="map-muted">Status atual: <strong>${a.playing ? `▶ ${esc(a.label)}` : "⏸ Silêncio"}</strong></div>
            </div>
            ${isGM() && a.playing ? `<button type="button" class="small-btn danger" id="audStopBtn">⏹ Parar para Todos</button>` : ""}
          </div>

          <div class="gm-section-label">Ambiências Sintéticas Embutidas (Zero Lag / Funciona Offline)</div>
          <div class="audio-preset-grid">
            ${Object.values(AUDIO_PRESETS)
              .map(
                (p) => `
                <button type="button" class="audio-preset-card${a.playing && a.preset === p.id ? " active" : ""}" data-aud-preset="${p.id}" ${!isGM() ? "disabled" : ""}>
                  <strong>${p.label}</strong>
                  <span>${p.desc}</span>
                </button>`
              )
              .join("")}
          </div>

          ${
            isGM()
              ? `<div class="hq-block" style="margin-top:10px;">
                  <div class="gm-section-label">Link Direto de Música (MP3/OGG ou YouTube)</div>
                  <div class="cmp-field-grid">
                    <input type="text" id="audCustomLabel" class="init-input" maxlength="50" placeholder="Nome da faixa (ex: Tema Doutor Destino)" value="${a.preset === "custom" ? esc(a.label) : ""}" />
                    <input type="text" id="audCustomUrl" class="init-input" maxlength="320" placeholder="https://youtube.com/watch?v=... ou https://.../tema.mp3" value="${a.preset === "custom" ? esc(a.url) : ""}" />
                  </div>
                  <button type="button" class="small-btn accent" id="audPlayCustomBtn" style="margin-top:6px;">▶ Tocar Link para Toda a Mesa</button>
                  <div class="map-muted" style="margin-top:4px;">Dica: você também pode vincular uma trilha diretamente em cada <strong>Cena</strong> na Mesa Tática!</div>
                </div>`
              : `<div class="map-muted" style="margin-top:8px;">O Mestre controla a trilha sincronizada da cena. Ajuste abaixo o seu volume local:</div>`
          }
        </div>

        <div class="camp-panel">
          <h3>SEU CONTROLE DE VOLUME LOCAL</h3>
          <div class="map-muted">Salvo apenas no seu navegador (não afeta os outros jogadores).</div>
          <div class="audio-local-box">
            <label class="map-field">Volume da Trilha: <strong id="audVolPct">${Math.round(C.localVolume * 100)}%</strong>
              <input type="range" id="audLocalVol" min="0" max="100" value="${Math.round(C.localVolume * 100)}" />
            </label>
            <label class="board-toggle-pill">
              <input type="checkbox" id="audLocalMute" ${C.localMuted ? "checked" : ""} />
              <span>Silenciar trilha no meu dispositivo</span>
            </label>
          </div>
        </div>
      </div>
    `;

    const stopBtn = body.querySelector("#audStopBtn");
    if (stopBtn) stopBtn.addEventListener("click", () => setTableAudio({ preset: "", url: "", label: "Silêncio", playing: false }));

    body.querySelectorAll("[data-aud-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isGM()) return;
        const pid = btn.dataset.audPreset;
        setTableAudio({ preset: pid, url: "", label: AUDIO_PRESETS[pid].label, playing: true });
      });
    });

    const playCust = body.querySelector("#audPlayCustomBtn");
    if (playCust) {
      playCust.addEventListener("click", () => {
        const url = (body.querySelector("#audCustomUrl").value || "").trim();
        const label = (body.querySelector("#audCustomLabel").value || "").trim() || "Trilha Customizada";
        if (!url) return G.showToast("Cole um link de YouTube ou arquivo de áudio (.mp3/.ogg).");
        setTableAudio({ preset: "custom", url, label, playing: true });
      });
    }

    const volRange = body.querySelector("#audLocalVol");
    const volPct = body.querySelector("#audVolPct");
    const muteChk = body.querySelector("#audLocalMute");
    if (volRange) {
      volRange.addEventListener("input", () => {
        C.localVolume = Number(volRange.value) / 100;
        localStorage.setItem(VOL_KEY, String(C.localVolume));
        if (volPct) volPct.textContent = `${volRange.value}%`;
        AudioEngine.applyVolume();
        renderBgmBar();
      });
    }
    if (muteChk) {
      muteChk.addEventListener("change", () => {
        C.localMuted = muteChk.checked;
        localStorage.setItem(MUTE_KEY, C.localMuted ? "1" : "0");
        AudioEngine.syncWithState();
      });
    }
  }

  function renderBackupTab(body) {
    if (!isGM()) {
      body.innerHTML = `<div class="cmp-empty">Área exclusiva do Mestre.</div>`;
      return;
    }
    body.innerHTML = `
      <div class="camp-two-col">
        <div class="camp-panel">
          <h3>⬇ EXPORTAR BACKUP COMPLETO (.JSON)</h3>
          <p class="map-muted">Salva em 1 único arquivo leve todas as fichas (incluindo Slots 04–05 e IDs do compêndio), Bestiário, Cenas, Biblioteca de Mapas, Mural, Iniciativa, Notas do Mestre, Sede (HQ) e Dossiê de NPCs.</p>
          <button type="button" class="small-btn accent" id="campExportBtn" style="padding:10px 14px;">⬇ Baixar Backup da Campanha (.json)</button>
        </div>
        <div class="camp-panel">
          <h3>⬆ RESTAURAR BACKUP (.JSON)</h3>
          <p class="map-muted">Carregue um arquivo de backup gerado anteriormente para restaurar toda a mesa no Firebase / navegador.</p>
          <input type="file" id="campImportFile" accept=".json,application/json" class="init-input" />
          <button type="button" class="small-btn" id="campImportBtn" style="margin-top:8px;">⬆ Restaurar Arquivo Selecionado</button>
        </div>
      </div>
    `;
    body.querySelector("#campExportBtn").addEventListener("click", exportFullCampaignBackup);
    body.querySelector("#campImportBtn").addEventListener("click", () => {
      const inp = body.querySelector("#campImportFile");
      if (!inp || !inp.files || !inp.files[0]) return G.showToast("Selecione um arquivo .json primeiro.");
      importFullCampaignBackup(inp.files[0]);
    });
  }

  /* ------------------------------------------------------------------------
     9. BINDINGS GLOBAIS & INICIALIZAÇÃO
     ------------------------------------------------------------------------ */
  const campTabs = document.getElementById("campTabs");
  if (campTabs) {
    campTabs.querySelectorAll("[data-camp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        C.tab = btn.dataset.campTab;
        sfx("click");
        renderCampaignView();
      });
    });
  }

  const bindNav = (id, view) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", () => G.showView(view));
  };
  bindNav("campBackMenuBtn", "menu");
  bindNav("campOpenMapBtn", "map");
  bindNav("campOpenCompendiumBtn", "compendium");
  bindNav("campOpenGmBtn", "gm");

  const hudTeamBtn = document.getElementById("hudTeamManeuverBtn");
  if (hudTeamBtn) hudTeamBtn.addEventListener("click", openTeamManeuversModal);
  const gmTeamBtn = document.getElementById("gmTeamManeuverBtn");
  if (gmTeamBtn) gmTeamBtn.addEventListener("click", openTeamManeuversModal);
  const gmSplashBtn = document.getElementById("gmSplashBtn");
  if (gmSplashBtn) gmSplashBtn.addEventListener("click", openSplashModal);
  const comicSplashOv = document.getElementById("comicSplashOverlay");
  if (comicSplashOv) comicSplashOv.addEventListener("click", dismissComicSplash);
  const gmBackupQuickBtn = document.getElementById("gmBackupQuickBtn");
  if (gmBackupQuickBtn) gmBackupQuickBtn.addEventListener("click", exportFullCampaignBackup);
  const sheetEditHeroBtn = document.getElementById("sheetEditHeroBtn");
  if (sheetEditHeroBtn) {
    sheetEditHeroBtn.addEventListener("click", () => {
      if (G.state.activeCharId) openHeroWizard(G.state.activeCharId);
    });
  }

  const bgmVol = document.getElementById("bgmVolSlider");
  const bgmMute = document.getElementById("bgmMuteBtn");
  const bgmStop = document.getElementById("bgmStopGmBtn");
  if (bgmVol) {
    bgmVol.addEventListener("input", () => {
      C.localVolume = Number(bgmVol.value) / 100;
      localStorage.setItem(VOL_KEY, String(C.localVolume));
      AudioEngine.applyVolume();
    });
  }
  if (bgmMute) {
    bgmMute.addEventListener("click", () => {
      C.localMuted = !C.localMuted;
      localStorage.setItem(MUTE_KEY, C.localMuted ? "1" : "0");
      AudioEngine.syncWithState();
    });
  }
  if (bgmStop) {
    bgmStop.addEventListener("click", () => setTableAudio({ preset: "", url: "", label: "Silêncio", playing: false }));
  }

  document.addEventListener("grimorio:cloud-ready", attachListeners);
  document.addEventListener("grimorio:gm-state-sync", renderSinisterPlotsWidget);
  document.addEventListener("grimorio:view", (e) => {
    renderBgmBar();
    renderTeamManeuverBadge();
    syncSheetEditHeroBtn();
    if (e.detail && e.detail.view === "campaign") renderCampaignView();
    if (e.detail && e.detail.view === "gm") {
      renderSinisterPlotsWidget();
      renderGmUsersManager();
    }
  });

  window.GrimorioCampaign = {
    openHeroWizard,
    openCreateUserModal,
    openSlotChoiceModal,
    getPlayerUser,
    getPendingPlayerUsers,
    getExpectedPinForRole,
    openTeamManeuversModal,
    openSplashModal,
    isNpcInDossier,
    toggleNpcDossier,
    applySceneAudio,
    setTableAudio,
    exportFullCampaignBackup,
    importFullCampaignBackup,
    renderSinisterPlotsWidget,
    renderGmUsersManager
  };

  try {
    const cachedExtras = localStorage.getItem(LOCAL_EXTRAS_KEY);
    if (cachedExtras) applyRemoteExtras(JSON.parse(cachedExtras), false);
  } catch (e) {}

  renderSinisterPlotsWidget();
  renderGmUsersManager();
  renderTeamManeuverBadge();
  renderBgmBar();
  if (cloudOn()) attachListeners();
})();
