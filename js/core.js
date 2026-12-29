    (function () {
      "use strict";

      /* ==========================================================================
         0. CONFIGURAÇÃO DO FIREBASE (TEMPO REAL GRATUITO) & IMAGENS AUTOMÁTICAS
         ========================================================================== */
      const FIREBASE_CONFIG = {
        apiKey: "AIzaSyB62rGeBPih-8QEcjYDWNIjMo0-YnpPR9A",
        authDomain: "grimorio-rpg-1e3ec.firebaseapp.com",
        projectId: "grimorio-rpg-1e3ec",
        storageBucket: "grimorio-rpg-1e3ec.firebasestorage.app",
        messagingSenderId: "945121188884",
        appId: "1:945121188884:web:98e4b32841a319af6f9b01"
      };

      // Nome da sala compartilhada (todos conectados neste arquivo entram na mesma mesa)
      const MESA_ID = "mesa-principal";

      // Arquivos carregados automaticamente da mesma pasta do index.html (bloqueado para edição pelos jogadores)
      const AUTO_ASSETS = {
        sheetBackground: [
          "./Fundo.png",
          "./Fundo.jpg",
          "./Fundo.jpeg",
          "./Fundo.webp",
          "./fundo.png",
          "./fundo.jpg",
          "./fundo.jpeg",
          "./fundo.webp"
        ],
        portraits: {
          loki: [
            "./Imagem do personagem (L).png",
            "./Imagem do personagem (L).webp",
            "./Imagem do personagem (L).jpg",
            "./Imagem do personagem (L).jpeg"
          ],
          ciclope: [
            "./Imagem do personagem (C).png",
            "./Imagem do personagem (C).webp",
            "./Imagem do personagem (C).jpg",
            "./Imagem do personagem (C).jpeg"
          ],
          wanda: [
            "./Imagem do personagem (W).png",
            "./Imagem do personagem (W).webp",
            "./Imagem do personagem (W).jpg",
            "./Imagem do personagem (W).jpeg"
          ]
        }
      };

      const resolvedAssets = {
        sheetBg: null,
        portraits: {
          loki: null,
          ciclope: null,
          wanda: null
        }
      };

      /* ==========================================================================
         1. ÍCONES, RETRATOS SVG & DADOS COMPLETOS DOS PERSONAGENS (COM DANO d616)
         ========================================================================== */
      const ICONS = {
        magic: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12.5 55.5 L8.5 51.5 L42.2 17.8 L46.2 21.8 Z M40 20 L44 16 L48 20 L44 24 Z" /><path d="M31 7 L33.2 13.8 L40 16 L33.2 18.2 L31 25 L28.8 18.2 L22 16 L28.8 13.8 Z" /><path d="M51 12 L52.5 16.5 L57 18 L52.5 19.5 L51 24 L49.5 19.5 L45 18 L49.5 16.5 Z" /><path d="M48 30 L49.5 34.5 L54 36 L49.5 37.5 L48 42 L46.5 37.5 L42 36 L46.5 34.5 Z" /></svg>`,
        healer: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M27 8 H37 V17 H46 V27 H37 V36 H27 V27 H18 V17 H27 Z" /><path d="M10 12 C10 9 15 9 15 12 V30 C15 30 19 25 22 28 L31 39 V54 C24 54 18 50 15 44 L10 34 Z" /><path d="M54 12 C54 9 49 9 49 12 V30 C49 30 45 25 42 28 L33 39 V54 C40 54 46 50 49 44 L54 34 Z" /></svg>`,
        illusion: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M32 4 L8 28 L12.5 32.5 L32 13 L45 26 C41.8 23.2 37.2 21.5 32 21.5 C22.5 21.5 15.5 27.6 15.5 33.8 C15.5 39.2 19.5 43.2 25 44.5 L32 51.5 L51.5 32 L56 36.5 L32 60 L19 47 C13.2 44.6 10 39.8 10 33.8 C10 24.4 19.6 16 32 16 C39 16 44.8 18.5 48.8 22.8 L32 6 Z M32 26.5 C26.6 26.5 22.5 29.8 21.5 33 C22.5 36.2 26.6 39.5 32 39.5 C37.4 39.5 41.5 36.2 42.5 33 C41.5 29.8 37.4 26.5 32 26.5 Z" /><circle cx="32" cy="33" r="3.4" /></svg>`,
        elemental: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M31.5 6 C35 15 39 20 35 28 C33 31.5 30 34 30.5 38 C32.5 31.5 38 27 40 20 C48 27 52 36 50 45 C48.4 52 43 56.5 37.5 58 C42 53.5 43.5 46.5 40 40.5 C37.5 43.5 35.5 46.5 35.5 50.5 C30 47.5 27 42 27.5 35.5 C24 39 23.5 44 25.5 49 C22 46.5 20.5 44 19.5 41 C18.5 48 21.5 54 27 58 C18.5 55.5 13 48 13.5 38.5 C13.8 33.5 15.5 29.5 18 26.5 C17.5 30 18.2 32.5 19.2 33.8 C21 24 29 19 31.5 6 Z" /></svg>`,
        tactics: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M34 10 A24 24 0 1 1 10 34 A24 24 0 0 1 13.5 21.5 L18.5 26.5 A17 17 0 1 0 26.5 18.5 L21.5 13.5 A24 24 0 0 1 34 10 Z" /><path d="M34 20 A14 14 0 1 1 20 34 A14 14 0 0 1 21.4 28 L26.5 33.1 A7.5 7.5 0 1 0 33.1 26.5 L28 21.4 A14 14 0 0 1 34 20 Z" /><path d="M7 13 L13 7 L24 18 L24 22 L35.5 33.5 A2.5 2.5 0 1 1 32 37 L20.5 25.5 L16.5 25.5 Z" /></svg>`,
        martial: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 24 C12 18 17 16 20 18 C21 14 27 13 30 16 C32 11 40 11 42 16 C45 14 52 16 52 22 L52 38 C52 46 46 50 38 50 L24 50 C16 50 12 45 12 38 Z M21 24 V38 H24 V24 Z M31 22 V38 H34 V22 Z M41 22 V38 H44 V22 Z" /><path d="M32 45 H48 C53 45 56 41 56 36 L55 29 C57 33 58 39 57 45 C56 51 50 54 43 54 H33 C29 54 28 45 32 45 Z" /></svg>`,
        telekinesis: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="7.5" fill="currentColor" stroke="none" /><circle cx="32" cy="32" r="15.5" stroke-dasharray="18 8" /><circle cx="32" cy="32" r="24" stroke-dasharray="22 10" stroke-opacity="0.85" /><path d="M10 32 H16 M48 32 H54 M32 10 V16 M32 48 V54" stroke-width="3.6" /></svg>`,
        telepathy: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><path d="M10 34 C16 22 24 18 32 18 C40 18 48 22 54 34 C48 46 40 50 32 50 C24 50 16 46 10 34 Z" /><circle cx="32" cy="34" r="6.5" fill="currentColor" stroke="none" /><path d="M19 13 C23 9 27 7 32 7 C37 7 41 9 45 13" /><path d="M24 17 C27 14.5 29.5 13.5 32 13.5 C34.5 13.5 37 14.5 40 17" /></svg>`,
        basic: `<svg viewBox="0 0 64 64" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="4.5" /><path d="M32 6 V18 M32 46 V58 M6 32 H18 M46 32 H58" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" /><circle cx="32" cy="32" r="5.5" /></svg>`,
        star: `<svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 2 L14.5 9.5 L22 12 L14.5 14.5 L12 22 L9.5 14.5 L2 12 L9.5 9.5 Z" /></svg>`,
        dice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" /><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" /></svg>`,
        focusRing: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /><path d="M12 1.5V4M12 20V22.5M1.5 12H4M20 12H22.5" /></svg>`,
        lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>`
      };
      ICONS.heal = ICONS.healer;

      const PORTRAIT_SVGS = {
        loki: `<svg class="portrait-svg" viewBox="0 0 420 720" xmlns="http://www.w3.org/2000/svg" aria-label="Ilustração estilizada de Loki Laufeyson">
          <defs>
            <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fff099" />
              <stop offset="45%" stop-color="#e5a926" />
              <stop offset="100%" stop-color="#8b5a0b" />
            </linearGradient>
            <linearGradient id="coatGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#3f8f34" />
              <stop offset="55%" stop-color="#1f541d" />
              <stop offset="100%" stop-color="#0b240d" />
            </linearGradient>
            <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#e5b88a" />
              <stop offset="100%" stop-color="#b98356" />
            </linearGradient>
            <linearGradient id="furGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#e7e4c8" />
              <stop offset="100%" stop-color="#9b9877" />
            </linearGradient>
          </defs>
          <path d="M90 720 L108 420 C112 350 135 315 162 298 L258 298 C285 315 308 350 312 420 L330 720 Z" fill="url(#coatGrad)" stroke="#071208" stroke-width="4" />
          <path d="M168 310 L210 358 L252 310 L246 535 L210 562 L174 535 Z" fill="#2c6c25" stroke="#0b1f0b" stroke-width="3" />
          <path d="M174 316 L210 356 L246 316" fill="none" stroke="url(#goldGrad)" stroke-width="7" stroke-linejoin="round" />
          <path d="M108 320 L158 292 L176 312 L124 352 Z" fill="url(#goldGrad)" stroke="#071208" stroke-width="3" />
          <path d="M312 320 L262 292 L244 312 L296 352 Z" fill="url(#goldGrad)" stroke="#071208" stroke-width="3" />
          <path d="M142 295 Q162 252 192 266 L210 302 L228 266 Q258 252 278 295 L258 334 Q236 312 210 342 Q184 312 162 334 Z" fill="url(#furGrad)" stroke="#071208" stroke-width="3" stroke-linejoin="round" />
          <path d="M188 238 L232 238 L228 298 L210 318 L192 298 Z" fill="url(#skinGrad)" stroke="#071208" stroke-width="2.5" />
          <path d="M150 148 Q126 196 136 254 Q154 242 168 230 L178 164 Z" fill="#0d1612" stroke="#040806" stroke-width="3" />
          <path d="M270 156 Q284 198 272 246 Q256 236 248 222 L242 164 Z" fill="#0d1612" stroke="#040806" stroke-width="3" />
          <path d="M168 156 Q168 124 210 124 Q252 124 252 156 L246 218 Q236 254 210 264 Q184 254 174 218 Z" fill="url(#skinGrad)" stroke="#071208" stroke-width="3" />
          <path d="M156 164 Q158 106 210 102 Q262 106 264 164 Q244 134 210 138 Q176 134 156 164 Z" fill="#0d1612" />
          <path d="M166 168 L174 128 L210 148 L246 128 L254 168 L244 188 L238 154 L210 172 L182 154 L176 188 Z" fill="url(#goldGrad)" stroke="#071208" stroke-width="2.5" stroke-linejoin="round" />
          <path d="M174 146 C158 106 156 54 172 22 C170 62 178 104 192 134 Z" fill="url(#goldGrad)" stroke="#071208" stroke-width="2.8" stroke-linejoin="round" />
          <path d="M246 146 C262 106 264 54 248 22 C250 62 242 104 228 134 Z" fill="url(#goldGrad)" stroke="#071208" stroke-width="2.8" stroke-linejoin="round" />
          <path d="M180 184 L201 190 M240 184 L219 190" stroke="#0b120e" stroke-width="3.5" stroke-linecap="round" />
          <ellipse cx="192" cy="196" rx="7" ry="3.5" fill="#e8fff0" stroke="#071208" stroke-width="1.5" />
          <ellipse cx="228" cy="196" rx="7" ry="3.5" fill="#e8fff0" stroke="#071208" stroke-width="1.5" />
          <circle cx="193" cy="196" r="2.2" fill="#133d20" />
          <circle cx="227" cy="196" r="2.2" fill="#133d20" />
          <path d="M190 228 Q210 242 230 226" fill="none" stroke="#5b341c" stroke-width="2.8" stroke-linecap="round" />
          <path d="M134 550 L296 600 L288 622 L126 572 Z" fill="#3a2312" stroke="#090705" stroke-width="3" />
          <rect x="234" y="576" width="26" height="22" rx="3" fill="none" stroke="url(#goldGrad)" stroke-width="4" transform="rotate(17 247 587)" />
        </svg>`,
        ciclope: `<svg class="portrait-svg" viewBox="0 0 420 720" xmlns="http://www.w3.org/2000/svg" aria-label="Ilustração estilizada de Ciclope (Scott Summers)">
          <defs>
            <linearGradient id="cycGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fff4ad" />
              <stop offset="48%" stop-color="#e5b83b" />
              <stop offset="100%" stop-color="#8a6011" />
            </linearGradient>
            <linearGradient id="cycSuit" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#22303c" />
              <stop offset="55%" stop-color="#0d141b" />
              <stop offset="100%" stop-color="#05080b" />
            </linearGradient>
            <linearGradient id="cycSkin" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#e4b79b" />
              <stop offset="100%" stop-color="#b58367" />
            </linearGradient>
            <linearGradient id="cycRuby" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#ff2e4c" />
              <stop offset="50%" stop-color="#ffb0ba" />
              <stop offset="100%" stop-color="#e61c38" />
            </linearGradient>
          </defs>
          <path d="M68 720 L92 372 C100 318 134 294 176 286 L244 286 C286 294 320 318 328 372 L352 720 Z" fill="url(#cycSuit)" stroke="#05080b" stroke-width="4" />
          <path d="M78 366 C88 308 136 284 186 284 L210 326 L234 284 C284 284 332 308 342 366 L306 402 C282 372 252 360 210 374 C168 360 138 372 114 402 Z" fill="url(#cycGold)" stroke="#070a0e" stroke-width="3.5" stroke-linejoin="round" />
          <path d="M168 380 L210 356 L252 380 L244 544 L210 568 L176 544 Z" fill="url(#cycGold)" stroke="#070a0e" stroke-width="3" />
          <path d="M126 306 L278 468 M294 306 L142 468" stroke="#0b1016" stroke-width="14" stroke-linecap="round" />
          <circle cx="106" cy="340" r="16" fill="#d92942" stroke="#070a0e" stroke-width="3" />
          <path d="M97 331 L115 349 M115 331 L97 349" stroke="#070a0e" stroke-width="4.5" stroke-linecap="round" />
          <rect x="132" y="556" width="156" height="32" rx="4" fill="#6f4728" stroke="#070a0e" stroke-width="3" />
          <rect x="142" y="548" width="34" height="44" rx="5" fill="#8b5a34" stroke="#070a0e" stroke-width="2.5" />
          <rect x="244" y="548" width="34" height="44" rx="5" fill="#8b5a34" stroke="#070a0e" stroke-width="2.5" />
          <rect x="184" y="548" width="52" height="46" rx="4" fill="url(#cycGold)" stroke="#070a0e" stroke-width="3" />
          <rect x="192" y="556" width="36" height="30" rx="2" fill="#c9223b" />
          <path d="M196 560 L224 582 M224 560 L196 582" stroke="#090b0e" stroke-width="4.5" stroke-linecap="round" />
          <path d="M184 228 L236 228 L236 294 L210 314 L184 294 Z" fill="url(#cycSkin)" stroke="#070a0e" stroke-width="2.8" />
          <path d="M168 150 Q168 112 210 112 Q252 112 252 150 L248 206 Q238 242 210 250 Q182 242 172 206 Z" fill="url(#cycSkin)" stroke="#070a0e" stroke-width="3" />
          <path d="M164 152 C156 122 170 94 194 94 C202 82 222 82 232 94 C252 94 266 122 256 152 C240 132 180 132 164 152 Z" fill="#6d4329" stroke="#070a0e" stroke-width="3" stroke-linejoin="round" />
          <path d="M160 154 L260 148 L256 190 L164 194 Z" fill="url(#cycGold)" stroke="#070a0e" stroke-width="3.2" stroke-linejoin="round" />
          <path d="M166 170 L254 166 L252 178 L168 182 Z" fill="url(#cycRuby)" />
          <line x1="148" y1="175" x2="274" y2="171" stroke="#ff5e73" stroke-width="4" stroke-opacity="0.78" />
          <path d="M196 220 Q210 214 224 220" fill="none" stroke="#5c3624" stroke-width="2.8" stroke-linecap="round" />
        </svg>`,
        wanda: `<svg class="portrait-svg" viewBox="0 0 420 720" xmlns="http://www.w3.org/2000/svg" aria-label="Ilustração estilizada da Feiticeira Escarlate (Wanda Maximoff)">
          <defs>
            <linearGradient id="wandaCloak" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#c91f3b" />
              <stop offset="55%" stop-color="#7c1024" />
              <stop offset="100%" stop-color="#2c060e" />
            </linearGradient>
            <linearGradient id="wandaSuit" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#a81b34" />
              <stop offset="55%" stop-color="#5d0e1c" />
              <stop offset="100%" stop-color="#20070c" />
            </linearGradient>
            <linearGradient id="wandaTiara" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ff6b81" />
              <stop offset="50%" stop-color="#d61e3c" />
              <stop offset="100%" stop-color="#690a19" />
            </linearGradient>
            <linearGradient id="wandaSkin" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#f0c7ae" />
              <stop offset="100%" stop-color="#c99579" />
            </linearGradient>
            <radialGradient id="wandaChaos" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ff99aa" stop-opacity="0.95" />
              <stop offset="45%" stop-color="#ff2449" stop-opacity="0.55" />
              <stop offset="100%" stop-color="#ff2449" stop-opacity="0" />
            </radialGradient>
          </defs>
          <!-- Capa Escarlate -->
          <path d="M58 720 L92 334 C108 292 146 276 184 276 L236 276 C274 276 312 292 328 334 L362 720 Z" fill="url(#wandaCloak)" stroke="#120408" stroke-width="4" />
          <!-- Cabelos longos ondulados -->
          <path d="M138 142 C108 192 98 286 118 398 C142 384 160 356 172 318 L174 166 Z" fill="#46221c" stroke="#160908" stroke-width="3" />
          <path d="M282 142 C312 192 322 286 302 398 C278 384 260 356 248 318 L246 166 Z" fill="#46221c" stroke="#160908" stroke-width="3" />
          <!-- Traje / Corpete -->
          <path d="M148 314 C166 296 190 296 210 318 C230 296 254 296 272 314 L296 720 L124 720 Z" fill="url(#wandaSuit)" stroke="#120408" stroke-width="3.5" />
          <path d="M158 342 L210 398 L262 342 L248 548 L210 582 L172 548 Z" fill="#8f142b" stroke="#22060c" stroke-width="2.5" />
          <path d="M168 352 L210 392 L252 352" fill="none" stroke="#ff7a90" stroke-width="3" stroke-opacity="0.7" />
          <!-- Pescoço e rosto -->
          <path d="M188 238 L232 238 L228 298 L210 318 L192 298 Z" fill="url(#wandaSkin)" stroke="#1a0b0a" stroke-width="2.5" />
          <path d="M168 154 Q168 118 210 118 Q252 118 252 154 L246 214 Q236 250 210 258 Q184 250 174 214 Z" fill="url(#wandaSkin)" stroke="#1a0b0a" stroke-width="3" />
          <path d="M156 160 C158 106 184 94 210 96 C236 94 262 106 264 160 C244 132 176 132 156 160 Z" fill="#46221c" />
          <!-- Tiara Clássica da Feiticeira Escarlate -->
          <path d="M162 178 L166 136 L186 154 L194 94 L210 144 L226 94 L234 154 L254 136 L258 178 L244 188 L238 162 L210 172 L182 162 L176 188 Z" fill="url(#wandaTiara)" stroke="#160408" stroke-width="2.6" stroke-linejoin="round" />
          <!-- Olhos luminosos de Magia do Caos -->
          <ellipse cx="192" cy="194" rx="7.5" ry="3.6" fill="#ffd6de" stroke="#2a060d" stroke-width="1.5" />
          <ellipse cx="228" cy="194" rx="7.5" ry="3.6" fill="#ffd6de" stroke="#2a060d" stroke-width="1.5" />
          <circle cx="192" cy="194" r="2.6" fill="#ff2449" />
          <circle cx="228" cy="194" r="2.6" fill="#ff2449" />
          <path d="M194 226 Q210 234 226 226" fill="none" stroke="#8a3340" stroke-width="2.8" stroke-linecap="round" />
          <!-- Orbes de Magia do Caos nas mãos -->
          <circle cx="106" cy="494" r="56" fill="url(#wandaChaos)" />
          <circle cx="314" cy="494" r="56" fill="url(#wandaChaos)" />
          <circle cx="106" cy="494" r="14" fill="#ffb8c4" fill-opacity="0.9" />
          <circle cx="314" cy="494" r="14" fill="#ffb8c4" fill-opacity="0.9" />
          <path d="M74 494 Q106 458 138 494 Q106 530 74 494 Z" fill="none" stroke="#ff6b81" stroke-width="2.5" stroke-opacity="0.85" />
          <path d="M282 494 Q314 458 346 494 Q314 530 282 494 Z" fill="none" stroke="#ff6b81" stroke-width="2.5" stroke-opacity="0.85" />
        </svg>`
      };

      function getPortraitSvg(charId, prefix) {
        const raw = PORTRAIT_SVGS[charId] || PORTRAIT_SVGS.loki;
        return raw.replace(/(id="|url\(#)/g, `$1${prefix}-`);
      }

      const OFFENSIVE_ATTRS = ["melee", "agility", "ego", "logic"];

      const COLUMN_INFO = {
        habilidade: {
          title: "HABILIDADE",
          desc: "Valor somado às rolagens de 3d6 (incluindo o Dado Especial) em testes de ataque, magia ou ações ligadas àquele atributo. Nos atributos ofensivos, também soma ao Bônus de Dano."
        },
        defesa: {
          title: "DEFESA",
          desc: "Número-alvo (10 + Atributo + bônus) que inimigos precisam alcançar ou superar para acertar ataques físicos, mentais ou místicos contra este atributo."
        },
        foraCombate: {
          title: "FORA DE COMBATE",
          desc: "Modificador aplicado em testes narrativos, investigativos, sociais ou de exploração fora da ordem de turnos de combate."
        }
      };

      const CHARACTER_IDS = ["loki", "ciclope", "wanda"];

      const CHARACTERS = {
        loki: {
          id: "loki",
          firstName: "LOKI",
          lastName: "LAUFEYSON",
          fullName: "Loki Laufeyson",
          gmTitle: "LOKI LAUFEYSON",
          menuSub: "LAUFEYSON • MAGIA & ILUSÃO",
          shortStats: "C:0 • A:3 • R:3 • V:6 • E:7 • L:3",
          rank: 4,
          damageMultipliers: {
            melee: 0,
            agility: 0,
            ego: 0,
            logic: 0
          },
          damageReduction: {
            health: 0,
            focus: 0
          },
          defaultVitals: { saude: 90, saudeMax: 90, focus: 180, focusMax: 180, karma: 1 },
          defaultConcPower: "Mirror Images",
          defaultPowerIds: [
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
          defaultTraitIds: [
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
          defaultTagIds: [
            "tag_allspeak",
            "tag_public_identity",
            "tag_sorcerous",
            "tag_supernatural",
            "tag_worshipped"
          ],
          defaultItemIds: [],
          traits: [
            { id: "tr_combat_reflexes", en: "Combat Reflexes", pt: "Reflexos de Combate", tag: "+1 Reação", desc: "Concede 1 reação adicional por rodada." },
            { id: "tr_connections", en: "Connections: Outsiders", pt: "Conexões: Forasteiros", tag: "Social", desc: "Conhece contatos de outros reinos/dimensões; Teste de Ego para pistas, informações ou recursos." },
            { id: "tr_enhanced_physique", en: "Enhanced Physique", pt: "Físico Aprimorado", tag: "+1 Tamanho", desc: "Conta como 1 categoria de tamanho maior para levantar, carregar, brandir e arremessar (não acumula); Vantagem em Corpo a Corpo fora de combate." },
            { id: "tr_dealmaker", en: "Dealmaker", pt: "Negociador", tag: "Social", desc: "Vantagem (Edge) em testes para fechar acordos e negociações." },
            { id: "tr_font_of_information", en: "Font of Information", pt: "Fonte de Informação", tag: "Conhecimento", desc: "Vantagem (Edge) em testes de Lógica sobre conhecimento geral." },
            { id: "tr_fresh_eyes", en: "Fresh Eyes", pt: "Olhar Novo", tag: "Percepção", desc: "Vantagem (Edge) em testes de Lógica diante de algo pela primeira vez." },
            { id: "tr_glibness", en: "Glibness", pt: "Lábia", tag: "Social", desc: "Vantagem (Edge) em Ego para convencer quem acabou de conhecer." },
            { id: "tr_god_heritage", en: "God Heritage", pt: "Herança Divina", tag: "Mítico", desc: "Deus da Trapaça (Asgardiano); Vantagem ao lidar com o domínio de que é deus." },
            { id: "tr_leverage", en: "Leverage", pt: "Alavancagem", tag: "Espionagem", desc: "Vantagem em Lógica para investigar pessoas e em Ego para persuadir quem investigou." },
            { id: "tr_stranger", en: "Stranger", pt: "Estranho", tag: "Trouble • Karma", isTrouble: true, desc: "Desvantagem ao decifrar costumes locais ou passar por morador; rende Karma quando atrapalha." }
          ],
          tags: [
            { id: "tag_allspeak", en: "Allspeak", pt: "Língua-Mãe / Allspeak", tag: "Mítico", desc: "Entende qualquer idioma falado e é entendido por todos ao falar (regra oficial de origens Míticas)." },
            { id: "tag_public_identity", en: "Public Identity", pt: "Identidade Pública", tag: "Identidade", desc: "Identidade real conhecida publicamente; facilita aliados, mas expõe entes queridos." },
            { id: "tag_sorcerous", en: "Sorcerous", pt: "Feiticeiro", tag: "Magia", desc: "Estudioso da feitiçaria tradicional; pré-requisito para poderes de Magic: Sorcery." },
            { id: "tag_supernatural", en: "Supernatural", pt: "Sobrenatural", tag: "Magia", desc: "Natureza ou poderes ligados ao sobrenatural (detectável por Sense Supernatural)." },
            { id: "tag_worshipped", en: "Worshipped", pt: "Adorado", tag: "Mítico", desc: "Venerado como divindade por mortais ou reinos." }
          ],
          attributes: [
            { id: "melee", label: "CORPO A CORPO", ability: 0, defense: 10, nonCombat: 0, desc: "Força física, combate desarmado, ataques com adagas/armas brancas e disputas de agarrar ou empurrar." },
            { id: "agility", label: "AGILIDADE", ability: 3, defense: 13, nonCombat: 3, desc: "Reflexos, esquiva, ataques à distância, acrobacia, furtividade e precisão manual." },
            { id: "resilience", label: "RESILIÊNCIA", ability: 3, defense: 13, nonCombat: 3, desc: "Vigor físico, resistência a venenos, fadiga e impacto direto na reserva de Saúde (30 × Resiliência = 90)." },
            { id: "vigilance", label: "VIGILÂNCIA", ability: 6, defense: 16, nonCombat: 6, desc: "Percepção, iniciativa, atenção a emboscadas e reserva de Focus (30 × Vigilância = 180)." },
            { id: "ego", label: "EGO", ability: 7, defense: 17, nonCombat: 7, desc: "Força de vontade, carisma, persuasão, enganação e o principal atributo ofensivo para magias e ilusões de Loki." },
            { id: "logic", label: "LÓGICA", ability: 3, defense: 13, nonCombat: 3, desc: "Intelecto, dedução, tática, conhecimento arcano e capacidade de investigar pessoas e mistérios." }
          ],
          powerGroups: [
            {
              title: "MAGIC: BASIC & SORCERY",
              iconKey: "magic",
              powers: [
                {
                  id: "pwr_sense_supernatural", name: "Sense Supernatural", set: "Magic: Basic", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Concentração", range: "100 casas × P (400 casas)", conc: true, usesConcentration: true,
                  grid: { rangePerRank: 100 },
                  desc: "Sente pessoas, lugares ou objetos sobrenaturais a até 100 casas × P (400 casas no P 4). Contra ocultos: Ego vs Def Vigilância (SF identifica Cursed/Demonic)."
                },
                {
                  id: "pwr_flames_of_the_faltine", name: "Flames of the Faltine", set: "Magic: Sorcery", minRank: 2, pre: "Tag Sorcerous, P 2",
                  cost: 5, action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS",
                  grid: { rangeSpaces: 10, los: true, conditions: ["Em Chamas: 5 dano/rodada (SF)"] },
                  desc: "Dispara chamas místicas contra 1 alvo na LoS até 10 casas (Ego vs Def Agilidade). Sucesso = dano normal; SF = dano dobrado + 5 dano no fim de cada rodada até apagar as chamas.",
                  attack: { attr: "ego", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Fogo)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado + Em Chamas (5 de dano ao fim de cada rodada até gastar ação para apagar)." }
                },
                {
                  id: "pwr_winds_of_watoomb", name: "Winds of Watoomb", set: "Magic: Sorcery", minRank: 2, pre: "Tag Sorcerous, P 2",
                  cost: 10, action: "Padrão ou Reação", duration: "Concentração", range: "Área raio 10 casas × P ao redor", conc: true, usesConcentration: true,
                  grid: { areaType: "circle", areaRadiusPerRank: 10, areaSelf: true, conditions: ["½ Movimento inimigos", "Dissipa névoa/fumaça"] },
                  desc: "Ventos rodopiantes ao redor (10 casas × P; 40 casas no P 4): reduz pela metade o movimento de inimigos na área e dissipa névoa/fumaça (Ego com Edge vs Def Ego do controlador; SF derruba). Como reação, transfere dano excedente de Shield of the Seraphim para o Foco."
                },
                {
                  id: "pwr_dispel_spell", name: "Dispel Spell", set: "Magic: Sorcery", minRank: 4, pre: "Tag Sorcerous, P 4",
                  cost: 15, action: "Padrão", duration: "Instantânea", range: "LoS (alvo concentrando magia)",
                  grid: { los: true, conditions: ["Quebra Conc. Mágica", "Quebra TODA Conc. (SF)"] },
                  attack: { attr: "ego", vsDefense: "Ego", noDamage: true, defaultMode: "normal", fantasticEffect: "Quebra TODA a concentração ativa do alvo imediatamente." },
                  desc: "Teste de Ego vs Def Ego de alvo mantendo um poder mágico de concentração. Sucesso: quebra a concentração naquele poder. SF: quebra TODA a concentração do alvo."
                }
              ]
            },
            {
              title: "HEALING",
              iconKey: "heal",
              powers: [
                {
                  id: "pwr_healing_hands", name: "Healing Hands", set: "Healing", minRank: 3, pre: "Let's Go, P 3",
                  cost: 10, costText: "10+ Foco (mín. 10)", action: "Padrão", duration: "Instantânea", range: "Toque (Reach)",
                  grid: { rangeSpaces: 1 },
                  desc: "Cura uma criatura tocada: para cada 1 Foco gasto (mínimo 10 Foco, máximo 5×P), o alvo recupera 1 ponto de Saúde até o máximo.",
                  healing: { ratioHealthPerFocus: 1, minFocus: 10, defaultAmount: 10 }
                }
              ]
            },
            {
              title: "ILLUSION",
              iconKey: "illusion",
              powers: [
                {
                  id: "pwr_illumination", name: "Illumination", set: "Illusion", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Concentração", range: "50 casas (75 m) • LoS", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 50, los: true },
                  desc: "Ilumina intensamente um objeto ou ponto na LoS até 50 casas. Mantém concentração mesmo saindo do alcance ou perdendo LoS."
                },
                {
                  id: "pwr_static_illusion", name: "Static Illusion", set: "Illusion", minRank: 1, pre: "Illumination",
                  cost: 5, action: "Padrão", duration: "Concentração", range: "50 casas (75 m) • LoS", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 50, los: true },
                  desc: "Cria ilusão apenas visual e estática (até +3 tamanhos) na LoS até 50 casas. Quebra se >50 casas ou sem LoS. Descrer: Lógica vs Def Ego."
                },
                {
                  id: "pwr_animated_illusion", name: "Animated Illusion", set: "Illusion", minRank: 2, pre: "Static Illusion, P 2",
                  cost: 5, action: "Padrão", duration: "Concentração", range: "50 casas (75 m) • LoS", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 50, los: true },
                  desc: "Cria ilusão exclusivamente visual e móvel (até +4 tamanhos) na LoS até 50 casas. Quebra se >50 casas ou sem LoS."
                },
                {
                  id: "pwr_grand_illusion", name: "Grand Illusion", set: "Illusion", minRank: 3, pre: "Animated Illusion, P 3",
                  cost: 10, action: "Padrão", duration: "Concentração", range: "50 casas (75 m) • LoS", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 50, los: true },
                  desc: "Cria ilusão visual e sonora móvel (até +5 tamanhos) na LoS até 50 casas. Quebra se >50 casas ou sem LoS."
                },
                {
                  id: "pwr_mirror_images", name: "Mirror Images", set: "Illusion", minRank: 3, pre: "Animated Illusion, P 3",
                  cost: 10, action: "Padrão", duration: "Concentração", range: "Até 10 casas (cópias)", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 10, areaType: "circle", areaRadius: 10, areaSelf: true },
                  desc: "Cria 1 duplicata visual e sonora por P (4 no P 4), movendo-se até 2 casas de imediato (pode trocar de lugar). Cópias vão até 10 casas; acerto destrói uma cópia; termina se você acertar alguém."
                },
                {
                  id: "pwr_invisibility", name: "Invisibility", set: "Illusion", minRank: 2, pre: "P 2",
                  cost: 5, action: "Padrão", duration: "Concentração", range: "Pessoal", conc: true, usesConcentration: true,
                  grid: { conditions: ["Invisível (Edge furtividade)"] },
                  desc: "Fica invisível: Edge em Agilidade para se esgueirar e inimigos têm Trouble em Vigilância para perceber (parado, só quem procura ativamente testa)."
                },
                {
                  id: "pwr_extend_invisibility", name: "Extend Invisibility", set: "Illusion", minRank: 2, pre: "Invisibility",
                  cost: 10, action: "Padrão", duration: "Concentração", range: "Toque (Reach)", conc: true, usesConcentration: true,
                  grid: { rangeSpaces: 1 },
                  desc: "Torna invisível 1 pessoa ou objeto ao alcance (até +P tamanhos acima do usuário)."
                },
                {
                  id: "pwr_group_invisibility", name: "Group Invisibility", set: "Illusion", minRank: 4, pre: "Extend Invisibility, P 4",
                  cost: 15, action: "Padrão", duration: "Concentração", range: "Grupo (até Def Ego alvos)", conc: true, usesConcentration: true,
                  desc: "Torna invisível até 1 alvo por ponto da sua Def Ego (17 para Loki), cada alvo até +P categorias de tamanho acima."
                },
                {
                  id: "pwr_silence_self", name: "Silence Self", set: "Illusion", minRank: 2, pre: "Illumination, P 2",
                  cost: 5, action: "Padrão", duration: "Concentração", range: "Pessoal", conc: true, usesConcentration: true,
                  desc: "Não produz som algum salvo se quiser. Edge em Agilidade para furtividade e inimigos têm Trouble em Vigilância."
                },
                {
                  id: "pwr_flare", name: "Flare", set: "Illusion", minRank: 3, pre: "Illumination, P 3",
                  cost: 10, action: "Padrão", duration: "Instantânea", range: "Área raio 5 casas ao redor",
                  grid: { areaType: "circle", areaRadius: 5, areaSelf: true, conditions: ["Cego 1 turno", "Dano normal (SF)"] },
                  attack: { attr: "ego", vsDefense: "Vigilância", damageType: "health", damageLabel: "Saúde (somente SF)", defaultMode: "normal", fantasticEffect: "Além de Cegar por 1 turno, o clarão causa dano normal a cada inimigo atingido." },
                  desc: "Teste único de Ego vs Def Vigilância de cada inimigo a até 5 casas ao redor. Sucesso: Cego por 1 turno. SF: também causa dano normal."
                }
              ]
            }
          ],
          concentrationOptions: [
            "Sense Supernatural",
            "Winds of Watoomb",
            "Illumination",
            "Static Illusion",
            "Animated Illusion",
            "Grand Illusion",
            "Mirror Images",
            "Invisibility",
            "Extend Invisibility",
            "Group Invisibility",
            "Silence Self",
            "Outro efeito contínuo"
          ]
        },

        ciclope: {
          id: "ciclope",
          firstName: "CICLOPE",
          lastName: "SCOTT SUMMERS",
          fullName: "Ciclope (Scott Summers)",
          gmTitle: "CICLOPE",
          menuSub: "SCOTT SUMMERS • ELEMENTAL & TÁTICAS",
          shortStats: "C:2 • A:5 • R:2 • V:4 • E:5 • L:3",
          rank: 4,
          damageMultipliers: {
            melee: 0,
            agility: 4,
            ego: 0,
            logic: 0
          },
          damageReduction: {
            health: 0,
            focus: 0
          },
          defaultVitals: { saude: 60, saudeMax: 60, focus: 120, focusMax: 120, karma: 4 },
          defaultConcPower: "Operations Center",
          defaultPowerIds: [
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
          defaultTraitIds: [
            "tr_combat_reflexes",
            "tr_determination",
            "tr_presence",
            "tr_situational_awareness",
            "tr_connections",
            "tr_tech_reliance"
          ],
          defaultTagIds: [
            "tag_x_gene",
            "tag_heroic",
            "tag_hounded",
            "tag_krakoan",
            "tag_authority",
            "tag_public_identity",
            "tag_vision_issues"
          ],
          defaultItemIds: ["itm_quartz_visor"],
          traits: [
            { id: "tr_combat_reflexes", en: "Combat Reflexes", pt: "Reflexos de Combate", tag: "+1 Reação", desc: "Concede 1 reação adicional por rodada." },
            { id: "tr_determination", en: "Determination", pt: "Determinação", tag: "Vontade", desc: "Quando Desmoralizado (Foco 0), não sofre Desvantagem em todas as ações (ainda não mantém concentração nem gasta Foco)." },
            { id: "tr_presence", en: "Presence", pt: "Presença", tag: "Liderança", desc: "Vantagem (Edge) em Ego para atrair atenção ou inspirar pessoas a agirem por vontade própria." },
            { id: "tr_situational_awareness", en: "Situational Awareness", pt: "Consciência Situacional", tag: "Iniciativa (E)", desc: "Vantagem (Edge) em todos os testes de Iniciativa." },
            { id: "tr_connections", en: "Connections: Super Heroes", pt: "Conexões: X-Men / Heróis", tag: "Social", desc: "Acesso à rede dos X-Men e heróis; Teste de Ego para pistas, transporte ou recursos." },
            { id: "tr_tech_reliance", en: "Tech Reliance", pt: "Dependência: Visor de Quartzo-Rubi", tag: "Trouble • Karma", isTrouble: true, desc: "Se sofrer dano que o deixaria inconsciente, pode perder os poderes controlados pelo visor e ficar consciente com 1 Saúde (consertáveis depois)." }
          ],
          tags: [
            { id: "tag_x_gene", en: "X-Gene", pt: "Gene X", tag: "Mutante", desc: "Possui o Gene X mutante que manifesta superpoderes naturais." },
            { id: "tag_heroic", en: "Heroic", pt: "Heroico", tag: "Karma = P", desc: "Age como herói, evita força letal (Holding Back) e começa com Karma igual ao Patamar (4)." },
            { id: "tag_hounded", en: "Hounded", pt: "Perseguido", tag: "Desafiador", isTrouble: true, desc: "Pertence a um grupo perseguido por preconceito (mutantes); rende Karma quando complica a cena." },
            { id: "tag_krakoan", en: "Krakoan", pt: "Krakoano", tag: "Mutante", desc: "Ligação e cidadania com a nação mutante de Krakoa." },
            { id: "tag_authority", en: "Authority", pt: "Autoridade", tag: "Liderança", desc: "Reconhecido como comandante de campo dos X-Men." },
            { id: "tag_public_identity", en: "Public Identity", pt: "Identidade Pública", tag: "Identidade", desc: "Identidade conhecida publicamente." },
            { id: "tag_vision_issues", en: "Vision Issues", pt: "Problemas de Visão", tag: "Desafiador", isTrouble: true, desc: "Sem o visor de quartzo-rubi, suas rajadas ópticas disparam ininterruptamente ao abrir os olhos." }
          ],
          attributes: [
            { id: "melee", label: "CORPO A CORPO", ability: 2, defense: 12, nonCombat: 2, desc: "Treinamento marcial sólido dos X-Men para combate corpo a corpo, desarmes e defesa pessoal." },
            { id: "agility", label: "AGILIDADE", ability: 5, defense: 15, nonCombat: 9, desc: "Principal atributo ofensivo das rajadas ópticas. Com Accuracy 4, soma +4 ao Multiplicador de Dano de Agilidade (Rank + 4) e +4 Fora de Combate." },
            { id: "resilience", label: "RESILIÊNCIA", ability: 2, defense: 12, nonCombat: 2, desc: "Resistência física e fôlego em batalhas prolongadas (Saúde base: 30 × Resiliência = 60)." },
            { id: "vigilance", label: "VIGILÂNCIA", ability: 4, defense: 14, nonCombat: 4, desc: "Atenção tática, iniciativa no campo de batalha (com Edge por Situational Awareness) e reserva de Focus (120)." },
            { id: "ego", label: "EGO", ability: 5, defense: 15, nonCombat: 5, desc: "Liderança firme, disciplina mental e atributo para Supernova e Elemental Push." },
            { id: "logic", label: "LÓGICA", ability: 3, defense: 13, nonCombat: 3, desc: "Cálculo instantâneo de ângulos de ricochete, leitura espacial e planejamento estratégico." }
          ],
          powerGroups: [
            {
              title: "ELEMENTAL CONTROL (FORCE)",
              iconKey: "elemental",
              powers: [
                {
                  id: "pwr_elemental_burst_force", name: "Elemental Burst (Force)", set: "Elemental Control", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS",
                  grid: { rangeSpaces: 10, los: true, conditions: ["Trouble em todas ações (SF)"] },
                  desc: "Ataque à distância (Agilidade vs Def Agilidade) em LoS até 10 casas (até 20 casas com Trouble). SF = dano dobrado + Force (Trouble por 1 rodada).",
                  attack: { attr: "agility", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Force)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado + Force: alvo sofre Desvantagem (Trouble) em todas as ações por 1 rodada." }
                },
                {
                  id: "pwr_elemental_blast_force", name: "Elemental Blast (Force)", set: "Elemental Control", minRank: 2, pre: "Elemental Burst, P 2",
                  cost: 5, costText: "5+ Foco", action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS (alvo único)",
                  grid: { rangeSpaces: 10, los: true, conditions: ["Trouble em todas ações (SF)"] },
                  desc: "Ataque à distância com Edge contra 1 inimigo na LoS (10 casas). Soma +1 ao bônus de dano de Agilidade a cada 2 Foco gastos (máx. 5×P). SF = dobro do dano total + Force.",
                  attack: { attr: "agility", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Force)", canBoostWithFocus: true, halfOnNormal: false, defaultMode: "edge", fantasticEffect: "Dano total dobrado + Force: Trouble em todas as ações por 1 rodada." }
                },
                {
                  id: "pwr_elemental_ricochet_force", name: "Elemental Ricochet (Force)", set: "Elemental Control", minRank: 3, pre: "Elemental Burst, P 3",
                  cost: 10, action: "Padrão", duration: "Instantânea", range: "10 casas × P (40 casas) • LoS",
                  grid: { rangePerRank: 10, los: true, conditions: ["Ricochete em cadeia (SF)"] },
                  desc: "Ataque à distância até 10 casas × P (40 casas no P 4). Em SF, o raio ricocheteia para outro alvo na LoS (somando a distância entre alvos ao alcance), repetindo até não tirar SF.",
                  attack: { attr: "agility", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Force)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Ricocheteia para outro alvo na LoS somando o alcance extra — repita enquanto tirar SF!" }
                },
                {
                  id: "pwr_elemental_push_force", name: "Elemental Push (Force)", set: "Elemental Control", minRank: 3, pre: "Elemental Burst, P 3",
                  cost: 10, action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS",
                  grid: { rangeSpaces: 10, los: true, pushPerRank: 1, conditions: ["Empurrão 1×P casas", "Caído + Dano Normal + Trouble (SF)"] },
                  desc: "Ego vs Def Agilidade. Sucesso: move o alvo em qualquer direção até 1 casa × P (4 casas no P 4). Em SF: também causa dano normal, derruba (Caído) e aplica Force (Trouble 1 rodada).",
                  attack: { attr: "ego", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (somente SF)", defaultMode: "normal", fantasticEffect: "Além do empurrão (1 casa × P), causa dano normal, deixa Caído (Prone) e aplica Force (Trouble 1 rodada)." }
                },
                {
                  id: "pwr_supernova_force", name: "Supernova (Force)", set: "Elemental Control", minRank: 4, pre: "Elemental Blast, P 4",
                  cost: 15, costText: "15+ Foco", action: "Padrão", duration: "Instantânea", range: "Área raio 10 casas ao redor",
                  grid: { areaType: "circle", areaRadius: 10, areaSelf: true, conditions: ["½ Dano (normal)", "Dano Total + Trouble 1 rod. (SF)"] },
                  desc: "Teste único de Ego vs Def Resiliência de todos os inimigos a até 10 casas. +1 dano de Ego por 2 Foco gastos. Sucesso = ½ dano; SF = dano total completo + Force.",
                  attack: { attr: "ego", vsDefense: "Resiliência", damageType: "health", damageLabel: "Saúde (Área)", canBoostWithFocus: true, halfOnNormal: true, defaultMode: "normal", fantasticEffect: "Dano total completo na área inteira + Force (Trouble 1 rodada)." }
                }
              ]
            },
            {
              title: "TACTICS",
              iconKey: "tactics",
              powers: [
                {
                  id: "pwr_battle_plan", name: "Battle Plan", set: "Tactics", minRank: 2, pre: "Inspiration, P 2",
                  cost: 10, action: "Padrão", duration: "1 rodada", range: "Alcance auditivo (100 casas)",
                  grid: { earshot: true, rangeSpaces: 100 },
                  desc: "Inspira até Vigilância (4) aliados ao alcance auditivo. Todos recebem Edge em todos os Testes de Ação até o início do seu próximo turno."
                },
                {
                  id: "pwr_focus_fire", name: "Focus Fire", set: "Tactics", minRank: 3, pre: "Battle Plan, P 3",
                  cost: 10, action: "Padrão", duration: "Concentração", range: "Inimigo LoS • Aliados auditivo", conc: true, usesConcentration: true,
                  grid: { los: true, earshot: true, rangeSpaces: 100 },
                  desc: "Indica 1 inimigo na LoS e inspira até Vigilância (4) aliados ao alcance auditivo: todos têm Edge em todos os testes contra esse inimigo enquanto você concentrar."
                },
                {
                  id: "pwr_change_of_plans", name: "Change of Plans", set: "Tactics", minRank: 2, pre: "Inspiration, P 2",
                  cost: 5, action: "Reação", duration: "1 rodada", range: "Alcance auditivo",
                  grid: { earshot: true, rangeSpaces: 100 },
                  desc: "Gatilho: um aliado sofre Desvantagem (Trouble) em um Teste de Ação. O aliado recebe Vantagem (Edge) nesse teste."
                },
                {
                  id: "pwr_combat_support", name: "Combat Support", set: "Tactics", minRank: 3, pre: "Change of Plans, P 3",
                  cost: 10, action: "Padrão", duration: "1 rodada", range: "Alcance auditivo (100 casas)",
                  grid: { earshot: true, rangeSpaces: 100 },
                  desc: "1× por batalha: escolhe 1 aliado ao alcance auditivo. Em um Teste de Ação antes do seu próximo turno, o Dado Marvel dele mostra automaticamente 1 (Fantastic), imune a Trouble."
                },
                {
                  id: "pwr_operations_center", name: "Operations Center", set: "Tactics", minRank: 4, pre: "Combat Support, Focus Fire, P 4",
                  cost: 15, action: "Padrão", duration: "Concentração", range: "Alcance auditivo (100 casas)", conc: true, usesConcentration: true, signature: true,
                  grid: { earshot: true, rangeSpaces: 100 },
                  desc: "★ PODER DE DESTAQUE: Inspira até Def Vigilância aliados (14) ao alcance auditivo: todos recebem Edge em todos os Testes de Ação. Perde a concentração se usar uma ação de movimento."
                }
              ]
            },
            {
              title: "MARTIAL ARTS",
              iconKey: "martial",
              powers: [
                {
                  id: "pwr_do_this_all_day", name: "Do This All Day", set: "Martial Arts", minRank: 2, pre: "P 2",
                  cost: 5, costText: "5+ Foco (mín. 5)", action: "Padrão", duration: "Instantânea", range: "Pessoal",
                  desc: "Gasta pelo menos 5 Foco (até 5×P) e recupera 2 pontos de Saúde para cada 1 Foco gasto (limitado à Saúde Máxima).",
                  recovery: { ratioHealthPerFocus: 2, minFocus: 5, defaultFocusSpend: 10 }
                }
              ]
            },
            {
              title: "BASIC POWERS",
              iconKey: "basic",
              powers: [
                {
                  id: "pwr_inspiration", name: "Inspiration", set: "Basic Powers", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "1 rodada", range: "Alcance auditivo (100 casas)",
                  grid: { earshot: true, rangeSpaces: 100 },
                  desc: "Inspira 1 aliado ao alcance auditivo (0 Foco). O aliado recebe Vantagem (Edge) em todos os Testes de Ação até seu próximo turno."
                },
                {
                  id: "pwr_accuracy_4", name: "Accuracy 4", set: "Basic Powers", minRank: 4, pre: "Accuracy 3, P 4",
                  cost: 0, action: "Permanente", duration: "Permanente", range: "Pessoal",
                  passive: { multBonus: { attr: "agility", value: 4 }, nonCombat: { attr: "agility", value: 4 } },
                  desc: "Soma +4 ao multiplicador de dano de Agilidade (substituindo níveis menores) e +4 em testes de Agilidade fora de combate."
                }
              ]
            }
          ],
          concentrationOptions: [
            "Operations Center",
            "Focus Fire",
            "Outro efeito contínuo"
          ]
        },

        wanda: {
          id: "wanda",
          firstName: "FEITICEIRA ESCARLATE",
          lastName: "WANDA MAXIMOFF",
          fullName: "Feiticeira Escarlate",
          gmTitle: "FEITICEIRA ESCARLATE",
          menuSub: "WANDA MAXIMOFF • TELECINESE & ENERGIA",
          shortStats: "C:0 • A:3 • R:2 • V:4 • E:5 • L:6",
          rank: 4,
          damageMultipliers: {
            melee: 0,
            agility: 0,
            ego: 0,
            logic: 4
          },
          damageReduction: {
            health: 0,
            focus: 0
          },
          defaultVitals: { saude: 60, saudeMax: 60, focus: 120, focusMax: 120, karma: 4 },
          defaultConcPower: "Telekinetic Manipulation",
          defaultPowerIds: [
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
          defaultTraitIds: [
            "tr_combat_reflexes",
            "tr_iron_will",
            "tr_presence",
            "tr_connections",
            "tr_weird"
          ],
          defaultTagIds: [
            "tag_public_identity",
            "tag_chaotic",
            "tag_sorcerous",
            "tag_supernatural",
            "tag_heroic"
          ],
          defaultItemIds: [],
          traits: [
            { id: "tr_combat_reflexes", en: "Combat Reflexes", pt: "Reflexos de Combate", tag: "+1 Reação", desc: "Concede 1 reação adicional por rodada." },
            { id: "tr_iron_will", en: "Iron Will", pt: "Vontade de Ferro", tag: "Defesa Mental", desc: "Inimigos têm Desvantagem em ataques para controlar sua mente; você tem Vantagem para se libertar de controle mental ou compulsões." },
            { id: "tr_presence", en: "Presence", pt: "Presença", tag: "Social", desc: "Vantagem em Ego para atrair atenção ou fazer pessoas agirem por vontade própria." },
            { id: "tr_connections", en: "Connections: Super Heroes", pt: "Conexões: Vingadores / Heróis", tag: "Social", desc: "Acesso à rede dos Vingadores e aliados místicos; Teste de Ego para pistas ou recursos." },
            { id: "tr_weird", en: "Weird", pt: "Esquisito", tag: "Trouble • Karma", isTrouble: true, desc: "Causa reações fortes: Vantagem em Ego com quem tende a gostar de você e Desvantagem com quem tende a não gostar." }
          ],
          tags: [
            { id: "tag_public_identity", en: "Public Identity", pt: "Identidade Pública", tag: "Identidade", desc: "Conhecida publicamente como Wanda Maximoff, a Feiticeira Escarlate." },
            { id: "tag_chaotic", en: "Chaotic", pt: "Caótico", tag: "Magia", desc: "Marcada pela Magia do Caos (Chthon); pré-requisito para poderes de Magic: Chaos." },
            { id: "tag_sorcerous", en: "Sorcerous", pt: "Feiticeiro", tag: "Magia", desc: "Estudiosa de magia tradicional; pré-requisito para poderes de Magic: Sorcery." },
            { id: "tag_supernatural", en: "Supernatural", pt: "Sobrenatural", tag: "Magia", desc: "Natureza sobrenatural detectável por Sense Supernatural." },
            { id: "tag_heroic", en: "Heroic", pt: "Heroico", tag: "Karma = P", desc: "Age como heroína, evita força letal (Holding Back) e começa com Karma igual ao Patamar (4)." }
          ],
          attributes: [
            { id: "melee", label: "CORPO A CORPO", ability: 0, defense: 10, nonCombat: 0, desc: "Combate físico desarmado, força bruta e disputas corporais diretas." },
            { id: "agility", label: "AGILIDADE", ability: 3, defense: 13, nonCombat: 3, desc: "Reflexos, esquiva, movimentação aérea com Levitation e disparos precisos de energia." },
            { id: "resilience", label: "RESILIÊNCIA", ability: 2, defense: 12, nonCombat: 2, desc: "Vigor físico e impacto direto na reserva de Saúde (30 × Resiliência = 60)." },
            { id: "vigilance", label: "VIGILÂNCIA", ability: 4, defense: 14, nonCombat: 4, desc: "Percepção, iniciativa e reserva de Focus (30 × Vigilância = 120)." },
            { id: "ego", label: "EGO", ability: 5, defense: 15, nonCombat: 5, desc: "Força de vontade, presença arcana e atributo ofensivo para ataques de energia em área (Elemental Barrage e Supernova)." },
            { id: "logic", label: "LÓGICA", ability: 6, defense: 16, nonCombat: 10, desc: "Principal atributo psíquico e telecinético. Com Brilliance 4: +4 no Multiplicador de Dano de Lógica (Rank + 4), +4 Fora de Combate e +4 tamanhos ao erguer objetos com Telekinesis." }
          ],
          powerGroups: [
            {
              title: "TELEKINESIS",
              iconKey: "telekinesis",
              powers: [
                {
                  id: "pwr_levitation", name: "Levitation", set: "Telekinesis", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Permanente", duration: "Permanente", range: "Pessoal (Corrida 5 casas)",
                  desc: "Move-se livremente pelo ar em qualquer direção à sua Velocidade de Corrida (5 casas)."
                },
                {
                  id: "pwr_telekinetic_manipulation", name: "Telekinetic Manipulation", set: "Telekinesis", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Concentração", range: "5 casas × P (20 casas) • LoS", conc: true, usesConcentration: true,
                  grid: { rangePerRank: 5, los: true },
                  desc: "Manipula objetos na LoS até 5 casas × P (20 casas no P 4). Regra oficial: usa Lógica para erguer/carregar e Brilliance 4 conta como +4 categorias de tamanho! Disputa: Lógica vs Def Agilidade."
                },
                {
                  id: "pwr_telekinetic_attack", name: "Telekinetic Attack", set: "Telekinesis", minRank: 2, pre: "Telekinetic Manipulation, P 2",
                  cost: 5, action: "Padrão", duration: "Instantânea", range: "5 casas × P (20 casas) • LoS",
                  grid: { rangePerRank: 5, los: true, conditions: ["Atordoado 1 rod. (SF)"] },
                  desc: "Ataque de Lógica vs Def Corpo a Corpo até 5 casas × P (20 casas no P 4). SF = dano dobrado + Atordoado por 1 rodada.",
                  attack: { attr: "logic", vsDefense: "Corpo a Corpo", damageType: "health", damageLabel: "Saúde (Telecinético)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado + Atordoado (Stunned) por 1 rodada." }
                },
                {
                  id: "pwr_telekinetic_grab", name: "Telekinetic Grab", set: "Telekinesis", minRank: 2, pre: "Telekinetic Manipulation, P 2",
                  cost: 5, action: "Padrão", duration: "Concentração", range: "5 casas × P (20 casas) • LoS", conc: true, usesConcentration: true,
                  grid: { rangePerRank: 5, los: true, conditions: ["Agarrado (NA 20)", "Imobilizado (SF)"] },
                  desc: "Ataque de Lógica vs Def Corpo a Corpo até 5 casas × P (20 casas). Sucesso: Agarrado (escapar: Corpo a Corpo NA 20). SF: também Imobilizado.",
                  attack: { attr: "logic", vsDefense: "Corpo a Corpo", noDamage: true, defaultMode: "normal", fantasticEffect: "Alvo fica Agarrado e também Imobilizado (Pinned). Escapar exige Corpo a Corpo NA 20." }
                },
                {
                  id: "pwr_telekinetic_crush", name: "Telekinetic Crush", set: "Telekinesis", minRank: 3, pre: "Telekinetic Grab, P 3",
                  cost: 10, action: "Reação", duration: "Instantânea", range: "Alvo agarrado",
                  grid: { conditions: ["Imobilizado (SF)"] },
                  desc: "Gatilho: o alvo está agarrado. Ataque de Lógica vs Def Resiliência. Sucesso = dano normal de Lógica; SF = dano dobrado + Imobilizado.",
                  attack: { attr: "logic", vsDefense: "Resiliência", damageType: "health", damageLabel: "Saúde (Telecinético)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado + Imobilizado (Pinned)." }
                },
                {
                  id: "pwr_telekinetic_toss", name: "Telekinetic Toss", set: "Telekinesis", minRank: 3, pre: "Telekinetic Grab, P 3",
                  cost: 10, action: "Padrão ou Reação", duration: "Instantânea", range: "5 casas × P (20 casas)",
                  grid: { rangePerRank: 5, los: true, conditions: ["Arremesso até 5×P casas", "Caído (SF / falha)"] },
                  desc: "Gatilho (Reação): alvo está agarrado. Arremessa até 5 casas × P (20 casas) contra outro alvo (Lógica vs Def Agilidade). Falha: arremessado sofre dano normal e cai a 1 casa; Sucesso: ambos sofrem dano normal; SF: alvo atingido também cai.",
                  attack: { attr: "logic", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Impacto)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Ambos sofrem dano normal e o alvo atingido também cai Derrubado (Prone)." }
                }
              ]
            },
            {
              title: "ELEMENTAL CONTROL (ENERGY)",
              iconKey: "elemental",
              powers: [
                {
                  id: "pwr_elemental_burst_energy", name: "Elemental Burst (Energy)", set: "Elemental Control", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS",
                  grid: { rangeSpaces: 10, los: true, conditions: ["Cego 1 rod. (SF)"] },
                  desc: "Ataque à distância (Agilidade vs Def Agilidade) até 10 casas na LoS. SF = dano dobrado + Cego 1 rodada.",
                  attack: { attr: "agility", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Energy)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado + Energy: alvo fica Cego (Blinded) por 1 rodada." }
                },
                {
                  id: "pwr_elemental_blast_energy", name: "Elemental Blast (Energy)", set: "Elemental Control", minRank: 2, pre: "Elemental Burst, P 2",
                  cost: 5, costText: "5+ Foco", action: "Padrão", duration: "Instantânea", range: "10 casas (15 m) • LoS",
                  grid: { rangeSpaces: 10, los: true, conditions: ["Cego 1 rod. (SF)"] },
                  desc: "Ataque à distância com Edge até 10 casas na LoS. +1 dano de Agilidade a cada 2 Foco gastos. SF = dobro do dano total + Cego 1 rodada.",
                  attack: { attr: "agility", vsDefense: "Agilidade", damageType: "health", damageLabel: "Saúde (Energy)", canBoostWithFocus: true, halfOnNormal: false, defaultMode: "edge", fantasticEffect: "Dano total dobrado + Energy: alvo fica Cego (Blinded) por 1 rodada." }
                },
                {
                  id: "pwr_elemental_barrage_energy", name: "Elemental Barrage (Energy)", set: "Elemental Control", minRank: 4, pre: "Elemental Blast, P 4",
                  cost: 15, action: "Padrão", duration: "Instantânea", range: "Ponto na LoS • Área raio 10 casas",
                  grid: { rangeSpaces: 200, los: true, areaType: "circle", areaRadius: 10, areaSelf: false, conditions: ["½ Dano (normal)", "Dano Completo + Cego 1 rod. (SF)"] },
                  desc: "Escolhe 1 casa na LoS e atinge todos os inimigos a até 10 casas desse ponto (Ego vs Def Resiliência). Sucesso = ½ dano; SF = dano completo + Cego 1 rodada.",
                  attack: { attr: "ego", vsDefense: "Resiliência", damageType: "health", damageLabel: "Saúde (Energy)", canBoostWithFocus: false, halfOnNormal: true, defaultMode: "normal", fantasticEffect: "Dano normal completo na área + Energy: Cego (Blinded) por 1 rodada." }
                },
                {
                  id: "pwr_supernova_energy", name: "Supernova (Energy)", set: "Elemental Control", minRank: 4, pre: "Elemental Blast, P 4",
                  cost: 15, costText: "15+ Foco", action: "Padrão", duration: "Instantânea", range: "Área raio 10 casas ao redor", signature: true,
                  grid: { areaType: "circle", areaRadius: 10, areaSelf: true, conditions: ["½ Dano (normal)", "Dano Total + Cego 1 rod. (SF)"] },
                  desc: "★ PODER DE DESTAQUE: Explosão ao redor afetando todos os inimigos a até 10 casas (Ego vs Def Resiliência; +1 dano por 2 Foco gastos). Sucesso = ½ dano; SF = dano total completo + Cego 1 rodada.",
                  attack: { attr: "ego", vsDefense: "Resiliência", damageType: "health", damageLabel: "Saúde (Energy)", canBoostWithFocus: true, halfOnNormal: true, defaultMode: "normal", fantasticEffect: "Dano total completo em todos a até 10 casas + Energy: Cego (Blinded) por 1 rodada." }
                }
              ]
            },
            {
              title: "TELEPATHY",
              iconKey: "telepathy",
              powers: [
                {
                  id: "pwr_telepathic_link", name: "Telepathic Link", set: "Telepathy", minRank: 1, pre: "Nenhum",
                  cost: 0, action: "Padrão", duration: "Concentração", range: "Mesma dimensão (alvo conhecido)", conc: true, usesConcentration: true,
                  attack: { attr: "logic", vsDefense: "Vigilância", noDamage: true, defaultMode: "normal", fantasticEffect: "O alvo não consegue bloquear seu vínculo telepático pelo restante do dia." },
                  desc: "Comunicação telepática ilimitada na mesma dimensão com 1 pessoa já vista/encontrada. Forçar contra alvo relutante: Lógica vs Def Vigilância (falha impede nova tentativa até o dia seguinte; SF impede bloqueio o dia todo)."
                },
                {
                  id: "pwr_telepathic_blast", name: "Telepathic Blast", set: "Telepathy", minRank: 2, pre: "Telepathic Link, P 2",
                  cost: 5, action: "Padrão", duration: "Instantânea", range: "LoS (ou via Link)",
                  grid: { los: true, conditions: ["Dano ao Foco", "Atordoado 1 rod. (SF)"] },
                  desc: "Ataque mental de Lógica vs Def Lógica na LoS causando dano ao Foco (com multiplicador de Brilliance 4). SF = dano dobrado ao Foco + Atordoado 1 rodada.",
                  attack: { attr: "logic", vsDefense: "Lógica", damageType: "focus", damageLabel: "Focus (Mental)", canBoostWithFocus: false, halfOnNormal: false, defaultMode: "normal", fantasticEffect: "Dano dobrado de Focus + Atordoado (Stunned) por 1 rodada." }
                }
              ]
            },
            {
              title: "BASIC POWERS",
              iconKey: "basic",
              powers: [
                {
                  id: "pwr_brilliance_4", name: "Brilliance 4", set: "Basic Powers", minRank: 4, pre: "Brilliance 3, P 4",
                  cost: 0, action: "Permanente", duration: "Permanente", range: "Pessoal",
                  passive: { multBonus: { attr: "logic", value: 4 }, nonCombat: { attr: "logic", value: 4 } },
                  desc: "Soma +4 ao multiplicador de dano de Lógica, +4 em Lógica fora de combate e conta como +4 categorias de tamanho ao levantar objetos com Telekinesis."
                }
              ]
            }
          ],
          concentrationOptions: [
            "Telekinetic Manipulation",
            "Telekinetic Grab",
            "Telepathic Link",
            "Outro efeito contínuo"
          ]
        }
      };

      const CORE_CHAR_IDS = ["loki", "ciclope", "wanda"];
      const ORIGINAL_CORE_CHARS = {};
      CORE_CHAR_IDS.forEach((cid) => {
        ORIGINAL_CORE_CHARS[cid] = JSON.parse(JSON.stringify(CHARACTERS[cid]));
      });

      /* ==========================================================================
         2. MOTOR OFICIAL DE CÁLCULO DE DANO (MARVEL MULTIVERSE RPG — d616)
         ========================================================================== */
      function calculateDamage({
        marvelDie,
        rank,
        multBonus = 0,
        abilityScore = 0,
        focusBoost = 0,
        targetDR = 0,
        halfOnNormal = false
      }) {
        const isFantastic = marvelDie === 1;
        const dMValue = isFantastic ? 6 : marvelDie;

        // Regra de não-empilhamento para bônus de multiplicador e DR
        const bestMultBonus = Array.isArray(multBonus)
          ? Math.max(0, ...multBonus.map((v) => Number(v) || 0))
          : Math.max(0, Number(multBonus) || 0);
        const bestTargetDR = Array.isArray(targetDR)
          ? Math.max(0, ...targetDR.map((v) => Number(v) || 0))
          : Math.max(0, Number(targetDR) || 0);

        const safeRank = Math.max(1, Number(rank) || 1);
        const attackMult = safeRank + bestMultBonus;
        const effectiveMult = attackMult - bestTargetDR;

        const safeFocusBoost = Math.max(0, Number(focusBoost) || 0);
        const focusDamageBonus = Math.floor(safeFocusBoost / 2);
        const damageBonus = (Number(abilityScore) || 0) + focusDamageBonus;

        // Regra do Zero: se DR >= Multiplicador de ataque, bloqueio total (0 de dano)
        if (effectiveMult <= 0) {
          return {
            isFantastic,
            dMValue,
            attackMult,
            effectiveMult: 0,
            targetDR: bestTargetDR,
            damageBonus,
            focusDamageBonus,
            regularDamage: 0,
            finalDamage: 0,
            blockedByDR: true,
            halfOnNormal,
            formulaText: `DR (${bestTargetDR}) ≥ Mult. (${attackMult}) → 0 (Bloqueio Total)`
          };
        }

        const regularDamage = dMValue * effectiveMult + damageBonus;
        let finalDamage = regularDamage;
        let formulaText = `(${dMValue} × ${effectiveMult}) + ${damageBonus} = ${regularDamage}`;

        if (halfOnNormal) {
          if (isFantastic) {
            finalDamage = regularDamage;
            formulaText = `(${dMValue} × ${effectiveMult}) + ${damageBonus} = ${finalDamage} (Cheio em Fantástico)`;
          } else {
            finalDamage = Math.floor(regularDamage / 2);
            formulaText = `⌊[(${dMValue} × ${effectiveMult}) + ${damageBonus}] ÷ 2⌋ = ${finalDamage}`;
          }
        } else if (isFantastic) {
          finalDamage = regularDamage * 2;
          formulaText = `2 × [(${dMValue} × ${effectiveMult}) + ${damageBonus}] = ${finalDamage}`;
        }

        return {
          isFantastic,
          dMValue,
          attackMult,
          effectiveMult,
          targetDR: bestTargetDR,
          damageBonus,
          focusDamageBonus,
          regularDamage,
          finalDamage,
          blockedByDR: false,
          halfOnNormal,
          formulaText
        };
      }

      function getCharAttackMult(charId, attrId) {
        const def = CHARACTERS[charId];
        const c = charStates[charId];
        let bonus = (def.damageMultipliers && def.damageMultipliers[attrId]) || 0;
        if (window.GrimorioCompendium && typeof window.GrimorioCompendium.computeDerivedBonuses === "function") {
          const derived = window.GrimorioCompendium.computeDerivedBonuses(charId);
          bonus = derived.multBonus[attrId] || 0;
        }
        return {
          rank: c.rank,
          multBonus: bonus,
          totalMult: c.rank + bonus
        };
      }

      function formatBaseDamageFormula(charId, attrId, extraBonus = 0) {
        const def = CHARACTERS[charId];
        const attr = def.attributes.find((a) => a.id === attrId);
        if (!attr) return "";
        const { totalMult } = getCharAttackMult(charId, attrId);
        const totalBonus = attr.ability + extraBonus;
        return `(dM × ${totalMult}) + ${totalBonus}`;
      }

      function getCharConditions(charId) {
        const c = charStates[charId];
        const list = [];
        if (c.saude <= -c.saudeMax) {
          list.push({ id: "dead", label: "MORTO", type: "health" });
        } else if (c.saude <= 0) {
          list.push({ id: "unconscious", label: "INCONSCIENTE", type: "health" });
        }

        if (c.focus <= -c.focusMax) {
          list.push({ id: "shattered", label: "ESTILHAÇADO", type: "focus" });
        } else if (c.focus <= 0) {
          list.push({ id: "demoralized", label: "DESMORALIZADO", type: "focus" });
        }
        return list;
      }

      /* ==========================================================================
         3. ESTADO DA APLICAÇÃO & CONEXÃO EM TEMPO REAL (FIREBASE CLOUD SYNC)
         ========================================================================== */
      const cloud = {
        app: null,
        auth: null,
        db: null,
        user: null,
        fs: null,
        pathPrefix: ["mesas", MESA_ID],
        ready: false,
        presenceId: null,
        heartbeatTimer: null,
        presenceRefreshTimer: null,
        initialLogsLoaded: false,
        lastSeenLogId: null
      };

      function createInitialCharState(charId) {
        const def = CHARACTERS[charId];
        return {
          rank: def.rank || 4,
          saude: def.defaultVitals.saude,
          saudeMax: def.defaultVitals.saudeMax,
          focus: def.defaultVitals.focus,
          focusMax: def.defaultVitals.focusMax,
          karma: def.defaultVitals.karma,
          prevSaude: def.defaultVitals.saude,
          prevFocus: def.defaultVitals.focus,
          concentrating: false,
          concentrationPower: def.defaultConcPower,
          concAttr: "vigilance",
          concTN: 10,
          tokenUrl: "",
          powerIds: [...(def.defaultPowerIds || [])],
          traitIds: [...(def.defaultTraitIds || [])],
          tagIds: [...(def.defaultTagIds || [])],
          itemIds: [...(def.defaultItemIds || [])],
          customPowers: [],
          customTraits: [],
          customTags: [],
          customItems: [],
          powerNotes: {},
          rollHistory: [],
          initialSynced: false
        };
      }

      const charStates = {
        loki: createInitialCharState("loki"),
        ciclope: createInitialCharState("ciclope"),
        wanda: createInitialCharState("wanda")
      };

      const state = {
        sessionRole: null, // "player_loki" | "player_ciclope" | "player_wanda" | "gm"
        sessionDisplayName: "",
        selectedLoginRole: "player_loki",
        activeCharId: "loki",
        activeView: "login", // "login" | "menu" | "sheet" | "gm"
        rollMode: "normal",

        onlineUsers: [],
        feedLogs: [],
        feedFilter: "all",

        gmRound: 1,
        gmTurnIndex: 0,
        gmInitiative: [
          { id: "init_loki", name: "Loki Laufeyson", init: 16, hp: 90 },
          { id: "init_ciclope", name: "Ciclope", init: 14, hp: 60 },
          { id: "init_wanda", name: "Feiticeira Escarlate", init: 14, hp: 60 }
        ],
        gmNotes: "",
        pinPlayerLoki: "LOKI",
        pinPlayerCiclope: "CICLOPE",
        pinPlayerWanda: "WANDA",
        pinPlayerSlot4: "HERO4",
        pinPlayerSlot5: "HERO5",
        pinGM: "MESTRE2026",
        sinisterPlots: 0,
        sinisterMax: 4,

        toastTimer: null,
        undoCallback: null,
        notesSaveTimer: null,
        activePopover: null,
        pinnedPopover: false,
        popoverHideTimer: null,
        sheetEditMode: false
      };

      function getActiveCharDef() {
        return CHARACTERS[state.activeCharId] || CHARACTERS.loki;
      }

      function getActiveCharState() {
        return charStates[state.activeCharId] || charStates.loki;
      }

      /* ==========================================================================
         4. REFERÊNCIAS DO DOM
         ========================================================================== */
      const stageScaler = document.getElementById("stageScaler");
      const loginStage = document.getElementById("loginStage");
      const menuStage = document.getElementById("menuStage");
      const sheetStage = document.getElementById("sheetStage");
      const gmStage = document.getElementById("gmStage");
      const mapStage = document.getElementById("mapStage");
      const boardStage = document.getElementById("boardStage");
      const compendiumStage = document.getElementById("compendiumStage");
      const campaignStage = document.getElementById("campaignStage");
      const openMapFab = document.getElementById("openMapFab");
      const openMapFromMenuBtn = document.getElementById("openMapFromMenuBtn");
      const gmOpenMapBtn = document.getElementById("gmOpenMapBtn");
      const openBoardFab = document.getElementById("openBoardFab");
      const openBoardFromMenuBtn = document.getElementById("openBoardFromMenuBtn");
      const gmOpenBoardBtn = document.getElementById("gmOpenBoardBtn");
      const mapOpenBoardBtn = document.getElementById("mapOpenBoardBtn");
      const openCompendiumFromMenuBtn = document.getElementById("openCompendiumFromMenuBtn");
      const gmOpenCompendiumBtn = document.getElementById("gmOpenCompendiumBtn");
      const mapOpenCompendiumBtn = document.getElementById("mapOpenCompendiumBtn");
      const openCompendiumFab = document.getElementById("openCompendiumFab");
      const openCampaignFromMenuBtn = document.getElementById("openCampaignFromMenuBtn");
      const gmOpenCampaignBtn = document.getElementById("gmOpenCampaignBtn");
      const mapOpenCampaignBtn = document.getElementById("mapOpenCampaignBtn");
      const openCampaignFab = document.getElementById("openCampaignFab");
      const sheetKarmaBtn = document.getElementById("sheetKarmaBtn");
      const sheetKarmaVal = document.getElementById("sheetKarmaVal");
      const btnItens = document.getElementById("btnItens");
      const sheetAddPowerBtn = document.getElementById("sheetAddPowerBtn");
      const sheetEditPowersBtn = document.getElementById("sheetEditPowersBtn");
      const sheetGmTokenBtn = document.getElementById("sheetGmTokenBtn");
      const gmTokenLokiInput = document.getElementById("gmTokenLokiInput");
      const gmTokenCiclopeInput = document.getElementById("gmTokenCiclopeInput");
      const gmTokenWandaInput = document.getElementById("gmTokenWandaInput");
      const gmSaveHeroTokensBtn = document.getElementById("gmSaveHeroTokensBtn");
      const modalCard = document.querySelector("#modalBackdrop .modal-card");

      const loginForm = document.getElementById("loginForm");
      const loginNameInput = document.getElementById("loginNameInput");
      const loginPinInput = document.getElementById("loginPinInput");
      const loginErrorMsg = document.getElementById("loginErrorMsg");
      const loginConnDot = document.getElementById("loginConnDot");
      const loginConnText = document.getElementById("loginConnText");
      const loginUserIdDisplay = document.getElementById("loginUserIdDisplay");

      const menuEyebrow = document.getElementById("menuEyebrow");
      const openGmFromMenuBtn = document.getElementById("openGmFromMenuBtn");
      const menuLogoutBtn = document.getElementById("menuLogoutBtn");
      const rosterGrid = document.getElementById("rosterGrid");

      const sessionPill = document.getElementById("sessionPill");
      const sessionDot = document.getElementById("sessionDot");
      const sessionPillText = document.getElementById("sessionPillText");
      const sessionPillLogoutBtn = document.getElementById("sessionPillLogoutBtn");
      const backMenuBtn = document.getElementById("backMenuBtn");
      const openGmFab = document.getElementById("openGmFab");

      const portraitStage = document.getElementById("portraitStage");
      const portraitSvgContainer = document.getElementById("portraitSvgContainer");
      const portraitCustomImg = document.getElementById("portraitCustomImg");
      const sheetFirstName = document.getElementById("sheetFirstName");
      const sheetLastName = document.getElementById("sheetLastName");
      const sheetRankPill = document.getElementById("sheetRankPill");
      const sheetCondBar = document.getElementById("sheetCondBar");
      const attrRowsContainer = document.getElementById("attrRowsContainer");
      const powersContainer = document.getElementById("powersContainer");

      const saudeBox = document.getElementById("saudeBox");
      const focusBox = document.getElementById("focusBox");
      const displaySaude = document.getElementById("displaySaude");
      const displaySaudeMax = document.getElementById("displaySaudeMax");
      const displayFocus = document.getElementById("displayFocus");
      const displayFocusMax = document.getElementById("displayFocusMax");
      const saudeLiquidFill = document.getElementById("saudeLiquidFill");
      const saudeGhostFill = document.getElementById("saudeGhostFill");
      const saudeBottomFill = document.getElementById("saudeBottomFill");
      const focusLiquidFill = document.getElementById("focusLiquidFill");
      const focusGhostFill = document.getElementById("focusGhostFill");
      const focusBottomFill = document.getElementById("focusBottomFill");

      const btnTracos = document.getElementById("btnTracos");
      const btnRotulos = document.getElementById("btnRotulos");
      const btnConcentracao = document.getElementById("btnConcentracao");
      const concBtnLabel = document.getElementById("concBtnLabel");
      const floatingCard = document.getElementById("floatingCard");
      const fcEyebrow = document.getElementById("fcEyebrow");
      const fcTitle = document.getElementById("fcTitle");
      const fcPinBadge = document.getElementById("fcPinBadge");
      const fcCloseBtn = document.getElementById("fcCloseBtn");
      const fcBody = document.getElementById("fcBody");

      // GM Screen DOM
      const gmConnDot = document.getElementById("gmConnDot");
      const gmConnText = document.getElementById("gmConnText");
      const gmRoundNum = document.getElementById("gmRoundNum");
      const gmRoundMinus = document.getElementById("gmRoundMinus");
      const gmRoundPlus = document.getElementById("gmRoundPlus");
      const gmNextTurnBtn = document.getElementById("gmNextTurnBtn");
      const gmBackToMenuBtn = document.getElementById("gmBackToMenuBtn");
      const gmLogoutBtn = document.getElementById("gmLogoutBtn");
      const gmOnlineCountText = document.getElementById("gmOnlineCountText");
      const gmOnlineList = document.getElementById("gmOnlineList");
      const gmPartyList = document.getElementById("gmPartyList");
      const gmFeedList = document.getElementById("gmFeedList");
      const gmClearFeedBtn = document.getElementById("gmClearFeedBtn");
      const gmSecretRollBtn = document.getElementById("gmSecretRollBtn");
      const gmSecretRollResult = document.getElementById("gmSecretRollResult");
      const gmInitNameInput = document.getElementById("gmInitNameInput");
      const gmInitValInput = document.getElementById("gmInitValInput");
      const gmInitHpInput = document.getElementById("gmInitHpInput");
      const gmAddInitBtn = document.getElementById("gmAddInitBtn");
      const gmInitList = document.getElementById("gmInitList");
      const gmNotesTextarea = document.getElementById("gmNotesTextarea");
      const gmPlayerPinInput = document.getElementById("gmPlayerPinInput");
      const gmPinCiclopeInput = document.getElementById("gmPinCiclopeInput");
      const gmPinWandaInput = document.getElementById("gmPinWandaInput");
      const gmPinInput = document.getElementById("gmPinInput");
      const gmSaveAccessBtn = document.getElementById("gmSaveAccessBtn");
      const gmFullUserId = document.getElementById("gmFullUserId");

      const modalBackdrop = document.getElementById("modalBackdrop");
      const modalIconBox = document.getElementById("modalIconBox");
      const modalCategory = document.getElementById("modalCategory");
      const modalTitle = document.getElementById("modalTitle");
      const modalBadges = document.getElementById("modalBadges");
      const modalDesc = document.getElementById("modalDesc");
      const modalCustomArea = document.getElementById("modalCustomArea");
      const modalActions = document.getElementById("modalActions");
      const modalCloseBtn = document.getElementById("modalCloseBtn");

      const toastBox = document.getElementById("toastBox");
      const toastText = document.getElementById("toastText");
      const toastUndoBtn = document.getElementById("toastUndoBtn");

      /* ==========================================================================
         5. ESCALA PROPORCIONAL 16:9 & TOAST
         ========================================================================== */
      function updateStageScale() {
        // Layout nativo 100% tela cheia no PC e responsivo no celular (sem caixa 1280x720 encolhida)
        stageScaler.style.transform = "none";
        stageScaler.style.width = "100%";
        stageScaler.style.height = window.innerWidth <= 820 ? "auto" : "100%";
      }

      function showToast(message, actionFn = null, actionLabel = "Desfazer") {
        toastText.textContent = message;
        state.undoCallback = actionFn;
        toastUndoBtn.textContent = actionLabel;
        toastUndoBtn.classList.toggle("view-hidden", !actionFn);
        toastBox.classList.add("visible");

        if (state.toastTimer) clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => {
          toastBox.classList.remove("visible");
          state.undoCallback = null;
        }, actionFn ? 5200 : 2800);
      }

      toastUndoBtn.addEventListener("click", () => {
        if (typeof state.undoCallback === "function") {
          const fn = state.undoCallback;
          state.undoCallback = null;
          fn();
        }
        toastBox.classList.remove("visible");
      });

      /* ==========================================================================
         6. CARREGAMENTO AUTOMÁTICO DE FUNDO E RETRATOS DA PASTA (SEM EDIÇÃO)
         ========================================================================== */
      function testLocalImage(src) {
        return new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(src);
          img.onerror = () => resolve(null);
          img.src = src;
        });
      }

      async function findFirstLocalImage(list) {
        for (const src of list) {
          const ok = await testLocalImage(src);
          if (ok) return ok;
        }
        return null;
      }

      function applyBackground(url) {
        if (!url) {
          sheetStage.style.backgroundImage = "";
          sheetStage.classList.remove("has-custom-bg");
          return;
        }
        sheetStage.style.backgroundImage = `url("${url}")`;
        sheetStage.classList.add("has-custom-bg");
      }

      function applyPortraitFraming(imgEl, def) {
        if (!imgEl) return;
        const zoom = def && typeof def.portraitZoom === "number" ? def.portraitZoom : 100;
        const posY = def && typeof def.portraitPosY === "number" ? def.portraitPosY : 16;
        if (def && (def.isDynamicSlot || def.hasCustomFraming)) {
          imgEl.style.objectPosition = `50% ${posY}%`;
          imgEl.style.transform = zoom !== 100 ? `scale(${(zoom / 100).toFixed(2)})` : "";
          imgEl.style.transformOrigin = `50% ${posY}%`;
        } else {
          imgEl.style.objectPosition = "";
          imgEl.style.transform = "";
          imgEl.style.transformOrigin = "";
        }
      }

      function applyResolvedPortraitToMenu(charId, url) {
        const menuArt = document.querySelector(`[data-menu-art="${charId}"]`);
        const menuImg = document.querySelector(`[data-menu-img="${charId}"]`);
        if (!menuArt || !menuImg) return;
        if (url) {
          menuImg.src = url;
          applyPortraitFraming(menuImg, CHARACTERS[charId]);
          menuArt.classList.add("has-custom-portrait");
        } else {
          menuImg.removeAttribute("src");
          menuArt.classList.remove("has-custom-portrait");
        }
      }

      function applyResolvedAssetsForSheet(charId) {
        if (resolvedAssets.sheetBg) {
          applyBackground(resolvedAssets.sheetBg);
        } else {
          applyBackground(null);
        }

        const portraitUrl = resolvedAssets.portraits[charId];
        if (portraitUrl) {
          portraitCustomImg.src = portraitUrl;
          applyPortraitFraming(portraitCustomImg, CHARACTERS[charId]);
          portraitStage.classList.add("has-custom-portrait");
        } else {
          portraitCustomImg.removeAttribute("src");
          portraitStage.classList.remove("has-custom-portrait");
        }
      }

      function getPortraitInitial(charId) {
        if (charId === "wanda") return "W";
        const def = CHARACTERS[charId];
        const raw = String((def && def.firstName) || charId || "").trim();
        const clean = raw
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^A-Za-z0-9]/g, "");
        return clean ? clean.charAt(0).toUpperCase() : "H";
      }

      function getAutoPortraitCandidates(charId) {
        const def = CHARACTERS[charId];
        const letter = getPortraitInitial(charId);
        const list = [];
        if (def && def.portraitUrl) {
          const clean = sanitizeTokenUrl(def.portraitUrl);
          if (clean) list.push(clean);
        }
        if (AUTO_ASSETS.portraits[charId]) {
          AUTO_ASSETS.portraits[charId].forEach((p) => list.push(p));
        }
        const exts = ["png", "webp", "jpg", "jpeg"];
        exts.forEach((ext) => {
          list.push(`./Imagem do Personagem (${letter}).${ext}`);
          list.push(`./Imagem do personagem (${letter}).${ext}`);
        });
        return Array.from(new Set(list));
      }

      function applyAllResolvedPortraitsToMenu() {
        CHARACTER_IDS.forEach((charId) => {
          applyResolvedPortraitToMenu(charId, resolvedAssets.portraits[charId] || null);
        });
      }

      async function resolvePortraitForChar(charId) {
        const url = await findFirstLocalImage(getAutoPortraitCandidates(charId));
        resolvedAssets.portraits[charId] = url || null;
        applyResolvedPortraitToMenu(charId, resolvedAssets.portraits[charId]);
        if (state.activeCharId === charId) {
          applyResolvedAssetsForSheet(charId);
        }
        return resolvedAssets.portraits[charId];
      }

      async function autoLoadAssets() {
        const [bgUrl, ...portraitResults] = await Promise.all([
          findFirstLocalImage(AUTO_ASSETS.sheetBackground),
          ...CHARACTER_IDS.map((charId) =>
            findFirstLocalImage(getAutoPortraitCandidates(charId))
          )
        ]);

        resolvedAssets.sheetBg = bgUrl;
        CHARACTER_IDS.forEach((charId, idx) => {
          resolvedAssets.portraits[charId] = portraitResults[idx] || null;
          applyResolvedPortraitToMenu(charId, resolvedAssets.portraits[charId]);
        });

        applyResolvedAssetsForSheet(state.activeCharId);
      }

      /* ==========================================================================
         7. SINCRONIZAÇÃO EM TEMPO REAL & PRESENÇA ONLINE (FIREBASE FIRESTORE)
         ========================================================================== */
      function hasManualFirebaseConfig() {
        return Boolean(
          FIREBASE_CONFIG &&
          typeof FIREBASE_CONFIG.apiKey === "string" &&
          FIREBASE_CONFIG.apiKey.trim().length > 5 &&
          typeof FIREBASE_CONFIG.projectId === "string" &&
          FIREBASE_CONFIG.projectId.trim().length > 2
        );
      }

      function updateConnectionUI(isOnline, uid, customStatus = "", detailText = "") {
        loginConnDot.classList.toggle("local", !isOnline);
        sessionDot.classList.toggle("local", !isOnline);
        gmConnDot.classList.toggle("local", !isOnline);

        if (customStatus) {
          loginConnText.textContent = customStatus;
        } else {
          loginConnText.textContent = isOnline
            ? `Online • Sincronização em Tempo Real (${MESA_ID})`
            : "Modo Local (Offline) • Configure o FIREBASE_CONFIG para conectar online";
        }

        gmConnText.textContent = isOnline ? "ONLINE" : "OFFLINE";

        const uidLabel = detailText
          ? detailText
          : uid
            ? `ID da Sessão: ${uid}`
            : "ID da Sessão: modo local (sem servidor configurado)";
        loginUserIdDisplay.textContent = uidLabel;
        gmFullUserId.textContent = uidLabel;
      }

      function getCloudDoc(...segments) {
        return cloud.fs.doc(cloud.db, ...cloud.pathPrefix, ...segments);
      }

      function getCloudCollection(...segments) {
        return cloud.fs.collection(cloud.db, ...cloud.pathPrefix, ...segments);
      }

      function describeCurrentLocation() {
        if (state.activeView === "login") return "Tela de Login";
        if (state.activeView === "menu") return "Menu";
        if (state.activeView === "gm") return "Escudo do Mestre";
        if (state.activeView === "map") return "Mesa Tática";
        if (state.activeView === "compendium") return "Compêndio";
        if (state.activeView === "campaign") return "Campanha & HQ";
        if (state.activeView === "board") {
          const bName =
            window.GrimorioBoard && typeof window.GrimorioBoard.getActiveBoardName === "function"
              ? window.GrimorioBoard.getActiveBoardName()
              : "Geral";
          return `Mural: ${bName}`;
        }
        if (state.activeView === "sheet") {
          const id = state.activeCharId;
          return id === "wanda" ? "Ficha: Wanda" : `Ficha: ${getActiveCharDef().firstName}`;
        }
        return "No site";
      }

      function describeSessionRole() {
        if (state.sessionRole === "gm") return "Mestre";
        if (state.sessionRole && state.sessionRole.startsWith("player_")) {
          const cid = state.sessionRole.slice(7);
          if (CHARACTERS[cid]) return cid === "wanda" ? "Wanda" : CHARACTERS[cid].firstName;
          if (window.GrimorioCampaign && typeof window.GrimorioCampaign.getPlayerUser === "function") {
            const u = window.GrimorioCampaign.getPlayerUser(cid);
            if (u) return u.playerName;
          }
        }
        return "Visitante";
      }

      function buildPresencePayload() {
        const isLogged = Boolean(state.sessionRole);
        return {
          presenceId: cloud.presenceId || "local_session",
          uid: cloud.user ? cloud.user.uid : "local",
          displayName: isLogged ? state.sessionDisplayName : "Visitante",
          role: state.sessionRole || "visitor",
          roleLabel: describeSessionRole(),
          location: describeCurrentLocation(),
          lastSeen: Date.now()
        };
      }

      async function pushPresenceToCloud() {
        const payload = buildPresencePayload();
        if (!cloud.ready || !cloud.user || !cloud.db || !cloud.fs || !cloud.presenceId) {
          state.onlineUsers = [payload];
          renderGmOnlineUsers();
          return;
        }
        try {
          const ref = getCloudDoc("online_users", cloud.presenceId);
          await cloud.fs.setDoc(ref, payload, { merge: true });
        } catch (err) {
          console.error("Erro ao atualizar presença online:", err);
        }
      }

      function removePresenceBestEffort() {
        if (!cloud.ready || !cloud.user || !cloud.db || !cloud.fs || !cloud.presenceId) return;
        try {
          cloud.fs.deleteDoc(getCloudDoc("online_users", cloud.presenceId));
        } catch (e) {}
      }

      function renderGmOnlineUsers() {
        const now = Date.now();
        const active = state.onlineUsers
          .filter((u) => now - (u.lastSeen || 0) <= 90000)
          .sort((a, b) => {
            if (a.role === "gm" && b.role !== "gm") return -1;
            if (b.role === "gm" && a.role !== "gm") return 1;
            return (b.lastSeen || 0) - (a.lastSeen || 0);
          });

        gmOnlineCountText.textContent =
          active.length === 1 ? "1 conectado" : `${active.length} conectados`;

        gmOnlineList.innerHTML = "";
        if (!active.length) {
          gmOnlineList.innerHTML = `<div style="font-size: 11px; color: var(--text-muted);">Ninguém detectado no momento.</div>`;
          return;
        }

        active.forEach((u) => {
          const isSelf = u.presenceId && u.presenceId === cloud.presenceId;
          const row = document.createElement("div");
          row.className = "gm-online-row";
          const roleSuffix =
            u.role === "visitor" ? "" : ` (${u.roleLabel || ""})`;
          row.innerHTML = `
            <span class="gm-online-user" title="${u.displayName || "Visitante"}${roleSuffix}">
              <span class="conn-dot" style="width: 6px; height: 6px;"></span>
              <span>${u.displayName || "Visitante"}${roleSuffix}${isSelf ? " • você" : ""}</span>
            </span>
            <span class="gm-online-loc">${u.location || "No site"}</span>
          `;
          gmOnlineList.appendChild(row);
        });
      }

      async function pushCharStateToCloud(charId) {
        if (!cloud.ready || !cloud.user || !cloud.db || !cloud.fs) return;
        const c = charStates[charId];
        if (!c) return;
        try {
          const ref = getCloudDoc("characters", charId);
          // OTIMIZAÇÃO SPARK: salva APENAS IDs do compêndio + notas curtas + entradas customizadas (nunca textos longos duplicados)
          await cloud.fs.setDoc(
            ref,
            {
              rank: c.rank,
              saude: c.saude,
              saudeMax: c.saudeMax,
              focus: c.focus,
              focusMax: c.focusMax,
              karma: c.karma,
              concentrating: c.concentrating,
              concentrationPower: c.concentrationPower,
              tokenUrl: sanitizeTokenUrl(c.tokenUrl),
              powerIds: Array.isArray(c.powerIds) ? c.powerIds : [],
              traitIds: Array.isArray(c.traitIds) ? c.traitIds : [],
              tagIds: Array.isArray(c.tagIds) ? c.tagIds : [],
              itemIds: Array.isArray(c.itemIds) ? c.itemIds : [],
              customPowers: Array.isArray(c.customPowers) ? c.customPowers : [],
              customTraits: Array.isArray(c.customTraits) ? c.customTraits : [],
              customTags: Array.isArray(c.customTags) ? c.customTags : [],
              customItems: Array.isArray(c.customItems) ? c.customItems : [],
              powerNotes: c.powerNotes && typeof c.powerNotes === "object" ? c.powerNotes : {},
              updatedBy: state.sessionDisplayName || cloud.user.uid,
              updatedAt: Date.now()
            },
            { merge: true }
          );
        } catch (err) {
          console.error("Erro ao sincronizar ficha:", err);
        }
      }

      async function pushGmStateToCloud() {
        if (!cloud.ready || !cloud.user || !cloud.db || !cloud.fs) return;
        try {
          const ref = getCloudDoc("gm_state", "table_main");
          await cloud.fs.setDoc(
            ref,
            {
              gmRound: state.gmRound,
              gmTurnIndex: state.gmTurnIndex,
              gmInitiativeJson: JSON.stringify(state.gmInitiative),
              gmNotes: state.gmNotes,
              pinPlayerLoki: state.pinPlayerLoki,
              pinPlayerCiclope: state.pinPlayerCiclope,
              pinPlayerWanda: state.pinPlayerWanda,
              pinPlayerSlot4: state.pinPlayerSlot4,
              pinPlayerSlot5: state.pinPlayerSlot5,
              pinGM: state.pinGM,
              sinisterPlots: state.sinisterPlots,
              sinisterMax: state.sinisterMax,
              updatedAt: Date.now()
            },
            { merge: true }
          );
        } catch (err) {
          console.error("Erro ao sincronizar escudo do mestre:", err);
        }
      }

      async function logSessionEvent(type, summary, details = "", explicitActor = null) {
        const actorName =
          explicitActor ||
          (state.sessionRole === "gm" ? "Mestre" : getActiveCharDef().fullName);

        const entry = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type,
          actor: actorName,
          playerName: state.sessionDisplayName || (state.sessionRole === "gm" ? "Mestre" : "Jogador"),
          summary,
          details,
          createdAt: Date.now()
        };

        if (!cloud.ready || !cloud.user || !cloud.db || !cloud.fs) {
          state.feedLogs.unshift(entry);
          if (state.feedLogs.length > 60) state.feedLogs.pop();
          renderGmFeed();
          return;
        }

        try {
          const colRef = getCloudCollection("session_logs");
          await cloud.fs.addDoc(colRef, {
            type: entry.type,
            actor: entry.actor,
            playerName: entry.playerName,
            summary: entry.summary,
            details: entry.details,
            createdAt: entry.createdAt
          });
        } catch (err) {
          console.error("Erro ao enviar evento para o feed:", err);
        }
      }

      async function initCloudSync() {
        try {
          let config = null;
          if (hasManualFirebaseConfig()) {
            if (window.location.protocol === "file:") {
              updateConnectionUI(
                false,
                null,
                "Arquivo local (file://) — acesse pelo link do Netlify ou GitHub Pages",
                "O Firebase bloqueia login em arquivos abertos direto da pasta do PC. Abra pelo endereço https:// publicado."
              );
              return;
            }
            config = FIREBASE_CONFIG;
            cloud.pathPrefix = ["mesas", MESA_ID];
          } else if (typeof __firebase_config !== "undefined" && __firebase_config) {
            config = typeof __firebase_config === "string"
              ? JSON.parse(__firebase_config)
              : __firebase_config;
            const sandboxAppId = typeof __app_id !== "undefined" ? __app_id : "grimorio-rpg-mesa";
            cloud.pathPrefix = ["artifacts", sandboxAppId, "public", "data"];
          } else {
            updateConnectionUI(false, null);
            return;
          }

          const [appMod, authMod, fsMod] = await Promise.all([
            import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js"),
            import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js"),
            import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js")
          ]);

          cloud.app = appMod.initializeApp(config);
          cloud.auth = authMod.getAuth(cloud.app);
          cloud.db = fsMod.getFirestore(cloud.app);
          cloud.fs = fsMod;

          let cred;
          if (!hasManualFirebaseConfig() && typeof __initial_auth_token !== "undefined" && __initial_auth_token) {
            cred = await authMod.signInWithCustomToken(cloud.auth, __initial_auth_token);
          } else {
            cred = await authMod.signInAnonymously(cloud.auth);
          }

          cloud.user = cred.user;
          cloud.presenceId = `${cloud.user.uid}_${Math.random().toString(36).slice(2, 6)}`;
          cloud.ready = true;
          updateConnectionUI(true, cloud.user.uid);
          emitCoreEvent("cloud-ready");

          // Presença online: registra agora, renova a cada 25s e limpa ao fechar a aba
          pushPresenceToCloud();
          if (cloud.heartbeatTimer) clearInterval(cloud.heartbeatTimer);
          cloud.heartbeatTimer = setInterval(pushPresenceToCloud, 25000);

          if (cloud.presenceRefreshTimer) clearInterval(cloud.presenceRefreshTimer);
          cloud.presenceRefreshTimer = setInterval(renderGmOnlineUsers, 15000);

          window.addEventListener("pagehide", removePresenceBestEffort);
          window.addEventListener("beforeunload", removePresenceBestEffort);
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") pushPresenceToCloud();
          });

          // Listener 0: Usuários online no site em tempo real
          const onlineRef = getCloudCollection("online_users");
          fsMod.onSnapshot(
            onlineRef,
            (snap) => {
              const now = Date.now();
              const users = [];
              snap.forEach((docSnap) => {
                const data = { presenceId: docSnap.id, ...docSnap.data() };
                if (state.sessionRole === "gm" && now - (data.lastSeen || 0) > 600000) {
                  fsMod.deleteDoc(getCloudDoc("online_users", docSnap.id)).catch(() => {});
                  return;
                }
                users.push(data);
              });
              state.onlineUsers = users;
              renderGmOnlineUsers();
            },
            (err) => {
              console.error("Erro no listener de presença online:", err);
            }
          );

          // Listener 1: Fichas dos personagens em tempo real (incluindo slots dinâmicos 04 e 05)
          CHARACTER_IDS.forEach((charId) => attachCharCloudListener(charId));

          // Listener 2: Feed de ações ao vivo (ordena em memória para não exigir índices compostos)
          const logsRef = getCloudCollection("session_logs");
          fsMod.onSnapshot(
            logsRef,
            (snap) => {
              const list = [];
              snap.forEach((docSnap) => {
                list.push({ id: docSnap.id, ...docSnap.data() });
              });
              list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
              state.feedLogs = list.slice(0, 60);
              renderGmFeed();

              const newest = state.feedLogs[0];
              if (
                cloud.initialLogsLoaded &&
                newest &&
                newest.id !== cloud.lastSeenLogId &&
                state.sessionRole === "gm" &&
                newest.actor !== "Mestre"
              ) {
                showToast(`${newest.actor}: ${newest.summary}`);
              }
              cloud.lastSeenLogId = newest ? newest.id : null;
              cloud.initialLogsLoaded = true;
            },
            (err) => {
              console.error("Erro no listener do feed:", err);
            }
          );

          // Listener 3: Estado do Escudo do Mestre (Iniciativa, Notas e Chaves)
          const gmRef = getCloudDoc("gm_state", "table_main");
          fsMod.onSnapshot(
            gmRef,
            (snap) => {
              if (!snap.exists()) return;
              const data = snap.data();
              if (typeof data.gmRound === "number") state.gmRound = Math.max(1, data.gmRound);
              if (typeof data.gmTurnIndex === "number") state.gmTurnIndex = Math.max(0, data.gmTurnIndex);
              if (typeof data.gmInitiativeJson === "string") {
                try {
                  const parsed = JSON.parse(data.gmInitiativeJson);
                  if (Array.isArray(parsed)) state.gmInitiative = parsed;
                } catch (e) {}
              }
              if (typeof data.gmNotes === "string" && document.activeElement !== gmNotesTextarea) {
                state.gmNotes = data.gmNotes;
                gmNotesTextarea.value = data.gmNotes;
              }
              if (typeof data.pinPlayerLoki === "string" && data.pinPlayerLoki.trim()) {
                state.pinPlayerLoki = data.pinPlayerLoki.trim();
                if (document.activeElement !== gmPlayerPinInput) gmPlayerPinInput.value = state.pinPlayerLoki;
              }
              if (typeof data.pinPlayerCiclope === "string" && data.pinPlayerCiclope.trim()) {
                state.pinPlayerCiclope = data.pinPlayerCiclope.trim();
                if (document.activeElement !== gmPinCiclopeInput) gmPinCiclopeInput.value = state.pinPlayerCiclope;
              }
              if (typeof data.pinPlayerWanda === "string" && data.pinPlayerWanda.trim()) {
                state.pinPlayerWanda = data.pinPlayerWanda.trim();
                if (document.activeElement !== gmPinWandaInput) gmPinWandaInput.value = state.pinPlayerWanda;
              }
              if (typeof data.pinPlayerSlot4 === "string" && data.pinPlayerSlot4.trim()) {
                state.pinPlayerSlot4 = data.pinPlayerSlot4.trim();
              }
              if (typeof data.pinPlayerSlot5 === "string" && data.pinPlayerSlot5.trim()) {
                state.pinPlayerSlot5 = data.pinPlayerSlot5.trim();
              }
              if (typeof data.pinGM === "string" && data.pinGM.trim()) {
                state.pinGM = data.pinGM.trim();
                if (document.activeElement !== gmPinInput) gmPinInput.value = state.pinGM;
              }
              if (typeof data.sinisterPlots === "number") {
                state.sinisterPlots = Math.max(0, Math.min(12, Math.round(data.sinisterPlots)));
              }
              if (typeof data.sinisterMax === "number") {
                state.sinisterMax = Math.max(1, Math.min(12, Math.round(data.sinisterMax)));
              }
              renderGmInitiative();
              emitCoreEvent("gm-state-sync", { sinisterPlots: state.sinisterPlots, sinisterMax: state.sinisterMax });
            },
            (err) => {
              console.error("Erro no listener do escudo do mestre:", err);
            }
          );
        } catch (err) {
          console.error("Falha ao inicializar nuvem, mantendo modo local:", err);
          const code = (err && err.code) || "";
          const msg = (err && err.message) || String(err || "erro desconhecido");
          let statusMsg = "Erro ao conectar ao Firebase";

          if (code === "auth/operation-not-supported-in-this-environment") {
            statusMsg = "Arquivo local (offline) — use ABRIR_LOCAL_COM_FIREBASE.bat ou o GitHub Pages para sincronizar";
          } else if (
            code === "auth/operation-not-allowed" ||
            code === "auth/admin-restricted-operation" ||
            code === "auth/configuration-not-found"
          ) {
            statusMsg = "Ative o Login Anônimo no Firebase (Authentication → Método de login → Anônimo)";
          } else if (code === "auth/unauthorized-domain") {
            statusMsg = "Adicione o domínio do site em Firebase → Authentication → Domínios autorizados";
          } else if (code === "auth/invalid-api-key") {
            statusMsg = "apiKey inválida em FIREBASE_CONFIG — revise os 6 campos copiados";
          } else if (code === "auth/network-request-failed") {
            statusMsg = "Falha de rede ao falar com o Firebase (verifique internet ou bloqueador de anúncios)";
          }

          updateConnectionUI(false, null, statusMsg, `Detalhe técnico: ${code || msg}`);
        }
      }

      const attachedCharListeners = {};

      function attachCharCloudListener(charId) {
        if (attachedCharListeners[charId] || !cloud.ready || !cloud.db || !cloud.fs) return;
        const c = charStates[charId];
        if (!c) return;
        const fsMod = cloud.fs;
        const charRef = getCloudDoc("characters", charId);
        attachedCharListeners[charId] = fsMod.onSnapshot(
          charRef,
          (snap) => {
            const cur = charStates[charId];
            if (!cur) return;
            if (!snap.exists()) {
              cur.initialSynced = true;
              return;
            }
            const data = snap.data();
            const oldSaude = cur.saude;
            if (typeof data.rank === "number") cur.rank = Math.max(1, Math.min(6, Math.round(data.rank)));
            if (typeof data.saudeMax === "number") cur.saudeMax = Math.max(1, data.saudeMax);
            if (typeof data.focusMax === "number") cur.focusMax = Math.max(1, data.focusMax);
            if (typeof data.saude === "number") cur.saude = Math.max(-cur.saudeMax, data.saude);
            if (typeof data.focus === "number") cur.focus = Math.max(-cur.focusMax, data.focus);
            if (typeof data.karma === "number") cur.karma = Math.max(0, data.karma);
            if (typeof data.concentrating === "boolean") cur.concentrating = data.concentrating;
            if (typeof data.concentrationPower === "string") cur.concentrationPower = data.concentrationPower;
            if (typeof data.tokenUrl === "string") cur.tokenUrl = sanitizeTokenUrl(data.tokenUrl);
            let modularChanged = false;
            if (Array.isArray(data.powerIds)) { cur.powerIds = data.powerIds.filter((x) => typeof x === "string"); modularChanged = true; }
            if (Array.isArray(data.traitIds)) { cur.traitIds = data.traitIds.filter((x) => typeof x === "string"); modularChanged = true; }
            if (Array.isArray(data.tagIds)) { cur.tagIds = data.tagIds.filter((x) => typeof x === "string"); modularChanged = true; }
            if (Array.isArray(data.itemIds)) { cur.itemIds = data.itemIds.filter((x) => typeof x === "string"); modularChanged = true; }
            if (Array.isArray(data.customPowers)) { cur.customPowers = data.customPowers; modularChanged = true; }
            if (Array.isArray(data.customTraits)) { cur.customTraits = data.customTraits; modularChanged = true; }
            if (Array.isArray(data.customTags)) { cur.customTags = data.customTags; modularChanged = true; }
            if (Array.isArray(data.customItems)) { cur.customItems = data.customItems; modularChanged = true; }
            if (data.powerNotes && typeof data.powerNotes === "object") { cur.powerNotes = data.powerNotes; modularChanged = true; }
            if (modularChanged && charId === state.activeCharId) {
              refreshActiveSheetModular();
            }

            const isRemoteDamage =
              cur.initialSynced &&
              cur.saude < oldSaude &&
              charId === state.activeCharId &&
              state.activeView === "sheet" &&
              cur.concentrating &&
              cur.saude > 0;

            if (!cur.initialSynced) {
              cur.prevSaude = cur.saude;
              cur.prevFocus = cur.focus;
              cur.initialSynced = true;
            }

            syncCharUI(charId, false);

            if (isRemoteDamage) {
              const dmg = oldSaude - cur.saude;
              const suggestedTN = Math.max(10, Math.ceil(dmg / 2));
              showToast(
                `Dano recebido (−${dmg}) em Concentração! Realizar teste (NA ${suggestedTN})?`,
                () => {
                  cur.concTN = suggestedTN;
                  openConcentrationModal();
                },
                "Testar Agora"
              );
            }
          },
          (err) => {
            console.error(`Erro no listener da ficha (${charId}):`, err);
            if (err && err.code === "permission-denied") {
              updateConnectionUI(
                false,
                cloud.user ? cloud.user.uid : null,
                "Erro de permissão nas Regras do Firestore",
                "Publique as Regras do Firestore liberando /mesas/{mesaId}/{document=**} para request.auth != null."
              );
            }
          }
        );
      }

      function registerDynamicCharacter(charId, defObj, initialVitals = null) {
        if (!charId || !defObj) return;
        CHARACTERS[charId] = { ...defObj, id: charId, isDynamicSlot: true };
        if (!CHARACTER_IDS.includes(charId)) {
          CHARACTER_IDS.push(charId);
        }
        if (!charStates[charId]) {
          charStates[charId] = createInitialCharState(charId);
        }
        if (initialVitals && typeof initialVitals === "object") {
          const c = charStates[charId];
          if (typeof initialVitals.rank === "number") c.rank = initialVitals.rank;
          if (typeof initialVitals.saudeMax === "number") c.saudeMax = initialVitals.saudeMax;
          if (typeof initialVitals.saude === "number") c.saude = initialVitals.saude;
          if (typeof initialVitals.focusMax === "number") c.focusMax = initialVitals.focusMax;
          if (typeof initialVitals.focus === "number") c.focus = initialVitals.focus;
          if (typeof initialVitals.karma === "number") c.karma = initialVitals.karma;
          if (typeof initialVitals.tokenUrl === "string") c.tokenUrl = sanitizeTokenUrl(initialVitals.tokenUrl);
          if (Array.isArray(initialVitals.powerIds)) c.powerIds = [...initialVitals.powerIds];
          if (Array.isArray(initialVitals.traitIds)) c.traitIds = [...initialVitals.traitIds];
          if (Array.isArray(initialVitals.tagIds)) c.tagIds = [...initialVitals.tagIds];
          if (Array.isArray(initialVitals.itemIds)) c.itemIds = [...initialVitals.itemIds];
        }
        if (defObj.loginPin) {
          if (charId === "slot4") state.pinPlayerSlot4 = String(defObj.loginPin).trim().toUpperCase() || "HERO4";
          if (charId === "slot5") state.pinPlayerSlot5 = String(defObj.loginPin).trim().toUpperCase() || "HERO5";
        }
        attachCharCloudListener(charId);
        buildMenuRoster();
        buildGmPartyCards();
        updateMenuRestrictions();
        syncCharUI(charId, false);
        resolvePortraitForChar(charId);
        if (state.activeCharId === charId && state.activeView === "sheet") {
          renderActiveSheet();
        }
        emitCoreEvent("roster-updated", { charId });
      }

      function unregisterDynamicCharacter(charId) {
        if (["loki", "ciclope", "wanda"].includes(charId)) return;
        const idx = CHARACTER_IDS.indexOf(charId);
        if (idx >= 0) CHARACTER_IDS.splice(idx, 1);
        delete CHARACTERS[charId];
        delete charStates[charId];
        delete resolvedAssets.portraits[charId];
        if (attachedCharListeners[charId]) {
          try { attachedCharListeners[charId](); } catch (e) {}
          delete attachedCharListeners[charId];
        }
        if (state.activeCharId === charId) {
          state.activeCharId = "loki";
          if (state.activeView === "sheet") showView("menu");
        }
        buildMenuRoster();
        buildGmPartyCards();
        updateMenuRestrictions();
        emitCoreEvent("roster-updated", { charId, removed: true });
      }

      function applyHeroOverride(charId, raw, silentRefresh = false) {
        if (!CORE_CHAR_IDS.includes(charId) || !ORIGINAL_CORE_CHARS[charId] || !raw || typeof raw !== "object") return;
        const orig = JSON.parse(JSON.stringify(ORIGINAL_CORE_CHARS[charId]));
        const firstName = String(raw.firstName != null && String(raw.firstName).trim() ? raw.firstName : orig.firstName)
          .trim()
          .toUpperCase()
          .slice(0, 24);
        const lastName = String(raw.lastName != null ? raw.lastName : orig.lastName)
          .trim()
          .toUpperCase()
          .slice(0, 32);
        const fullName = lastName ? `${firstName} (${lastName})` : firstName;
        const rank = Math.max(1, Math.min(6, Number(raw.rank) || orig.rank || 4));
        const origin = raw.origin || orig.origin || "";
        const occupation = raw.occupation || orig.occupation || "";
        const menuSub =
          raw.menuSub && String(raw.menuSub).trim()
            ? String(raw.menuSub).trim().toUpperCase().slice(0, 56)
            : origin || occupation
              ? `${lastName ? lastName + " • " : ""}${origin}${occupation ? " • " + occupation : ""}`.toUpperCase().slice(0, 56)
              : orig.menuSub;

        const rawAttrs = raw.attributes && typeof raw.attributes === "object" ? raw.attributes : null;
        const attributes = orig.attributes.map((a) => {
          const ab = rawAttrs && rawAttrs[a.id] != null ? Math.max(-3, Math.min(9, Number(rawAttrs[a.id]) || 0)) : a.ability;
          return {
            ...a,
            ability: ab,
            defense: 10 + ab,
            nonCombat: ab
          };
        });
        const attrById = (id) => {
          const found = attributes.find((a) => a.id === id);
          return found ? found.ability : 0;
        };
        const shortStats = `C:${attrById("melee")} • A:${attrById("agility")} • R:${attrById("resilience")} • V:${attrById("vigilance")} • E:${attrById("ego")} • L:${attrById("logic")}`;
        const saudeMax = Math.max(10, Number(raw.saudeMax) || Math.max(10, attrById("resilience") * 30));
        const focusMax = Math.max(10, Number(raw.focusMax) || Math.max(10, attrById("vigilance") * 30));

        CHARACTERS[charId] = {
          ...orig,
          firstName,
          lastName,
          fullName,
          gmTitle: firstName,
          menuSub,
          shortStats,
          rank,
          origin,
          occupation,
          portraitUrl: sanitizeTokenUrl(raw.portraitUrl || ""),
          portraitZoom: Math.max(100, Math.min(220, Number(raw.portraitZoom) || 100)),
          portraitPosY: Math.max(0, Math.min(70, Number(raw.portraitPosY != null ? raw.portraitPosY : 16))),
          hasCustomFraming: Boolean(raw.hasCustomFraming),
          hasHeroOverride: true,
          defaultVitals: {
            ...orig.defaultVitals,
            saudeMax,
            focusMax
          },
          attributes
        };

        const c = charStates[charId];
        if (c) {
          c.saudeMax = saudeMax;
          c.focusMax = focusMax;
        }

        resolvePortraitForChar(charId);
        if (!silentRefresh) {
          buildMenuRoster();
          buildGmPartyCards();
          updateMenuRestrictions();
          syncCharUI(charId, false);
          if (state.activeCharId === charId && state.activeView === "sheet") {
            renderActiveSheet();
          }
          emitCoreEvent("roster-updated", { charId, override: true });
        }
      }

      function resetHeroOverride(charId, silentRefresh = false) {
        if (!CORE_CHAR_IDS.includes(charId) || !ORIGINAL_CORE_CHARS[charId]) return;
        if (!CHARACTERS[charId] || !CHARACTERS[charId].hasHeroOverride) return;
        const orig = JSON.parse(JSON.stringify(ORIGINAL_CORE_CHARS[charId]));
        CHARACTERS[charId] = orig;
        const c = charStates[charId];
        if (c) {
          c.rank = orig.rank || 4;
          c.saudeMax = orig.defaultVitals.saudeMax;
          c.focusMax = orig.defaultVitals.focusMax;
        }
        resolvePortraitForChar(charId);
        if (!silentRefresh) {
          buildMenuRoster();
          buildGmPartyCards();
          updateMenuRestrictions();
          syncCharUI(charId, false);
          if (state.activeCharId === charId && state.activeView === "sheet") {
            renderActiveSheet();
          }
          emitCoreEvent("roster-updated", { charId, overrideReset: true });
        }
      }

      /* ==========================================================================
         8. RENDERIZAÇÃO DO MENU PRINCIPAL & MONITOR DO ESCUDO DO MESTRE
         ========================================================================== */
      function buildMenuRoster() {
        rosterGrid.innerHTML = "";
        const pendingUsers =
          window.GrimorioCampaign && typeof window.GrimorioCampaign.getPendingPlayerUsers === "function"
            ? window.GrimorioCampaign.getPendingPlayerUsers()
            : [];
        const totalSlots = Math.max(5, CHARACTER_IDS.length + pendingUsers.length);
        const statusEl = document.getElementById("menuStatusText");
        if (statusEl) statusEl.textContent = `${CHARACTER_IDS.length} / ${totalSlots} FICHAS DISPONÍVEIS`;

        CHARACTER_IDS.forEach((charId) => {
          const def = CHARACTERS[charId];
          const card = document.createElement("article");
          card.className = "roster-card available";
          card.dataset.charId = charId;
          card.setAttribute("role", "button");
          card.setAttribute("tabindex", "0");
          card.setAttribute("aria-label", `Acessar ficha interativa de ${def.fullName}`);

          card.innerHTML = `
            <div class="roster-card-art" data-menu-art="${charId}">
              <div class="roster-status-stack" data-menu-status-stack="${charId}">
                <span class="roster-conc-pill view-hidden" data-menu-conc="${charId}">✦ CONCENTRADO</span>
              </div>
              <span class="roster-card-badge" data-menu-rank="${charId}">RANK ${def.rank}</span>
              <div class="roster-portrait-svg">${getPortraitSvg(charId, "menu-" + charId)}</div>
              <img class="roster-portrait-img" data-menu-img="${charId}" alt="${def.fullName}" />
            </div>
            <div class="roster-card-info">
              <div>
                <h2 class="roster-char-name">${def.firstName}</h2>
                <div class="roster-char-sub">${def.menuSub}</div>
              </div>
              <div class="roster-mini-vitals">
                <div class="roster-mini-stat">
                  <div class="roster-mini-label">
                    <span>SAÚDE</span>
                    <strong data-menu-hp-text="${charId}">${def.defaultVitals.saude}/${def.defaultVitals.saudeMax}</strong>
                  </div>
                  <div class="roster-mini-track">
                    <div class="roster-mini-fill" data-menu-hp-bar="${charId}" style="width: 100%;"></div>
                  </div>
                </div>
                <div class="roster-mini-stat">
                  <div class="roster-mini-label">
                    <span>FOCUS</span>
                    <strong data-menu-fp-text="${charId}">${def.defaultVitals.focus}/${def.defaultVitals.focusMax}</strong>
                  </div>
                  <div class="roster-mini-track">
                    <div class="roster-mini-fill focus-fill" data-menu-fp-bar="${charId}" style="width: 100%;"></div>
                  </div>
                </div>
              </div>
              <div class="roster-cta">
                <span>ACESSAR FICHA</span>
                <span aria-hidden="true">✦</span>
              </div>
            </div>
          `;

          const openCharacter = () => {
            if (card.classList.contains("restricted")) {
              card.classList.remove("shake");
              void card.offsetWidth;
              card.classList.add("shake");
              showToast("Acesso restrito: você só pode abrir a sua própria ficha.");
              return;
            }
            openCharacterSheet(charId);
          };

          card.addEventListener("click", openCharacter);
          card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openCharacter();
            }
          });

          rosterGrid.appendChild(card);
        });

        // Usuários criados pelo Mestre que ainda não montaram sua própria ficha
        const pendingIds = new Set();
        pendingUsers.forEach((u) => {
          if (CHARACTER_IDS.includes(u.id)) return;
          pendingIds.add(u.id);
          const isOwner = state.sessionRole === `player_${u.id}`;
          const isGMNow = state.sessionRole === "gm";
          const canCreate = isOwner || isGMNow;
          const card = document.createElement("article");
          card.className = `roster-card locked${canCreate ? " is-user-ready" : ""}`;
          card.dataset.pendingUser = u.id;
          card.setAttribute("role", "button");
          card.setAttribute("tabindex", "0");
          card.innerHTML = `
            <div class="locked-art-area">
              <div class="locked-emblem" aria-hidden="true">${canCreate ? ICONS.star : ICONS.lock}</div>
              <span class="locked-slot-code">${escapeHtml(u.slotLabel || "NOVO PLAYER")} • ${escapeHtml(u.playerName)}</span>
            </div>
            <div class="locked-info">
              <div class="locked-title">${isOwner ? "+ CRIAR MINHA FICHA" : isGMNow ? "+ CRIAR FICHA" : "AGUARDANDO PLAYER"}</div>
              <div class="locked-desc">${isOwner ? "Clique para montar seu herói d616" : `Reservado para ${escapeHtml(u.playerName)}`}</div>
            </div>
          `;
          const trigger = () => {
            if (canCreate && window.GrimorioCampaign && typeof window.GrimorioCampaign.openHeroWizard === "function") {
              window.GrimorioCampaign.openHeroWizard(u.id);
              return;
            }
            card.classList.remove("shake");
            void card.offsetWidth;
            card.classList.add("shake");
            showToast(`Slot reservado para ${u.playerName} criar a própria ficha.`);
          };
          card.addEventListener("click", trigger);
          card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              trigger();
            }
          });
          rosterGrid.appendChild(card);
        });

        [4, 5].forEach((slotNum) => {
          const sk = `slot${slotNum}`;
          if (CHARACTER_IDS.includes(sk) || pendingIds.has(sk)) return;
          const locked = document.createElement("article");
          locked.className = "roster-card locked";
          locked.dataset.lockedSlot = String(slotNum);
          locked.setAttribute("role", "button");
          locked.setAttribute("tabindex", "0");
          locked.setAttribute("aria-label", `Ficha disponível — Slot 0${slotNum}`);
          const isGMNow = state.sessionRole === "gm";
          locked.innerHTML = `
            <div class="locked-art-area">
              <div class="locked-emblem" aria-hidden="true">${isGMNow ? ICONS.star : ICONS.lock}</div>
              <span class="locked-slot-code">SLOT 0${slotNum} • ${isGMNow ? "LIBERAR" : "SELADO"}</span>
            </div>
            <div class="locked-info">
              <div class="locked-title">${isGMNow ? "+ NOVO PLAYER / HERÓI" : "EM BREVE"}</div>
              <div class="locked-desc">${isGMNow ? "Criar usuário ou montar ficha" : "Personagem em preparação"}</div>
            </div>
          `;
          const triggerLocked = () => {
            if (state.sessionRole === "gm" && window.GrimorioCampaign) {
              if (typeof window.GrimorioCampaign.openSlotChoiceModal === "function") {
                window.GrimorioCampaign.openSlotChoiceModal(slotNum);
                return;
              }
              if (typeof window.GrimorioCampaign.openHeroWizard === "function") {
                window.GrimorioCampaign.openHeroWizard(slotNum);
                return;
              }
            }
            locked.classList.remove("shake");
            void locked.offsetWidth;
            locked.classList.add("shake");
            showToast("Ficha ainda bloqueada — o Mestre pode criar um usuário ou herói neste slot!");
          };
          locked.addEventListener("click", triggerLocked);
          locked.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              triggerLocked();
            }
          });
          rosterGrid.appendChild(locked);
        });

        // Reaplica imediatamente todas as imagens de retrato já resolvidas nos novos cards do Menu!
        applyAllResolvedPortraitsToMenu();
      }

      function buildGmPartyCards() {
        gmPartyList.innerHTML = "";
        const activeBadge = document.getElementById("gmActiveCountBadge");
        if (activeBadge) activeBadge.textContent = `${CHARACTER_IDS.length} / 5 ATIVOS`;

        CHARACTER_IDS.forEach((charId) => {
          const def = CHARACTERS[charId];
          const card = document.createElement("div");
          card.className = "gm-char-card";
          card.dataset.gmChar = charId;

          card.innerHTML = `
            <div class="gm-char-top">
              <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                <div class="gm-token-mini" data-gm-token-mini="${charId}" title="Token configurado no Grid">${def.firstName.slice(0, 2)}</div>
                <div style="min-width:0;">
                  <div class="gm-char-name">${def.gmTitle || def.firstName}</div>
                  <div style="font-size: 10.5px; color: var(--text-muted);">${def.shortStats}</div>
                </div>
              </div>
              <div style="display:flex; gap:5px; flex-shrink:0;">
                <button type="button" class="small-btn" data-gm-edit-slot="${charId}" title="Editar ficha do herói">✎</button>
                <button type="button" class="small-btn" data-gm-token-cfg="${charId}" title="Configurar link do token quadrado no Grid">◼ Token</button>
                <button type="button" class="small-btn" data-gm-open="${charId}">Ficha</button>
              </div>
            </div>

            <div class="gm-cond-badges" data-gm-conds="${charId}"></div>

            <div class="gm-stat-row">
              <span>RANK (MULT. BASE)</span>
              <div style="display: flex; align-items: center; gap: 6px;">
                <button type="button" class="gm-mini-btn" data-gm-rank="${charId}" data-delta="-1" style="width: 24px;">−</button>
                <strong data-gm-rank-val="${charId}">${def.rank}</strong>
                <button type="button" class="gm-mini-btn" data-gm-rank="${charId}" data-delta="1" style="width: 24px;">+</button>
              </div>
            </div>

            <div class="gm-stat-control">
              <div class="gm-stat-row">
                <span>SAÚDE</span>
                <strong data-gm-hp-text="${charId}">${def.defaultVitals.saude} / ${def.defaultVitals.saudeMax}</strong>
              </div>
              <div class="roster-mini-track" style="height: 6px;">
                <div class="roster-mini-fill" data-gm-hp-bar="${charId}" style="width: 100%;"></div>
              </div>
              <div class="gm-mini-btns">
                <button type="button" class="gm-mini-btn" data-gm-vital="saude" data-char="${charId}" data-delta="-10">−10</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="saude" data-char="${charId}" data-delta="-5">−5</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="saude" data-char="${charId}" data-delta="5">+5</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="saude" data-char="${charId}" data-delta="10">+10</button>
              </div>
            </div>

            <div class="gm-stat-control">
              <div class="gm-stat-row">
                <span>FOCUS</span>
                <strong data-gm-fp-text="${charId}">${def.defaultVitals.focus} / ${def.defaultVitals.focusMax}</strong>
              </div>
              <div class="roster-mini-track" style="height: 6px;">
                <div class="roster-mini-fill focus-fill" data-gm-fp-bar="${charId}" style="width: 100%;"></div>
              </div>
              <div class="gm-mini-btns">
                <button type="button" class="gm-mini-btn" data-gm-vital="focus" data-char="${charId}" data-delta="-10">−10</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="focus" data-char="${charId}" data-delta="-5">−5</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="focus" data-char="${charId}" data-delta="5">+5</button>
                <button type="button" class="gm-mini-btn" data-gm-vital="focus" data-char="${charId}" data-delta="10">+10</button>
              </div>
            </div>

            <div class="gm-stat-row" style="padding-top: 2px;">
              <span>KARMA DO PERSONAGEM</span>
              <div style="display: flex; align-items: center; gap: 6px;">
                <button type="button" class="gm-mini-btn" data-gm-karma="${charId}" data-delta="-1" style="width: 24px;">−</button>
                <strong data-gm-karma-val="${charId}">${def.defaultVitals.karma}</strong>
                <button type="button" class="gm-mini-btn" data-gm-karma="${charId}" data-delta="1" style="width: 24px;">+</button>
              </div>
            </div>

            <div class="gm-conc-status" data-gm-conc-box="${charId}">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <strong data-gm-conc-badge="${charId}">Concentração: Inativa</strong>
                <button type="button" class="small-btn view-hidden" data-gm-break-conc="${charId}" style="padding: 3px 7px; font-size: 10px;">Encerrar</button>
              </div>
              <span data-gm-conc-power="${charId}" style="font-size: 11px; color: var(--text-muted);">Nenhum efeito contínuo ativo.</span>
            </div>
          `;

          gmPartyList.appendChild(card);
        });

        [4, 5].forEach((slotNum) => {
          if (CHARACTER_IDS.includes(`slot${slotNum}`)) return;
          const ph = document.createElement("button");
          ph.type = "button";
          ph.className = "gm-slot-placeholder is-creatable";
          ph.innerHTML = `<span>Slot 0${slotNum}</span><span>+ Criar Herói (d616)</span>`;
          ph.addEventListener("click", () => {
            if (window.GrimorioCampaign && typeof window.GrimorioCampaign.openHeroWizard === "function") {
              window.GrimorioCampaign.openHeroWizard(slotNum);
            }
          });
          gmPartyList.appendChild(ph);
        });

        gmPartyList.querySelectorAll("[data-gm-edit-slot]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (window.GrimorioCampaign && typeof window.GrimorioCampaign.openHeroWizard === "function") {
              window.GrimorioCampaign.openHeroWizard(btn.dataset.gmEditSlot);
            }
          });
        });

        gmPartyList.querySelectorAll("[data-gm-open]").forEach((btn) => {
          btn.addEventListener("click", () => {
            openCharacterSheet(btn.dataset.gmOpen);
          });
        });

        gmPartyList.querySelectorAll("[data-gm-token-cfg]").forEach((btn) => {
          btn.addEventListener("click", () => {
            openHeroTokenModal(btn.dataset.gmTokenCfg);
          });
        });

        gmPartyList.querySelectorAll("[data-gm-rank]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const charId = btn.dataset.gmRank;
            const delta = parseInt(btn.dataset.delta, 10) || 0;
            const c = charStates[charId];
            const def = CHARACTERS[charId];
            const nextRank = Math.max(1, Math.min(6, c.rank + delta));
            if (nextRank === c.rank) return;
            c.rank = nextRank;
            syncCharUI(charId, true);
            logSessionEvent(
              "system",
              `Rank de ${def.fullName} ajustado para ${c.rank}`,
              `Multiplicador base de dano atualizado para ×${c.rank}.`,
              "Mestre"
            );
          });
        });

        gmPartyList.querySelectorAll("[data-gm-vital]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const charId = btn.dataset.char;
            const type = btn.dataset.gmVital;
            const delta = parseInt(btn.dataset.delta, 10) || 0;
            const c = charStates[charId];
            const def = CHARACTERS[charId];
            const minBound = type === "saude" ? -c.saudeMax : -c.focusMax;
            const old = c[type];
            c[type] = Math.max(minBound, c[type] + delta);
            const label = type === "saude" ? "SAÚDE" : "FOCUS";
            logSessionEvent(
              "vital",
              `Mestre alterou ${label} de ${def.fullName}: ${old} → ${c[type]} (${delta > 0 ? "+" : ""}${delta})`,
              "Ajuste pelo Escudo do Mestre",
              "Mestre"
            );
            syncCharUI(charId, true);
          });
        });

        gmPartyList.querySelectorAll("[data-gm-karma]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const charId = btn.dataset.gmKarma;
            const delta = parseInt(btn.dataset.delta, 10) || 0;
            const c = charStates[charId];
            const def = CHARACTERS[charId];
            c.karma = Math.max(0, c.karma + delta);
            syncCharUI(charId, true);
            logSessionEvent(
              "vital",
              delta > 0
                ? `${def.fullName} recebeu +1 Karma (Total: ${c.karma})`
                : `Karma de ${def.fullName} ajustado para ${c.karma}`,
              "Alterado pelo Mestre",
              "Mestre"
            );
          });
        });

        gmPartyList.querySelectorAll("[data-gm-break-conc]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const charId = btn.dataset.gmBreakConc;
            const c = charStates[charId];
            const def = CHARACTERS[charId];
            const oldPower = c.concentrationPower;
            c.concentrating = false;
            syncCharUI(charId, true);
            logSessionEvent(
              "concentration",
              `Mestre encerrou a Concentração de ${def.fullName} (${oldPower})`,
              "Encerrado pelo Escudo do Mestre",
              "Mestre"
            );
            showToast(`Concentração de ${def.fullName} encerrada.`);
          });
        });
      }

      /* ==========================================================================
         9. MEDIDORES VIVOS DE SAÚDE/FOCUS + CONDIÇÕES + CONCENTRAÇÃO + SYNC UI
         ========================================================================== */
      function applyVitalGauge(boxEl, liquidEl, ghostEl, bottomEl, current, max, prevVal) {
        const safeMax = Math.max(1, max);
        const pct = Math.max(0, Math.min(100, (current / safeMax) * 100));

        liquidEl.style.height = `${pct}%`;
        ghostEl.style.height = `${pct}%`;
        bottomEl.style.width = `${pct}%`;

        boxEl.classList.remove("state-healthy", "state-critical", "state-empty");
        if (current <= 0) {
          boxEl.classList.add("state-empty");
        } else if (pct <= 25) {
          boxEl.classList.add("state-critical");
        } else {
          boxEl.classList.add("state-healthy");
        }

        if (typeof prevVal === "number" && prevVal !== current) {
          const cls = current < prevVal ? "flash-down" : "flash-up";
          boxEl.classList.remove("flash-down", "flash-up");
          void boxEl.offsetWidth;
          boxEl.classList.add(cls);
        }

        return pct;
      }

      function syncCharUI(charId, shouldPush = true) {
        const c = charStates[charId];
        const def = CHARACTERS[charId];
        if (!c || !def) return;

        const prevSaude = c.prevSaude;
        const prevFocus = c.prevFocus;
        const tookDamage = c.saude < prevSaude;
        const damageAmt = Math.max(0, prevSaude - c.saude);

        // Regra d616: Saúde <= 0 ou Focus <= 0 encerra qualquer Concentração imediatamente
        let autoBrokeConcReason = null;
        if ((c.saude <= 0 || c.focus <= 0) && c.concentrating) {
          c.concentrating = false;
          autoBrokeConcReason = c.saude <= 0 ? "Inconsciente (Saúde ≤ 0)" : "Desmoralizado (Focus ≤ 0)";
        }

        if (shouldPush) {
          if (prevSaude > 0 && c.saude <= 0) {
            logSessionEvent(
              "vital",
              `${def.fullName} ficou ${c.saude <= -c.saudeMax ? "MORTO" : "INCONSCIENTE"} (Saúde: ${c.saude})`,
              c.saude <= -c.saudeMax
                ? "Saúde atingiu −Saúde Máxima."
                : "Defesa à distância cai para 10; ataques corpo a corpo acertam automaticamente.",
              def.fullName
            );
          } else if (prevSaude > -c.saudeMax && c.saude <= -c.saudeMax) {
            logSessionEvent("vital", `${def.fullName} foi MORTO (Saúde: ${c.saude})`, "Saúde atingiu −Saúde Máxima.", def.fullName);
          }

          if (prevFocus > 0 && c.focus <= 0) {
            logSessionEvent(
              "vital",
              `${def.fullName} ficou ${c.focus <= -c.focusMax ? "ESTILHAÇADO" : "DESMORALIZADO"} (Focus: ${c.focus})`,
              c.focus <= -c.focusMax
                ? "Focus atingiu −Focus Máximo (paralisado por estresse/pânico)."
                : "Sofre Trouble em todas as ações até recuperar Focus.",
              def.fullName
            );
          } else if (prevFocus > -c.focusMax && c.focus <= -c.focusMax) {
            logSessionEvent("vital", `${def.fullName} ficou ESTILHAÇADO (Focus: ${c.focus})`, "Focus atingiu −Focus Máximo.", def.fullName);
          }

          if (autoBrokeConcReason) {
            logSessionEvent(
              "concentration",
              `Concentração de ${def.fullName} encerrada automaticamente (${c.concentrationPower})`,
              `Motivo: ${autoBrokeConcReason}.`,
              def.fullName
            );
            showToast(`Concentração encerrada automaticamente: ${autoBrokeConcReason}!`);
          }
        }

        const conditions = getCharConditions(charId);
        const hpPct = Math.max(0, Math.min(100, (c.saude / Math.max(1, c.saudeMax)) * 100));
        const fpPct = Math.max(0, Math.min(100, (c.focus / Math.max(1, c.focusMax)) * 100));

        // Atualiza card do Menu Principal
        const mHpText = document.querySelector(`[data-menu-hp-text="${charId}"]`);
        const mHpBar = document.querySelector(`[data-menu-hp-bar="${charId}"]`);
        const mFpText = document.querySelector(`[data-menu-fp-text="${charId}"]`);
        const mFpBar = document.querySelector(`[data-menu-fp-bar="${charId}"]`);
        const mRank = document.querySelector(`[data-menu-rank="${charId}"]`);
        const mStack = document.querySelector(`[data-menu-status-stack="${charId}"]`);

        if (mHpText) mHpText.textContent = `${c.saude}/${c.saudeMax}`;
        if (mHpBar) mHpBar.style.width = `${hpPct}%`;
        if (mFpText) mFpText.textContent = `${c.focus}/${c.focusMax}`;
        if (mFpBar) mFpBar.style.width = `${fpPct}%`;
        if (mRank) mRank.textContent = `RANK ${c.rank}`;
        if (mStack) {
          mStack.innerHTML = "";
          if (c.concentrating) {
            mStack.innerHTML += `<span class="roster-conc-pill">✦ CONCENTRADO</span>`;
          }
          conditions.forEach((cond) => {
            mStack.innerHTML += `<span class="status-cond-pill is-alert">⚠ ${cond.label}</span>`;
          });
        }

        // Atualiza card do Escudo do Mestre
        const gHpText = document.querySelector(`[data-gm-hp-text="${charId}"]`);
        const gHpBar = document.querySelector(`[data-gm-hp-bar="${charId}"]`);
        const gFpText = document.querySelector(`[data-gm-fp-text="${charId}"]`);
        const gFpBar = document.querySelector(`[data-gm-fp-bar="${charId}"]`);
        const gKarma = document.querySelector(`[data-gm-karma-val="${charId}"]`);
        const gRank = document.querySelector(`[data-gm-rank-val="${charId}"]`);
        const gConds = document.querySelector(`[data-gm-conds="${charId}"]`);
        const gConcBox = document.querySelector(`[data-gm-conc-box="${charId}"]`);
        const gConcBadge = document.querySelector(`[data-gm-conc-badge="${charId}"]`);
        const gConcPower = document.querySelector(`[data-gm-conc-power="${charId}"]`);
        const gBreakBtn = document.querySelector(`[data-gm-break-conc="${charId}"]`);

        if (gHpText) gHpText.textContent = `${c.saude} / ${c.saudeMax}`;
        if (gHpBar) gHpBar.style.width = `${hpPct}%`;
        if (gFpText) gFpText.textContent = `${c.focus} / ${c.focusMax}`;
        if (gFpBar) gFpBar.style.width = `${fpPct}%`;
        if (gKarma) gKarma.textContent = c.karma;
        if (gRank) gRank.textContent = c.rank;
        if (gConds) {
          gConds.innerHTML = "";
          if (c.concentrating) {
            gConds.innerHTML += `<span class="status-cond-pill">✦ CONCENTRADO</span>`;
          }
          conditions.forEach((cond) => {
            gConds.innerHTML += `<span class="status-cond-pill is-alert">⚠ ${cond.label}</span>`;
          });
          gConds.style.display = gConds.innerHTML ? "flex" : "none";
        }
        if (gConcBox) gConcBox.classList.toggle("active", c.concentrating);
        if (gConcBadge) {
          gConcBadge.textContent = c.concentrating
            ? "✦ Concentração: ATIVA"
            : "Concentração: Inativa";
        }
        if (gConcPower) {
          gConcPower.textContent = c.concentrating
            ? `Mantendo: ${c.concentrationPower}`
            : "Nenhum efeito contínuo ativo.";
        }
        if (gBreakBtn) gBreakBtn.classList.toggle("view-hidden", !c.concentrating);

        const gTokenMini = document.querySelector(`[data-gm-token-mini="${charId}"]`);
        if (gTokenMini) {
          if (c.tokenUrl) {
            gTokenMini.innerHTML = `<img src="${escapeHtml(c.tokenUrl)}" alt="" />`;
            gTokenMini.classList.add("has-img");
          } else {
            gTokenMini.textContent = def.firstName.slice(0, 2);
            gTokenMini.classList.remove("has-img");
          }
        }
        const tokInputMap = { loki: gmTokenLokiInput, ciclope: gmTokenCiclopeInput, wanda: gmTokenWandaInput };
        const tokIn = tokInputMap[charId];
        if (tokIn && document.activeElement !== tokIn) {
          tokIn.value = c.tokenUrl || "";
        }

        // Atualiza ficha aberta se for o personagem ativo
        if (charId === state.activeCharId) {
          sheetRankPill.textContent = `RANK ${c.rank}`;
          if (sheetKarmaVal) sheetKarmaVal.textContent = String(c.karma);
          if (sheetKarmaBtn) sheetKarmaBtn.classList.toggle("is-empty", c.karma <= 0);
          displaySaude.textContent = c.saude;
          displaySaudeMax.textContent = `/ ${c.saudeMax}`;
          displayFocus.textContent = c.focus;
          displayFocusMax.textContent = `/ ${c.focusMax}`;

          applyVitalGauge(
            saudeBox,
            saudeLiquidFill,
            saudeGhostFill,
            saudeBottomFill,
            c.saude,
            c.saudeMax,
            prevSaude
          );
          applyVitalGauge(
            focusBox,
            focusLiquidFill,
            focusGhostFill,
            focusBottomFill,
            c.focus,
            c.focusMax,
            prevFocus
          );

          btnConcentracao.classList.toggle("is-active", c.concentrating);
          concBtnLabel.innerHTML = c.concentrating
            ? `CONCENTRADO`
            : `CONCENTRA<span class="cedilha-fix">Ç</span>ÃO`;
          btnConcentracao.title = c.concentrating
            ? `Mantendo Concentração em ${c.concentrationPower} — Clique para testar ou encerrar`
            : "Ativar Concentração ou realizar teste de manutenção";

          sheetCondBar.innerHTML = conditions
            .map((cond) => `<span class="status-cond-pill is-alert">⚠ ${cond.label}</span>`)
            .join("");
        }

        c.prevSaude = c.saude;
        c.prevFocus = c.focus;

        if (shouldPush) {
          pushCharStateToCloud(charId);
          if (window.GrimorioSfx) {
            if (c.saude < prevSaude || c.focus < prevFocus) window.GrimorioSfx.play("damage");
            else if (c.saude > prevSaude || c.focus > prevFocus) window.GrimorioSfx.play("heal");
          }
        }

        if (tookDamage && charId === state.activeCharId && state.activeView === "sheet") {
          sheetStage.classList.remove("is-hit-flash");
          void sheetStage.offsetWidth;
          sheetStage.classList.add("is-hit-flash");
          setTimeout(() => sheetStage.classList.remove("is-hit-flash"), 420);
          if (window.GrimorioComicsBg && typeof window.GrimorioComicsBg.pulse === "function") {
            window.GrimorioComicsBg.pulse("damage");
          }
        }

        emitCoreEvent("char-sync", { charId });

        if (
          shouldPush &&
          tookDamage &&
          !autoBrokeConcReason &&
          c.concentrating &&
          charId === state.activeCharId &&
          state.activeView === "sheet"
        ) {
          const suggestedTN = Math.max(10, Math.ceil(damageAmt / 2));
          showToast(
            `Dano sofrido (−${damageAmt}) em Concentração! Realizar teste (NA ${suggestedTN})?`,
            () => {
              c.concTN = suggestedTN;
              openConcentrationModal();
            },
            "Testar Agora"
          );
        }
      }

      function updateMenuRestrictions() {
        CHARACTER_IDS.forEach((charId) => {
          const card = rosterGrid.querySelector(`.roster-card[data-char-id="${charId}"]`);
          if (!card) return;
          const isRestricted =
            Boolean(state.sessionRole) &&
            state.sessionRole !== "gm" &&
            state.sessionRole !== `player_${charId}`;
          card.classList.toggle("restricted", isRestricted);
        });
      }

      function renderActiveSheet() {
        const def = getActiveCharDef();
        sheetStage.dataset.char = def.id;
        sheetFirstName.textContent = def.firstName;
        sheetLastName.textContent = def.lastName;
        portraitSvgContainer.innerHTML = getPortraitSvg(def.id, "sheet-" + def.id);

        renderAttributes();
        renderPowers();
        syncCharUI(def.id, false);
        applyResolvedAssetsForSheet(def.id);
      }

      function openCharacterSheet(charId) {
        hidePopover(true);
        closeModal();
        state.activeCharId = charId;
        renderActiveSheet();
        showView("sheet");
      }

      /* ==========================================================================
         10. LOGIN & NAVEGAÇÃO ENTRE TELAS (PERMISSÕES JOGADOR VS. MESTRE)
         ========================================================================== */
      function showView(viewName) {
        if (viewName === "gm" && state.sessionRole !== "gm") {
          viewName = state.sessionRole ? "menu" : "login";
        }
        if (!state.sessionRole && viewName !== "login") {
          viewName = "login";
        }

        const prevView = state.activeView;
        state.activeView = viewName;
        if (prevView && prevView !== viewName && window.GrimorioSfx) {
          window.GrimorioSfx.play("view");
        }

        loginStage.classList.toggle("view-hidden", viewName !== "login");
        menuStage.classList.toggle("view-hidden", viewName !== "menu");
        sheetStage.classList.toggle("view-hidden", viewName !== "sheet");
        gmStage.classList.toggle("view-hidden", viewName !== "gm");
        if (mapStage) mapStage.classList.toggle("view-hidden", viewName !== "map");
        if (boardStage) boardStage.classList.toggle("view-hidden", viewName !== "board");
        if (compendiumStage) compendiumStage.classList.toggle("view-hidden", viewName !== "compendium");
        if (campaignStage) campaignStage.classList.toggle("view-hidden", viewName !== "campaign");

        const loggedIn = Boolean(state.sessionRole);
        const isGM = state.sessionRole === "gm";

        sessionPill.classList.toggle("view-hidden", !loggedIn);
        backMenuBtn.classList.toggle("view-hidden", viewName !== "sheet");
        openGmFab.classList.toggle("view-hidden", !(isGM && viewName === "sheet"));
        if (sheetGmTokenBtn) sheetGmTokenBtn.classList.toggle("view-hidden", !(isGM && viewName === "sheet"));
        openGmFromMenuBtn.classList.toggle("view-hidden", !isGM);
        if (openMapFab) openMapFab.classList.toggle("view-hidden", viewName !== "sheet");
        if (openBoardFab) openBoardFab.classList.toggle("view-hidden", viewName !== "sheet");
        if (openCompendiumFab) openCompendiumFab.classList.toggle("view-hidden", viewName !== "sheet");
        if (openCampaignFab) openCampaignFab.classList.toggle("view-hidden", viewName !== "sheet");

        if (loggedIn) {
          const cidFromRole = state.sessionRole.startsWith("player_") ? state.sessionRole.slice(7) : null;
          const roleChar = cidFromRole && CHARACTERS[cidFromRole];
          const dynUser =
            cidFromRole && window.GrimorioCampaign && typeof window.GrimorioCampaign.getPlayerUser === "function"
              ? window.GrimorioCampaign.getPlayerUser(cidFromRole)
              : null;
          const roleLabel = isGM
            ? "⚔ MESTRE"
            : roleChar
              ? `✦ ${(cidFromRole === "wanda" ? "WANDA" : roleChar.firstName).toUpperCase()}`
              : dynUser
                ? `✦ ${dynUser.playerName.toUpperCase()}`
                : "✦ LOKI";
          sessionPillText.textContent = `${roleLabel} • ${state.sessionDisplayName}`;
          menuEyebrow.textContent = isGM
            ? "MODO MESTRE • ACESSO COMPLETO AO GRUPO"
            : "PERFIL DE JOGADOR • ACESSO À SUA FICHA";
          updateMenuRestrictions();
          if (viewName === "menu") {
            buildMenuRoster();
            updateMenuRestrictions();
            CHARACTER_IDS.forEach((id) => syncCharUI(id, false));
          }
        }

        if (viewName !== "sheet") {
          hidePopover(true);
          closeModal();
        }

        pushPresenceToCloud();
        updateStageScale();
        emitCoreEvent("view", { view: viewName });
      }

      function logoutSession() {
        state.sessionRole = null;
        state.sessionDisplayName = "";
        loginPinInput.value = "";
        loginErrorMsg.textContent = "";
        showView("login");
        showToast("Sessão encerrada.");
      }

      const loginRolesGridEl = document.getElementById("loginRolesGrid");
      if (loginRolesGridEl) {
        loginRolesGridEl.addEventListener("click", (e) => {
          const btn = e.target.closest(".role-option-btn:not(:disabled)");
          if (!btn) return;
          state.selectedLoginRole = btn.dataset.role;
          loginRolesGridEl.querySelectorAll(".role-option-btn").forEach((b) => {
            b.classList.toggle("selected", b === btn);
          });
          loginErrorMsg.textContent = "";
          const cid = state.selectedLoginRole.startsWith("player_") ? state.selectedLoginRole.slice(7) : null;
          const cDef = cid && CHARACTERS[cid];
          loginPinInput.placeholder =
            state.selectedLoginRole === "gm"
              ? "Digite a chave do Mestre"
              : cDef
                ? `Digite a chave do jogador (${cDef.firstName})`
                : "Digite a chave de acesso";
        });
      }

      loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const pin = (loginPinInput.value || "").trim().toUpperCase();
        const role = state.selectedLoginRole;
        const dynPin =
          window.GrimorioCampaign && typeof window.GrimorioCampaign.getExpectedPinForRole === "function"
            ? window.GrimorioCampaign.getExpectedPinForRole(role)
            : null;
        const expected = (
          dynPin != null
            ? dynPin
            : role === "gm"
              ? state.pinGM
              : role === "player_ciclope"
                ? state.pinPlayerCiclope
                : role === "player_wanda"
                  ? state.pinPlayerWanda
                  : role === "player_slot4"
                    ? state.pinPlayerSlot4
                    : role === "player_slot5"
                      ? state.pinPlayerSlot5
                      : state.pinPlayerLoki
        ).toUpperCase();

        if (!pin) {
          loginErrorMsg.textContent = "Informe a chave de acesso para entrar.";
          return;
        }
        if (pin !== expected) {
          loginErrorMsg.textContent = "Chave incorreta. Verifique com o Mestre da mesa.";
          return;
        }

        state.sessionRole = role;
        const roleSlotId = role.startsWith("player_") ? role.slice(7) : null;
        const hasSheet = Boolean(roleSlotId && CHARACTERS[roleSlotId]);
        const charId = hasSheet ? roleSlotId : "loki";
        state.activeCharId = charId;
        const charDef = CHARACTERS[charId];
        const dynUser =
          roleSlotId && window.GrimorioCampaign && typeof window.GrimorioCampaign.getPlayerUser === "function"
            ? window.GrimorioCampaign.getPlayerUser(roleSlotId)
            : null;

        state.sessionDisplayName =
          (loginNameInput.value || "").trim() ||
          (role === "gm"
            ? "Mestre"
            : hasSheet
              ? `Jogador (${charId === "wanda" ? "Wanda" : charDef.firstName})`
              : dynUser
                ? dynUser.playerName
                : "Novo Jogador");
        loginErrorMsg.textContent = "";

        renderActiveSheet();
        updateMenuRestrictions();

        logSessionEvent(
          "system",
          `${state.sessionDisplayName} entrou na mesa`,
          role === "gm"
            ? "Conectado como Mestre (Escudo liberado)."
            : hasSheet
              ? `Conectado como Jogador de ${charDef.fullName}.`
              : "Conectado como Novo Jogador — pronto para criar sua ficha d616!",
          role === "gm" ? "Mestre" : hasSheet ? charDef.fullName : state.sessionDisplayName
        );

        showView(role === "gm" ? "gm" : "menu");
        if (role !== "gm" && !hasSheet && roleSlotId && window.GrimorioCampaign && typeof window.GrimorioCampaign.openHeroWizard === "function") {
          showToast(`Bem-vindo, ${state.sessionDisplayName}! Monte sua ficha d616 agora.`);
          setTimeout(() => window.GrimorioCampaign.openHeroWizard(roleSlotId), 180);
        } else {
          showToast(
            role === "gm"
              ? `Bem-vindo, ${state.sessionDisplayName}! Escudo do Mestre liberado.`
              : `Bem-vindo, ${state.sessionDisplayName}! Ficha de ${charDef.fullName} liberada.`
          );
        }
      });

      menuLogoutBtn.addEventListener("click", logoutSession);
      gmLogoutBtn.addEventListener("click", logoutSession);
      sessionPillLogoutBtn.addEventListener("click", logoutSession);
      openGmFromMenuBtn.addEventListener("click", () => showView("gm"));
      openGmFab.addEventListener("click", () => showView("gm"));
      gmBackToMenuBtn.addEventListener("click", () => showView("menu"));
      backMenuBtn.addEventListener("click", () => showView("menu"));
      if (openMapFab) openMapFab.addEventListener("click", () => showView("map"));
      if (openMapFromMenuBtn) openMapFromMenuBtn.addEventListener("click", () => showView("map"));
      if (gmOpenMapBtn) gmOpenMapBtn.addEventListener("click", () => showView("map"));
      if (openBoardFab) openBoardFab.addEventListener("click", () => showView("board"));
      if (openBoardFromMenuBtn) openBoardFromMenuBtn.addEventListener("click", () => showView("board"));
      if (gmOpenBoardBtn) gmOpenBoardBtn.addEventListener("click", () => showView("board"));
      if (mapOpenBoardBtn) mapOpenBoardBtn.addEventListener("click", () => showView("board"));
      const openCmp = (tab = "powers") => {
        if (window.GrimorioCompendium) {
          window.GrimorioCompendium.openCompendium({ tab, charId: state.activeCharId });
        } else {
          showView("compendium");
        }
      };
      if (openCompendiumFromMenuBtn) openCompendiumFromMenuBtn.addEventListener("click", () => openCmp("powers"));
      if (gmOpenCompendiumBtn) gmOpenCompendiumBtn.addEventListener("click", () => openCmp("powers"));
      if (mapOpenCompendiumBtn) mapOpenCompendiumBtn.addEventListener("click", () => openCmp("powers"));
      if (openCompendiumFab) openCompendiumFab.addEventListener("click", () => openCmp("powers"));
      if (openCampaignFromMenuBtn) openCampaignFromMenuBtn.addEventListener("click", () => showView("campaign"));
      if (gmOpenCampaignBtn) gmOpenCampaignBtn.addEventListener("click", () => showView("campaign"));
      if (mapOpenCampaignBtn) mapOpenCampaignBtn.addEventListener("click", () => showView("campaign"));
      if (openCampaignFab) openCampaignFab.addEventListener("click", () => showView("campaign"));
      if (sheetKarmaBtn) sheetKarmaBtn.addEventListener("click", () => openKarmaModal(state.activeCharId));
      if (sheetAddPowerBtn) sheetAddPowerBtn.addEventListener("click", () => openCmp("powers"));
      if (sheetEditPowersBtn) {
        sheetEditPowersBtn.addEventListener("click", () => {
          state.sheetEditMode = !state.sheetEditMode;
          sheetEditPowersBtn.classList.toggle("active", state.sheetEditMode);
          sheetEditPowersBtn.textContent = state.sheetEditMode ? "✓ Concluir" : "✎ Organizar";
          renderPowers();
        });
      }
      if (sheetGmTokenBtn) {
        sheetGmTokenBtn.addEventListener("click", () => {
          if (state.sessionRole !== "gm") return;
          openHeroTokenModal(state.activeCharId);
        });
      }
      if (gmSaveHeroTokensBtn) {
        gmSaveHeroTokensBtn.addEventListener("click", () => {
          if (state.sessionRole !== "gm") return;
          const entries = [
            ["loki", gmTokenLokiInput],
            ["ciclope", gmTokenCiclopeInput],
            ["wanda", gmTokenWandaInput]
          ];
          for (const [cid, inp] of entries) {
            if (!inp) continue;
            const raw = (inp.value || "").trim();
            if (/^(data|blob|javascript):/i.test(raw)) {
              showToast(`Base64 não é permitido em ${CHARACTERS[cid].fullName}. Use link https://... ou ./tokens/...`);
              return;
            }
            charStates[cid].tokenUrl = sanitizeTokenUrl(raw);
            syncCharUI(cid, true);
          }
          showToast("Links dos tokens dos heróis salvos e sincronizados!");
        });
      }

      /* ==========================================================================
         11. CARD FLUTUANTE DE TRAÇOS, RÓTULOS & ITENS (100% Modular)
         ========================================================================== */
      function renderPopoverContent(type) {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const cmp = window.GrimorioCompendium;
        const isTracos = type === "tracos";
        const isItens = type === "itens";
        const cat = isTracos ? "traits" : isItens ? "items" : "tags";
        const items = cmp
          ? cmp.resolveCharList(charId, cat)
          : isTracos
            ? def.traits
            : isItens
              ? []
              : def.tags;
        const canEdit = cmp ? cmp.canEditChar(charId) : false;

        fcEyebrow.textContent = isTracos
          ? `TRAITS • CARACTERÍSTICAS MECÂNICAS (${items.length})`
          : isItens
            ? `EQUIPAMENTOS • ARMAS, ITENS ICÔNICOS & VEÍCULOS (${items.length})`
            : `TAGS • EFEITOS NARRATIVOS & KARMA (${items.length})`;
        fcTitle.innerHTML = isTracos
          ? `TRA<span class="cedilha-fix">Ç</span>OS`
          : isItens
            ? "ITENS"
            : "RÓTULOS";

        fcBody.innerHTML = "";

        if (canEdit && cmp) {
          const bar = document.createElement("div");
          bar.className = "fc-modular-bar";
          bar.innerHTML = `
            <button type="button" class="small-btn accent" data-fc-add-cmp>+ Do Compêndio</button>
            <button type="button" class="small-btn" data-fc-add-custom>+ Criar Custom</button>
          `;
          bar.querySelector("[data-fc-add-cmp]").addEventListener("click", (e) => {
            e.stopPropagation();
            hidePopover(true);
            cmp.openCompendium({ tab: cat, charId });
          });
          bar.querySelector("[data-fc-add-custom]").addEventListener("click", (e) => {
            e.stopPropagation();
            hidePopover(true);
            cmp.openCustomEntryModal(charId, cat);
          });
          fcBody.appendChild(bar);
        }

        if (!items.length) {
          const empty = document.createElement("div");
          empty.className = "fc-empty-msg";
          empty.textContent = isItens
            ? "Nenhum item equipado. Adicione armas, equipamentos ou itens icônicos do Compêndio."
            : "Nenhum registro adicionado nesta seção.";
          fcBody.appendChild(empty);
          return;
        }

        items.forEach((item) => {
          const el = document.createElement("div");
          el.className = `fc-item${item.isTrouble ? " is-trouble" : ""}`;
          const titleHtml = isItens
            ? `${escapeHtml(item.name)}${item.bonus ? ` <span class="fc-item-pt">• ${escapeHtml(item.bonus)}</span>` : ""}`
            : `${escapeHtml(item.en)} <span class="fc-item-pt">(${escapeHtml(item.pt || item.en)})</span>`;
          const badgeText = isItens ? (item.cat || "Item") : (item.tag || "Rótulo");
          const metaLine = isItens && item.range ? `<div class="fc-item-meta">Alcance: <strong>${escapeHtml(item.range)}</strong></div>` : "";
          el.innerHTML = `
            <div class="fc-item-top">
              <div class="fc-item-name">${titleHtml}</div>
              <div style="display:flex; align-items:center; gap:5px;">
                <span class="fc-item-tag">${escapeHtml(badgeText)}</span>
                ${canEdit && cmp && item.id ? `<button type="button" class="fc-rm-btn" data-fc-rm="${escapeHtml(item.id)}" title="Remover da ficha">×</button>` : ""}
              </div>
            </div>
            ${metaLine}
            <p class="fc-item-desc">${escapeHtml(item.desc || "")}</p>
          `;
          const rmBtn = el.querySelector("[data-fc-rm]");
          if (rmBtn && cmp) {
            rmBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              cmp.toggleEntryOnChar(charId, cat, item.id, item.name || item.en);
              renderPopoverContent(type);
            });
          }
          fcBody.appendChild(el);
        });
        fcBody.scrollTop = 0;
      }

      function showPopover(type, pin = false) {
        if (state.popoverHideTimer) {
          clearTimeout(state.popoverHideTimer);
          state.popoverHideTimer = null;
        }
        state.activePopover = type;
        if (pin) state.pinnedPopover = true;

        renderPopoverContent(type);
        floatingCard.classList.add("visible");

        btnTracos.classList.toggle("active", type === "tracos");
        btnRotulos.classList.toggle("active", type === "rotulos");
        if (btnItens) btnItens.classList.toggle("active", type === "itens");
        btnTracos.setAttribute("aria-expanded", String(type === "tracos"));
        btnRotulos.setAttribute("aria-expanded", String(type === "rotulos"));
        if (btnItens) btnItens.setAttribute("aria-expanded", String(type === "itens"));

        fcPinBadge.textContent = state.pinnedPopover ? "Fixado" : "Passe o mouse / Clique";
        fcPinBadge.classList.toggle("pinned", state.pinnedPopover);
      }

      function scheduleHidePopover() {
        if (state.pinnedPopover) return;
        if (state.popoverHideTimer) clearTimeout(state.popoverHideTimer);
        state.popoverHideTimer = setTimeout(() => {
          hidePopover(false);
        }, 180);
      }

      function hidePopover(force = false) {
        if (!force && state.pinnedPopover) return;
        state.activePopover = null;
        state.pinnedPopover = false;
        floatingCard.classList.remove("visible");
        btnTracos.classList.remove("active");
        btnRotulos.classList.remove("active");
        if (btnItens) btnItens.classList.remove("active");
        btnTracos.setAttribute("aria-expanded", "false");
        btnRotulos.setAttribute("aria-expanded", "false");
        if (btnItens) btnItens.setAttribute("aria-expanded", "false");
      }

      [btnTracos, btnRotulos, btnItens].filter(Boolean).forEach((btn) => {
        const type = btn.dataset.popover;
        btn.addEventListener("mouseenter", () => {
          if (!state.pinnedPopover) showPopover(type, false);
        });
        btn.addEventListener("mouseleave", scheduleHidePopover);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state.pinnedPopover && state.activePopover === type) {
            hidePopover(true);
          } else {
            showPopover(type, true);
          }
        });
      });

      floatingCard.addEventListener("mouseenter", () => {
        if (state.popoverHideTimer) {
          clearTimeout(state.popoverHideTimer);
          state.popoverHideTimer = null;
        }
      });
      floatingCard.addEventListener("mouseleave", scheduleHidePopover);
      fcCloseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        hidePopover(true);
      });

      document.addEventListener("click", (e) => {
        if (
          state.activePopover &&
          !floatingCard.contains(e.target) &&
          !btnTracos.contains(e.target) &&
          !btnRotulos.contains(e.target) &&
          !(btnItens && btnItens.contains(e.target))
        ) {
          hidePopover(true);
        }
      });

      /* ==========================================================================
         12. SISTEMA DE ROLAGEM 3D6 & CONCENTRAÇÃO
         ========================================================================== */
      function roll3d6WithMode(bonus, mode, meta = null) {
        let res;
        if (window.GrimorioDice && typeof window.GrimorioDice.rollD616 === "function") {
          res = window.GrimorioDice.rollD616(bonus, mode);
        } else {
          let d1 = Math.floor(Math.random() * 6) + 1;
          let marvel = Math.floor(Math.random() * 6) + 1;
          let d3 = Math.floor(Math.random() * 6) + 1;
          const isFantastic = marvel === 1;
          const isUltimateFantastic = d1 === 6 && marvel === 1 && d3 === 6;
          const marvelScore = isFantastic ? 6 : marvel;
          const total = d1 + marvelScore + d3 + (Number(bonus) || 0);
          res = { d1, marvel, d3, marvelScore, bonus: Number(bonus) || 0, isFantastic, isUltimateFantastic, total, extraNote: "", rerolls: [] };
        }
        if (window.GrimorioSfx) {
          window.GrimorioSfx.play("dice");
          if (res.isFantastic) {
            setTimeout(() => window.GrimorioSfx && window.GrimorioSfx.celebrateFantastic(), 260);
          }
        }
        if (meta && !meta.silent && window.GrimorioDice && typeof window.GrimorioDice.showRollOverlay === "function") {
          window.GrimorioDice.showRollOverlay(res, meta);
        }
        return res;
      }

      function renderDamageCardHtml(dmg, damageLabel = "Saúde", fantasticEffect = "") {
        const cls = dmg.blockedByDR
          ? "damage-result-card is-blocked"
          : dmg.isFantastic
            ? "damage-result-card is-fantastic"
            : "damage-result-card";

        const titleText = dmg.blockedByDR
          ? `DANO DE ${damageLabel.toUpperCase()} • BLOQUEADO`
          : dmg.isFantastic
            ? `★ DANO FANTÁSTICO DE ${damageLabel.toUpperCase()}`
            : `DANO DE ${damageLabel.toUpperCase()} (SE ACERTAR)`;

        const effectHtml =
          dmg.isFantastic && fantasticEffect
            ? `<div class="damage-effect-box"><strong>Efeito Fantástico:</strong> ${fantasticEffect}</div>`
            : "";

        return `
          <div class="${cls}">
            <div class="damage-result-top">
              <span class="damage-result-label">${titleText}</span>
              <span class="damage-result-num">${dmg.finalDamage}</span>
            </div>
            <div class="damage-formula-line">
              Fórmula: <strong>${dmg.formulaText}</strong>
              ${dmg.targetDR > 0 ? ` • DR Alvo: ${dmg.targetDR}` : ""}
              ${dmg.focusDamageBonus > 0 ? ` • Bônus Focus: +${dmg.focusDamageBonus}` : ""}
            </div>
            ${effectHtml}
          </div>
        `;
      }

      function openConcentrationModal() {
        hidePopover(true);
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const c = getActiveCharState();

        const box = document.createElement("div");
        box.className = "roller-box";

        const powerWrap = document.createElement("div");
        powerWrap.className = "vital-input-group";
        powerWrap.innerHTML = `<label>Efeito / Poder Mantido</label>`;
        const powerSelect = document.createElement("select");
        powerSelect.className = "login-input";
        powerSelect.style.padding = "8px 10px";
        powerSelect.style.fontSize = "13px";
        const concOptions =
          window.GrimorioCompendium && typeof window.GrimorioCompendium.computeDerivedBonuses === "function"
            ? window.GrimorioCompendium.computeDerivedBonuses(charId).concPowers
            : def.concentrationOptions;
        concOptions.forEach((opt) => {
          const o = document.createElement("option");
          o.value = opt;
          o.textContent = opt;
          if (opt === c.concentrationPower) o.selected = true;
          powerSelect.appendChild(o);
        });
        powerSelect.addEventListener("change", () => {
          c.concentrationPower = powerSelect.value;
          syncCharUI(charId, true);
        });
        powerWrap.appendChild(powerSelect);
        box.appendChild(powerWrap);

        const configGrid = document.createElement("div");
        configGrid.className = "vital-inputs-grid";

        const attrGroup = document.createElement("div");
        attrGroup.className = "vital-input-group";
        attrGroup.innerHTML = `<label>Atributo do Teste</label>`;
        const attrSelect = document.createElement("select");
        attrSelect.className = "login-input";
        attrSelect.style.padding = "8px 10px";
        attrSelect.style.fontSize = "12.5px";
        ["vigilance", "ego", "resilience"].forEach((attrId) => {
          const a = def.attributes.find((item) => item.id === attrId);
          if (!a) return;
          const o = document.createElement("option");
          o.value = a.id;
          o.textContent = `${a.label} (+${a.ability})`;
          if (a.id === c.concAttr) o.selected = true;
          attrSelect.appendChild(o);
        });
        attrSelect.addEventListener("change", () => {
          c.concAttr = attrSelect.value;
        });
        attrGroup.appendChild(attrSelect);

        const tnGroup = document.createElement("div");
        tnGroup.className = "vital-input-group";
        tnGroup.innerHTML = `<label>Dificuldade (NA / TN)</label>`;
        const tnInput = document.createElement("input");
        tnInput.type = "number";
        tnInput.className = "vital-editor-input";
        tnInput.style.padding = "6px 8px";
        tnInput.value = c.concTN;
        tnInput.min = 1;
        tnInput.addEventListener("input", () => {
          const v = parseInt(tnInput.value, 10);
          if (!isNaN(v)) c.concTN = Math.max(1, v);
        });
        tnGroup.appendChild(tnInput);

        configGrid.appendChild(attrGroup);
        configGrid.appendChild(tnGroup);
        box.appendChild(configGrid);

        const modeRow = document.createElement("div");
        modeRow.className = "roll-mode-row";
        const modes = [
          { id: "trouble", label: "Trouble (Desv.)" },
          { id: "normal", label: "Normal" },
          { id: "edge", label: "Edge (Vant.)" }
        ];
        function updateConcModes() {
          modeRow.innerHTML = "";
          modes.forEach((m) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `mode-pill${state.rollMode === m.id ? " active" : ""}`;
            btn.textContent = m.label;
            btn.addEventListener("click", () => {
              state.rollMode = m.id;
              updateConcModes();
            });
            modeRow.appendChild(btn);
          });
        }
        const concEt =
          window.GrimorioDice && typeof window.GrimorioDice.createEdgeTroubleControl === "function"
            ? window.GrimorioDice.createEdgeTroubleControl()
            : null;
        if (concEt) {
          box.appendChild(concEt.el);
        } else {
          updateConcModes();
          box.appendChild(modeRow);
        }

        const resultArea = document.createElement("div");
        resultArea.className = "roll-result-area";
        resultArea.innerHTML = c.concentrating
          ? `<span class="roll-total-line">Em concentração com <strong>${c.concentrationPower}</strong>. Role abaixo caso sofra dano ou distração.</span>`
          : `<span class="roll-total-line">Concentração inativa. Ative abaixo quando conjurar um poder contínuo.</span>`;
        box.appendChild(resultArea);

        function runConcentrationCheck() {
          const attrObj = def.attributes.find((a) => a.id === c.concAttr) || def.attributes[3];
          const tn = Math.max(1, parseInt(tnInput.value, 10) || 10);
          c.concTN = tn;

          const res = roll3d6WithMode(attrObj.ability, concEt ? concEt.getValue() : state.rollMode, {
            actor: def.fullName,
            title: `Concentração (${attrObj.label})`
          });
          const success = res.total >= tn;

          if (!success && c.concentrating) {
            c.concentrating = false;
            syncCharUI(charId, true);
          }

          const diceHtml =
            window.GrimorioDice && typeof window.GrimorioDice.renderDiceResultHtml === "function"
              ? window.GrimorioDice.renderDiceResultHtml(res, `${attrObj.label} (vs NA ${tn})`)
              : `<div class="dice-row"><div class="die-chip">${res.d1}</div><div class="die-chip marvel-die">${res.isFantastic ? "M" : res.marvel}</div><div class="die-chip">${res.d3}</div></div>
                 <div class="roll-total-line">${attrObj.label}: <strong>${res.total}</strong> vs NA ${tn}</div>`;

          resultArea.innerHTML = `
            ${diceHtml}
            <div class="conc-check-banner ${success ? "success" : "fail"}" style="width: 100%;">
              ${success ? "✦ CONCENTRAÇÃO MANTIDA!" : "✕ CONCENTRAÇÃO PERDIDA! (Desativada)"}
            </div>
          `;

          logSessionEvent(
            "concentration",
            `Teste de Concentração: ${success ? "MANTIDA" : "PERDIDA"} (${res.total} vs NA ${tn})${res.isUltimateFantastic ? " ✦ ULTIMATE!" : res.isFantastic ? " ★ FANTASTIC!" : ""}`,
            `Poder: ${c.concentrationPower} • ${attrObj.label} [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attrObj.ability}${res.extraNote}`,
            def.fullName
          );
        }

        openModal({
          iconHtml: ICONS.focusRing,
          category: "Controle Contínuo",
          title: "CONCENTRAÇÃO",
          badges: [
            { label: "Status", value: c.concentrating ? "ATIVA" : "INATIVA" },
            { label: "Efeito", value: c.concentrationPower }
          ],
          description:
            "Mantenha o estado de Concentração ativo enquanto sustenta poderes contínuos. Se Saúde ou Focus chegar a 0, a Concentração encerra automaticamente.",
          customEl: box,
          actions: [
            {
              label: c.concentrating ? "Encerrar Concentração" : "Ativar Concentração",
              secondary: c.concentrating,
              onClick: () => {
                if (!c.concentrating && (c.saude <= 0 || c.focus <= 0)) {
                  showToast("Não é possível ativar Concentração com Saúde ou Focus em 0 ou menor.");
                  return;
                }
                c.concentrating = !c.concentrating;
                syncCharUI(charId, true);
                logSessionEvent(
                  "concentration",
                  c.concentrating
                    ? `Entrou em Concentração (${c.concentrationPower})`
                    : `Encerrou Concentração (${c.concentrationPower})`,
                  c.concentrating
                    ? "Efeito contínuo ativo na ficha."
                    : "Efeito contínuo finalizado manualmente.",
                  def.fullName
                );
                openConcentrationModal();
              }
            },
            {
              label: "Testar Concentração (3d6)",
              onClick: runConcentrationCheck
            }
          ]
        });
      }

      btnConcentracao.addEventListener("click", openConcentrationModal);

      /* ==========================================================================
         13. RENDERIZAÇÃO DA TABELA DE ATRIBUTOS, PODERES, FEED & INICIATIVA
         ========================================================================== */
      function renderAttributes() {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const derived =
          window.GrimorioCompendium && typeof window.GrimorioCompendium.computeDerivedBonuses === "function"
            ? window.GrimorioCompendium.computeDerivedBonuses(charId)
            : null;
        attrRowsContainer.innerHTML = "";
        def.attributes.forEach((attr) => {
          const nonCombatVal = derived ? attr.ability + (derived.nonCombatBonus[attr.id] || 0) : attr.nonCombat;
          const effAttr = { ...attr, nonCombat: nonCombatVal };
          const row = document.createElement("button");
          row.type = "button";
          row.className = "attr-row";
          row.innerHTML = `
            <div class="attr-cell-main">
              <span class="attr-num">${effAttr.ability}</span>
              <span class="attr-label">${effAttr.label}</span>
            </div>
            <div class="attr-num">${effAttr.defense}</div>
            <div class="attr-num">${effAttr.nonCombat}</div>
          `;
          row.addEventListener("click", () => openAttributeModal(effAttr));
          attrRowsContainer.appendChild(row);
        });
      }

      function renderPowers() {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const cmp = window.GrimorioCompendium;
        const groups = cmp ? cmp.resolveCharPowerGroups(charId) : def.powerGroups;
        const canEdit = cmp ? cmp.canEditChar(charId) : false;

        if (sheetAddPowerBtn) sheetAddPowerBtn.classList.toggle("view-hidden", !canEdit);
        if (sheetEditPowersBtn) {
          sheetEditPowersBtn.classList.toggle("view-hidden", !canEdit);
          if (!canEdit && state.sheetEditMode) state.sheetEditMode = false;
          sheetEditPowersBtn.classList.toggle("active", state.sheetEditMode);
          sheetEditPowersBtn.textContent = state.sheetEditMode ? "✓ Concluir" : "✎ Organizar";
        }

        powersContainer.innerHTML = "";
        if (!groups.length) {
          powersContainer.innerHTML = `<div class="fc-empty-msg" style="padding:18px 10px;">Nenhum poder equipado. Clique em <strong>+ Compêndio</strong> acima para adicionar.</div>`;
          return;
        }

        groups.forEach((group) => {
          const groupEl = document.createElement("div");
          const titleEl = document.createElement("h3");
          titleEl.className = "power-group-title";
          titleEl.textContent = group.title;
          groupEl.appendChild(titleEl);

          const listEl = document.createElement("div");
          listEl.className = "power-list";

          group.powers.forEach((power) => {
            const rowWrap = document.createElement("div");
            rowWrap.className = "power-row-wrap";

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `power-item-btn${power.signature ? " is-signature" : ""}`;
            const costTag = power.cost > 0 ? `<span class="power-mini-cost">${power.cost}F</span>` : "";
            const concTag = power.usesConcentration || power.conc ? `<span class="power-mini-conc" title="Exige Concentração">C</span>` : "";
            const noteTag = power.personalNote ? `<span class="power-mini-note" title="${escapeHtml(power.personalNote)}">•</span>` : "";
            const actShort = (() => {
              const a = String(power.action || "").toLowerCase();
              if (!a) return "";
              if (a.includes("reaç") || a.includes("reac")) return a.includes("padr") ? "Pad/Reaç" : "Reação";
              if (a.includes("mov")) return "Mov.";
              if (a.includes("perm")) return "Perm.";
              if (a.includes("narr")) return "Narr.";
              if (a.includes("padr")) return "Padrão";
              return "";
            })();
            const rngShort = (() => {
              const g = power.grid;
              const rnk = (charStates[charId] && charStates[charId].rank) || 4;
              if (g) {
                const sp = g.rangePerRank ? g.rangePerRank * rnk : g.rangeSpaces || 0;
                if (sp > 0) return `${sp}c`;
                if (g.areaRadiusPerRank || g.areaRadius) return `r${g.areaRadiusPerRank ? g.areaRadiusPerRank * rnk : g.areaRadius}c`;
              }
              return "";
            })();
            const tacStr = [actShort, rngShort].filter(Boolean).join(" · ");
            const tacTag = tacStr ? `<span class="power-mini-tac" title="Resumo tático (Ação · Alcance em casas)">${escapeHtml(tacStr)}</span>` : "";
            btn.innerHTML = `
              <span class="power-icon" aria-hidden="true">${ICONS[power.iconKey || group.iconKey] || ICONS.star}</span>
              <span class="power-item-label">${escapeHtml(power.name)}</span>
              <span class="power-item-chips">${tacTag}${power.signature ? `<span class="power-sig-badge">★</span>` : ""}${concTag}${costTag}${noteTag}</span>
            `;
            btn.addEventListener("click", () => openPowerModal(power, group));
            rowWrap.appendChild(btn);

            if (state.sheetEditMode && canEdit && cmp && power.id) {
              const tools = document.createElement("div");
              tools.className = "power-edit-tools";
              tools.innerHTML = `
                <button type="button" class="pwr-ord-btn" data-dir="-1" title="Mover para cima">↑</button>
                <button type="button" class="pwr-ord-btn" data-dir="1" title="Mover para baixo">↓</button>
                <button type="button" class="pwr-ord-btn is-del" data-del="1" title="Remover poder da ficha">×</button>
              `;
              tools.querySelectorAll("[data-dir]").forEach((b) => {
                b.addEventListener("click", (e) => {
                  e.stopPropagation();
                  cmp.moveEntryOrder(charId, "powers", power.id, Number(b.dataset.dir));
                });
              });
              tools.querySelector("[data-del]").addEventListener("click", (e) => {
                e.stopPropagation();
                cmp.toggleEntryOnChar(charId, "powers", power.id, power.name);
              });
              rowWrap.appendChild(tools);
            }

            listEl.appendChild(rowWrap);
          });

          groupEl.appendChild(listEl);
          powersContainer.appendChild(groupEl);
        });
      }

      function refreshActiveSheetModular() {
        if (!state.activeCharId) return;
        renderAttributes();
        renderPowers();
        if (state.activePopover) renderPopoverContent(state.activePopover);
      }

      function formatLogTime(ts) {
        try {
          const d = new Date(ts || Date.now());
          return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        } catch (e) {
          return "--:--";
        }
      }

      function renderGmFeed() {
        emitCoreEvent("feed");
        gmFeedList.innerHTML = "";
        const filtered =
          state.feedFilter === "all"
            ? state.feedLogs
            : state.feedLogs.filter((l) => l.type === state.feedFilter);

        if (!filtered.length) {
          gmFeedList.innerHTML = `<div style="text-align:center; padding: 28px 10px; font-size: 12px; color: var(--text-muted);">Nenhuma ação registrada neste filtro ainda. Rolagens, danos e alterações das fichas aparecerão aqui ao vivo.</div>`;
          return;
        }

        filtered.forEach((entry) => {
          const card = document.createElement("div");
          card.className = `feed-entry type-${entry.type || "system"}`;
          const combinedText = `${entry.summary || ""} ${entry.details || ""}`;
          const dmgMatch =
            state.sessionRole === "gm" && (entry.type === "roll" || entry.type === "power")
              ? combinedText.match(/(?:Dano(?:\s+Final)?[:\s]+|→\s*|causou\s+)(\d+)\s*(Saúde|Health|HP|Focus|Foco)?/i)
              : null;
          const dmgVal = dmgMatch ? parseInt(dmgMatch[1], 10) : 0;
          const dmgKind = dmgMatch && /focus|foco/i.test(dmgMatch[2] || combinedText) && !/saúde|health|hp/i.test(dmgMatch[2] || "") ? "focus" : "health";

          card.innerHTML = `
            <div class="feed-entry-top">
              <span class="feed-entry-actor">${entry.actor || "Mesa"} • ${entry.playerName || ""}</span>
              <span>${formatLogTime(entry.createdAt)}</span>
            </div>
            <div class="feed-entry-summary">${entry.summary || ""}</div>
            ${entry.details ? `<div class="feed-entry-details">${entry.details}</div>` : ""}
            ${
              dmgVal > 0
                ? `<button type="button" class="small-btn accent feed-apply-dmg-btn" data-feed-dmg="${dmgVal}" data-feed-dtype="${dmgKind}" data-feed-src="${escapeHtml(entry.actor || "Ataque")}">⚡ Aplicar ${dmgVal} ${dmgKind === "focus" ? "Focus" : "Dano"} no Alvo</button>`
                : ""
            }
          `;
          const dmgBtn = card.querySelector("[data-feed-dmg]");
          if (dmgBtn) {
            dmgBtn.addEventListener("click", () => {
              if (window.GrimorioDirector && typeof window.GrimorioDirector.openQuickDamageModal === "function") {
                window.GrimorioDirector.openQuickDamageModal({
                  amount: Number(dmgBtn.dataset.feedDmg) || 0,
                  damageType: dmgBtn.dataset.feedDtype || "health",
                  sourceLabel: dmgBtn.dataset.feedSrc || "Ataque"
                });
              }
            });
          }
          gmFeedList.appendChild(card);
        });
      }

      function renderGmInitiative() {
        emitCoreEvent("initiative");
        if (window.GrimorioDice && typeof window.GrimorioDice.getSortedInitiative === "function") {
          return; // Renderização completa assumida por js/dice_init.js via evento grimorio:initiative
        }
        gmRoundNum.textContent = state.gmRound;
        gmInitList.innerHTML = "";

        const sorted = [...state.gmInitiative].sort((a, b) => (b.init || 0) - (a.init || 0));
        if (!sorted.length) {
          gmInitList.innerHTML = `<div style="font-size: 11.5px; color: var(--text-muted); text-align:center; padding: 14px;">Adicione personagens e inimigos acima.</div>`;
          return;
        }

        const safeIdx = state.gmTurnIndex % sorted.length;
        sorted.forEach((item, idx) => {
          const row = document.createElement("div");
          row.className = `init-item${idx === safeIdx ? " current-turn" : ""}`;
          row.innerHTML = `
            <div style="display:flex; align-items:center; gap:9px; min-width:0;">
              <div class="init-score">${item.init}</div>
              <div style="min-width:0;">
                <div style="font-weight:700; color:#ffffff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.name}</div>
                <div style="font-size:10.5px; color:var(--text-muted);">HP: ${item.hp} ${idx === safeIdx ? "• TURNO ATUAL" : ""}</div>
              </div>
            </div>
            <button type="button" class="small-btn" data-remove-init="${item.id}" style="padding:3px 7px;">×</button>
          `;
          gmInitList.appendChild(row);
        });

        gmInitList.querySelectorAll("[data-remove-init]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.removeInit;
            state.gmInitiative = state.gmInitiative.filter((i) => i.id !== id);
            renderGmInitiative();
            pushGmStateToCloud();
          });
        });
      }

      /* ==========================================================================
         14. MODAIS INTERATIVOS (Atributos + 3d6/Dano, Poderes Ofensivos, Cura, Vitais)
         ========================================================================== */
      function openModal({ iconHtml, category, title, badges = [], description = "", customEl = null, actions = [], wide = false }) {
        if (modalCard) modalCard.classList.toggle("modal-wide", Boolean(wide));
        modalIconBox.innerHTML = iconHtml || ICONS.star;
        modalCategory.textContent = category || "";
        modalTitle.textContent = title || "";

        modalBadges.innerHTML = "";
        badges.forEach((b) => {
          const el = document.createElement("span");
          el.className = "modal-badge";
          el.innerHTML = `${b.label}:<strong>${b.value}</strong>`;
          modalBadges.appendChild(el);
        });
        modalBadges.style.display = badges.length ? "flex" : "none";

        modalDesc.textContent = description;
        modalCustomArea.innerHTML = "";
        if (customEl) modalCustomArea.appendChild(customEl);

        modalActions.innerHTML = "";
        actions.forEach((act) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `action-btn${act.secondary ? " secondary" : ""}`;
          btn.textContent = act.label;
          btn.addEventListener("click", act.onClick);
          modalActions.appendChild(btn);
        });

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "action-btn secondary";
        closeBtn.textContent = "Fechar";
        closeBtn.addEventListener("click", closeModal);
        modalActions.appendChild(closeBtn);

        modalBackdrop.classList.add("open");
        modalBackdrop.setAttribute("aria-hidden", "false");
      }

      function closeModal() {
        modalBackdrop.classList.remove("open");
        modalBackdrop.setAttribute("aria-hidden", "true");
      }

      modalCloseBtn.addEventListener("click", closeModal);
      modalBackdrop.addEventListener("click", (e) => {
        if (e.target === modalBackdrop) closeModal();
      });

      const DEF_NAME_TO_ATTR = {
        "corpo a corpo": "melee",
        melee: "melee",
        agilidade: "agility",
        agility: "agility",
        "resiliência": "resilience",
        resilience: "resilience",
        "vigilância": "vigilance",
        vigilance: "vigilance",
        ego: "ego",
        "lógica": "logic",
        logic: "logic"
      };

      function openKarmaModal(charId) {
        const def = CHARACTERS[charId];
        const c = charStates[charId];
        if (!def || !c) return;
        const canEdit = state.sessionRole === "gm" || state.sessionRole === `player_${charId}`;

        const box = document.createElement("div");
        box.className = "karma-modal-box";
        box.innerHTML = `
          <div class="karma-hero-readout">
            <span class="karma-big-star">✦</span>
            <div>
              <div class="karma-big-val" id="kmVal">${c.karma}</div>
              <div class="karma-big-sub">KARMA DISPONÍVEL (Início por sessão = Rank ${c.rank})</div>
            </div>
          </div>
          <div class="karma-rules-mini">
            • <strong>1 Karma → +1 Edge</strong> em qualquer rolagem sua ou de um aliado.<br />
            • <strong>1 Karma → Recuperação</strong> (recupera Saúde ou Focus: dM × Rank + Bônus).<br />
            • <strong>1 Karma → Atividade de Intervalo</strong> na Sede (HQ) da equipe.
          </div>
          ${
            canEdit
              ? `<div class="karma-btn-grid">
                  <button type="button" class="small-btn accent" id="kmSpendEdge">✦ Gastar 1 Karma (Edge / Ajuda)</button>
                  <button type="button" class="small-btn accent" id="kmRecover">✚ Descanso (1 Karma → Recuperar)</button>
                  <button type="button" class="small-btn" id="kmPlus">+1 Karma (Recompensa)</button>
                  <button type="button" class="small-btn danger" id="kmMinus">−1 Karma</button>
                </div>`
              : `<div class="map-muted">Somente o jogador dono ou o Mestre pode alterar o Karma.</div>`
          }
        `;

        const refreshVal = () => {
          const el = box.querySelector("#kmVal");
          if (el) el.textContent = String(c.karma);
        };

        if (canEdit) {
          box.querySelector("#kmSpendEdge").addEventListener("click", () => {
            if (c.karma < 1) return showToast("Sem Karma disponível!");
            c.karma -= 1;
            syncCharUI(charId, true);
            refreshVal();
            logSessionEvent("vital", `${def.fullName} gastou 1 Karma (+1 Edge / Ajuda Heroica) — Restam ${c.karma}`, "Recurso de Karma (d616)", def.fullName);
            showToast(`−1 Karma usado! Restam ${c.karma}.`);
          });
          box.querySelector("#kmRecover").addEventListener("click", () => {
            if (c.karma < 1) return showToast("Sem Karma disponível!");
            c.karma -= 1;
            const dM = Math.floor(Math.random() * 6) + 1;
            const mScore = dM === 1 ? 6 : dM;
            const resAttr = (def.attributes.find((a) => a.id === "resilience") || { ability: 0 }).ability;
            const vigAttr = (def.attributes.find((a) => a.id === "vigilance") || { ability: 0 }).ability;
            const healHp = Math.max(1, mScore * c.rank + resAttr);
            const healFp = Math.max(1, mScore * c.rank + vigAttr);
            c.saude = Math.min(c.saudeMax, c.saude + healHp);
            c.focus = Math.min(c.focusMax, c.focus + healFp);
            syncCharUI(charId, true);
            refreshVal();
            logSessionEvent(
              "vital",
              `${def.fullName} gastou 1 Karma em Recuperação (+${healHp} Saúde, +${healFp} Focus)`,
              `Dado Marvel: ${dM === 1 ? "M(6)" : dM} × Rank ${c.rank} | Saúde: ${c.saude}/${c.saudeMax} • Focus: ${c.focus}/${c.focusMax}`,
              def.fullName
            );
            showToast(`Recuperado +${healHp} Saúde e +${healFp} Focus! (Restam ${c.karma} Karma)`);
          });
          box.querySelector("#kmPlus").addEventListener("click", () => {
            c.karma += 1;
            syncCharUI(charId, true);
            refreshVal();
            logSessionEvent("vital", `${def.fullName} ganhou +1 Karma (Total: ${c.karma})`, "Ação heroica / Recompensa", state.sessionRole === "gm" ? "Mestre" : def.fullName);
          });
          box.querySelector("#kmMinus").addEventListener("click", () => {
            if (c.karma < 1) return;
            c.karma -= 1;
            syncCharUI(charId, true);
            refreshVal();
          });
        }

        openModal({
          iconHtml: ICONS.star,
          category: `Recurso Heroico • ${def.fullName}`,
          title: "KARMA (d616)",
          description: "Use Karma para virar rolagens críticas, ajudar aliados, recuperar Saúde/Focus ou realizar atividades na Sede.",
          customEl: box,
          actions: []
        });
      }

      function createKarmaRollToggle(charId) {
        const c = charStates[charId];
        const wrap = document.createElement("label");
        wrap.className = "karma-roll-toggle";
        wrap.innerHTML = `
          <input type="checkbox" ${!c || c.karma <= 0 ? "disabled" : ""} />
          <span>✦ Gastar <strong>1 Karma</strong> (+1 Edge nesta rolagem)</span>
          <span class="karma-roll-rem" data-k-rem>Disp: ${c ? c.karma : 0}</span>
        `;
        const chk = wrap.querySelector("input");
        const rem = wrap.querySelector("[data-k-rem]");
        return {
          el: wrap,
          isChecked: () => Boolean(chk.checked && c && c.karma > 0),
          consumeIfChecked: (def) => {
            if (!chk.checked || !c || c.karma <= 0) return false;
            c.karma -= 1;
            chk.checked = false;
            if (rem) rem.textContent = `Disp: ${c.karma}`;
            if (c.karma <= 0) chk.disabled = true;
            syncCharUI(charId, true);
            return true;
          },
          refresh: () => {
            if (rem) rem.textContent = `Disp: ${c ? c.karma : 0}`;
            chk.disabled = !c || c.karma <= 0;
            if (chk.disabled) chk.checked = false;
          }
        };
      }

      function applyKarmaToMode(modeOrOpts, useKarma) {
        if (!useKarma) return modeOrOpts;
        if (typeof modeOrOpts === "object" && modeOrOpts !== null) {
          return {
            edges: Math.min(4, (modeOrOpts.edges || 0) + 1),
            troubles: modeOrOpts.troubles || 0
          };
        }
        if (modeOrOpts === "trouble") return { edges: 1, troubles: 1 };
        if (modeOrOpts === "edge") return { edges: 2, troubles: 0 };
        return { edges: 1, troubles: 0 };
      }

      function createGridTargetPicker({ charId, damageType = "health", vsDefense = "", drInput = null, onTargetChange = null }) {
        const M = window.GrimorioMap;
        const targets = M && typeof M.getTargetOptions === "function" ? M.getTargetOptions(`hero_${charId}`) : [];
        if (!targets.length) return null;

        const defKey = DEF_NAME_TO_ATTR[String(vsDefense || "").trim().toLowerCase()] || null;
        const row = document.createElement("div");
        row.className = "grid-target-picker";
        row.innerHTML = `
          <label class="grid-target-lbl">
            <span>🎯 Alvo no Grid:</span>
            <select class="init-input grid-target-sel">
              <option value="">— Nenhum alvo (DR manual) —</option>
              ${targets
                .map((t) => {
                  const drVal = damageType === "focus" ? t.drFocus : t.drHealth;
                  const dVal = defKey && t.defenses && t.defenses[defKey] != null ? ` • Def ${t.defenses[defKey]}` : "";
                  return `<option value="${escapeHtml(t.id)}">${escapeHtml(t.label)} (DR ${drVal}${dVal})</option>`;
                })
                .join("")}
            </select>
          </label>
        `;
        const sel = row.querySelector("select");

        const getTarget = () => targets.find((t) => t.id === sel.value) || null;
        sel.addEventListener("change", () => {
          const t = getTarget();
          if (t && drInput) {
            drInput.value = String(damageType === "focus" ? t.drFocus : t.drHealth);
          }
          if (typeof onTargetChange === "function") onTargetChange(t);
        });

        return { el: row, getTarget, defKey };
      }

      function appendTargetApplyBox(resultArea, { target, defKey, rollTotal, vsDefense, damage, damageType, attackerName, actionName }) {
        if (!target) return;
        const M = window.GrimorioMap;
        if (!M || typeof M.applyVitalDelta !== "function") return;
        const defVal = defKey && target.defenses && target.defenses[defKey] != null ? target.defenses[defKey] : null;
        const hitStatus =
          defVal != null
            ? rollTotal >= defVal
              ? `<span class="hit-badge is-hit">✓ ACERTOU! (${rollTotal} ≥ Def ${defVal})</span>`
              : `<span class="hit-badge is-miss">✕ ERROU (${rollTotal} &lt; Def ${defVal})</span>`
            : `<span class="hit-badge">Alvo: ${escapeHtml(target.label)}</span>`;

        const dmgLabel = damageType === "focus" ? "Focus" : "Saúde";
        const bar = document.createElement("div");
        bar.className = "grid-apply-bar";
        bar.innerHTML = `
          <div class="grid-apply-info">${hitStatus}</div>
          ${
            damage > 0
              ? `<button type="button" class="small-btn accent" data-apply-grid-dmg>⚔ Aplicar −${damage} ${dmgLabel} em ${escapeHtml(target.label)}</button>`
              : `<span class="map-muted">Dano 0 (bloqueado pela DR)</span>`
          }
        `;
        const btn = bar.querySelector("[data-apply-grid-dmg]");
        if (btn) {
          btn.addEventListener("click", () => {
            M.applyVitalDelta(target.id, damageType, -damage, `${attackerName} (${actionName})`);
            btn.disabled = true;
            btn.textContent = `✓ −${damage} ${dmgLabel} aplicado em ${target.label}`;
            showToast(`Dano de −${damage} ${dmgLabel} aplicado diretamente em ${target.label} no Grid!`);
          });
        }
        resultArea.appendChild(bar);
      }

      function openAttributeModal(attr) {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const c = getActiveCharState();
        const isOffensive = OFFENSIVE_ATTRS.includes(attr.id);
        const multInfo = getCharAttackMult(charId, attr.id);
        let lastRoll = null;

        const roller = document.createElement("div");
        roller.className = "roller-box";

        const modeRow = document.createElement("div");
        modeRow.className = "roll-mode-row";
        const modes = [
          { id: "trouble", label: "Trouble (Desv.)" },
          { id: "normal", label: "Normal" },
          { id: "edge", label: "Edge (Vant.)" }
        ];

        const attrEt =
          window.GrimorioDice && typeof window.GrimorioDice.createEdgeTroubleControl === "function"
            ? window.GrimorioDice.createEdgeTroubleControl()
            : null;
        const modeControlEl = attrEt ? attrEt.el : modeRow;
        const karmaToggle = createKarmaRollToggle(charId);

        let drInput = null;
        let targetPicker = null;
        if (isOffensive) {
          const drRow = document.createElement("div");
          drRow.className = "damage-controls-row";
          drRow.innerHTML = `
            <span>Fórmula base: <strong style="color:var(--accent-bright);">${formatBaseDamageFormula(charId, attr.id)}</strong></span>
            <label class="dr-inline-wrap">
              <span>DR do Alvo:</span>
              <input type="number" class="dr-mini-input" value="0" min="0" max="20" />
            </label>
          `;
          drInput = drRow.querySelector("input");
          drInput.addEventListener("input", () => {
            if (lastRoll) renderRollAndDamage(lastRoll);
          });
          targetPicker = createGridTargetPicker({
            charId,
            damageType: "health",
            vsDefense: attr.id === "melee" ? "Corpo a Corpo" : attr.id === "agility" ? "Agilidade" : attr.id === "ego" ? "Ego" : "Lógica",
            drInput,
            onTargetChange: () => {
              if (lastRoll) renderRollAndDamage(lastRoll);
            }
          });
          roller.appendChild(modeControlEl);
          roller.appendChild(karmaToggle.el);
          if (targetPicker) roller.appendChild(targetPicker.el);
          roller.appendChild(drRow);
        } else {
          roller.appendChild(modeControlEl);
          roller.appendChild(karmaToggle.el);
        }

        const resultArea = document.createElement("div");
        resultArea.className = "roll-result-area";
        resultArea.innerHTML = `<span class="roll-total-line">Clique em <strong>Rolar 3d6 + ${attr.ability}</strong> para testar ${attr.label}.</span>`;

        const historyEl = document.createElement("div");
        historyEl.className = "roll-history";

        function renderHistory() {
          if (!c.rollHistory.length) {
            historyEl.style.display = "none";
            return;
          }
          historyEl.style.display = "flex";
          historyEl.innerHTML =
            `<strong>Últimas rolagens:</strong>` +
            c.rollHistory.slice(0, 3).map((h) => `<span>• ${h}</span>`).join("");
        }

        function updateModeButtons() {
          modeRow.innerHTML = "";
          modes.forEach((m) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `mode-pill${state.rollMode === m.id ? " active" : ""}`;
            btn.textContent = m.label;
            btn.addEventListener("click", () => {
              state.rollMode = m.id;
              updateModeButtons();
            });
            modeRow.appendChild(btn);
          });
        }

        function computeAttrDamage(rollRes) {
          const targetDR = drInput ? Math.max(0, parseInt(drInput.value, 10) || 0) : 0;
          return calculateDamage({
            marvelDie: rollRes.marvel,
            rank: multInfo.rank,
            multBonus: multInfo.multBonus,
            abilityScore: attr.ability,
            focusBoost: 0,
            targetDR,
            halfOnNormal: false
          });
        }

        function renderRollAndDamage(rollRes) {
          let dmgHtml = "";
          let dmg = null;
          if (isOffensive) {
            dmg = computeAttrDamage(rollRes);
            dmgHtml = renderDamageCardHtml(dmg, "Saúde", "");
          }

          const diceHtml =
            window.GrimorioDice && typeof window.GrimorioDice.renderDiceResultHtml === "function"
              ? window.GrimorioDice.renderDiceResultHtml(rollRes, "Acerto")
              : `<div class="dice-row"><div class="die-chip">${rollRes.d1}</div><div class="die-chip marvel-die">${rollRes.isFantastic ? "M" : rollRes.marvel}</div><div class="die-chip">${rollRes.d3}</div></div>
                 <div class="roll-total-line">Acerto (${rollRes.d1}+${rollRes.marvelScore}+${rollRes.d3} + ${attr.ability}): <strong>${rollRes.total}</strong></div>`;

          resultArea.innerHTML = `${diceHtml}${dmgHtml}`;
          if (isOffensive && dmg && targetPicker && targetPicker.getTarget()) {
            appendTargetApplyBox(resultArea, {
              target: targetPicker.getTarget(),
              defKey: targetPicker.defKey,
              rollTotal: rollRes.total,
              vsDefense: attr.label,
              damage: dmg.finalDamage,
              damageType: "health",
              attackerName: def.fullName,
              actionName: attr.label
            });
          }
        }

        function executeRoll() {
          const usedKarma = karmaToggle.consumeIfChecked(def);
          const effMode = applyKarmaToMode(attrEt ? attrEt.getValue() : state.rollMode, usedKarma);
          const res = roll3d6WithMode(
            attr.ability,
            effMode,
            isOffensive ? null : { actor: def.fullName, title: attr.label + (usedKarma ? " (✦ Karma)" : "") }
          );
          if (usedKarma) res.extraNote = (res.extraNote || "") + " • ✦ 1 Karma (+1 Edge)";
          lastRoll = res;
          renderRollAndDamage(res);
          const fantLabel = res.isUltimateFantastic ? " ✦ ULTIMATE FANTASTIC!" : res.isFantastic ? " ★ FANTASTIC!" : "";

          if (isOffensive) {
            const dmg = computeAttrDamage(res);
            if (window.GrimorioDice && typeof window.GrimorioDice.showRollOverlay === "function") {
              window.GrimorioDice.showRollOverlay(res, {
                actor: def.fullName,
                title: attr.label + (usedKarma ? " (✦ Karma)" : ""),
                damageText: `Dano: ${dmg.finalDamage}`
              });
            }
            const summaryLine = `${attr.label}: ${res.total} | Dano: ${dmg.finalDamage} [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attr.ability}${res.extraNote}`;
            c.rollHistory.unshift(summaryLine);
            if (c.rollHistory.length > 6) c.rollHistory.pop();
            renderHistory();

            logSessionEvent(
              "roll",
              `Rolou ${attr.label}: ${res.total}${fantLabel} • Dano: ${dmg.finalDamage}`,
              `Dados: [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attr.ability}${res.extraNote} | Dano de Saúde: ${dmg.finalDamage} | Fórmula: ${dmg.formulaText} | DR alvo: ${dmg.targetDR}`,
              def.fullName
            );
          } else {
            const summaryLine = `${attr.label}: ${res.total} [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attr.ability}${res.extraNote}`;
            c.rollHistory.unshift(summaryLine);
            if (c.rollHistory.length > 6) c.rollHistory.pop();
            renderHistory();

            logSessionEvent(
              "roll",
              `Rolou ${attr.label}: ${res.total}${fantLabel}`,
              `Dados: [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attr.ability}${res.extraNote}`,
              def.fullName
            );
          }
        }

        updateModeButtons();
        renderHistory();
        roller.appendChild(resultArea);
        roller.appendChild(historyEl);

        const badges = [
          { label: "Habilidade", value: `+${attr.ability}` },
          { label: "Defesa", value: attr.defense },
          { label: "Fora de Combate", value: `+${attr.nonCombat}` }
        ];
        if (isOffensive) {
          badges.push({ label: "Dano", value: formatBaseDamageFormula(charId, attr.id) });
        }

        openModal({
          iconHtml: ICONS.dice,
          category: isOffensive ? `Atributo & Dano d616 • Rank ${c.rank}` : "Atributo & Teste 3d6",
          title: attr.label,
          badges,
          description: attr.desc,
          customEl: roller,
          actions: [
            {
              label: isOffensive ? `Atacar / Rolar 3d6 + ${attr.ability}` : `Rolar 3d6 + ${attr.ability}`,
              onClick: executeRoll
            }
          ]
        });
      }

      function openPowerModal(power, group) {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const c = getActiveCharState();
        const cmp = window.GrimorioCompendium;
        const maxFocusPerUse = Math.max(5, (c.rank || 4) * 5);

        function buildPowerExtrasEl() {
          const wrap = document.createElement("div");
          wrap.className = "power-modal-extras";
          if (power.grid && cmp && typeof cmp.formatGridBadges === "function") {
            const html = cmp.formatGridBadges(power, c.rank || 4);
            if (html) {
              const gBox = document.createElement("div");
              gBox.className = "power-grid-box";
              gBox.innerHTML = `<div class="power-grid-box-lbl">INTERAÇÃO TÁTICA NO GRID (1 casa = 1,5 m)</div>${html}`;
              wrap.appendChild(gBox);
            }
          }
          if (power.id && cmp && cmp.canEditChar(charId)) {
            const noteVal = (c.powerNotes && c.powerNotes[power.id]) || "";
            const noteBox = document.createElement("div");
            noteBox.className = "power-note-box";
            noteBox.innerHTML = `
              <label class="power-note-lbl">Nota / Customização pessoal deste poder (salva por ID)</label>
              <div class="power-note-row">
                <input type="text" class="init-input" maxlength="240" placeholder="Ex: Variante visual, lembrete de gatilho ou bônus de cena..." value="${escapeHtml(noteVal)}" />
                <button type="button" class="small-btn">Salvar Nota</button>
              </div>
            `;
            const inp = noteBox.querySelector("input");
            noteBox.querySelector("button").addEventListener("click", () => {
              cmp.setPowerNote(charId, power.id, inp.value);
              renderPowers();
              showToast("Nota do poder salva.");
            });
            wrap.appendChild(noteBox);
          }
          return wrap.childElementCount ? wrap : null;
        }

        function attachGridAction(actionsArr) {
          if (power.grid && window.GrimorioMap && typeof window.GrimorioMap.projectPowerOnGrid === "function") {
            actionsArr.push({
              label: "▦ Projetar no Grid",
              secondary: true,
              onClick: () => {
                closeModal();
                window.GrimorioMap.projectPowerOnGrid({ charId, power });
              }
            });
          }
        }

        /* CASO 1: PODER COM ATAQUE / CÁLCULO DE DANO d616 */
        if (power.attack) {
          const atk = power.attack;
          const attrObj = def.attributes.find((a) => a.id === atk.attr) || def.attributes[0];
          const multInfo = getCharAttackMult(charId, atk.attr);
          let powerMode = atk.defaultMode || "normal";
          let lastRoll = null;
          let lastFocusBoostUsed = 0;

          const box = document.createElement("div");
          box.className = "roller-box";

          const extrasEl = buildPowerExtrasEl();
          if (extrasEl) box.appendChild(extrasEl);

          const modeRow = document.createElement("div");
          modeRow.className = "roll-mode-row";
          const modes = [
            { id: "trouble", label: "Trouble (Desv.)" },
            { id: "normal", label: "Normal" },
            { id: "edge", label: "Edge (Vant.)" }
          ];
          function updatePowerModes() {
            modeRow.innerHTML = "";
            modes.forEach((m) => {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = `mode-pill${powerMode === m.id ? " active" : ""}`;
              btn.textContent = m.label;
              btn.addEventListener("click", () => {
                powerMode = m.id;
                updatePowerModes();
              });
              modeRow.appendChild(btn);
            });
          }
          const powerEt =
            window.GrimorioDice && typeof window.GrimorioDice.createEdgeTroubleControl === "function"
              ? window.GrimorioDice.createEdgeTroubleControl()
              : null;
          if (powerEt) {
            box.appendChild(powerEt.el);
          } else {
            updatePowerModes();
            box.appendChild(modeRow);
          }
          const powerKarmaToggle = createKarmaRollToggle(charId);
          box.appendChild(powerKarmaToggle.el);

          let drInput = null;
          let focusSlider = null;
          let focusBoostLabel = null;
          let formulaPreviewEl = null;
          let powerTargetPicker = null;
          const powerDmgType = atk.damageType === "focus" ? "focus" : "health";

          if (!atk.noDamage) {
            const drRow = document.createElement("div");
            drRow.className = "damage-controls-row";
            drRow.innerHTML = `
              <span>Fórmula: <strong style="color:var(--accent-bright);" data-formula-preview>${formatBaseDamageFormula(charId, atk.attr)}</strong></span>
              <label class="dr-inline-wrap">
                <span>DR do Alvo:</span>
                <input type="number" class="dr-mini-input" value="0" min="0" max="20" />
              </label>
            `;
            formulaPreviewEl = drRow.querySelector("[data-formula-preview]");
            drInput = drRow.querySelector("input");
            drInput.addEventListener("input", () => {
              if (lastRoll) renderAttackResult(lastRoll, lastFocusBoostUsed);
            });
            powerTargetPicker = createGridTargetPicker({
              charId,
              damageType: powerDmgType,
              vsDefense: atk.vsDefense,
              drInput,
              onTargetChange: () => {
                if (lastRoll) renderAttackResult(lastRoll, lastFocusBoostUsed);
              }
            });
            if (powerTargetPicker) box.appendChild(powerTargetPicker.el);
            box.appendChild(drRow);

            if (atk.canBoostWithFocus) {
              const maxExtra = Math.max(0, Math.floor((maxFocusPerUse - (power.cost || 0)) / 2) * 2);
              const boostBox = document.createElement("div");
              boostBox.className = "focus-boost-box";
              boostBox.innerHTML = `
                <div class="focus-boost-top">
                  <span>Amplificar com Focus Extra (+1 dano / 2 Focus • máx. ${maxFocusPerUse} Foco)</span>
                  <strong data-boost-text>0 Focus (+0 dano)</strong>
                </div>
                <input type="range" class="focus-boost-slider" min="0" max="${maxExtra}" step="2" value="0" />
                <div style="font-size: 10.5px; color: var(--text-muted);" data-total-cost-line>
                  Custo total: ${power.cost} Focus (Disponível: ${c.focus} • Limite 5×P: ${maxFocusPerUse})
                </div>
              `;
              focusSlider = boostBox.querySelector("input");
              focusBoostLabel = boostBox.querySelector("[data-boost-text]");
              const totalCostLine = boostBox.querySelector("[data-total-cost-line]");

              const refreshBoostUI = () => {
                const extra = parseInt(focusSlider.value, 10) || 0;
                const bonusDmg = Math.floor(extra / 2);
                focusBoostLabel.textContent = `${extra} Focus (+${bonusDmg} dano)`;
                totalCostLine.textContent = `Custo total: ${power.cost + extra} Focus (Disponível: ${c.focus} • Limite 5×P: ${maxFocusPerUse})`;
                if (formulaPreviewEl) {
                  formulaPreviewEl.textContent = formatBaseDamageFormula(charId, atk.attr, bonusDmg);
                }
              };
              focusSlider.addEventListener("input", refreshBoostUI);
              box.appendChild(boostBox);
            }
          }

          const resultArea = document.createElement("div");
          resultArea.className = "roll-result-area";
          resultArea.innerHTML = `<span class="roll-total-line">Ataque de <strong>${attrObj.label} (+${attrObj.ability})</strong> vs Defesa de <strong>${atk.vsDefense}</strong>.</span>`;
          box.appendChild(resultArea);

          function computePowerDamage(rollRes, focusExtraSpent) {
            const targetDR = drInput ? Math.max(0, parseInt(drInput.value, 10) || 0) : 0;
            return calculateDamage({
              marvelDie: rollRes.marvel,
              rank: multInfo.rank,
              multBonus: multInfo.multBonus,
              abilityScore: attrObj.ability,
              focusBoost: focusExtraSpent,
              targetDR,
              halfOnNormal: Boolean(atk.halfOnNormal)
            });
          }

          function renderAttackResult(rollRes, focusExtraSpent) {
            let dmgBlock = "";
            let dmg = null;
            if (atk.noDamage) {
              if (rollRes.isFantastic && atk.fantasticEffect) {
                dmgBlock = `<div class="damage-effect-box" style="width:100%;"><strong>★ Efeito Fantástico:</strong> ${atk.fantasticEffect}</div>`;
              }
            } else {
              dmg = computePowerDamage(rollRes, focusExtraSpent);
              dmgBlock = renderDamageCardHtml(
                dmg,
                atk.damageLabel || (atk.damageType === "focus" ? "Focus" : "Saúde"),
                atk.fantasticEffect || ""
              );
            }

            const diceHtml =
              window.GrimorioDice && typeof window.GrimorioDice.renderDiceResultHtml === "function"
                ? window.GrimorioDice.renderDiceResultHtml(rollRes, `Acerto vs ${atk.vsDefense}`)
                : `<div class="dice-row"><div class="die-chip">${rollRes.d1}</div><div class="die-chip marvel-die">${rollRes.isFantastic ? "M" : rollRes.marvel}</div><div class="die-chip">${rollRes.d3}</div></div>
                   <div class="roll-total-line">Acerto: <strong>${rollRes.total}</strong> vs Defesa de ${atk.vsDefense}</div>`;

            resultArea.innerHTML = `${diceHtml}${dmgBlock}`;
            if (dmg && powerTargetPicker && powerTargetPicker.getTarget()) {
              appendTargetApplyBox(resultArea, {
                target: powerTargetPicker.getTarget(),
                defKey: powerTargetPicker.defKey,
                rollTotal: rollRes.total,
                vsDefense: atk.vsDefense,
                damage: dmg.finalDamage,
                damageType: powerDmgType,
                attackerName: def.fullName,
                actionName: power.name
              });
            }
          }

          function executePowerAttack() {
            const extraFocus = focusSlider ? parseInt(focusSlider.value, 10) || 0 : 0;
            const totalFocusCost = (power.cost || 0) + extraFocus;

            if (totalFocusCost > 0 && c.focus - totalFocusCost < 1) {
              showToast(`Focus insuficiente (regra d616: não pode gastar voluntariamente abaixo de 1 Foco; disponível: ${c.focus}).`);
              return;
            }

            if (totalFocusCost > 0) {
              c.focus = Math.max(-c.focusMax, c.focus - totalFocusCost);
            }
            if ((power.usesConcentration || power.conc) && c.saude > 0 && c.focus > 0) {
              c.concentrating = true;
              c.concentrationPower = power.name;
            }
            if (totalFocusCost > 0 || power.usesConcentration || power.conc) {
              syncCharUI(charId, true);
            }

            const usedKarma = powerKarmaToggle.consumeIfChecked(def);
            const effMode = applyKarmaToMode(powerEt ? powerEt.getValue() : powerMode, usedKarma);
            const res = roll3d6WithMode(attrObj.ability, effMode);
            if (usedKarma) res.extraNote = (res.extraNote || "") + " • ✦ 1 Karma (+1 Edge)";
            lastRoll = res;
            lastFocusBoostUsed = extraFocus;
            renderAttackResult(res, extraFocus);
            const fantLabel = res.isUltimateFantastic ? " ✦ ULTIMATE FANTASTIC!" : res.isFantastic ? " ★ FANTASTIC!" : "";

            if (atk.noDamage) {
              if (window.GrimorioDice && typeof window.GrimorioDice.showRollOverlay === "function") {
                window.GrimorioDice.showRollOverlay(res, { actor: def.fullName, title: power.name });
              }
              logSessionEvent(
                "roll",
                `${power.name}: Acerto ${res.total} vs ${atk.vsDefense}${fantLabel}`,
                `Dados: [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attrObj.ability}${res.extraNote}${totalFocusCost > 0 ? ` | Custo: −${totalFocusCost} Focus` : ""}${power.usesConcentration || power.conc ? " | Concentração ativa" : ""}${res.isFantastic && atk.fantasticEffect ? ` | Efeito: ${atk.fantasticEffect}` : ""}`,
                def.fullName
              );
            } else {
              const dmg = computePowerDamage(res, extraFocus);
              const dmgKind = atk.damageType === "focus" ? "Focus" : "Saúde";
              if (window.GrimorioDice && typeof window.GrimorioDice.showRollOverlay === "function") {
                window.GrimorioDice.showRollOverlay(res, {
                  actor: def.fullName,
                  title: power.name,
                  damageText: `Dano (${dmgKind}): ${dmg.finalDamage}`
                });
              }
              const effectNote = res.isFantastic && atk.fantasticEffect ? ` | Efeito Fantástico: ${atk.fantasticEffect}` : "";
              const costNote = totalFocusCost > 0 ? ` | Custo: −${totalFocusCost} Focus${extraFocus > 0 ? ` (+${Math.floor(extraFocus / 2)} bônus dano)` : ""}` : "";

              logSessionEvent(
                "roll",
                `${power.name}: Acerto ${res.total} vs ${atk.vsDefense}${fantLabel} • Dano (${dmgKind}): ${dmg.finalDamage}`,
                `Dano de ${dmgKind}: ${dmg.finalDamage} | Fórmula: ${dmg.formulaText} | DR alvo: ${dmg.targetDR} | Dados: [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}] + ${attrObj.ability}${res.extraNote}${costNote}${effectNote}`,
                def.fullName
              );
            }

            if (focusSlider) {
              const costLine = box.querySelector("[data-total-cost-line]");
              if (costLine) {
                costLine.textContent = `Custo total: ${power.cost + extraFocus} Focus (Disponível: ${c.focus} • Limite 5×P: ${maxFocusPerUse})`;
              }
            }
          }

          const badges = [
            { label: "Custo Base", value: power.costText || (power.cost > 0 ? `${power.cost} Focus` : "0 Focus") },
            { label: "Ação", value: power.action || "Padrão" },
            { label: "Ataque", value: `${attrObj.label} (+${attrObj.ability}) vs ${atk.vsDefense}` }
          ];
          if (power.pre && power.pre !== "Nenhum") {
            badges.push({ label: "Pré-req.", value: power.pre });
          }
          if (!atk.noDamage) {
            badges.push({
              label: atk.halfOnNormal ? "Dano (½ normal)" : atk.damageType === "focus" ? "Dano de Focus" : "Dano Base",
              value: formatBaseDamageFormula(charId, atk.attr)
            });
          }
          if (power.range) badges.push({ label: "Alcance", value: power.range });

          const atkActions = [
            {
              label: atk.noDamage ? "Rolar Ataque Tático (3d6)" : "Atacar & Calcular Dano (3d6)",
              onClick: executePowerAttack
            }
          ];
          attachGridAction(atkActions);

          openModal({
            iconHtml: ICONS[power.iconKey || group.iconKey] || ICONS.star,
            category: `${group.title} • Rank ${c.rank}`,
            title: power.name,
            badges,
            description: power.desc,
            customEl: box,
            actions: atkActions
          });
          return;
        }

        /* CASO 2: DO THIS ALL DAY (Mín. 5 Foco, Máx. 5×P → Recupera 2 Saúde por 1 Foco) */
        if (power.recovery) {
          const ratio = power.recovery.ratioHealthPerFocus || 2;
          const minFocus = power.recovery.minFocus || 5;
          const box = document.createElement("div");
          box.className = "vital-editor";

          const extrasEl = buildPowerExtrasEl();
          if (extrasEl) box.appendChild(extrasEl);

          const quickRow = document.createElement("div");
          quickRow.className = "vital-quick-btns";
          quickRow.style.gridTemplateColumns = "repeat(4, 1fr)";

          const inputGroup = document.createElement("div");
          inputGroup.className = "vital-input-group";
          inputGroup.innerHTML = `<label>Focus a Gastar (Mín: ${minFocus} • Máx 5×P: ${maxFocusPerUse} • Disp: ${c.focus})</label>`;
          const spendInput = document.createElement("input");
          spendInput.type = "number";
          spendInput.className = "vital-editor-input";
          spendInput.min = minFocus;
          spendInput.max = Math.min(maxFocusPerUse, Math.max(minFocus, c.focus - 1));
          spendInput.value = Math.min(power.recovery.defaultFocusSpend || 10, maxFocusPerUse);
          inputGroup.appendChild(spendInput);

          const previewEl = document.createElement("div");
          previewEl.className = "damage-result-card";

          function updateRecoveryPreview() {
            const spend = Math.max(minFocus, Math.min(maxFocusPerUse, parseInt(spendInput.value, 10) || minFocus));
            const rawHeal = spend * ratio;
            const targetSaude = Math.min(c.saudeMax, c.saude + rawHeal);
            const actualHeal = Math.max(0, targetSaude - c.saude);
            previewEl.innerHTML = `
              <div class="damage-result-top">
                <span class="damage-result-label">RECUPERAÇÃO DE SAÚDE (2:1 FOCUS)</span>
                <span class="damage-result-num">+${actualHeal}</span>
              </div>
              <div class="damage-formula-line">
                Gastar <strong>${spend} Focus</strong> → Cura bruta: +${rawHeal} • Saúde: <strong>${c.saude} → ${targetSaude}</strong> (Máx: ${c.saudeMax})
              </div>
            `;
          }

          [5, 10, 15, 20].filter((v) => v >= minFocus && v <= maxFocusPerUse).forEach((val) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "quick-btn";
            btn.textContent = `${val} Focus`;
            btn.addEventListener("click", () => {
              spendInput.value = val;
              updateRecoveryPreview();
            });
            quickRow.appendChild(btn);
          });

          spendInput.addEventListener("input", updateRecoveryPreview);
          box.appendChild(quickRow);
          box.appendChild(inputGroup);
          box.appendChild(previewEl);
          updateRecoveryPreview();

          openModal({
            iconHtml: ICONS[power.iconKey || group.iconKey] || ICONS.star,
            category: group.title,
            title: power.name,
            badges: [
              { label: "Taxa", value: "2 Saúde / 1 Focus" },
              { label: "Custo", value: `${minFocus}–${maxFocusPerUse} Focus` },
              { label: "Ação", value: power.action || "Padrão" }
            ],
            description: power.desc,
            customEl: box,
            actions: [
              {
                label: "Recuperar Saúde (2:1 Focus)",
                onClick: () => {
                  const spend = parseInt(spendInput.value, 10) || 0;
                  if (spend < minFocus || spend > maxFocusPerUse) {
                    showToast(`Informe entre ${minFocus} e ${maxFocusPerUse} Focus (limite 5×P).`);
                    return;
                  }
                  if (c.focus - spend < 1) {
                    showToast(`Focus insuficiente (não pode cair abaixo de 1 Foco voluntariamente).`);
                    return;
                  }
                  const oldSaude = c.saude;
                  const oldFocus = c.focus;
                  const healAmt = spend * ratio;
                  c.focus = Math.max(-c.focusMax, c.focus - spend);
                  c.saude = Math.min(c.saudeMax, c.saude + healAmt);
                  const recovered = c.saude - oldSaude;
                  syncCharUI(charId, true);
                  closeModal();

                  logSessionEvent(
                    "power",
                    `Usou ${power.name} (−${spend} Focus → +${recovered} Saúde)`,
                    `Saúde: ${oldSaude} → ${c.saude} | Focus: ${oldFocus} → ${c.focus}`,
                    def.fullName
                  );
                  showToast(`${power.name}: +${recovered} Saúde (−${spend} Focus).`, () => {
                    c.saude = oldSaude;
                    c.focus = oldFocus;
                    syncCharUI(charId, true);
                  });
                }
              }
            ]
          });
          return;
        }

        /* CASO 3: HEALING HANDS (Oficial: Mín. 10 Foco, Máx. 5×P → 1 Saúde por 1 Foco gasto) */
        if (power.healing) {
          const minFocus = power.healing.minFocus || 10;
          const box = document.createElement("div");
          box.className = "vital-editor";

          const extrasEl = buildPowerExtrasEl();
          if (extrasEl) box.appendChild(extrasEl);

          const grid = document.createElement("div");
          grid.className = "vital-inputs-grid";

          const amtGroup = document.createElement("div");
          amtGroup.className = "vital-input-group";
          amtGroup.innerHTML = `<label>Foco a Gastar = Saúde Curada (Mín ${minFocus} • Máx ${maxFocusPerUse})</label>`;
          const amtInput = document.createElement("input");
          amtInput.type = "number";
          amtInput.className = "vital-editor-input";
          amtInput.min = minFocus;
          amtInput.max = maxFocusPerUse;
          amtInput.value = Math.max(minFocus, Math.min(maxFocusPerUse, power.healing.defaultAmount || minFocus));
          amtGroup.appendChild(amtInput);

          const tgtGroup = document.createElement("div");
          tgtGroup.className = "vital-input-group";
          tgtGroup.innerHTML = `<label>Alvo da Cura (Toque)</label>`;
          const tgtSelect = document.createElement("select");
          tgtSelect.className = "login-input";
          tgtSelect.style.padding = "9px 10px";
          tgtSelect.style.fontSize = "12.5px";
          tgtSelect.innerHTML = `
            <option value="ally">Aliado tocado (anunciar no Feed)</option>
            <option value="self">Em si mesmo (aplicar na Saúde)</option>
          `;
          tgtGroup.appendChild(tgtSelect);

          grid.appendChild(amtGroup);
          grid.appendChild(tgtGroup);
          box.appendChild(grid);

          const healActions = [
            {
              label: "Conjurar Cura (1:1 Focus)",
              onClick: () => {
                const spendVal = parseInt(amtInput.value, 10) || 0;
                if (spendVal < minFocus || spendVal > maxFocusPerUse) {
                  showToast(`Healing Hands exige entre ${minFocus} e ${maxFocusPerUse} Focus.`);
                  return;
                }
                if (c.focus - spendVal < 1) {
                  showToast(`Focus insuficiente (disponível: ${c.focus}; não pode cair abaixo de 1 Foco).`);
                  return;
                }
                const oldFocus = c.focus;
                const oldSaude = c.saude;
                c.focus = Math.max(-c.focusMax, c.focus - spendVal);

                const isSelf = tgtSelect.value === "self";
                if (isSelf) {
                  c.saude = Math.min(c.saudeMax, c.saude + spendVal);
                }
                syncCharUI(charId, true);
                closeModal();

                logSessionEvent(
                  "power",
                  isSelf
                    ? `Usou ${power.name} em si mesmo (+${c.saude - oldSaude} Saúde, −${spendVal} Focus)`
                    : `Usou ${power.name} em aliado (+${spendVal} Saúde, −${spendVal} Focus)`,
                  isSelf
                    ? `Saúde: ${oldSaude} → ${c.saude} | Focus: ${oldFocus} → ${c.focus}`
                    : `Focus: ${oldFocus} → ${c.focus} | Cura de ${spendVal} Saúde anunciada para o alvo tocado.`,
                  def.fullName
                );
                showToast(
                  isSelf
                    ? `${power.name}: +${c.saude - oldSaude} Saúde (−${spendVal} Focus).`
                    : `${power.name} conjurado em aliado (+${spendVal} Saúde, −${spendVal} Focus).`,
                  () => {
                    c.saude = oldSaude;
                    c.focus = oldFocus;
                    syncCharUI(charId, true);
                  }
                );
              }
            }
          ];
          attachGridAction(healActions);

          openModal({
            iconHtml: ICONS[power.iconKey || group.iconKey] || ICONS.star,
            category: group.title,
            title: power.name,
            badges: [
              { label: "Custo", value: `${minFocus}–${maxFocusPerUse} Focus (1:1)` },
              { label: "Ação", value: power.action || "Padrão" },
              { label: "Alcance", value: power.range || "Toque" }
            ],
            description: power.desc,
            customEl: box,
            actions: healActions
          });
          return;
        }

        /* CASO 4: PODERES UTILITÁRIOS / CONCENTRAÇÃO / PASSIVOS */
        const actions = [];
        if (power.cost > 0) {
          actions.push({
            label: `Usar / Conjurar (−${power.cost} Focus)`,
            onClick: () => {
              if (c.focus - power.cost < 1) {
                showToast(`Focus insuficiente (${c.focus} disponível; não pode cair abaixo de 1 Foco).`);
                return;
              }
              const oldFocus = c.focus;
              c.focus = Math.max(-c.focusMax, c.focus - power.cost);
              if ((power.usesConcentration || power.conc) && c.saude > 0 && c.focus > 0) {
                c.concentrating = true;
                c.concentrationPower = power.name;
              }
              syncCharUI(charId, true);
              closeModal();

              logSessionEvent(
                "power",
                `Usou ${power.name} (−${power.cost} Focus)`,
                power.usesConcentration || power.conc
                  ? `Focus: ${oldFocus} → ${c.focus} • Concentração ativada automaticamente.`
                  : `Focus: ${oldFocus} → ${c.focus}`,
                def.fullName
              );

              showToast(
                power.usesConcentration || power.conc
                  ? `${power.name} ativado (−${power.cost} Focus) • Concentração ativa!`
                  : `${power.name} ativado (−${power.cost} Focus).`,
                () => {
                  c.focus = oldFocus;
                  syncCharUI(charId, true);
                }
              );
            }
          });
        } else {
          actions.push({
            label: power.usesConcentration || power.conc ? "Usar & Ativar Concentração" : "Usar Habilidade (Anunciar)",
            onClick: () => {
              let concActivated = false;
              if ((power.usesConcentration || power.conc) && c.saude > 0 && c.focus > 0) {
                c.concentrating = true;
                c.concentrationPower = power.name;
                concActivated = true;
                syncCharUI(charId, true);
              }
              logSessionEvent(
                "power",
                `Usou ${power.name}`,
                `Ação: ${power.action || "Padrão"} • Alcance: ${power.range || "Pessoal"}${concActivated ? " • Concentração ativada automaticamente." : ""}`,
                def.fullName
              );
              closeModal();
              showToast(
                concActivated
                  ? `${power.name} ativado • Concentração ativa!`
                  : `${power.name} anunciado para a mesa!`
              );
            }
          });
        }
        attachGridAction(actions);

        const utilBadges = [
          { label: "Custo", value: power.costText || (power.cost > 0 ? `${power.cost} Focus` : "0 Focus") },
          { label: "Ação", value: power.action || "Padrão" },
          { label: "Duração", value: power.duration || (power.conc ? "Concentração" : "Instantânea") },
          { label: "Alcance", value: power.range || "Pessoal" }
        ];
        if (power.pre && power.pre !== "Nenhum") utilBadges.push({ label: "Pré-req.", value: power.pre });

        openModal({
          iconHtml: ICONS[power.iconKey || group.iconKey] || ICONS.star,
          category: group.title,
          title: power.name,
          badges: utilBadges,
          description: power.desc,
          customEl: buildPowerExtrasEl(),
          actions
        });
      }

      function openVitalModal(type) {
        const charId = state.activeCharId;
        const def = getActiveCharDef();
        const c = getActiveCharState();
        const isSaude = type === "saude";
        const maxKey = isSaude ? "saudeMax" : "focusMax";
        const label = isSaude ? "SAÚDE" : "FOCUS";
        const initialVal = c[type];
        const desc = isSaude
          ? "Integridade física do personagem (permite valores negativos até −Saúde Máxima). Saúde ≤ 0 deixa Inconsciente e encerra Concentração; ≤ −Máxima causa Morte."
          : "Energia usada em poderes e resistência mental (permite valores negativos até −Focus Máximo). Focus ≤ 0 deixa Desmoralizado e encerra Concentração; ≤ −Máximo deixa Estilhaçado.";

        const editor = document.createElement("div");
        editor.className = "vital-editor";

        const gaugeWrap = document.createElement("div");
        gaugeWrap.className = "vital-modal-gauge";
        const gaugeFill = document.createElement("div");
        gaugeFill.className = "vital-modal-gauge-fill";
        const gaugeLabel = document.createElement("div");
        gaugeLabel.className = "vital-modal-gauge-label";
        gaugeWrap.appendChild(gaugeFill);
        gaugeWrap.appendChild(gaugeLabel);
        editor.appendChild(gaugeWrap);

        function refreshModalGauge() {
          const safeMax = Math.max(1, c[maxKey]);
          const pct = Math.max(0, Math.min(100, Math.round((c[type] / safeMax) * 100)));
          gaugeFill.style.width = `${pct}%`;
          const condTag =
            c[type] <= -safeMax
              ? isSaude
                ? " • MORTO"
                : " • ESTILHAÇADO"
              : c[type] <= 0
                ? isSaude
                  ? " • INCONSCIENTE"
                  : " • DESMORALIZADO"
                : "";
          gaugeLabel.textContent = `${c[type]} / ${c[maxKey]} (${pct}%)${condTag}`;
        }

        const grid = document.createElement("div");
        grid.className = "vital-inputs-grid";

        const curGroup = document.createElement("div");
        curGroup.className = "vital-input-group";
        curGroup.innerHTML = `<label>Atual (mín: −${c[maxKey]})</label>`;
        const curInput = document.createElement("input");
        curInput.type = "number";
        curInput.className = "vital-editor-input";
        curInput.value = c[type];
        curInput.addEventListener("change", () => {
          const v = parseInt(curInput.value, 10);
          if (!isNaN(v)) {
            const old = c[type];
            c[type] = Math.max(-c[maxKey], v);
            curInput.value = c[type];
            if (old !== c[type]) {
              const diff = c[type] - old;
              logSessionEvent(
                "vital",
                `${label}: ${old} → ${c[type]} (${diff > 0 ? "+" : ""}${diff})`,
                `Máximo: ${c[maxKey]}`,
                def.fullName
              );
            }
            syncCharUI(charId, true);
            refreshModalGauge();
          }
        });
        curGroup.appendChild(curInput);

        const maxGroup = document.createElement("div");
        maxGroup.className = "vital-input-group";
        maxGroup.innerHTML = `<label>Máximo</label>`;
        const maxInput = document.createElement("input");
        maxInput.type = "number";
        maxInput.className = "vital-editor-input";
        maxInput.value = c[maxKey];
        maxInput.addEventListener("change", () => {
          const v = parseInt(maxInput.value, 10);
          if (!isNaN(v)) {
            c[maxKey] = Math.max(1, v);
            syncCharUI(charId, true);
            refreshModalGauge();
          }
        });
        maxGroup.appendChild(maxInput);

        grid.appendChild(curGroup);
        grid.appendChild(maxGroup);
        editor.appendChild(grid);

        const quickRow = document.createElement("div");
        quickRow.className = "vital-quick-btns";
        [-10, -5, -1, 1, 5, 10].forEach((delta) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "quick-btn";
          btn.textContent = delta > 0 ? `+${delta}` : `${delta}`;
          btn.addEventListener("click", () => {
            const old = c[type];
            c[type] = Math.max(-c[maxKey], c[type] + delta);
            curInput.value = c[type];
            if (old !== c[type]) {
              logSessionEvent(
                "vital",
                `${label}: ${old} → ${c[type]} (${delta > 0 ? "+" : ""}${delta})`,
                "Ajuste via painel de recurso",
                def.fullName
              );
            }
            syncCharUI(charId, true);
            refreshModalGauge();
          });
          quickRow.appendChild(btn);
        });
        editor.appendChild(quickRow);
        refreshModalGauge();

        openModal({
          iconHtml: ICONS.star,
          category: "Controle de Recurso",
          title: label,
          badges: [{ label: "Valor Inicial", value: `${initialVal} / ${c[maxKey]}` }],
          description: desc,
          customEl: editor,
          actions: [
            {
              label: `Restaurar para Máximo (${c[maxKey]})`,
              onClick: () => {
                const old = c[type];
                c[type] = c[maxKey];
                curInput.value = c[type];
                logSessionEvent(
                  "vital",
                  `${label} restaurado: ${old} → ${c[type]}`,
                  "Recuperação completa",
                  def.fullName
                );
                syncCharUI(charId, true);
                refreshModalGauge();
                showToast(`${label} restaurado para ${c[type]}.`);
              }
            }
          ]
        });
      }

      /* ==========================================================================
         15. CONTROLES DO ESCUDO DO MESTRE & EVENTOS GERAIS
         ========================================================================== */
      document.querySelectorAll("#gmFeedFilters .gm-filter-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          state.feedFilter = pill.dataset.feedFilter;
          document.querySelectorAll("#gmFeedFilters .gm-filter-pill").forEach((p) => {
            p.classList.toggle("active", p === pill);
          });
          renderGmFeed();
        });
      });

      gmClearFeedBtn.addEventListener("click", async () => {
        if (cloud.ready && cloud.user && cloud.db && cloud.fs) {
          const toDelete = [...state.feedLogs];
          for (const item of toDelete) {
            try {
              await cloud.fs.deleteDoc(getCloudDoc("session_logs", item.id));
            } catch (e) {}
          }
        }
        state.feedLogs = [];
        renderGmFeed();
        showToast("Feed limpo.");
      });

      gmSecretRollBtn.addEventListener("click", () => {
        const res = roll3d6WithMode(0, "normal");
        gmSecretRollResult.innerHTML = `Oculto: <strong style="color:var(--accent-bright);">${res.total}</strong> [${res.d1}, ${res.isFantastic ? "M(6)" : res.marvel}, ${res.d3}]${res.isFantastic ? " ★" : ""}`;
      });

      document.querySelectorAll("#gmTabs .gm-tab-btn").forEach((tabBtn) => {
        tabBtn.addEventListener("click", () => {
          const tab = tabBtn.dataset.gmTab;
          document.querySelectorAll("#gmTabs .gm-tab-btn").forEach((b) => {
            b.classList.toggle("active", b === tabBtn);
          });
          document.getElementById("gmTabInit").classList.toggle("view-hidden", tab !== "init");
          document.getElementById("gmTabRef").classList.toggle("view-hidden", tab !== "ref");
          document.getElementById("gmTabNotes").classList.toggle("view-hidden", tab !== "notes");
          const bestiaryTab = document.getElementById("gmTabBestiary");
          if (bestiaryTab) bestiaryTab.classList.toggle("view-hidden", tab !== "bestiary");
        });
      });

      gmAddInitBtn.addEventListener("click", () => {
        const name = (gmInitNameInput.value || "").trim();
        if (!name) return;
        const init = parseInt(gmInitValInput.value, 10) || 10;
        const hp = parseInt(gmInitHpInput.value, 10) || 50;
        const modIn = document.getElementById("gmInitModInput");
        const mod = modIn ? parseInt(modIn.value, 10) || 0 : 0;
        state.gmInitiative.push({
          id: `init_${Date.now()}`,
          name,
          charId: "",
          init,
          mod,
          hp,
          isFantastic: false,
          conditions: [],
          manualOrder: null
        });
        state.gmInitiative.forEach((x) => { x.manualOrder = null; });
        gmInitNameInput.value = "";
        renderGmInitiative();
        pushGmStateToCloud();
      });

      gmRoundMinus.addEventListener("click", () => {
        state.gmRound = Math.max(1, state.gmRound - 1);
        renderGmInitiative();
        pushGmStateToCloud();
      });

      gmRoundPlus.addEventListener("click", () => {
        state.gmRound += 1;
        renderGmInitiative();
        pushGmStateToCloud();
      });

      gmNextTurnBtn.addEventListener("click", () => {
        if (!state.gmInitiative.length) return;
        state.gmTurnIndex += 1;
        if (state.gmTurnIndex >= state.gmInitiative.length) {
          state.gmTurnIndex = 0;
          state.gmRound += 1;
        }
        if (window.GrimorioSfx) window.GrimorioSfx.play("turn");
        renderGmInitiative();
        pushGmStateToCloud();
      });

      gmNotesTextarea.addEventListener("input", () => {
        state.gmNotes = gmNotesTextarea.value;
        if (state.notesSaveTimer) clearTimeout(state.notesSaveTimer);
        state.notesSaveTimer = setTimeout(() => {
          pushGmStateToCloud();
        }, 900);
      });

      gmSaveAccessBtn.addEventListener("click", () => {
        state.gmNotes = gmNotesTextarea.value;
        const newLokiPin = (gmPlayerPinInput.value || "").trim();
        const newCiclopePin = (gmPinCiclopeInput.value || "").trim();
        const newWandaPin = (gmPinWandaInput.value || "").trim();
        const newGmPin = (gmPinInput.value || "").trim();
        if (newLokiPin) state.pinPlayerLoki = newLokiPin;
        if (newCiclopePin) state.pinPlayerCiclope = newCiclopePin;
        if (newWandaPin) state.pinPlayerWanda = newWandaPin;
        if (newGmPin) state.pinGM = newGmPin;
        pushGmStateToCloud();
        showToast("Notas e chaves de acesso sincronizadas!");
      });

      document.querySelectorAll(".attr-col-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const info = COLUMN_INFO[btn.dataset.colInfo];
          if (!info) return;
          openModal({
            iconHtml: ICONS.star,
            category: "Regra da Tabela",
            title: info.title,
            description: info.desc
          });
        });
      });

      saudeBox.addEventListener("click", () => openVitalModal("saude"));
      saudeBox.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openVitalModal("saude");
        }
      });

      focusBox.addEventListener("click", () => openVitalModal("focus"));
      focusBox.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openVitalModal("focus");
        }
      });

      document.querySelectorAll(".vital-nudge").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const charId = state.activeCharId;
          const def = getActiveCharDef();
          const c = getActiveCharState();
          const type = btn.dataset.nudge;
          const delta = parseInt(btn.dataset.delta, 10) || 0;
          const minBound = type === "saude" ? -c.saudeMax : -c.focusMax;
          const old = c[type];
          c[type] = Math.max(minBound, c[type] + delta);
          if (old !== c[type]) {
            const label = type === "saude" ? "SAÚDE" : "FOCUS";
            logSessionEvent(
              "vital",
              `${label}: ${old} → ${c[type]} (${delta > 0 ? "+" : ""}${delta})`,
              "Ajuste rápido na ficha",
              def.fullName
            );
          }
          syncCharUI(charId, true);
        });
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          closeModal();
          hidePopover(true);
        }
      });

      window.addEventListener("resize", updateStageScale);

      /* ==========================================================================
         15b. PONTE PARA OS MÓDULOS DA MESA TÁTICA E DO BESTIÁRIO (js/battlemap.js, js/bestiary.js)
         ========================================================================== */
      function emitCoreEvent(name, detail = {}) {
        try {
          document.dispatchEvent(new CustomEvent(`grimorio:${name}`, { detail }));
        } catch (e) {}
      }

      function sanitizeTokenUrl(raw) {
        const s = String(raw || "").trim();
        if (!s || /^(data|blob|javascript):/i.test(s) || s.length > 500) return "";
        if (s.startsWith("./") || /^https:\/\//i.test(s)) return s;
        return "";
      }

      function openHeroTokenModal(charId) {
        if (state.sessionRole !== "gm") return;
        const def = CHARACTERS[charId];
        const c = charStates[charId];
        if (!def || !c) return;

        const wrap = document.createElement("div");
        wrap.className = "bst-form";
        wrap.innerHTML = `
          <label class="map-field">Link da Imagem do Token (https://... ou ./tokens/...)
            <input type="text" id="heroTokenUrlInput" class="init-input" maxlength="500" placeholder="https://... ou ./tokens/${charId}.png (vazio = retrato padrão)" value="${escapeHtml(c.tokenUrl || "")}" />
          </label>
          <div class="token-preview-wrap">
            <div class="token-preview-square" id="heroTokenPreview"></div>
            <div class="map-muted" id="heroTokenHint">Pré-visualização em formato quadrado (como aparece no Grid de Batalha).</div>
          </div>
        `;

        const inp = wrap.querySelector("#heroTokenUrlInput");
        const prev = wrap.querySelector("#heroTokenPreview");
        const hint = wrap.querySelector("#heroTokenHint");

        function updatePreview() {
          const raw = (inp.value || "").trim();
          if (!raw) {
            const fallback = resolvedAssets.portraits[charId];
            prev.innerHTML = fallback
              ? `<img src="${escapeHtml(fallback)}" alt="" />`
              : `<span>${escapeHtml(def.firstName.slice(0, 2))}</span>`;
            hint.textContent = "Sem link customizado — usará o retrato padrão da ficha no Grid.";
            return;
          }
          if (/^(data|blob|javascript):/i.test(raw)) {
            prev.innerHTML = `<span>⚠</span>`;
            hint.textContent = "Base64 não é permitido (protege cota grátis). Use link https://... ou ./tokens/...";
            return;
          }
          const clean = sanitizeTokenUrl(raw);
          if (!clean) {
            prev.innerHTML = `<span>?</span>`;
            hint.textContent = "Use um link começando com https:// ou caminho ./tokens/...";
            return;
          }
          const img = document.createElement("img");
          img.src = clean;
          img.alt = def.fullName;
          img.onerror = () => {
            prev.innerHTML = `<span>!</span>`;
            hint.textContent = "Não foi possível carregar a imagem deste link (verifique se é link direto da imagem).";
          };
          img.onload = () => {
            hint.textContent = "Pré-visualização carregada! Ao salvar, o token no Grid atualiza automaticamente.";
          };
          prev.innerHTML = "";
          prev.appendChild(img);
        }

        inp.addEventListener("input", updatePreview);
        updatePreview();

        openModal({
          iconHtml: ICONS.star,
          category: "Configuração do Mestre • Token Quadrado",
          title: `Token: ${def.fullName}`,
          description: "Defina o link da imagem usada no token deste personagem na Mesa Tática (não altera o retrato da ficha).",
          customEl: wrap,
          actions: [
            {
              label: "Salvar Token",
              onClick: () => {
                const raw = (inp.value || "").trim();
                if (/^(data|blob|javascript):/i.test(raw)) {
                  showToast("Base64 não é permitido. Use link https://... ou ./tokens/...");
                  return;
                }
                const clean = raw ? sanitizeTokenUrl(raw) : "";
                if (raw && !clean) {
                  showToast("Informe um link começando com https:// ou ./tokens/...");
                  inp.focus();
                  return;
                }
                c.tokenUrl = clean;
                syncCharUI(charId, true);
                closeModal();
                showToast(clean ? `Token de ${def.fullName} salvo e atualizado no Grid!` : `Token de ${def.fullName} restaurado para o retrato padrão.`);
              }
            },
            {
              label: "Limpar Link",
              secondary: true,
              onClick: () => {
                inp.value = "";
                updatePreview();
              }
            }
          ]
        });
      }

      function escapeHtml(value) {
        return String(value == null ? "" : value)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function getCurrentTurnEntry() {
        const sorted =
          window.GrimorioDice && typeof window.GrimorioDice.getSortedInitiative === "function"
            ? window.GrimorioDice.getSortedInitiative()
            : [...state.gmInitiative].sort((a, b) => (b.init || 0) - (a.init || 0));
        if (!sorted.length) return null;
        return sorted[((state.gmTurnIndex % sorted.length) + sorted.length) % sorted.length] || null;
      }

      window.Grimorio = {
        CHARACTERS,
        CHARACTER_IDS,
        ICONS,
        charStates,
        state,
        cloud,
        resolvedAssets,
        calculateDamage,
        roll3d6WithMode,
        renderDamageCardHtml,
        getCharConditions,
        openModal,
        closeModal,
        showToast,
        showView,
        logSessionEvent,
        syncCharUI,
        refreshActiveSheetModular,
        renderGmInitiative,
        pushGmStateToCloud,
        pushPresenceToCloud,
        openCharacterSheet,
        openAttributeModal,
        openPowerModal,
        openKarmaModal,
        registerDynamicCharacter,
        unregisterDynamicCharacter,
        applyHeroOverride,
        resetHeroOverride,
        CORE_CHAR_IDS,
        ORIGINAL_CORE_CHARS,
        attachCharCloudListener,
        buildMenuRoster,
        buildGmPartyCards,
        updateMenuRestrictions,
        renderActiveSheet,
        resolvePortraitForChar,
        applyAllResolvedPortraitsToMenu,
        sanitizeTokenUrl,
        getCloudDoc,
        getCloudCollection,
        getCurrentTurnEntry,
        escapeHtml,
        isCloudReady: () => Boolean(cloud.ready && cloud.user && cloud.db && cloud.fs)
      };

      /* ==========================================================================
         16. INICIALIZAÇÃO SEGURA
         ========================================================================== */
      buildMenuRoster();
      buildGmPartyCards();
      renderActiveSheet();
      CHARACTER_IDS.forEach((charId) => syncCharUI(charId, false));
      renderGmOnlineUsers();
      renderGmFeed();
      renderGmInitiative();
      autoLoadAssets();
      showView("login");
      initCloudSync();
    })();
