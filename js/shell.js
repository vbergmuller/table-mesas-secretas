/* ==========================================================================
   SHELL DE NAVEGAÇÃO UNIFICADO (PC FULL-SCREEN + MOBILE BOTTOM NAV)
   --------------------------------------------------------------------------
   • Substitui dezenas de botões repetidos por 1 barra superior elegante no PC
     e 1 barra inferior ergonômica no celular.
   • Mantém 100% de compatibilidade com todos os módulos existentes.
   ========================================================================== */
(function () {
  "use strict";

  const G = window.Grimorio;
  if (!G) return;

  const sfx = (name) => window.GrimorioSfx && window.GrimorioSfx.play(name);
  const shellNav = document.getElementById("appShellNav");
  const mobNav = document.getElementById("mobileBottomNav");
  const mobMoreBtn = document.getElementById("mobMoreBtn");
  const mobMoreSheet = document.getElementById("mobileMoreSheet");
  const shellGmLink = document.getElementById("shellGmLink");
  const mobGmItem = document.getElementById("mobGmItem");
  const brandBtn = document.getElementById("shellBrandBtn");

  function closeMobileMore() {
    if (mobMoreSheet) mobMoreSheet.classList.add("view-hidden");
    if (mobMoreBtn) mobMoreBtn.classList.remove("active");
  }

  function navigateTo(view) {
    closeMobileMore();
    if (!G.state.sessionRole) return;

    if (view === "sheet") {
      const role = G.state.sessionRole;
      if (role.startsWith("player_")) {
        const ownId = role.slice(7);
        if (G.CHARACTERS[ownId]) {
          G.openCharacterSheet(ownId);
          return;
        }
        if (window.GrimorioCampaign && typeof window.GrimorioCampaign.openHeroWizard === "function") {
          window.GrimorioCampaign.openHeroWizard(ownId);
          return;
        }
      }
      const cid = G.state.activeCharId && G.CHARACTERS[G.state.activeCharId] ? G.state.activeCharId : G.CHARACTER_IDS[0];
      if (cid) G.openCharacterSheet(cid);
      return;
    }

    if (view === "compendium") {
      if (window.GrimorioCompendium && typeof window.GrimorioCompendium.openCompendium === "function") {
        window.GrimorioCompendium.openCompendium({ tab: "powers", charId: G.state.activeCharId });
        return;
      }
    }

    G.showView(view);
  }

  function syncShellState(activeView) {
    const loggedIn = Boolean(G.state.sessionRole);
    const isGM = G.state.sessionRole === "gm";
    const showChrome = loggedIn && activeView !== "login";

    document.body.classList.toggle("has-app-shell", showChrome);
    document.body.dataset.activeView = activeView || "login";

    if (shellNav) shellNav.classList.toggle("view-hidden", !showChrome);
    if (mobNav) mobNav.classList.toggle("view-hidden", !showChrome);
    if (!showChrome) closeMobileMore();

    if (shellGmLink) shellGmLink.classList.toggle("view-hidden", !isGM);
    if (mobGmItem) mobGmItem.classList.toggle("view-hidden", !isGM);

    document.querySelectorAll("[data-shell-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.shellView === activeView);
    });
  }

  // Click handlers para links do Shell (PC + Mobile)
  document.querySelectorAll("[data-shell-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sfx("click");
      navigateTo(btn.dataset.shellView);
    });
  });

  if (brandBtn) {
    brandBtn.addEventListener("click", () => {
      sfx("click");
      navigateTo("menu");
    });
  }

  if (mobMoreBtn && mobMoreSheet) {
    mobMoreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = mobMoreSheet.classList.contains("view-hidden");
      mobMoreSheet.classList.toggle("view-hidden", !willOpen);
      mobMoreBtn.classList.toggle("active", willOpen);
    });
    document.addEventListener("click", (e) => {
      if (!mobMoreSheet.classList.contains("view-hidden") && !mobMoreSheet.contains(e.target) && e.target !== mobMoreBtn) {
        closeMobileMore();
      }
    });
  }

  const mobDiceItem = document.getElementById("mobDiceItem");
  if (mobDiceItem) {
    mobDiceItem.addEventListener("click", () => {
      closeMobileMore();
      const btn = document.getElementById("hudOpenDiceBtn");
      if (btn) btn.click();
    });
  }
  const mobTeamItem = document.getElementById("mobTeamItem");
  if (mobTeamItem) {
    mobTeamItem.addEventListener("click", () => {
      closeMobileMore();
      if (window.GrimorioCampaign && window.GrimorioCampaign.openTeamManeuversModal) {
        window.GrimorioCampaign.openTeamManeuversModal();
      }
    });
  }
  const mobLogoutItem = document.getElementById("mobLogoutItem");
  if (mobLogoutItem) {
    mobLogoutItem.addEventListener("click", () => {
      closeMobileMore();
      const btn = document.getElementById("sessionPillLogoutBtn");
      if (btn) btn.click();
    });
  }

  // Atalhos rápidos no teclado para PC (Alt+1..7)
  document.addEventListener("keydown", (e) => {
    if (!e.altKey || !G.state.sessionRole || G.state.activeView === "login") return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "")) return;
    const map = { "1": "menu", "2": "sheet", "3": "map", "4": "board", "5": "compendium", "6": "campaign", "7": "gm" };
    const target = map[e.key];
    if (target) {
      if (target === "gm" && G.state.sessionRole !== "gm") return;
      e.preventDefault();
      navigateTo(target);
    }
  });

  document.addEventListener("grimorio:view", (e) => {
    syncShellState((e.detail && e.detail.view) || G.state.activeView);
  });

  syncShellState(G.state.activeView);
})();
