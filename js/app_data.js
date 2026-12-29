/* ==========================================================================
   GUERRAS SECRETAS — DADOS, AUTENTICAÇÃO SHA-256, 5 HERÓIS & COMPÊNDIO
   Nenhuma senha em texto puro existe neste arquivo ou em qualquer lugar do site.
   ========================================================================== */
(function () {
  "use strict";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyB62rGeBPih-8QEcjYDWNIjMo0-YnpPR9A",
    authDomain: "grimorio-rpg-1e3ec.firebaseapp.com",
    projectId: "grimorio-rpg-1e3ec",
    storageBucket: "grimorio-rpg-1e3ec.firebasestorage.app",
    messagingSenderId: "945121188884",
    appId: "1:945121188884:web:98e4b32841a319af6f9b01"
  };

  const MESA_ID = "mesa-principal";
  const AUTH_SALT = "GRIMORIO_DOOM_2026_GS::";

  /* ------------------------------------------------------------------------
     SHA-256 puro em JavaScript (funciona em HTTPS, localhost e file://)
     ------------------------------------------------------------------------ */
  function sha256Hex(input) {
    const str = String(input == null ? "" : input);
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }

    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

    const w = new Array(64);
    const rotr = (n, x) => (x >>> n) | (x << (32 - n));

    for (let i = 0; i < bytes.length; i += 64) {
      for (let t = 0; t < 16; t++) {
        w[t] =
          ((bytes[i + t * 4] << 24) |
            (bytes[i + t * 4 + 1] << 16) |
            (bytes[i + t * 4 + 2] << 8) |
            bytes[i + t * 4 + 3]) >>> 0;
      }
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
        const s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((v) => v.toString(16).padStart(8, "0"))
      .join("");
  }

  /* ------------------------------------------------------------------------
     USUÁRIOS DA MESA (6 CONTAS FIXAS — APENAS HASHES SHA-256 COM SALT)
     ------------------------------------------------------------------------ */
  const USERS = [
    {
      id: "salty",
      username: "Salty",
      role: "player",
      heroId: "ciclope",
      subtitle: "Ciclope",
      avatar: "./Imagem do personagem (C).png",
      passHash: "3dd13a33f7eda794938d8aa0156403fd13ef95989cda6a4d36abe82320a75e10"
    },
    {
      id: "gu",
      username: "Gu",
      role: "player",
      heroId: "wanda",
      subtitle: "Wanda",
      avatar: "./Imagem do personagem (W).png",
      passHash: "81c1af7c5fb5e866c2352044a828b9a63cc059f3204cc955ef8d975710d140a9"
    },
    {
      id: "carolinga",
      username: "Carolinga",
      role: "player",
      heroId: "mercurio",
      subtitle: "Mercúrio",
      avatar: "./Imagem do personagem (M).png",
      passHash: "3b2fc963c0cf3efc580777b6ce12de5b7595670bf1474eeb2d841cfc19ff9a5c"
    },
    {
      id: "kaito",
      username: "Kaito",
      role: "player",
      heroId: "gambit",
      subtitle: "Gambit",
      avatar: "./Imagem do personagem (G).png",
      passHash: "075540b6f599db9182d9c8e0fa7b51bbaf25b46b7c866bfa6bc98196a51e4b25"
    },
    {
      id: "batata",
      username: "Batata",
      role: "player",
      heroId: "loki",
      subtitle: "Loki",
      avatar: "./Imagem do personagem (L).png",
      passHash: "c2f3ae94146772e46e2f89c277c264bf2f501d9b073a44c8adc0cd60ba6f6c2f"
    },
    {
      id: "lupi",
      username: "Lupi",
      role: "gm",
      heroId: null,
      subtitle: "Mestre",
      avatar: "./images/yaniss-azzouz-genet-8046.jpg",
      passHash: "6c939bc37f139065c20c60b218e324dea999349ac23d6833a298639ab5ac4fc7"
    }
  ];

  function verifyUserPassword(userId, rawPassword) {
    const user = USERS.find((u) => u.id === userId);
    if (!user) return false;
    const normalized = String(rawPassword || "").trim().toLowerCase();
    if (!normalized) return false;
    const digest = sha256Hex(AUTH_SALT + user.id + ":" + normalized);
    return digest === user.passHash;
  }

  /* ------------------------------------------------------------------------
     ÍCONES DE POWER SET & ARTES CURADAS DO REPOSITÓRIO
     ------------------------------------------------------------------------ */
  const POWER_SET_ICONS = {
    "Magic": "./Icone Magia.png",
    "Magic: Basic": "./Icone Magia.png",
    "Magic: Sorcery": "./Icone Magia.png",
    "Magic: Chaos": "./Icone Magia.png",
    "Healing": "./Icon Healer.png",
    "Illusion": "./Icone Ilusão.png",
    "Elemental Control": "./Icone Elemental.png",
    "Tactics": "./Icone Tactics.png",
    "Martial Arts": "./Icone Martial Arts.png",
    "Telekinesis": "./Icone Telecinese.png",
    "Telepathy": "./Icone Telepatia.png"
  };

  const CURATED_MURAL_ART = [
    { label: "Doom — Tempestade", url: "./images/sim-singh-mcoc-docdoom-doomsday-wallpaper-v1-3840x2160-nologo.jpg" },
    { label: "Doom — Grimório", url: "./images/nino-is-456354-dark-ritual-color-rough.webp" },
    { label: "Doom — Orbe Esmeralda", url: "./images/in_sans_-dr-doom-2.webp" },
    { label: "Doom — Máscara", url: "./images/karthik-pramod-kumar-untitled-artwork-7.jpg" },
    { label: "Doom — Chama Arcana", url: "./images/yaniss-azzouz-genet-8046.jpg" }
  ];

  const ATTR_META = [
    { id: "melee", abbr: "COR", label: "Corpo a Corpo", desc: "Força física, combate corpo a corpo e disputas de agarrar." },
    { id: "agility", abbr: "AGI", label: "Agilidade", desc: "Reflexos, esquiva, acrobacia e ataques à distância." },
    { id: "resilience", abbr: "RES", label: "Resiliência", desc: "Vigor físico e base de Saúde (Resiliência × 30)." },
    { id: "vigilance", abbr: "VIG", label: "Vigilância", desc: "Percepção, Iniciativa e base de Foco (Vigilância × 30)." },
    { id: "ego", abbr: "EGO", label: "Ego", desc: "Força de vontade, presença, liderança e magia." },
    { id: "logic", abbr: "LÓG", label: "Lógica", desc: "Intelecto, dedução, estratégia e ataques psíquicos." }
  ];

  const OFFICIAL_ORIGINS = [
    "Mutant",
    "Magic: Chaos",
    "Magic: Sorcery",
    "Mythic: Asgardian",
    "High Tech: Battle Suit",
    "Weird Science",
    "Special Training",
    "Alien",
    "Inhuman",
    "Symbiote"
  ];

  const OFFICIAL_OCCUPATIONS = [
    "Leader",
    "Adventurer",
    "Outsider",
    "Spy",
    "Military",
    "Scientist",
    "Engineer",
    "Investigator",
    "Student",
    "Tycoon"
  ];

  /* ------------------------------------------------------------------------
     FICHAS PADRÃO DOS 5 HERÓIS (RANK 4 — MARVEL MULTIVERSE RPG d616)
     ------------------------------------------------------------------------ */
  const HERO_IDS = ["ciclope", "wanda", "mercurio", "gambit", "loki"];

  const DEFAULT_HEROES = {
    ciclope: {
      id: "ciclope",
      ownerId: "salty",
      ownerName: "Salty",
      firstName: "CICLOPE",
      realName: "SCOTT SUMMERS",
      origin: "Mutant",
      occupation: "Leader",
      quote: "“Um plano só falha quando ninguém assume a linha de frente.”",
      portraitUrl: "./Imagem do personagem (C).png",
      crest: "◎",
      rank: 4,
      saude: 60,
      saudeMax: 60,
      focus: 120,
      focusMax: 120,
      karma: 4,
      concentrating: false,
      concentrationPower: "Operations Center",
      attributes: { melee: 2, agility: 5, resilience: 2, vigilance: 4, ego: 5, logic: 3 },
      powerIds: [
        "pwr_elemental_burst_force",
        "pwr_elemental_blast_force",
        "pwr_elemental_ricochet_force",
        "pwr_elemental_push_force",
        "pwr_supernova_force",
        "pwr_battle_plan",
        "pwr_focus_fire",
        "pwr_change_of_plans",
        "pwr_combat_support",
        "pwr_operations_center",
        "pwr_do_this_all_day",
        "pwr_inspiration",
        "pwr_accuracy_4"
      ],
      traitIds: [
        "tr_combat_reflexes",
        "tr_determination",
        "tr_presence",
        "tr_situational_awareness",
        "tr_connections",
        "tr_tech_reliance"
      ],
      tagIds: [
        "tag_x_gene",
        "tag_heroic",
        "tag_hounded",
        "tag_krakoan",
        "tag_authority",
        "tag_public_identity",
        "tag_vision_issues"
      ],
      itemIds: ["itm_quartz_visor"],
      customPowers: [],
      customTraits: [],
      customTags: [],
      customItems: [],
      notes: ""
    },

    wanda: {
      id: "wanda",
      ownerId: "gu",
      ownerName: "Gu",
      firstName: "FEITICEIRA ESCARLATE",
      realName: "WANDA MAXIMOFF",
      origin: "Magic: Chaos",
      occupation: "Adventurer",
      quote: "“A realidade é apenas uma história aguardando uma nova autora.”",
      portraitUrl: "./Imagem do personagem (W).png",
      crest: "✦",
      rank: 4,
      saude: 60,
      saudeMax: 60,
      focus: 120,
      focusMax: 120,
      karma: 4,
      concentrating: false,
      concentrationPower: "Telekinetic Manipulation",
      attributes: { melee: 0, agility: 3, resilience: 2, vigilance: 4, ego: 5, logic: 6 },
      powerIds: [
        "pwr_levitation",
        "pwr_telekinetic_manipulation",
        "pwr_telekinetic_attack",
        "pwr_telekinetic_grab",
        "pwr_telekinetic_crush",
        "pwr_telekinetic_toss",
        "pwr_elemental_burst_energy",
        "pwr_elemental_blast_energy",
        "pwr_elemental_barrage_energy",
        "pwr_supernova_energy",
        "pwr_telepathic_link",
        "pwr_telepathic_blast",
        "pwr_brilliance_4"
      ],
      traitIds: [
        "tr_combat_reflexes",
        "tr_iron_will",
        "tr_presence",
        "tr_connections",
        "tr_weird"
      ],
      tagIds: [
        "tag_public_identity",
        "tag_chaotic",
        "tag_sorcerous",
        "tag_supernatural",
        "tag_heroic"
      ],
      itemIds: [],
      customPowers: [],
      customTraits: [],
      customTags: [],
      customItems: [],
      notes: ""
    },

    mercurio: {
      id: "mercurio",
      ownerId: "carolinga",
      ownerName: "Carolinga",
      firstName: "MERCÚRIO",
      realName: "PIETRO MAXIMOFF",
      origin: "Mutant",
      occupation: "Adventurer",
      quote: "“O mundo inteiro se move em câmera lenta — vocês é que não percebem.”",
      portraitUrl: "./Imagem do personagem (M).png",
      crest: "⚡",
      rank: 4,
      saude: 90,
      saudeMax: 90,
      focus: 120,
      focusMax: 120,
      karma: 4,
      concentrating: false,
      concentrationPower: "Blur",
      attributes: { melee: 3, agility: 7, resilience: 3, vigilance: 4, ego: 2, logic: 1 },
      powerIds: [
        "pwr_speed_run_1",
        "pwr_speed_run_2",
        "pwr_blur",
        "pwr_blazing_fast_fists",
        "pwr_lightning_actions",
        "pwr_catch_bullets",
        "pwr_run_on_water",
        "pwr_speed_blast",
        "pwr_molecular_destabilization",
        "pwr_evasion",
        "pwr_slow_motion_dodge",
        "pwr_accuracy_2"
      ],
      traitIds: [
        "tr_combat_reflexes",
        "tr_free_running",
        "tr_fearless",
        "tr_connections",
        "tr_abrasive"
      ],
      tagIds: [
        "tag_x_gene",
        "tag_heroic",
        "tag_public_identity",
        "tag_hounded"
      ],
      itemIds: [],
      customPowers: [],
      customTraits: [],
      customTags: [],
      customItems: [],
      notes: ""
    },

    gambit: {
      id: "gambit",
      ownerId: "kaito",
      ownerName: "Kaito",
      firstName: "GAMBIT",
      realName: "REMY LEBEAU",
      origin: "Mutant",
      occupation: "Spy",
      quote: "“O nome é Gambit, mon ami. Lembre-se dele.”",
      portraitUrl: "./Imagem do personagem (G).png",
      crest: "♠",
      rank: 4,
      saude: 60,
      saudeMax: 60,
      focus: 90,
      focusMax: 90,
      karma: 4,
      concentrating: false,
      concentrationPower: "Elemental Infusion",
      attributes: { melee: 3, agility: 6, resilience: 2, vigilance: 3, ego: 4, logic: 2 },
      powerIds: [
        "pwr_elemental_burst_energy",
        "pwr_elemental_blast_energy",
        "pwr_elemental_barrage_energy",
        "pwr_elemental_infusion",
        "pwr_elemental_ricochet",
        "pwr_fast_attacks",
        "pwr_hit_run",
        "pwr_riposte",
        "pwr_vicious_attack",
        "pwr_evasion",
        "pwr_combat_trickery",
        "pwr_accuracy_3"
      ],
      traitIds: [
        "tr_combat_reflexes",
        "tr_beguiling",
        "tr_glibness",
        "tr_free_running",
        "tr_connections",
        "tr_dealmaker"
      ],
      tagIds: [
        "tag_x_gene",
        "tag_heroic",
        "tag_black_market_access",
        "tag_hounded",
        "tag_krakoan"
      ],
      itemIds: ["itm_bo_staff"],
      customPowers: [],
      customTraits: [],
      customTags: [],
      customItems: [],
      notes: ""
    },

    loki: {
      id: "loki",
      ownerId: "batata",
      ownerName: "Batata",
      firstName: "LOKI",
      realName: "LOKI LAUFEYSON",
      origin: "Mythic: Asgardian",
      occupation: "Outsider",
      quote: "“Verdade e ilusão são apenas duas faces do mesmo trono.”",
      portraitUrl: "./Imagem do personagem (L).png",
      crest: "♛",
      rank: 4,
      saude: 90,
      saudeMax: 90,
      focus: 180,
      focusMax: 180,
      karma: 1,
      concentrating: false,
      concentrationPower: "Mirror Images",
      attributes: { melee: 0, agility: 3, resilience: 3, vigilance: 6, ego: 7, logic: 3 },
      powerIds: [
        "pwr_sense_supernatural",
        "pwr_flames_of_the_faltine",
        "pwr_winds_of_watoomb",
        "pwr_dispel_spell",
        "pwr_healing_hands",
        "pwr_illumination",
        "pwr_static_illusion",
        "pwr_animated_illusion",
        "pwr_grand_illusion",
        "pwr_mirror_images",
        "pwr_invisibility",
        "pwr_extend_invisibility",
        "pwr_group_invisibility",
        "pwr_silence_self",
        "pwr_flare"
      ],
      traitIds: [
        "tr_combat_reflexes",
        "tr_connections",
        "tr_enhanced_physique",
        "tr_dealmaker",
        "tr_font_of_information",
        "tr_fresh_eyes",
        "tr_glibness",
        "tr_god_heritage",
        "tr_leverage",
        "tr_stranger"
      ],
      tagIds: [
        "tag_allspeak",
        "tag_public_identity",
        "tag_sorcerous",
        "tag_supernatural",
        "tag_worshipped"
      ],
      itemIds: [],
      customPowers: [],
      customTraits: [],
      customTags: [],
      customItems: [],
      notes: ""
    }
  };

  /* ------------------------------------------------------------------------
     MOTOR OFICIAL d616 (DADO MARVEL + EDGES / TROUBLES + DANO)
     ------------------------------------------------------------------------ */
  function effDie(val, idx) {
    return idx === 1 && val === 1 ? 6 : val;
  }

  function rollD616(bonus = 0, opts = {}) {
    const edges = Math.max(0, Math.min(3, parseInt(opts.edges, 10) || 0));
    const troubles = Math.max(0, Math.min(3, parseInt(opts.troubles, 10) || 0));
    const net = edges - troubles;
    const vals = [
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1
    ];
    const rerolls = [];
    const used = new Set();

    if (net > 0) {
      for (let s = 0; s < Math.min(3, net); s++) {
        let pick = -1;
        let low = Infinity;
        for (let i = 0; i < 3; i++) {
          if (used.has(i)) continue;
          const sc = i === 1 && vals[i] === 1 ? 99 : effDie(vals[i], i);
          if (sc < low) { low = sc; pick = i; }
        }
        if (pick < 0 || low >= 6) break;
        used.add(pick);
        const oldVal = vals[pick];
        const newVal = Math.floor(Math.random() * 6) + 1;
        const keptNew = effDie(newVal, pick) > effDie(oldVal, pick) || (pick === 1 && newVal === 1 && oldVal !== 1);
        if (keptNew) vals[pick] = newVal;
        rerolls.push({ idx: pick, oldVal, newVal, keptNew, kind: "edge" });
      }
    } else if (net < 0) {
      for (let s = 0; s < Math.min(3, Math.abs(net)); s++) {
        let pick = -1;
        let high = -Infinity;
        for (let i = 0; i < 3; i++) {
          if (used.has(i)) continue;
          const sc = i === 1 && vals[i] === 1 ? 7 : effDie(vals[i], i);
          if (sc > high) { high = sc; pick = i; }
        }
        if (pick < 0 || high <= 1) break;
        used.add(pick);
        const oldVal = vals[pick];
        const newVal = Math.floor(Math.random() * 6) + 1;
        const keptNew = effDie(newVal, pick) < effDie(oldVal, pick) || (pick === 1 && oldVal === 1 && newVal !== 1);
        if (keptNew) vals[pick] = newVal;
        rerolls.push({ idx: pick, oldVal, newVal, keptNew, kind: "trouble" });
      }
    }

    const [d1, marvel, d3] = vals;
    const isFantastic = marvel === 1;
    const isUltimate = d1 === 6 && marvel === 1 && d3 === 6;
    const mScore = isFantastic ? 6 : marvel;
    const mod = Number(bonus) || 0;
    const total = d1 + mScore + d3 + mod;

    return {
      d1,
      marvel,
      d3,
      mScore,
      bonus: mod,
      edges,
      troubles,
      net,
      rerolls,
      isFantastic,
      isUltimate,
      total,
      formula: `[${d1}] + [${isFantastic ? "M(6)" : marvel}] + [${d3}] ${mod >= 0 ? "+" : "−"} ${Math.abs(mod)} = ${total}`
    };
  }

  function calculateDamage({ marvelDie, rank, multBonus = 0, abilityScore = 0, targetDR = 0 }) {
    const isFantastic = marvelDie === 1;
    const dM = isFantastic ? 6 : marvelDie;
    const effMult = Math.max(0, (Number(rank) || 1) + (Number(multBonus) || 0) - Math.max(0, Number(targetDR) || 0));
    if (effMult <= 0) {
      return { total: 0, text: `DR (${targetDR}) bloqueou o dano completamente (0).` };
    }
    const base = dM * effMult + (Number(abilityScore) || 0);
    const total = isFantastic ? base * 2 : base;
    const text = isFantastic
      ? `2 × [(${dM} × ${effMult}) + ${abilityScore}] = ${total} (Fantástico!)`
      : `(${dM} × ${effMult}) + ${abilityScore} = ${total}`;
    return { total, text };
  }

  /* ------------------------------------------------------------------------
     COMPÊNDIO LAZY LOADER (./data/*.json + fallback ./data/*.js offline)
     ------------------------------------------------------------------------ */
  const COMP_CACHE = {};
  const COMP_MAPS = {};
  const COMP_PROMISES = {};
  const CHUNK_WAITERS = {};

  window.__CMP_CHUNK = function (cat, data) {
    if (!cat || !Array.isArray(data)) return;
    COMP_CACHE[cat] = data;
    COMP_MAPS[cat] = new Map(data.map((item) => [item.id, item]));
    if (Array.isArray(CHUNK_WAITERS[cat])) {
      const list = CHUNK_WAITERS[cat].splice(0);
      list.forEach((fn) => fn(data));
    }
  };

  function loadScriptFallback(cat) {
    return new Promise((resolve) => {
      if (Array.isArray(COMP_CACHE[cat]) && COMP_CACHE[cat].length) {
        resolve(COMP_CACHE[cat]);
        return;
      }
      if (!CHUNK_WAITERS[cat]) CHUNK_WAITERS[cat] = [];
      let done = false;
      const finish = (arr) => {
        if (done) return;
        done = true;
        resolve(Array.isArray(arr) ? arr : []);
      };
      CHUNK_WAITERS[cat].push(finish);

      const sc = document.createElement("script");
      sc.src = `./data/${cat}.js?v=doom2`;
      sc.onerror = () => finish([]);
      sc.onload = () => {
        setTimeout(() => finish(COMP_CACHE[cat] || []), 40);
      };
      document.head.appendChild(sc);
    });
  }

  async function loadCompendiumCategory(cat) {
    if (Array.isArray(COMP_CACHE[cat]) && COMP_CACHE[cat].length) return COMP_CACHE[cat];
    if (COMP_PROMISES[cat]) return COMP_PROMISES[cat];

    COMP_PROMISES[cat] = (async () => {
      let arr = null;
      if (window.location.protocol !== "file:") {
        try {
          const res = await fetch(`./data/${cat}.json?v=doom2`, { cache: "default" });
          if (res.ok) {
            const parsed = await res.json();
            if (Array.isArray(parsed) && parsed.length) arr = parsed;
          }
        } catch (e) {}
      }
      if (!Array.isArray(arr) || !arr.length) {
        arr = await loadScriptFallback(cat);
      }
      if (Array.isArray(arr) && arr.length) {
        COMP_CACHE[cat] = arr;
        COMP_MAPS[cat] = new Map(arr.map((item) => [item.id, item]));
      } else {
        delete COMP_PROMISES[cat];
      }
      return Array.isArray(arr) ? arr : [];
    })();

    return COMP_PROMISES[cat];
  }

  async function preloadCoreCompendium() {
    await Promise.all([
      loadCompendiumCategory("powers"),
      loadCompendiumCategory("traits"),
      loadCompendiumCategory("tags"),
      loadCompendiumCategory("items")
    ]);
  }

  function getCompendiumItem(cat, id) {
    return COMP_MAPS[cat] ? COMP_MAPS[cat].get(id) || null : null;
  }

  function computeDerivedBonuses(hero) {
    const multBonus = { melee: 0, agility: 0, ego: 0, logic: 0 };
    const nonCombat = { melee: 0, agility: 0, resilience: 0, vigilance: 0, ego: 0, logic: 0 };
    let drHealth = 0;
    let drFocus = 0;

    const pIds = Array.isArray(hero.powerIds) ? hero.powerIds : [];
    pIds.forEach((pid) => {
      const m = pid.match(/^pwr_(mighty|accuracy|discipline|brilliance|sturdy|uncanny)_(\d)$/);
      if (!m) return;
      const lvl = parseInt(m[2], 10) || 0;
      if (m[1] === "mighty") { multBonus.melee = Math.max(multBonus.melee, lvl); nonCombat.melee = Math.max(nonCombat.melee, lvl); }
      if (m[1] === "accuracy") { multBonus.agility = Math.max(multBonus.agility, lvl); nonCombat.agility = Math.max(nonCombat.agility, lvl); }
      if (m[1] === "discipline") { multBonus.ego = Math.max(multBonus.ego, lvl); nonCombat.ego = Math.max(nonCombat.ego, lvl); }
      if (m[1] === "brilliance") { multBonus.logic = Math.max(multBonus.logic, lvl); nonCombat.logic = Math.max(nonCombat.logic, lvl); }
      if (m[1] === "sturdy") drHealth = Math.max(drHealth, lvl);
      if (m[1] === "uncanny") drFocus = Math.max(drFocus, lvl);
    });

    return { multBonus, nonCombat, drHealth, drFocus };
  }

  function sanitizeUrl(raw) {
    const s = String(raw || "").trim();
    if (!s || /^(data|blob|javascript):/i.test(s) || s.length > 520) return "";
    if (s.startsWith("./") || /^https?:\/\//i.test(s)) return s;
    return "";
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  window.DoomData = {
    FIREBASE_CONFIG,
    MESA_ID,
    USERS,
    HERO_IDS,
    DEFAULT_HEROES,
    ATTR_META,
    OFFICIAL_ORIGINS,
    OFFICIAL_OCCUPATIONS,
    POWER_SET_ICONS,
    CURATED_MURAL_ART,
    sha256Hex,
    verifyUserPassword,
    rollD616,
    calculateDamage,
    loadCompendiumCategory,
    preloadCoreCompendium,
    getCompendiumItem,
    computeDerivedBonuses,
    sanitizeUrl,
    escapeHtml
  };
})();
