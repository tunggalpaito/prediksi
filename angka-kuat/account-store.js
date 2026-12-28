(function () {
  "use strict";

  const ACCOUNT_EMAIL = "tunggalpaito@gmail.com";

  const state = {
    email: ACCOUNT_EMAIL,
    unlocked: false,
    uniqueCode: "",
    expiresAt: 0
  };

  function syncUI() {
    const badge = document.getElementById("akMemberEmail");
    if (badge) badge.textContent = state.email;
  }

  window.addEventListener("tp:ak-member-unlocked", (e) => {
    const d = e.detail || {};
    state.unlocked = true;
    state.email = d.email || ACCOUNT_EMAIL;
    state.uniqueCode = d.uniqueCode || "";
    state.expiresAt = d.expiresAt || 0;
    syncUI();
  });

  window.TP_AK_ACCOUNT = {
    getState: () => ({ ...state }),
    syncUI
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncUI);
  } else {
    syncUI();
  }
})();
