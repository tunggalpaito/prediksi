(function () {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const MASTER_PASARAN = Array.isArray(window.MASTER_PASARAN_CONFIG) ? window.MASTER_PASARAN_CONFIG : [];
  const DEFAULT_PROMOS = Array.isArray(window.DEFAULT_PROMOSI_LIST) ? window.DEFAULT_PROMOSI_LIST : [];
  const DEFAULT_REFERRAL = (typeof window.DEFAULT_REFERRAL_DATA === "object" && window.DEFAULT_REFERRAL_DATA)
    ? window.DEFAULT_REFERRAL_DATA
    : {
        code: "2oajlu",
        komisiRate: { slot: "%", casino: "%", sport: "%", togel: "%" },
        friends: [],
        komisiHistory: []
      };

  const FIREBASE_DB_URL = CFG.FIREBASE_DB_URL || "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app";
  const MIN_BET_432D = CFG.MIN_BET_432D || 500;
  const MIN_BET_COLOK_SHIO = CFG.MIN_BET_COLOK_SHIO || 5000;
  const CLOSING_SOON_THRESHOLD_SEC = CFG.CLOSING_SOON_THRESHOLD_SEC || 3600;
  const TOP_CLOSING_SOON_LIMIT = CFG.TOP_CLOSING_SOON_LIMIT || 6;
  const DEFAULT_BALANCE = CFG.DEFAULT_BALANCE || 331;
  const MIN_DEPOSIT = CFG.MIN_DEPOSIT || 10000;
  const MIN_WITHDRAW = CFG.MIN_WITHDRAW || 50000;

  const DEFAULT_DEPO_HISTORY = [
    { date: "08-12-2026", rrn: "634258439711", amount: 50000, status: "paid" },
    { date: "07-12-2026", rrn: "021936999511", amount: 100000, status: "paid" },
    { date: "07-12-2026", rrn: "634148054111", amount: 10000, status: "paid" }
  ];

  const DEFAULT_WD_HISTORY = [
    { date: "07-12-2026", txId: "d6f48763-7b83-4918-9617-c62ed6bd2be3", amount: 50000 }
  ];

  const DEFAULT_INVOICES = [
    {
      periode: "SDYP-736",
      result: "8876",
      noInvoice: "44465885",
      tglInvoice: "2026-12-08 12:57:09",
      totalBayar: 14000,
      settled: true,
      bets: [
        {
          jenis: "2D-BLK-FULL",
          numbers: ["30", "31", "33", "36", "37", "38", "83"],
          betInfo: "Bet@2,000 Pay@2,000",
          qty: 7
        }
      ]
    }
  ];

  let isNavigatingHistory = false;
  let internalHistoryDepth = 0;
  let lastRenderedKodeAlamSignature = "";

  try {
    localStorage.removeItem("kd_tgl_drafts_v1");
  } catch (_) {}

  function safeStorageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(key, val) {
    try {
      localStorage.setItem(key, typeof val === "string" ? val : JSON.stringify(val));
    } catch (_) {}
  }

  function toSafeInt(val, fallback = 0) {
    if (typeof val === "number" && Number.isFinite(val)) return Math.round(val);
    const cleaned = String(val ?? "").replace(/[^\d-]/g, "");
    const parsed = parseInt(cleaned, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function formatIDR(num) {
    return toSafeInt(num, 0).toLocaleString("id-ID");
  }

  // State akun & riwayat diinisialisasi lebih awal agar aman dipakai semua helper
  const initialSession = window.KD_ACCOUNT_STORE?.getStoredSession?.() || null;
  let currentUser = initialSession?.username || localStorage.getItem("kd_user") || "";
  let saldoMember = toSafeInt(
    initialSession?.saldo ?? localStorage.getItem("kd_saldo"),
    DEFAULT_BALANCE
  );
  if (saldoMember < 0) saldoMember = 0;

  function normalizeAccountKey(raw) {
    if (window.KD_ACCOUNT_STORE && typeof window.KD_ACCOUNT_STORE.normalizeAccountKey === "function") {
      return window.KD_ACCOUNT_STORE.normalizeAccountKey(raw);
    }
    return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
  }

  function getActiveAccountKey() {
    const sess = window.KD_ACCOUNT_STORE?.getStoredSession?.();
    const raw = sess?.accountKey || sess?.username || currentUser || localStorage.getItem("kd_user") || "";
    return normalizeAccountKey(raw) || "guest";
  }

  function getAccountScopedKey(baseKey) {
    return `${baseKey}__${getActiveAccountKey()}`;
  }

  function loadAccountHistory(baseKey, defaultList) {
    const acctKey = getActiveAccountKey();
    if (acctKey === "guest") return [...defaultList];
    const scoped = safeStorageGet(getAccountScopedKey(baseKey), null);
    if (Array.isArray(scoped)) return scoped;
    return [...defaultList];
  }

  function saveAccountHistory(baseKey, list) {
    const acctKey = getActiveAccountKey();
    if (acctKey === "guest") return;
    safeStorageSet(getAccountScopedKey(baseKey), list);
  }

  let depoHistory = loadAccountHistory("kd_depo_history", DEFAULT_DEPO_HISTORY);
  let wdHistory = loadAccountHistory("kd_wd_history", DEFAULT_WD_HISTORY);
  let invoiceTogelData = loadAccountHistory("kd_invoices", DEFAULT_INVOICES);

  function formatDateDDMMYYYY(dateObj) {
    const dd = String(dateObj.getDate()).padStart(2, "0");
    const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
    const yyyy = dateObj.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  function getTodayFormatted() {
    return formatDateDDMMYYYY(new Date());
  }

  function getNowDateTimeFormatted() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showInlineNotice(containerEl, message, type = "info") {
    if (!containerEl) return;
    const oldNotice = containerEl.querySelector(".kd-inline-notice");
    if (oldNotice) oldNotice.remove();

    const palette = type === "success"
      ? { bg: "#132a1e", border: "#22c55e", text: "#ecfdf5", title: "#4ade80" }
      : type === "error"
        ? { bg: "#2c1518", border: "#ef4444", text: "#fef2f2", title: "#f87171" }
        : { bg: "#272113", border: "#f59e0b", text: "#fffbeb", title: "#fbbf24" };

    const notice = document.createElement("div");
    notice.className = "kd-inline-notice";
    notice.style.cssText = `margin-top:10px;padding:10px 12px;border-radius:10px;background:${palette.bg};border:1px solid ${palette.border};color:${palette.text};font-size:12.5px;line-height:1.5;`;

    const lines = String(message || "").split("\n").filter(Boolean);
    const firstLine = lines[0] || "";
    const restLines = lines.slice(1);

    notice.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div style="flex:1;">
          <div style="font-weight:700;color:${palette.title};">${escapeHtml(firstLine)}</div>
          ${restLines.map(l => `<div>${escapeHtml(l)}</div>`).join("")}
        </div>
        <button type="button" class="kd-close-notice" style="background:transparent;border:none;color:${palette.text};font-weight:700;cursor:pointer;padding:0 4px;font-size:14px;line-height:1;">✕</button>
      </div>
    `;

    containerEl.appendChild(notice);
    notice.querySelector(".kd-close-notice")?.addEventListener("click", () => notice.remove());
    notice.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function showBetNotice(message, type = "info") {
    const board = document.getElementById("tglBetBoardContainer");
    if (board && board.closest("#togelBetModal") && !board.closest("#togelBetModal").classList.contains("hidden-view")) {
      showInlineNotice(board, message, type);
      return;
    }
    const visibleModal = document.querySelector(".subpage-overlay:not(.hidden-view), .modal:not(.hidden-view)") || document.body;
    showInlineNotice(visibleModal, message, type);
  }

  function isOregonMarket(nameOrCode) {
    return /oregon|org\d*/i.test(String(nameOrCode || ""));
  }

  function isMacau5DMarket(marketNameOrObj) {
    const raw = typeof marketNameOrObj === "object" && marketNameOrObj !== null
      ? `${marketNameOrObj.name || ""} ${marketNameOrObj.code || ""}`
      : String(marketNameOrObj || "");
    return /macau\s*5\s*d|\bmc5d\b/i.test(raw);
  }

  function getMaxAngkaDigitsForActiveMarket(marketObj) {
    return isMacau5DMarket(marketObj || selectedMarketName) ? 5 : 4;
  }

  function isValidResultDigits(val) {
    const s = String(val || "").trim();
    return /^\d{4,5}(?:\s*,\s*\d{4,5})*$/.test(s);
  }

  function parseDDMMYYYYToTimestamp(dateStr) {
    const m = String(dateStr || "").trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!m) return 0;
    return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10)).getTime();
  }

  function pickRightmostNumber(val) {
    if (val === null || val === undefined) return "";
    if (typeof val === "object") {
      const inner = val.nomor || val.result || val.angka || "";
      return pickRightmostNumber(inner);
    }
    const parts = String(val)
      .split(/[\s,|;/]+/)
      .map(s => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return "";
    return parts[parts.length - 1];
  }

  async function mutateMemberBalance({ deltaSaldo, direction, category, refId, note }) {
    const amount = Math.abs(toSafeInt(deltaSaldo, 0));
    if (amount <= 0) {
      return { ok: false, error: "Nominal transaksi tidak valid." };
    }

    const isCredit = direction === "in" || (direction !== "out" && toSafeInt(deltaSaldo, 0) > 0);
    const signedDelta = isCredit ? amount : -amount;

    if (window.KD_ACCOUNT_STORE && typeof window.KD_ACCOUNT_STORE.adjustAccountNominal === "function") {
      const res = await window.KD_ACCOUNT_STORE.adjustAccountNominal({
        usernameOrKey: currentUser || localStorage.getItem("kd_user") || "",
        deltaSaldo: amount,
        direction: isCredit ? "in" : "out",
        category,
        refId,
        note
      });

      if (res && res.ok) {
        saldoMember = Math.max(0, toSafeInt(res.saldoAfter, saldoMember + signedDelta));
        syncAllBalanceUI();
        return { ok: true, saldoBefore: res.saldoBefore, saldoAfter: saldoMember, txId: res.txId };
      }
      return { ok: false, error: res?.error || "Gagal sinkron nominal ke Firebase." };
    }

    const saldoBefore = saldoMember;
    if (!isCredit && saldoBefore < amount) {
      return { ok: false, error: "Saldo tidak mencukupi." };
    }
    saldoMember = Math.max(0, saldoBefore + signedDelta);
    syncAllBalanceUI();
    return { ok: true, saldoBefore, saldoAfter: saldoMember };
  }

  // =================================================================
  // RIWAYAT PILIHAN NOMINAL TARUHAN
  // =================================================================
  const NOMINAL_HISTORY_KEY = "kd_tgl_nominal_history_v1";
  const nominalHistory = safeStorageGet(NOMINAL_HISTORY_KEY, null) || {
    "4d3d2d": [500, 1000, 2000, 5000, 10000],
    "colok_shio": [5000, 10000, 25000, 50000]
  };

  let lastFocused4dBetInput = null;
  let lastFocusedBetInput = null;
  let pendingBetSubmission = null;
  let isSyncingSameNominal = false;

  const ALL_BET_NOMINAL_SELECTOR = ".inp-bet-5d, .inp-bet-4d, .inp-bet-3d, .inp-bet-2d, .inp-bet-cb, .inp-bet-macau, .inp-bet-jitu, .inp-bet-shio";

  function getNominalCategory(gameKey) {
    return gameKey === "4d3d2d" ? "4d3d2d" : "colok_shio";
  }

  function recordUsedNominal(gameKey, amountNum) {
    const amt = parseInt(amountNum, 10);
    const minReq = gameKey === "4d3d2d" ? MIN_BET_432D : MIN_BET_COLOK_SHIO;
    if (isNaN(amt) || amt < minReq) return;

    const cat = getNominalCategory(gameKey);
    const currentList = Array.isArray(nominalHistory[cat]) ? nominalHistory[cat] : [];
    nominalHistory[cat] = [amt].concat(currentList.filter(n => parseInt(n, 10) !== amt)).slice(0, 8);
    safeStorageSet(NOMINAL_HISTORY_KEY, nominalHistory);
  }

  function renderNominalHistoryBar(gameKey) {
    const cat = getNominalCategory(gameKey);
    const list = Array.isArray(nominalHistory[cat]) ? nominalHistory[cat] : [];
    if (list.length === 0) return "";

    const chipsHtml = list.map(amt => `
      <button type="button" class="tgl-nominal-chip" data-pick-nominal="${escapeHtml(String(amt))}">
        ${escapeHtml(formatIDR(amt))}
      </button>
    `).join("");

    return `
      <div class="tgl-nominal-history-box" data-nominal-cat="${escapeHtml(cat)}">
        <div class="tgl-nominal-history-head">
          <span>Riwayat Nominal (Klik untuk isi)</span>
          <span class="tgl-nominal-history-cat">${cat === "4d3d2d" ? "5D/4D/3D/2D" : "Colok/Shio"}</span>
        </div>
        <div class="tgl-nominal-chips">${chipsHtml}</div>
      </div>
    `;
  }

  const SYNC_GROUP_CONFIGS = {
    "5d": { type: "5d", inputSel: ".inp-bet-5d", checkSel: ".inp-sync-5d", minLen: 5 },
    "4d": { type: "4d", inputSel: ".inp-bet-4d", checkSel: ".inp-sync-4d", minLen: 4 },
    "3d": { type: "3d", inputSel: ".inp-bet-3d", checkSel: ".inp-sync-3d", minLen: 3 },
    "2d": { type: "2d", inputSel: ".inp-bet-2d", checkSel: ".inp-sync-2d", minLen: 2 }
  };

  function getGroupConfigFromInput(inputEl) {
    if (!inputEl) return null;
    if (inputEl.classList.contains("inp-bet-5d")) return SYNC_GROUP_CONFIGS["5d"];
    if (inputEl.classList.contains("inp-bet-4d")) return SYNC_GROUP_CONFIGS["4d"];
    if (inputEl.classList.contains("inp-bet-3d")) return SYNC_GROUP_CONFIGS["3d"];
    if (inputEl.classList.contains("inp-bet-2d")) return SYNC_GROUP_CONFIGS["2d"];
    return null;
  }

  function getGroupConfigFromCheckbox(chkEl) {
    if (!chkEl) return null;
    if (chkEl.classList.contains("inp-sync-5d")) return SYNC_GROUP_CONFIGS["5d"];
    if (chkEl.classList.contains("inp-sync-4d")) return SYNC_GROUP_CONFIGS["4d"];
    if (chkEl.classList.contains("inp-sync-3d")) return SYNC_GROUP_CONFIGS["3d"];
    if (chkEl.classList.contains("inp-sync-2d")) return SYNC_GROUP_CONFIGS["2d"];
    return null;
  }

  function propagateNominalToOtherRows(board, groupConfig, sourceInput) {
    if (isSyncingSameNominal || !board || !groupConfig || !sourceInput) return;

    const sourceRow = sourceInput.closest(".tgl-4d-row");
    const sourceCheck = sourceRow ? sourceRow.querySelector(groupConfig.checkSel) : null;
    if (!sourceCheck || !sourceCheck.checked) return;

    const val = String(sourceInput.value || "").trim();
    const allRows = Array.from(board.querySelectorAll(".tgl-4d-row"));
    const rowsWithValidAngka = allRows.filter(row => {
      const ang = (row.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "");
      return ang.length >= groupConfig.minLen;
    });

    isSyncingSameNominal = true;
    try {
      allRows.forEach(row => {
        const targetInp = row.querySelector(groupConfig.inputSel);
        const targetChk = row.querySelector(groupConfig.checkSel);
        if (!targetInp || targetInp === sourceInput) return;

        const ang = (row.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "");
        const hasValidAngka = ang.length >= groupConfig.minLen;

        if (rowsWithValidAngka.length > 0) {
          if (hasValidAngka) {
            targetInp.value = val;
            if (targetChk) targetChk.checked = val !== "";
          }
        } else if (targetChk && targetChk.checked) {
          targetInp.value = val;
        }
      });
    } finally {
      isSyncingSameNominal = false;
    }
  }

  function syncNewAngkaRowFromActiveGroup(board, row) {
    if (isSyncingSameNominal || !board || !row) return;
    const ang = (row.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "");
    const allRows = Array.from(board.querySelectorAll(".tgl-4d-row"));

    isSyncingSameNominal = true;
    try {
      Object.values(SYNC_GROUP_CONFIGS).forEach(cfg => {
        const targetInp = row.querySelector(cfg.inputSel);
        const targetChk = row.querySelector(cfg.checkSel);
        if (!targetInp) return;

        const activeSourceRow = allRows.find(r => {
          if (r === row) return false;
          const chk = r.querySelector(cfg.checkSel);
          const inp = r.querySelector(cfg.inputSel);
          return chk && chk.checked && inp && String(inp.value || "").trim() !== "";
        });

        if (!activeSourceRow) return;

        const activeVal = String(activeSourceRow.querySelector(cfg.inputSel).value || "").trim();
        if (ang.length >= cfg.minLen) {
          targetInp.value = activeVal;
          if (targetChk) targetChk.checked = true;
        } else if (ang.length === 0 && targetChk && targetChk.checked) {
          targetInp.value = "";
          targetChk.checked = false;
        }
      });
    } finally {
      isSyncingSameNominal = false;
    }
  }

  function applyValueToBetInput(inputEl, chosenAmt) {
    if (!inputEl) return;
    lastFocusedBetInput = inputEl;
    if (inputEl.matches(".inp-bet-5d, .inp-bet-4d, .inp-bet-3d, .inp-bet-2d")) {
      lastFocused4dBetInput = inputEl;
    }
    inputEl.value = chosenAmt;
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function getSelectedBetInputForGame(board, gameKey, rowSelector, betInputSelector) {
    const activeEl = document.activeElement;
    if (activeEl && board.contains(activeEl) && activeEl.matches(betInputSelector)) {
      lastFocusedBetInput = activeEl;
      if (gameKey === "4d3d2d") lastFocused4dBetInput = activeEl;
      return activeEl;
    }

    if (gameKey === "4d3d2d") {
      if (lastFocused4dBetInput && board.contains(lastFocused4dBetInput) && lastFocused4dBetInput.matches(betInputSelector)) {
        return lastFocused4dBetInput;
      }
      const rows = Array.from(board.querySelectorAll(".tgl-4d-row"));
      const targetRow = rows.find(r => {
        const ang = (r.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "");
        const b5 = (r.querySelector(".inp-bet-5d")?.value || "").trim();
        const b4 = (r.querySelector(".inp-bet-4d")?.value || "").trim();
        const b3 = (r.querySelector(".inp-bet-3d")?.value || "").trim();
        const b2 = (r.querySelector(".inp-bet-2d")?.value || "").trim();
        if (ang.length >= 5 && r.querySelector(".inp-bet-5d")) return !b5;
        if (ang.length >= 4) return !b4;
        if (ang.length === 3) return !b3;
        if (ang.length === 2) return !b2;
        return !b4 || !b3 || !b2;
      }) || rows[0];

      if (targetRow) {
        const angVal = (targetRow.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "");
        const b5Inp = targetRow.querySelector(".inp-bet-5d");
        const b4Inp = targetRow.querySelector(".inp-bet-4d");
        const b3Inp = targetRow.querySelector(".inp-bet-3d");
        const b2Inp = targetRow.querySelector(".inp-bet-2d");

        if (angVal.length >= 5 && b5Inp) return b5Inp;
        if (angVal.length >= 4 && b4Inp) return b4Inp;
        if (angVal.length === 3 && b3Inp) return b3Inp;
        if (angVal.length === 2 && b2Inp) return b2Inp;
        return (
          (b4Inp && !b4Inp.value.trim() ? b4Inp : null) ||
          (b3Inp && !b3Inp.value.trim() ? b3Inp : null) ||
          (b2Inp && !b2Inp.value.trim() ? b2Inp : null) ||
          (b5Inp && !b5Inp.value.trim() ? b5Inp : null) ||
          b4Inp || b3Inp || b2Inp || b5Inp
        );
      }
      return null;
    }

    if (lastFocusedBetInput && board.contains(lastFocusedBetInput) && lastFocusedBetInput.matches(betInputSelector)) {
      return lastFocusedBetInput;
    }

    const rows = Array.from(board.querySelectorAll(rowSelector));
    if (gameKey === "macau") {
      const filledAngkaRow = rows.find(r => {
        const ang = (r.querySelector(".inp-angka-macau")?.value || "").replace(/\D/g, "").trim();
        const bt = (r.querySelector(betInputSelector)?.value || "").trim();
        return ang.length > 0 && !bt;
      });
      if (filledAngkaRow) return filledAngkaRow.querySelector(betInputSelector);
    }

    const emptyRow = rows.find(r => !(r.querySelector(betInputSelector)?.value || "").trim()) || rows[0];
    return emptyRow ? emptyRow.querySelector(betInputSelector) : null;
  }

  function bindNominalChips(board, gameKey) {
    const gameInputMap = {
      "4d3d2d": { rowSel: ".tgl-4d-row", inpSel: ".inp-bet-5d, .inp-bet-4d, .inp-bet-3d, .inp-bet-2d" },
      "colok_bebas": { rowSel: ".tgl-cb-row", inpSel: ".inp-bet-cb" },
      "macau": { rowSel: ".tgl-macau-row", inpSel: ".inp-bet-macau" },
      "colok_jitu": { rowSel: ".tgl-jitu-row", inpSel: ".inp-bet-jitu" },
      "shio": { rowSel: ".tgl-shio-row", inpSel: ".inp-bet-shio" }
    };
    const currentMap = gameInputMap[gameKey] || { rowSel: "", inpSel: ALL_BET_NOMINAL_SELECTOR };

    board.querySelectorAll(currentMap.inpSel).forEach(inp => {
      inp.addEventListener("focus", function () {
        lastFocusedBetInput = this;
        if (gameKey === "4d3d2d") lastFocused4dBetInput = this;
      });
      inp.addEventListener("pointerdown", function () {
        lastFocusedBetInput = this;
        if (gameKey === "4d3d2d") lastFocused4dBetInput = this;
      });
      inp.addEventListener("click", function () {
        lastFocusedBetInput = this;
        if (gameKey === "4d3d2d") lastFocused4dBetInput = this;
      });
    });

    if (gameKey === "4d3d2d") {
      const maxDigits = getMaxAngkaDigitsForActiveMarket();

      board.querySelectorAll(".inp-angka-4d").forEach(angInp => {
        angInp.addEventListener("input", function () {
          const digitsOnly = String(this.value || "").replace(/\D/g, "").slice(0, maxDigits);
          if (this.value !== digitsOnly) {
            this.value = digitsOnly;
          }
          const row = this.closest(".tgl-4d-row");
          syncNewAngkaRowFromActiveGroup(board, row);
        });
      });

      board.querySelectorAll(currentMap.inpSel).forEach(inp => {
        inp.addEventListener("input", function () {
          const cfg = getGroupConfigFromInput(this);
          propagateNominalToOtherRows(board, cfg, this);
        });
        inp.addEventListener("change", function () {
          const cfg = getGroupConfigFromInput(this);
          propagateNominalToOtherRows(board, cfg, this);
        });
      });

      board.querySelectorAll(".inp-sync-5d, .inp-sync-4d, .inp-sync-3d, .inp-sync-2d").forEach(chk => {
        chk.addEventListener("change", function () {
          if (!this.checked) return;
          const cfg = getGroupConfigFromCheckbox(this);
          const row = this.closest(".tgl-4d-row");
          if (!cfg || !row) return;

          const inp = row.querySelector(cfg.inputSel);
          if (!inp) return;

          let val = String(inp.value || "").trim();
          if (val === "") {
            const otherFilledRow = Array.from(board.querySelectorAll(".tgl-4d-row")).find(r => {
              if (r === row) return false;
              const otherInp = r.querySelector(cfg.inputSel);
              return otherInp && String(otherInp.value || "").trim() !== "";
            });
            if (otherFilledRow) {
              val = String(otherFilledRow.querySelector(cfg.inputSel).value || "").trim();
              inp.value = val;
            }
          }

          if (val !== "") {
            propagateNominalToOtherRows(board, cfg, inp);
          }
        });
      });

      board.querySelectorAll("[data-sync-col]").forEach(th => {
        th.style.cursor = "pointer";
        th.addEventListener("click", function () {
          const colType = this.getAttribute("data-sync-col");
          const cfg = SYNC_GROUP_CONFIGS[colType];
          if (!cfg) return;

          const allRows = Array.from(board.querySelectorAll(".tgl-4d-row"));
          const sourceRow = allRows.find(r => {
            const inp = r.querySelector(cfg.inputSel);
            return inp && String(inp.value || "").trim() !== "";
          });
          if (!sourceRow) return;

          const sourceChk = sourceRow.querySelector(cfg.checkSel);
          const sourceInp = sourceRow.querySelector(cfg.inputSel);
          if (sourceChk && sourceInp) {
            sourceChk.checked = true;
            propagateNominalToOtherRows(board, cfg, sourceInp);
          }
        });
      });
    }

    board.querySelectorAll("[data-pick-nominal]").forEach(chip => {
      chip.addEventListener("pointerdown", function (e) {
        const activeEl = document.activeElement;
        if (activeEl && board.contains(activeEl) && activeEl.matches(currentMap.inpSel)) {
          lastFocusedBetInput = activeEl;
          if (gameKey === "4d3d2d") lastFocused4dBetInput = activeEl;
          e.preventDefault();
        } else if (lastFocusedBetInput && board.contains(lastFocusedBetInput) && lastFocusedBetInput.matches(currentMap.inpSel)) {
          e.preventDefault();
        }
      });

      chip.addEventListener("click", function () {
        const chosenAmt = this.getAttribute("data-pick-nominal");
        if (!chosenAmt) return;

        const targetInp = getSelectedBetInputForGame(board, gameKey, currentMap.rowSel, currentMap.inpSel);
        if (targetInp) {
          applyValueToBetInput(targetInp, chosenAmt);
        }
      });
    });
  }

  // =================================================================
  // KALKULATOR SHIO GLOBAL OTOMATIS
  // =================================================================
  function getGlobalShioList() {
    const cycle = [
      "Tikus", "Kerbau", "Harimau", "Kelinci", "Naga", "Ular",
      "Kuda", "Kambing", "Monyet", "Ayam", "Anjing", "Babi"
    ];

    const lunarNewYearDates = {
      2024: "2024-02-10",
      2025: "2025-01-29",
      2026: "2026-02-17",
      2027: "2027-02-06",
      2028: "2028-01-26",
      2029: "2029-02-13",
      2030: "2030-02-03"
    };

    const now = new Date();
    let activeLunarYear = now.getFullYear();
    const cnyStr = lunarNewYearDates[activeLunarYear];
    if (cnyStr && now < new Date(`${cnyStr}T00:00:00`)) {
      activeLunarYear -= 1;
    }

    const activeIndex = (((activeLunarYear - 2020) % 12) + 12) % 12;
    const result = [];
    for (let i = 0; i < 12; i++) {
      const shioIdx = (((activeIndex - i) % 12) + 12) % 12;
      const shioNum = i + 1;
      const nums = [];
      for (let n = shioNum; n <= 100; n += 12) {
        nums.push(n === 100 ? "00" : String(n).padStart(2, "0"));
      }
      result.push({
        no: shioNum,
        name: cycle[shioIdx],
        numbers: nums.join(", ")
      });
    }

    return {
      lunarYear: activeLunarYear,
      activeShioName: cycle[activeIndex],
      list: result
    };
  }

  function getEkorFromMarket(market) {
    const raw = pickRightmostNumber(market?.nomor || "");
    const digits = String(raw).replace(/\D/g, "");
    if (!digits) return 0;
    return parseInt(digits[digits.length - 1], 10);
  }

  function getPasaranSeed(market) {
    const str = `${market?.code || ""}__${market?.name || ""}`.toUpperCase();
    let sum = 0;
    for (let i = 0; i < str.length; i++) {
      sum += (str.charCodeAt(i) * (i + 1)) % 97;
    }
    return sum % 10;
  }

  function buildPrediksiForMarket(market) {
    const ekor = getEkorFromMarket(market);
    const seed = getPasaranSeed(market);
    const shioGlobal = getGlobalShioList();

    const uniqueDigits = [];
    const usedDigits = new Set();
    let cursor = (ekor + seed) % 10;
    while (uniqueDigits.length < 4) {
      const step = uniqueDigits.length === 0 ? 0 : (1 + ((seed + uniqueDigits.length * 2) % 3));
      cursor = (cursor + step) % 10;
      if (!usedDigits.has(cursor)) {
        usedDigits.add(cursor);
        uniqueDigits.push(cursor);
      } else {
        cursor = (cursor + 1) % 10;
      }
    }

    const [d1, d2, d3, d4] = uniqueDigits;
    const angkaMain = `${d1}${d2}${d3}${d4}`;

    const allTenDigits = [];
    const baseStart = (ekor + seed) % 10;
    for (let i = 0; i < 10; i++) {
      allTenDigits.push((baseStart + i * 3) % 10);
    }

    const line2DSet = new Set();
    let idxA = 0;
    let idxB = 1;
    let safety = 0;

    while (line2DSet.size < 20 && safety < 500) {
      const a = allTenDigits[idxA % 10];
      const b = allTenDigits[idxB % 10];
      const pair = `${a}${b}`;

      if (!line2DSet.has(pair)) {
        line2DSet.add(pair);
      }

      idxB += 1;
      if (idxB % 10 === 0) {
        idxA += 1;
        idxB = 0;
      }
      safety += 1;
    }

    const line2D = Array.from(line2DSet).slice(0, 20);

    const colokJitu = {
      A: `${d1}${d2}${d3}${d4}`,
      C: `${d2}${d3}${d4}${d1}`,
      K: `${d3}${d4}${d1}${d2}`,
      E: `${d4}${d1}${d2}${d3}`
    };

    const colokMacau = [
      `${d1}${d2}`,
      `${d2}${d3}`,
      `${d3}${d4}`
    ];

    const colokBebas = [d1, d2, d3, d4];

    const shioNames = shioGlobal.list.map(s => s.name.toUpperCase());
    const startShioIdx = (ekor + seed) % shioNames.length;
    const prediksiShio = [];
    for (let i = 0; i < 5; i++) {
      prediksiShio.push(shioNames[(startShioIdx + i * 2) % shioNames.length]);
    }

    const cleanNumStr = String(market?.nomor || "").replace(/\D/g, "");
    const kepalaPatokan = cleanNumStr.length >= 2
      ? cleanNumStr[cleanNumStr.length - 2]
      : String(ekor);

    return {
      marketName: market?.name || "",
      result: market?.nomor || "----",
      kepalaPatokan,
      ekor,
      angkaMain,
      line2D,
      colokJitu,
      colokMacau,
      colokBebas,
      prediksiShio
    };
  }

  function renderPrediksiModalView() {
    const selectEl = document.getElementById("prediksiPasaranSelect");
    if (!Array.isArray(togelMarketsData) || togelMarketsData.length === 0) return;

    const prevSelected = selectEl?.value || selectedMarketName || togelMarketsData[0].name;
    if (selectEl) {
      selectEl.innerHTML = togelMarketsData
        .map(m => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.name)} (${escapeHtml(m.nomor)})</option>`)
        .join("");
      if (Array.from(selectEl.options).some(o => o.value === prevSelected)) {
        selectEl.value = prevSelected;
      } else {
        selectEl.value = togelMarketsData[0].name;
      }
    }

    const activeName = selectEl?.value || togelMarketsData[0].name;
    const marketObj = togelMarketsData.find(m => m.name === activeName) || togelMarketsData[0];
    const pred = buildPrediksiForMarket(marketObj);

    const metaPasaranEl = document.getElementById("predMetaPasaran");
    if (metaPasaranEl) metaPasaranEl.textContent = pred.marketName;

    const metaResultEl = document.getElementById("predMetaResult");
    if (metaResultEl) metaResultEl.textContent = pred.result;

    const metaKepalaEl = document.getElementById("predMetaKepala");
    if (metaKepalaEl) metaKepalaEl.textContent = pred.kepalaPatokan;

    const amEl = document.getElementById("predAngkaMain");
    if (amEl) amEl.textContent = pred.angkaMain;

    const l2dEl = document.getElementById("predLine2D");
    if (l2dEl) {
      l2dEl.innerHTML = pred.line2D
        .map(num => `<span class="pred-2d-pill">${escapeHtml(num)}</span>`)
        .join("");
    }

    const jituEl = document.getElementById("predColokJitu");
    if (jituEl) {
      jituEl.innerHTML = ["A", "C", "K", "E"]
        .map(pos => `<div>${pos} ${escapeHtml(pred.colokJitu[pos])}</div>`)
        .join("");
    }

    const macauEl = document.getElementById("predColokMacau");
    if (macauEl) macauEl.textContent = pred.colokMacau.join(" * ");

    const bebasEl = document.getElementById("predColokBebas");
    if (bebasEl) bebasEl.textContent = pred.colokBebas.join(" * ");

    const shioTitleEl = document.getElementById("predShioTitle");
    if (shioTitleEl) shioTitleEl.textContent = `PREDIKSI SHIO ${pred.marketName}`;

    const shioListEl = document.getElementById("predShioList");
    if (shioListEl) {
      shioListEl.innerHTML = pred.prediksiShio
        .map(s => `<span class="pred-shio-badge">${escapeHtml(s)}</span>`)
        .join("");
    }
  }

  function renderShioModalView() {
    const shioGlobal = getGlobalShioList();
    const headingEl = document.getElementById("shioModalHeading");
    const containerEl = document.getElementById("shioListContainer");

    if (headingEl) {
      headingEl.textContent = `Shio Togel ${shioGlobal.lunarYear}`;
    }

    if (containerEl) {
      const sorted = [...shioGlobal.list].sort((a, b) => a.no - b.no);
      containerEl.innerHTML = sorted.map(item => {
        const pills = String(item.numbers || "")
          .split(",")
          .map(n => n.trim())
          .filter(Boolean)
          .map(n => `<span class="shio-num-chip">${escapeHtml(n)}</span>`)
          .join("");

        return `
          <div class="shio-center-card">
            <div class="shio-center-header">
              <span class="shio-center-name">${escapeHtml(item.name.toUpperCase())}</span>
            </div>
            <div class="shio-center-numbers">${pills}</div>
          </div>
        `;
      }).join("");
    }
  }

  // =================================================================
  // KODE ALAM HARIAN PER PASARAN
  // =================================================================
  const KODE_ALAM_PERISTIWA_LIST = [
    { peristiwa: "Kucing Melintas di Depan Rumah", kategori: "Hewan" },
    { peristiwa: "Ular Kecil Muncul di Pekarangan", kategori: "Hewan" },
    { peristiwa: "Burung Berkicau Pagi Hari", kategori: "Hewan" },
    { peristiwa: "Ikan Berenang di Kolam Jernih", kategori: "Hewan" },
    { peristiwa: "Anjing Menjaga di Halaman", kategori: "Hewan" },
    { peristiwa: "Kupu-Kupu Hinggap di Jendela", kategori: "Hewan" },
    { peristiwa: "Cicak Jatuh di Dinding", kategori: "Hewan" },
    { peristiwa: "Ayam Berkokok Menjelang Fajar", kategori: "Hewan" },
    { peristiwa: "Hujan Rintik Membawa Udara Sejuk", kategori: "Alam & Cuaca" },
    { peristiwa: "Air Mengalir Deras di Parit", kategori: "Alam & Cuaca" },
    { peristiwa: "Angin Sepoi Bertiup Sore Hari", kategori: "Alam & Cuaca" },
    { peristiwa: "Cahaya Matahari Menembus Awan", kategori: "Alam & Cuaca" },
    { peristiwa: "Menemukan Koin di Jalan", kategori: "Kejadian" },
    { peristiwa: "Lampu Teras Menyala Terang", kategori: "Kejadian" },
    { peristiwa: "Pintu Terbuka Tertiup Angin", kategori: "Kejadian" },
    { peristiwa: "Tamu Silaturahmi Tiba-Tiba", kategori: "Kejadian" }
  ];

  function extractResultDigitsBreakdown(market) {
    const raw = pickRightmostNumber(market?.nomor || "");
    const digitsOnly = String(raw || "").replace(/\D/g, "");
    const padded = digitsOnly.length >= 4
      ? digitsOnly.slice(-4)
      : digitsOnly.padStart(4, "0");

    const asDigit = parseInt(padded[0], 10) || 0;
    const kopDigit = parseInt(padded[1], 10) || 0;
    const kepalaDigit = parseInt(padded[2], 10) || 0;
    const ekorDigit = parseInt(padded[3], 10) || 0;

    return {
      rawResult: digitsOnly || "----",
      padded4: padded,
      asDigit,
      kopDigit,
      kepalaDigit,
      ekorDigit
    };
  }

  function computeResultSignature(market) {
    const breakdown = extractResultDigitsBreakdown(market);
    const updatedDate = String(market?.lastUpdatedDate || getTodayFormatted()).trim();
    const periodeCode = String(market?.periode || "").trim();
    return `${market?.name || ""}__${breakdown.rawResult}__${updatedDate}__${periodeCode}`;
  }

  function hashStringToNumber(str) {
    let hash = 2166136261;
    const text = String(str || "");
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function buildSingleKodeAlamForMarket(market) {
    const breakdown = extractResultDigitsBreakdown(market);
    const signature = computeResultSignature(market);
    const seedNum = hashStringToNumber(signature);

    const peristiwaObj = KODE_ALAM_PERISTIWA_LIST[seedNum % KODE_ALAM_PERISTIWA_LIST.length];

    const d2a = (breakdown.kepalaDigit + breakdown.ekorDigit + (seedNum % 9) + 1) % 10;
    const d2b = (breakdown.ekorDigit + breakdown.kopDigit + ((seedNum >>> 3) % 9) + 1) % 10;
    const n2dPrimary = `${d2a}${d2b}`;
    const n2dMirror = `${d2b}${d2a}`;

    const d3Head = (breakdown.kopDigit + breakdown.ekorDigit + ((seedNum >>> 6) % 9) + 1) % 10;
    const n3dPrimary = `${d3Head}${n2dPrimary}`;
    const n3dAlt = `${breakdown.kepalaDigit}${n2dMirror}`;

    const d4As = (breakdown.asDigit + breakdown.ekorDigit + ((seedNum >>> 9) % 9) + 1) % 10;
    const n4dPrimary = `${d4As}${n3dPrimary}`;
    const n4dAlt = `${breakdown.kopDigit}${n3dAlt}`;

    return {
      marketName: market?.name || "-",
      result: market?.nomor || "----",
      updatedDate: market?.lastUpdatedDate || getTodayFormatted(),
      periode: market?.periode || "-",
      signature,
      peristiwa: peristiwaObj.peristiwa,
      kategori: peristiwaObj.kategori,
      digitsInfo: `As ${breakdown.asDigit} · Kop ${breakdown.kopDigit} · Kepala ${breakdown.kepalaDigit} · Ekor ${breakdown.ekorDigit}`,
      twoD: [n2dPrimary, n2dMirror],
      threeD: [n3dPrimary, n3dAlt],
      fourD: [n4dPrimary, n4dAlt]
    };
  }

  function renderKodeAlamModalView(forceRender = false) {
    const selectEl = document.getElementById("kodeAlamPasaranSelect");
    const containerEl = document.getElementById("kodeAlamListContainer");

    if (!Array.isArray(togelMarketsData) || togelMarketsData.length === 0 || !containerEl) return;

    const prevSelected = selectEl?.value || selectedMarketName || togelMarketsData[0].name;
    if (selectEl) {
      selectEl.innerHTML = togelMarketsData
        .map(m => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.name)} (${escapeHtml(m.nomor)})</option>`)
        .join("");
      if (Array.from(selectEl.options).some(o => o.value === prevSelected)) {
        selectEl.value = prevSelected;
      } else {
        selectEl.value = togelMarketsData[0].name;
      }
    }

    const activeName = selectEl?.value || togelMarketsData[0].name;
    const marketObj = togelMarketsData.find(m => m.name === activeName) || togelMarketsData[0];
    const singleItem = buildSingleKodeAlamForMarket(marketObj);

    if (!forceRender && singleItem.signature === lastRenderedKodeAlamSignature && containerEl.innerHTML.trim() !== "") {
      return;
    }
    lastRenderedKodeAlamSignature = singleItem.signature;

    const metaPasaranEl = document.getElementById("kodeAlamMetaPasaran");
    if (metaPasaranEl) metaPasaranEl.textContent = singleItem.marketName;

    const metaResultEl = document.getElementById("kodeAlamMetaResult");
    if (metaResultEl) metaResultEl.textContent = singleItem.result;

    const metaTanggalEl = document.getElementById("kodeAlamMetaTanggal");
    if (metaTanggalEl) metaTanggalEl.textContent = singleItem.updatedDate;

    containerEl.innerHTML = `
      <article class="shio-center-card" style="text-align:left;padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <strong style="font-size:15px;">${escapeHtml(singleItem.peristiwa)}</strong>
          <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(249,115,22,0.18);color:#fb923c;font-weight:700;">
            ${escapeHtml(singleItem.kategori)}
          </span>
        </div>

        <div style="font-size:12px;opacity:.8;margin-bottom:10px;">
          Pasaran <strong>${escapeHtml(singleItem.marketName)}</strong> · Periode <strong>${escapeHtml(singleItem.periode)}</strong> · Result <strong>${escapeHtml(singleItem.result)}</strong> (${escapeHtml(singleItem.digitsInfo)})
        </div>

        <div style="display:grid;gap:7px;font-size:12.5px;">
          <div>
            <span style="opacity:.75;margin-right:6px;">2D:</span>
            ${singleItem.twoD.map(n => `<span class="shio-num-chip">${escapeHtml(n)}</span>`).join(" ")}
          </div>
          <div>
            <span style="opacity:.75;margin-right:6px;">3D:</span>
            ${singleItem.threeD.map(n => `<span class="shio-num-chip">${escapeHtml(n)}</span>`).join(" ")}
          </div>
          <div>
            <span style="opacity:.75;margin-right:6px;">4D:</span>
            ${singleItem.fourD.map(n => `<span class="shio-num-chip">${escapeHtml(n)}</span>`).join(" ")}
          </div>
        </div>
      </article>
    `;
  }

  // =================================================================
  // DATA PASARAN
  // =================================================================
  function buildFallback7Days(codePrefix, latestPeriodeNum, latestNomor) {
    const rows = [];
    const today = new Date();
    for (let offset = 0; offset < 7; offset++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      rows.push({
        tanggal: formatDateDDMMYYYY(d),
        periode: `${codePrefix}-${latestPeriodeNum - offset}`,
        nomor: offset === 0 ? String(latestNomor || "----") : "----"
      });
    }
    return rows;
  }

  function buildDefaultMarketsList() {
    return MASTER_PASARAN.map((cfg, idx) => ({
      id: cfg.name,
      firebaseKey: cfg.firebaseKey,
      name: cfg.name,
      code: cfg.code,
      originalOrder: idx,
      periode: `${cfg.code}-${cfg.defaultPeriode}`,
      nomor: cfg.defaultNomor,
      jamTutup: cfg.jamTutup,
      schedules: Array.isArray(cfg.schedules) ? cfg.schedules : null,
      closedDays: Array.isArray(cfg.closedDays) ? cfg.closedDays : null,
      hasLatestDateResult: isValidResultDigits(cfg.defaultNomor),
      lastUpdatedDate: getTodayFormatted(),
      forceClosed: false,
      history7Days: buildFallback7Days(cfg.code, cfg.defaultPeriode, cfg.defaultNomor)
    }));
  }

  const cachedMarketsRaw = safeStorageGet("kd_live_markets_v7", null) || safeStorageGet("kd_live_markets_v6", null);
  let togelMarketsData = (Array.isArray(cachedMarketsRaw) && cachedMarketsRaw.length >= MASTER_PASARAN.length && MASTER_PASARAN.length > 0)
    ? cachedMarketsRaw
      .filter(m => !isOregonMarket(m.name) && !isOregonMarket(m.code))
      .map((m, i) => {
        const cfg = MASTER_PASARAN.find(c => c.name === m.name || c.firebaseKey === m.firebaseKey) || {};
        return {
          ...m,
          originalOrder: typeof m.originalOrder === "number" ? m.originalOrder : i,
          jamTutup: cfg.jamTutup || m.jamTutup,
          schedules: Array.isArray(cfg.schedules) ? cfg.schedules : (Array.isArray(m.schedules) ? m.schedules : null),
          closedDays: Array.isArray(cfg.closedDays) ? cfg.closedDays : (Array.isArray(m.closedDays) ? m.closedDays : null),
          hasLatestDateResult: typeof m.hasLatestDateResult === "boolean" ? m.hasLatestDateResult : isValidResultDigits(m.nomor)
        };
      })
    : buildDefaultMarketsList();

  if (togelMarketsData.length === 0) {
    togelMarketsData = buildDefaultMarketsList();
  }

  let selectedMarketName = togelMarketsData[0]?.name || "BULLSEYE";
  let activeTglGame = "4d3d2d";
  let active4dMode = "diskon";
  let activeJituPos = "As";
  let rows4dCount = 10;
  let rowsMacauCount = 10;

  // =================================================================
  // LOGIKA TIMER & STATUS PASARAN
  // =================================================================
  function parseTimeParts(timeStr) {
    const m = String(timeStr || "").trim().match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/);
    if (!m) return null;
    return {
      h: parseInt(m[1], 10),
      m: parseInt(m[2], 10),
      s: parseInt(m[3] || "0", 10)
    };
  }

  function isDateStringToday(dateStr) {
    const ts = parseDDMMYYYYToTimestamp(dateStr);
    if (!ts) return false;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return ts === todayStart;
  }

  function formatCountdown(sec) {
    const s = Math.max(0, sec);
    const h = String(Math.floor(s / 3600)).padStart(2, "0");
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const d = String(s % 60).padStart(2, "0");
    return `${h} : ${m} : ${d}`;
  }

  function getNextScheduleTimestamp(now, schedules, hasTodayOrLatestResult) {
    if (!Array.isArray(schedules) || schedules.length === 0) return null;

    const candidates = [];
    for (let dayOffset = -1; dayOffset <= 2; dayOffset++) {
      for (let i = 0; i < schedules.length; i++) {
        const tp = parseTimeParts(schedules[i]);
        if (!tp) continue;
        const dt = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + dayOffset,
          tp.h,
          tp.m,
          tp.s,
          0
        );
        candidates.push(dt.getTime());
      }
    }
    candidates.sort((a, b) => a - b);

    const nowMs = now.getTime();
    for (let i = 0; i < candidates.length; i++) {
      const ts = candidates[i];
      if (ts > nowMs) {
        if (hasTodayOrLatestResult && i > 0 && (nowMs - candidates[i - 1]) <= 7200 * 1000) {
          if (i + 1 < candidates.length) return candidates[i + 1];
        }
        return ts;
      }
    }
    return null;
  }

  function makeHolidayState() {
    return {
      isClosed: false,
      isHoliday: true,
      isClosingSoon: false,
      label: "LIBUR",
      remainingSec: Infinity,
      rankRemainingSec: Infinity
    };
  }

  function makeClosedState() {
    return {
      isClosed: true,
      isHoliday: false,
      isClosingSoon: false,
      label: "TUTUP",
      remainingSec: Infinity,
      rankRemainingSec: Infinity
    };
  }

  function getMarketTimerState(market) {
    if (!market) {
      return makeClosedState();
    }

    const rawStatus = String(market.status || "").trim().toLowerCase();
    const isExplicitHoliday =
      market.isHoliday === true ||
      market.forceHoliday === true ||
      rawStatus === "libur" ||
      rawStatus === "holiday";

    if (isExplicitHoliday) {
      return makeHolidayState();
    }

    if (
      market.forceClosed === true ||
      rawStatus === "tutup" ||
      rawStatus === "closed"
    ) {
      return makeClosedState();
    }

    const now = new Date();

    if (Array.isArray(market.closedDays) && market.closedDays.includes(now.getDay())) {
      return makeHolidayState();
    }

    const hasResultToday = isDateStringToday(market.lastUpdatedDate) && isValidResultDigits(market.nomor);
    const hasAnyValidResult = Boolean(market.hasLatestDateResult) || isValidResultDigits(market.nomor);

    if (Array.isArray(market.schedules) && market.schedules.length > 0) {
      const nextTs = getNextScheduleTimestamp(now, market.schedules, hasResultToday || hasAnyValidResult);
      if (!nextTs) {
        return makeClosedState();
      }
      const remainingSec = Math.max(1, Math.floor((nextTs - now.getTime()) / 1000));
      const isClosingSoon = remainingSec <= CLOSING_SOON_THRESHOLD_SEC;
      return {
        isClosed: false,
        isHoliday: false,
        isClosingSoon,
        label: formatCountdown(remainingSec),
        remainingSec,
        rankRemainingSec: remainingSec
      };
    }

    const tp = parseTimeParts(market.jamTutup);
    if (!tp) {
      return {
        isClosed: false,
        isHoliday: false,
        isClosingSoon: false,
        label: "-- : -- : --",
        remainingSec: Infinity,
        rankRemainingSec: Infinity
      };
    }

    const targetCloseToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      tp.h,
      tp.m,
      tp.s,
      0
    );

    const diffMs = targetCloseToday.getTime() - now.getTime();

    if (diffMs <= 0) {
      if (hasResultToday || hasAnyValidResult) {
        const nextDayClose = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + 1,
          tp.h,
          tp.m,
          tp.s,
          0
        );
        const remainingNextSec = Math.max(1, Math.floor((nextDayClose.getTime() - now.getTime()) / 1000));
        return {
          isClosed: false,
          isHoliday: false,
          isClosingSoon: remainingNextSec <= CLOSING_SOON_THRESHOLD_SEC,
          label: formatCountdown(remainingNextSec),
          remainingSec: remainingNextSec,
          rankRemainingSec: remainingNextSec
        };
      }
      return makeClosedState();
    }

    const remainingSec = Math.floor(diffMs / 1000);
    return {
      isClosed: false,
      isHoliday: false,
      isClosingSoon: remainingSec > 0 && remainingSec <= CLOSING_SOON_THRESHOLD_SEC,
      label: formatCountdown(remainingSec),
      remainingSec,
      rankRemainingSec: remainingSec
    };
  }

  function getSortedMarketsForGrid(marketsList, sortMode, limitTopClosingSoon) {
    if (sortMode === "az") {
      return [...marketsList].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortMode === "za") {
      return [...marketsList].sort((a, b) => b.name.localeCompare(a.name));
    }

    const enriched = marketsList.map(m => ({ market: m, state: getMarketTimerState(m) }));
    const openSoonest = enriched
      .filter(item => !item.state.isClosed && item.state.isClosingSoon)
      .sort((a, b) => a.state.rankRemainingSec - b.state.rankRemainingSec);

    const openOther = enriched
      .filter(item => !item.state.isClosed && !item.state.isHoliday && !item.state.isClosingSoon)
      .sort((a, b) => a.state.rankRemainingSec - b.state.rankRemainingSec);

    const holidayAndClosedList = enriched
      .filter(item => item.state.isClosed || item.state.isHoliday)
      .sort((a, b) => (a.market.originalOrder ?? 999) - (b.market.originalOrder ?? 999));

    const maxTop = typeof limitTopClosingSoon === "number" ? limitTopClosingSoon : TOP_CLOSING_SOON_LIMIT;
    const topSix = [];
    const usedIds = new Set();

    for (let i = 0; i < openSoonest.length && topSix.length < maxTop; i++) {
      topSix.push(openSoonest[i].market);
      usedIds.add(openSoonest[i].market.id);
    }

    for (let i = 0; i < openOther.length && topSix.length < maxTop; i++) {
      if (!usedIds.has(openOther[i].market.id)) {
        topSix.push(openOther[i].market);
        usedIds.add(openOther[i].market.id);
      }
    }

    const remaining = [...openSoonest, ...openOther, ...holidayAndClosedList]
      .map(item => item.market)
      .filter(m => !usedIds.has(m.id));

    return [...topSix, ...remaining];
  }

  // =================================================================
  // SINKRONISASI FIREBASE RTDB
  // =================================================================
  function parseFirebaseDateNode(nodeObj, cfg, idx) {
    const existing = togelMarketsData.find(m => m.name === cfg.name);
    let history7Days = [];

    if (nodeObj && typeof nodeObj === "object") {
      const entries = Object.keys(nodeObj)
        .filter(k => /^\d{2}-\d{2}-\d{4}$/.test(k.trim()))
        .map(dateKey => ({
          tanggal: dateKey.trim(),
          ts: parseDDMMYYYYToTimestamp(dateKey.trim()),
          nomor: pickRightmostNumber(nodeObj[dateKey])
        }))
        .filter(item => item.nomor && item.nomor !== "----")
        .sort((a, b) => b.ts - a.ts);

      if (entries.length > 0) {
        history7Days = entries.slice(0, 7).map((row, rIdx) => ({
          tanggal: row.tanggal,
          periode: `${cfg.code}-${cfg.defaultPeriode - rIdx}`,
          nomor: row.nomor
        }));
      }
    }

    if (history7Days.length === 0) {
      history7Days = existing?.history7Days || buildFallback7Days(cfg.code, cfg.defaultPeriode, cfg.defaultNomor);
    }

    const latestEntry = history7Days[0];
    const latestNum = latestEntry ? latestEntry.nomor : cfg.defaultNomor;

    return {
      id: cfg.name,
      firebaseKey: cfg.firebaseKey,
      name: cfg.name,
      code: cfg.code,
      originalOrder: idx,
      periode: latestEntry.periode,
      nomor: latestNum,
      jamTutup: cfg.jamTutup,
      schedules: Array.isArray(cfg.schedules) ? cfg.schedules : null,
      closedDays: Array.isArray(cfg.closedDays) ? cfg.closedDays : null,
      hasLatestDateResult: isValidResultDigits(latestNum),
      lastUpdatedDate: latestEntry.tanggal,
      forceClosed: false,
      history7Days
    };
  }

  function fetchMarketLiveNode(cfg) {
    const key = encodeURIComponent(cfg.firebaseKey);
    return fetch(`${FIREBASE_DB_URL}/live/${key}.json`, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then(liveData => {
        if (liveData && typeof liveData === "object") return liveData;
        return fetch(`${FIREBASE_DB_URL}/data-pasaran/${key}.json`, { cache: "no-store" })
          .then(r2 => (r2.ok ? r2.json() : null))
          .catch(() => null);
      })
      .catch(() => null);
  }

  function syncLiveDataFromFirebase() {
    if (MASTER_PASARAN.length === 0) return;

    Promise.all(
      MASTER_PASARAN.map(cfg => fetchMarketLiveNode(cfg))
    ).then(results => {
      togelMarketsData = MASTER_PASARAN.map((cfg, idx) =>
        parseFirebaseDateNode(results[idx], cfg, idx)
      );
      safeStorageSet("kd_live_markets_v7", togelMarketsData);

      if (!togelMarketsData.some(m => m.name === selectedMarketName)) {
        selectedMarketName = togelMarketsData[0].name;
      }

      settleInvoicesWithLiveResults();
      renderAllSyncedMarketViews();
      renderInvoiceTogelList();
      renderPrediksiModalView();
      renderKodeAlamModalView();
      renderShioModalView();
    });
  }

  function buildMarketCardHtml(m) {
    const timerState = getMarketTimerState(m);
    const cardClasses = [
      "tgl-market-card",
      timerState.isClosingSoon ? "is-closing-soon" : "",
      timerState.isClosed ? "is-closed-card" : "",
      timerState.isHoliday ? "is-holiday-card" : ""
    ].filter(Boolean).join(" ");

    const timerClasses = [
      "tgl-market-timer",
      timerState.isClosed ? "is-closed" : "",
      timerState.isHoliday ? "is-holiday" : ""
    ].filter(Boolean).join(" ");

    return `
      <div class="${cardClasses}" data-select-market="${escapeHtml(m.name)}" data-market-closed="${timerState.isClosed ? "1" : "0"}" data-market-holiday="${timerState.isHoliday ? "1" : "0"}">
        <div class="tgl-market-bar">${escapeHtml(m.name)}</div>
        <div class="tgl-market-num">${escapeHtml(m.nomor)}</div>
        <div class="${timerClasses}" data-market-timer="${escapeHtml(m.id)}">
          ${escapeHtml(timerState.label)}
        </div>
      </div>
    `;
  }

  function renderHomePasaranGrid() {
    const homeGrid = document.getElementById("pasaranGrid");
    if (!homeGrid) return;

    const keyword = (document.getElementById("searchPasaran")?.value || "").trim().toLowerCase();
    const filtered = togelMarketsData.filter(m =>
      m.name.toLowerCase().includes(keyword) || m.code.toLowerCase().includes(keyword)
    );
    const sorted = getSortedMarketsForGrid(filtered, "default", TOP_CLOSING_SOON_LIMIT);
    homeGrid.innerHTML = sorted.map(buildMarketCardHtml).join("");
  }

  function renderTogelLobbyGrid() {
    const grid = document.getElementById("tglLobbyGrid");
    if (!grid) return;

    const keyword = (document.getElementById("tglLobbySearchInput")?.value || "").trim().toLowerCase();
    const sortMode = document.getElementById("tglLobbySortSelect")?.value || "default";

    const filtered = togelMarketsData.filter(m =>
      m.name.toLowerCase().includes(keyword) || m.code.toLowerCase().includes(keyword)
    );
    const sorted = getSortedMarketsForGrid(filtered, sortMode, TOP_CLOSING_SOON_LIMIT);
    grid.innerHTML = sorted.map(buildMarketCardHtml).join("");
  }

  function syncResultFilterDropdown() {
    const resSelect = document.getElementById("resPasaranFilter");
    if (!resSelect) return;
    const currentVal = resSelect.value || "ALL";
    const nextHtml = [`<option value="ALL">Semua</option>`].concat(
      togelMarketsData.map(m => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.name)}</option>`)
    ).join("");

    if (resSelect.innerHTML !== nextHtml) {
      resSelect.innerHTML = nextHtml;
    }
    if (Array.from(resSelect.options).some(o => o.value === currentVal) && resSelect.value !== currentVal) {
      resSelect.value = currentVal;
    }
  }

  function renderAllSyncedMarketViews() {
    renderHomePasaranGrid();
    renderTogelLobbyGrid();
    populateActiveMarketDropdown();
    syncResultFilterDropdown();
    renderResultTogelTable();
    updateBetModalMarketStatus();
  }

  function crc16CcittFalse(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let bit = 0; bit < 8; bit++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildDynamicQrisPayload(staticQris, amountInt) {
    const clean = String(staticQris || "").trim();
    if (!clean || clean.includes("TEMPEL_HASIL_SALIN_QRIS")) return "";

    const withoutCrc = clean.replace(/6304[0-9A-Fa-f]{4}$/, "");
    let payload = withoutCrc.replace("010211", "010212");
    payload = payload.replace(/54\d{2}\d+(\.\d+)?/, "");

    const hasAmount = Number.isFinite(Number(amountInt)) && Number(amountInt) > 0;
    const amtStr = String(Math.round(Number(amountInt || 0)));
    const tag54 = hasAmount
      ? `54${String(amtStr.length).padStart(2, "0")}${amtStr}`
      : "";

    const bodyWithAmount = `${payload}${tag54}6304`;
    const crc = crc16CcittFalse(bodyWithAmount);
    return `${bodyWithAmount}${crc}`;
  }

  function renderDynamicQrisFromDepositInput() {
    const canvas = document.getElementById("qrisDynamicCanvas");
    const labelEl = document.getElementById("qrisDynamicNominalLabel");
    const noteEl = document.getElementById("qrisScanNote");
    const amt = parseInt(document.getElementById("depoJumlah")?.value || "0", 10);
    const validAmt = !isNaN(amt) && amt > 0 ? amt : 0;

    if (labelEl) {
      labelEl.textContent = validAmt > 0
        ? `Nominal QRIS: Rp ${formatIDR(validAmt)}`
        : "Nominal: Belum diisi (QRIS Standar)";
    }

    const qrisText = buildDynamicQrisPayload(CFG.STATIC_QRIS, validAmt);
    if (!canvas) return;

    if (!qrisText) {
      if (noteEl) noteEl.textContent = "STATIC_QRIS belum dikonfigurasi dengan benar.";
      return;
    }

    if (typeof window.QRCode === "undefined" || typeof window.QRCode.toCanvas !== "function") {
      if (noteEl) {
        noteEl.textContent = "Library QRCode belum termuat (cek <script> qrcode.min.js di index.html).";
      }
      return;
    }

    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    window.QRCode.toCanvas(canvas, qrisText, {
      width: 210,
      margin: 1,
      errorCorrectionLevel: "M"
    }, function (err) {
      if (err) {
        if (noteEl) noteEl.textContent = "Gagal membuat gambar QRIS: " + (err.message || err);
      } else if (noteEl) {
        noteEl.textContent = "Ketik jumlah deposit di bawah — kode QRIS otomatis menyesuaikan nominal.";
      }
    });
  }

  // =================================================================
  // PROMOSI & REFERRAL
  // =================================================================
  let adminPromosiList = safeStorageGet("kd_admin_promosi", null) || DEFAULT_PROMOS;

  function renderPromosiList() {
    const container = document.getElementById("promoListContainer");
    if (!container) return;

    if (!Array.isArray(adminPromosiList) || adminPromosiList.length === 0) {
      container.innerHTML = `
        <div class="promo-empty-state">
          Belum ada banner promosi yang dikirim dari halaman admin.
        </div>
      `;
      return;
    }

    container.innerHTML = adminPromosiList.map((item, idx) => {
      const imgSrc = escapeHtml(item.image || item.url || "");
      const titleTxt = escapeHtml(item.title || item.judul || `Promosi #${idx + 1}`);
      const promoCode = escapeHtml(item.kodePromo || item.code || "");
      return `
        <article class="promo-banner-card" data-promo-code="${promoCode}">
          <div class="promo-banner-img-wrap">
            <img src="${imgSrc}" alt="${titleTxt}" loading="lazy" decoding="async" />
          </div>
          <div class="promo-banner-caption">${titleTxt}</div>
        </article>
      `;
    }).join("");

    container.querySelectorAll(".promo-banner-card").forEach(card => {
      card.addEventListener("click", function () {
        const code = this.getAttribute("data-promo-code");
        if (code && currentUser) {
          openSubModal("depositModal", "qris");
          const depoPromoInput = document.getElementById("depoPromo");
          if (depoPromoInput) depoPromoInput.value = code;
        }
      });
    });
  }

  function syncPromosiFromFirebase() {
    fetch(`${FIREBASE_DB_URL}/promosi.json`, { cache: "no-store" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data) return;
        const parsed = Array.isArray(data)
          ? data.filter(Boolean)
          : Object.keys(data).map(k => ({ id: k, ...data[k] }));
        if (parsed.length > 0) {
          adminPromosiList = parsed;
          safeStorageSet("kd_admin_promosi", adminPromosiList);
          renderPromosiList();
        }
      })
      .catch(() => {});
  }

  const referralData = safeStorageGet("kd_referral_data", null) || DEFAULT_REFERRAL;

  function getAppBaseUrl() {
    const origin = (window.location.origin && window.location.origin !== "null")
      ? window.location.origin
      : "";
    const pathname = String(window.location.pathname || "/");
    const folderPath = pathname
      .replace(/\/[^/]*\.[a-zA-Z0-9]+$/, "/")
      .replace(/\/+$/, "");
    return `${origin}${folderPath}`;
  }

  function renderReferralPage() {
    const baseUrl = getAppBaseUrl() || "https://tunggalpaito.online/king-darat";
    const refCode = referralData.code || "2oajlu";
    const fullRefLink = `${baseUrl}/register?r=${encodeURIComponent(refCode)}`;

    const linkEl = document.getElementById("refLinkDisplay");
    const codeEl = document.getElementById("refCodeDisplay");
    if (linkEl) linkEl.textContent = fullRefLink;
    if (codeEl) codeEl.textContent = refCode;

    const rate = referralData.komisiRate || {};
    const el4D = document.getElementById("refKomisi4D");
    const el3D = document.getElementById("refKomisi3D");
    const el2D = document.getElementById("refKomisi2D");
    const elColok = document.getElementById("refKomisiColok");
    if (el4D) el4D.textContent = rate.togel4d || rate.togel || "%";
    if (el3D) el3D.textContent = rate.togel3d || rate.togel || "%";
    if (el2D) el2D.textContent = rate.togel2d || rate.togel || "%";
    if (elColok) elColok.textContent = rate.colok || rate.casino || "%";

    const friends = Array.isArray(referralData.friends) ? referralData.friends : [];
    const totalEl = document.getElementById("refTotalFriendsCount");
    if (totalEl) totalEl.textContent = String(friends.length);

    const friendsBody = document.getElementById("refFriendsTableBody");
    if (friendsBody) {
      friendsBody.innerHTML = friends.map(f => `
        <tr>
          <td>${escapeHtml(f.tglGabung)}</td>
          <td>${escapeHtml(f.username)}</td>
          <td>${f.sudahDeposit ? '<span class="ref-badge-ya">Ya</span>' : '<span class="ref-badge-tidak">Belum</span>'}</td>
          <td>${escapeHtml(f.loginTerakhir)}</td>
        </tr>
      `).join("");
    }

    const komisiBody = document.getElementById("refKomisiHistoryBody");
    if (komisiBody) {
      const hist = Array.isArray(referralData.komisiHistory) ? referralData.komisiHistory : [];
      komisiBody.innerHTML = hist.map(k => `
        <tr>
          <td>${escapeHtml(k.tanggal)}</td>
          <td>${escapeHtml(k.username)}</td>
          <td class="align-right">${formatIDR(k.komisi)}</td>
        </tr>
      `).join("");
    }
  }

  function fallbackCopyText(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (_) {}
    document.body.removeChild(ta);
  }

  function copyToClipboardWithFeedback(textToCopy, btnElement) {
    if (!btnElement) return;
    const originalLabel = btnElement.textContent;
    const showCopied = () => {
      btnElement.textContent = "Copied!";
      setTimeout(() => {
        btnElement.textContent = originalLabel;
      }, 1500);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy).then(showCopied).catch(() => {
        fallbackCopyText(textToCopy);
        showCopied();
      });
    } else {
      fallbackCopyText(textToCopy);
      showCopied();
    }
  }

  // =================================================================
  // INVOICE, PERHITUNGAN MENANG OTOMATIS & CARA BERMAIN
  // =================================================================
  function parseBetAmountsFromBlock(bet) {
    const qty = Math.max(1, Number(bet.qty || (Array.isArray(bet.numbers) ? bet.numbers.length : 1) || 1));
    let betAmount = Number(bet.betAmount || 0);
    let payAmount = Number(bet.payAmount || 0);

    if ((!betAmount || !payAmount) && bet.betInfo) {
      const mBet = String(bet.betInfo).match(/Bet@([\d.,]+)/i);
      const mPay = String(bet.betInfo).match(/Pay@([\d.,]+)/i);
      if (!betAmount && mBet) betAmount = parseInt(mBet[1].replace(/[^\d]/g, ""), 10) || 0;
      if (!payAmount && mPay) payAmount = parseInt(mPay[1].replace(/[^\d]/g, ""), 10) || 0;
    }

    if (!betAmount && payAmount) betAmount = payAmount;
    if (!payAmount && betAmount) payAmount = betAmount;

    return {
      qty,
      betAmount,
      payAmount,
      totalBlockPay: payAmount * qty
    };
  }

  function getShioNameFor2D(last2Str) {
    const num2d = parseInt(String(last2Str || "00").slice(-2), 10);
    const val1To100 = isNaN(num2d) ? 100 : (num2d === 0 ? 100 : num2d);
    const shioData = getGlobalShioList();
    for (let i = 0; i < shioData.list.length; i++) {
      const item = shioData.list[i];
      const parts = String(item.numbers || "")
        .split(",")
        .map(s => {
          const n = parseInt(s.trim(), 10);
          return n === 0 ? 100 : n;
        });
      if (parts.includes(val1To100)) {
        return item.name;
      }
    }
    return "";
  }

  function evaluateBetBlockWin(bet, resultDigits, isMacau5D) {
    const jenisUpper = String(bet.jenis || "").toUpperCase().trim();
    const nums = Array.isArray(bet.numbers) ? bet.numbers : [];
    const { betAmount, payAmount } = parseBetAmountsFromBlock(bet);
    const cleanRes = String(resultDigits || "").replace(/\D/g, "");

    if (!/^\d{4,5}$/.test(cleanRes) || betAmount <= 0 || nums.length === 0) {
      return {
        isWin: false,
        hadiah: 0,
        refundBayar: 0,
        totalDiterima: 0
      };
    }

    const res5 = cleanRes.length >= 5 ? cleanRes.slice(-5) : "";
    const res4 = cleanRes.slice(-4);
    const res3 = cleanRes.slice(-3);
    const res2 = cleanRes.slice(-2);
    const digitsArr = (isMacau5D && res5 ? res5 : res4).split("");
    const posMap5D = {
      AS5: cleanRes.length >= 5 ? cleanRes[cleanRes.length - 5] : "",
      AS: cleanRes.length >= 4 ? cleanRes[cleanRes.length - 4] : "",
      KOP: cleanRes.length >= 3 ? cleanRes[cleanRes.length - 3] : "",
      KEPALA: cleanRes.length >= 2 ? cleanRes[cleanRes.length - 2] : "",
      EKOR: cleanRes.length >= 1 ? cleanRes[cleanRes.length - 1] : ""
    };

    let hadiah = 0;
    let refundBayar = 0;

    if (/^(5D|4D|3D|2D)-(DISKON|FULL|BB)/.test(jenisUpper)) {
      const m = jenisUpper.match(/^(5D|4D|3D|2D)-(DISKON|FULL|BB)/);
      const tier = m[1];
      const mode = m[2];

      const multMap = {
        DISKON: { "5D": 25000, "4D": 3300, "3D": 400, "2D": 70 },
        FULL: { "5D": 50000, "4D": 10000, "3D": 1000, "2D": 100 },
        BB: { "5D": 500, "4D": 200, "3D": 100, "2D": 20 }
      };

      const targetRes = tier === "5D" ? res5 : (tier === "4D" ? res4 : (tier === "3D" ? res3 : res2));
      const mult = (multMap[mode] && multMap[mode][tier]) || 0;

      nums.forEach(rawNum => {
        const guess = String(rawNum || "").trim();
        if (guess && targetRes && guess === targetRes) {
          hadiah += Math.round(betAmount * mult);
        }
      });
    } else if (jenisUpper.includes("COLOK BEBAS")) {
      const perHitMult = isMacau5D ? 1.1 : 1.5;
      nums.forEach(rawNum => {
        const d = String(rawNum || "").trim();
        const hitCount = digitsArr.filter(ch => ch === d).length;
        if (hitCount > 0) {
          hadiah += Math.round(betAmount * perHitMult * hitCount);
          refundBayar += payAmount;
        }
      });
    } else if (jenisUpper.includes("COLOK MACAU")) {
      const multTable = isMacau5D
        ? { 2: 4.5, 3: 8, 4: 13, 5: 20 }
        : { 2: 6.5, 3: 11, 4: 18 };

      nums.forEach(rawNum => {
        const pair = String(rawNum || "").replace(/\D/g, "");
        if (pair.length !== 2) return;
        const d1 = pair[0];
        const d2 = pair[1];
        const c1 = digitsArr.filter(ch => ch === d1).length;
        const c2 = digitsArr.filter(ch => ch === d2).length;

        if (d1 === d2) {
          if (c1 >= 2) {
            const catCount = Math.min(c1, isMacau5D ? 5 : 4);
            const mult = multTable[catCount] || multTable[2];
            hadiah += Math.round(betAmount * mult);
            refundBayar += payAmount;
          }
        } else if (c1 > 0 && c2 > 0) {
          const catCount = Math.min(c1 + c2, isMacau5D ? 5 : 4);
          const mult = multTable[catCount] || multTable[2];
          hadiah += Math.round(betAmount * mult);
          refundBayar += payAmount;
        }
      });
    } else if (jenisUpper.includes("COLOK JITU")) {
      const posMatch = jenisUpper.match(/\((AS5|AS|KOP|KEPALA|EKOR)\)/);
      const posKey = posMatch ? posMatch[1] : "AS";
      const actualDigit = posMap5D[posKey] || "";

      nums.forEach(rawNum => {
        const d = String(rawNum || "").trim();
        if (actualDigit && d === actualDigit) {
          hadiah += Math.round(betAmount * 8);
          refundBayar += payAmount;
        }
      });
    } else if (jenisUpper.includes("SHIO")) {
      const winningShio = getShioNameFor2D(res2).toUpperCase();
      nums.forEach(rawNum => {
        const guessShio = String(rawNum || "").trim().toUpperCase();
        if (winningShio && guessShio === winningShio) {
          hadiah += Math.round(betAmount * 9.5);
          refundBayar += payAmount;
        }
      });
    }

    const totalDiterima = hadiah + refundBayar;
    return {
      isWin: totalDiterima > 0,
      hadiah,
      refundBayar,
      totalDiterima
    };
  }

  function findLatestResultForInvoice(inv) {
    const periodeStr = String(inv.periode || "").trim();
    const prefix = periodeStr.split("-")[0]?.trim().toUpperCase();

    const market = togelMarketsData.find(m =>
      String(m.periode || "").toUpperCase() === periodeStr.toUpperCase() ||
      (prefix && (String(m.code || "").toUpperCase() === prefix || String(m.name || "").toUpperCase().startsWith(prefix)))
    );

    if (market) {
      if (Array.isArray(market.history7Days)) {
        const sortedHist = [...market.history7Days].sort(
          (a, b) => parseDDMMYYYYToTimestamp(b.tanggal) - parseDDMMYYYYToTimestamp(a.tanggal)
        );
        const latestValidHist = sortedHist.find(r => isValidResultDigits(r.nomor));
        if (latestValidHist) {
          return { nomor: latestValidHist.nomor, market };
        }
      }
      if (isValidResultDigits(market.nomor)) {
        return { nomor: market.nomor, market };
      }
    }

    if (isValidResultDigits(inv.result)) {
      return { nomor: inv.result, market: market || null };
    }

    return { nomor: "----", market: market || null };
  }

  function settleInvoicesWithLiveResults() {
    let addedToSaldo = 0;
    let changed = false;

    invoiceTogelData.forEach(inv => {
      const found = findLatestResultForInvoice(inv);
      const resNum = found.nomor;
      const isMacau5D = isMacau5DMarket(found.market || inv.periode);

      if (resNum && resNum !== "----" && inv.result !== resNum) {
        inv.result = resNum;
        changed = true;
      }

      if (!isValidResultDigits(resNum)) {
        inv.totalHadiah = Number(inv.totalHadiah || 0);
        inv.totalRefundBayar = Number(inv.totalRefundBayar || 0);
        inv.totalMenang = Number(inv.totalMenang || 0);
        return;
      }

      let invHadiah = 0;
      let invRefund = 0;
      let invTotalMenang = 0;
      const evaluatedBets = (Array.isArray(inv.bets) ? inv.bets : []).map(bet => {
        const evalRes = evaluateBetBlockWin(bet, resNum, isMacau5D);
        invHadiah += evalRes.hadiah;
        invRefund += evalRes.refundBayar;
        invTotalMenang += evalRes.totalDiterima;
        return {
          ...bet,
          isWin: evalRes.isWin,
          hadiahAmt: evalRes.hadiah,
          refundBayarAmt: evalRes.refundBayar,
          winTotalAmt: evalRes.totalDiterima
        };
      });

      inv.bets = evaluatedBets;
      inv.totalHadiah = invHadiah;
      inv.totalRefundBayar = invRefund;
      inv.totalMenang = invTotalMenang;

      if (!inv.settled) {
        inv.settled = true;
        inv.settledAt = getNowDateTimeFormatted();
        if (invTotalMenang > 0) {
          addedToSaldo += invTotalMenang;
        }
        changed = true;
      }
    });

    if (changed) {
      saveAccountHistory("kd_invoices", invoiceTogelData);
    }

    if (addedToSaldo > 0 && currentUser) {
      mutateMemberBalance({
        deltaSaldo: addedToSaldo,
        direction: "in",
        category: "togel_win",
        refId: `win_${Date.now()}`,
        note: "Settlement kemenangan invoice togel"
      });
    }

    return addedToSaldo;
  }

  function getCaraBermainContent(tabKey) {
    if (tabKey === "shio") {
      const shioGlobal = getGlobalShioList();
      const rowsHtml = shioGlobal.list.map(item => `
        <tr>
          <td>${item.no} (${escapeHtml(item.name)})</td>
          <td>${escapeHtml(item.numbers)}</td>
        </tr>
      `).join("");

      return `
        <h2 class="guide-game-heading">Shio (Tahun ${escapeHtml(shioGlobal.activeShioName)} ${shioGlobal.lunarYear})</h2>
        <div class="guide-text-block">
          <p class="guide-shio-intro">
            Struktur: ABCD<br>
            Menebak SHIO dari posisi 2D<br>
            SHIO merupakan 12 lambang kelahiran dalam penanggalan China.<br>
            Dalam permainan ini, setiap lambang diwakili dengan satu nomor (otomatis mengikuti Shio Global berlaku).
          </p>
        </div>
        <table class="guide-shio-table">
          <thead>
            <tr>
              <th class="guide-shio-col-num">Shio</th>
              <th>Nomor terkait</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }

    const staticGuides = {
      "4d3d2d": `
        <h2 class="guide-game-heading">4D, 3D dan 2D</h2>
        <div class="guide-text-block">
          <p>Menebak 4 angka, 3 angka dan 2 angka.</p>
          <p>Struktur: ABCD</p>
          <p>
            Misalnya keluar : 4321<br>
            Berarti pemenang untuk<br>
            4D = 4321<br>
            3D = 321<br>
            2D = 21
          </p>
          <p>
            (Catatan: nilai bet minimal 500 perak untuk 4D, 3D dan 2D)<br>
            Aturan bermain:<br>
            1. Jika anda membeli diluar dari nomor yang dikeluarkan, berarti anda kalah dan uang tidak dikembalikan sama sekali.<br>
            2. Jika anda membeli masing 100rb untuk angka:<br>
            4D = 4321<br>
            3D = 321<br>
            2D = 21<br>
            (Khusus untuk 4D, 3D dan 2D diberikan diskon tambahan. Diskon akan makin besar jika nilai akumulasi bet dalam satu periode makin besar).
          </p>
          <p>
            Berarti kemenangan anda adalah:<br>
            4D = 100rb x [Indeks kemenangan untuk 4D]<br>
            3D = 100rb x [Indeks kemenangan untuk 3D]<br>
            2D = 100rb x [Indeks kemenangan untuk 2D]<br>
            (Catatan: nilai bet 100rb tidak dikembalikan ke member)
          </p>
          <p>
            <strong>2D Posisi (Depan, Tengah, Belakang)</strong><br>
            Struktur: ABCD<br>
            2D Depan = AB<br>
            2D Tengah = BC<br>
            2D Belakang = CD
          </p>
        </div>
      `,
      "colok_bebas": `
        <h2 class="guide-game-heading">COLOK BEBAS</h2>
        <div class="guide-text-block">
          <p>Menebak satu angka dari 4D. Posisi angka bisa dimana saja. (Minimal Bet 5.000)</p>
          <p>
            Struktur: ABCD<br>
            Analisis I:<br>
            Keluar : 4<span class="guide-highlight-red">3</span>21<br>
            Misalnya dibeli <span class="guide-highlight-red">3</span> dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + [Indeks kemenangan untuk colok bebas]<br>
            Analisis II:<br>
            Keluar : 4<span class="guide-highlight-red">33</span>1<br>
            Misalnya dibeli <span class="guide-highlight-red">3</span> dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + ([Indeks kemenangan untuk colok bebas] x 2)
          </p>
          <p>Dan seterusnya untuk setiap kembaran yang berhasil ditebak, otomatis mendapat kelipatan [Indeks kemenangan untuk colok bebas]</p>
        </div>
      `,
      "macau": `
        <h2 class="guide-game-heading">Macau / Colok Bebas 2D</h2>
        <div class="guide-text-block">
          <p>Cara kerja seperti colok bebas tapi mesti yang keluar 2 angka dari 4D. (Minimal Bet 5.000)</p>
          <p>Struktur: ABCD</p>
          <p>
            Analisis I:<br>
            Keluar : 4321<br>
            Misalnya dibeli 4 dan 2 dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + [Indeks kemenangan untuk colok bebas 2D, kategori: 2 digit]
          </p>
          <p>
            Analisis II:<br>
            Keluar : 4321<br>
            Misalnya dibeli 4 dan 6 dengan nilai 100rb.<br>
            Berarti KALAH dan nilai betting tidak dikembalikan
          </p>
          <p>
            Analisis III:<br>
            Keluar : 4331<br>
            Misalnya dibeli 4 dan 3 dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + [Indeks kemenangan untuk colok bebas 2D, kategori: 3 digit]
          </p>
        </div>
      `,
      "colok_jitu": `
        <h2 class="guide-game-heading">Colok Jitu</h2>
        <div class="guide-text-block">
          <p>Menebak satu angka pada posisi tertentu dari 4D. (Minimal Bet 5.000)</p>
          <p>Struktur: ABCD</p>
          <p>
            Analisis I:<br>
            Keluar : 4321<br>
            Misalnya dibeli 4 pada posisi AS dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + [Indeks kemenangan untuk colok jitu]
          </p>
          <p>
            Analisis II:<br>
            Keluar : 4331<br>
            Misalnya dibeli 3 pada posisi KOP dengan nilai 100rb.<br>
            Berarti menang:<br>
            100rb + [Indeks kemenangan untuk colok jitu]. Hasilnya sama dengan analisis I karena hanya memperhatikan posisi yang dipasang.
          </p>
          <p>
            Analisis III:<br>
            Keluar : 4331<br>
            Misalnya dibeli 4 pada posisi EKOR dengan nilai 100rb.<br>
            Berarti kalah. Biarpun nilai 4 keluar pada posisi AS tapi tidak akan mepengaruhi pemilihan di posisi EKOR
          </p>
        </div>
      `
    };

    return staticGuides[tabKey] || staticGuides["4d3d2d"];
  }

  // =================================================================
  // REFERENSI DOM, RIWAYAT MAJU-MUNDUR & KONTROL NAVIGASI
  // =================================================================
  const guestElements = document.querySelectorAll(".guest-only");
  const memberElements = document.querySelectorAll(".member-only");

  const heroUsername = document.getElementById("heroUsername");
  const drawerUsername = document.getElementById("drawerUsername");
  const heroSaldo = document.getElementById("heroSaldo");
  const drawerSaldo = document.getElementById("drawerSaldo");
  const wdModalSaldo = document.getElementById("wdModalSaldo");

  const depositModal = document.getElementById("depositModal");
  const withdrawModal = document.getElementById("withdrawModal");
  const resultModal = document.getElementById("resultModal");
  const invoiceModal = document.getElementById("invoiceModal");
  const caraBermainModal = document.getElementById("caraBermainModal");
  const promosiModal = document.getElementById("promosiModal");
  const referralModal = document.getElementById("referralModal");
  const togelLobbyModal = document.getElementById("togelLobbyModal");
  const togelBetModal = document.getElementById("togelBetModal");
  const prediksiModal = document.getElementById("prediksiModal");
  const shioModal = document.getElementById("shioModal");
  const kodeAlamModal = document.getElementById("kodeAlamModal");

  const sideDrawer = document.getElementById("sideDrawer");
  const drawerOverlay = document.getElementById("drawerOverlay");
  const menuOpenBtn = document.getElementById("menuOpenBtn");
  const drawerCloseBtn = document.getElementById("drawerCloseBtn");

  const tabBtnQris = document.getElementById("tabBtnQris");
  const tabBtnRiwayat = document.getElementById("tabBtnRiwayat");
  const tabContentQris = document.getElementById("tabContentQris");
  const tabContentRiwayat = document.getElementById("tabContentRiwayat");

  const VIEW_TO_HASH_SLUG = {
    home: "home",
    drawer: "drawer",
    togelBetModal: "pasang",
    togelLobbyModal: "lobby",
    prediksiModal: "prediksi",
    shioModal: "shio",
    kodeAlamModal: "kode-alam",
    depositModal: "deposit",
    withdrawModal: "withdraw",
    resultModal: "result",
    invoiceModal: "invoice",
    caraBermainModal: "cara-bermain",
    promosiModal: "promosi",
    referralModal: "referral",
    registerModal: "register"
  };

  const HASH_SLUG_TO_VIEW = Object.keys(VIEW_TO_HASH_SLUG).reduce((acc, viewKey) => {
    acc[VIEW_TO_HASH_SLUG[viewKey]] = viewKey;
    return acc;
  }, {});

  function buildHistoryHash(viewName, subOption = "") {
    if (!viewName || viewName === "home") return "#home";
    const slug = VIEW_TO_HASH_SLUG[viewName] || viewName;
    return subOption ? `#${slug}/${encodeURIComponent(subOption)}` : `#${slug}`;
  }

  function recordHistoryStep(viewName, subOption = "", replace = false) {
    if (isNavigatingHistory || !window.history) return;
    const statePayload = {
      kdView: viewName || "home",
      kdSub: subOption || "",
      kdMarket: selectedMarketName || "",
      kdAnchor: true
    };
    const hash = buildHistoryHash(statePayload.kdView, statePayload.kdSub);
    try {
      if (replace && typeof window.history.replaceState === "function") {
        window.history.replaceState(statePayload, "", hash);
      } else if (typeof window.history.pushState === "function") {
        window.history.pushState(statePayload, "", hash);
        internalHistoryDepth += 1;
      }
    } catch (_) {}
  }

  function ensureHomeAnchorInSession() {
    if (
      !window.history ||
      typeof window.history.replaceState !== "function" ||
      typeof window.history.pushState !== "function"
    ) {
      return;
    }
    try {
      const homeState = {
        kdView: "home",
        kdSub: "",
        kdMarket: selectedMarketName || "",
        kdAnchor: true
      };
      const currentHash = String(window.location.hash || "").trim();
      const hasInitialSubHash = currentHash && currentHash !== "#" && currentHash !== "#home";

      if (!hasInitialSubHash) {
        window.history.replaceState(homeState, "", "#home");
      }
      if (!window.history.state || !window.history.state.kdHasGuard) {
        window.history.pushState({ ...homeState, kdHasGuard: true }, "", "#home");
        internalHistoryDepth = Math.max(1, internalHistoryDepth);
      }
      if (hasInitialSubHash) {
        const rawHash = currentHash.replace(/^#/, "");
        const parts = rawHash.split("/");
        const slug = decodeURIComponent(parts[0] || "");
        const subOpt = decodeURIComponent(parts.slice(1).join("/") || "");
        const mappedView = HASH_SLUG_TO_VIEW[slug] || slug;
        if (mappedView && mappedView !== "home") {
          recordHistoryStep(mappedView, subOpt, false);
        }
      }
    } catch (_) {}
  }

  function getCurrentOpenView() {
    if (sideDrawer && (sideDrawer.classList.contains("open") || sideDrawer.classList.contains("active"))) {
      return { view: "drawer", sub: "" };
    }
    const modalIds = [
      "togelBetModal",
      "togelLobbyModal",
      "prediksiModal",
      "shioModal",
      "kodeAlamModal",
      "registerModal",
      "depositModal",
      "withdrawModal",
      "resultModal",
      "invoiceModal",
      "caraBermainModal",
      "promosiModal",
      "referralModal"
    ];
    for (let i = 0; i < modalIds.length; i++) {
      const id = modalIds[i];
      const el = document.getElementById(id);
      if (el && !el.classList.contains("hidden-view")) {
        return {
          view: id,
          sub: id === "togelBetModal" ? (selectedMarketName || "") : ""
        };
      }
    }
    return { view: "home", sub: "" };
  }

  function openDrawer(fromHistory = false) {
    if (!sideDrawer || !drawerOverlay) return;
    sideDrawer.classList.add("open");
    drawerOverlay.classList.add("open");
    sideDrawer.setAttribute("aria-hidden", "false");
    drawerOverlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    if (!fromHistory && !isNavigatingHistory) {
      recordHistoryStep("drawer", "", false);
    }
  }

  function closeDrawerIfOpen() {
    if (sideDrawer) {
      sideDrawer.classList.remove("open", "active");
      sideDrawer.setAttribute("aria-hidden", "true");
    }
    if (drawerOverlay) {
      drawerOverlay.classList.remove("open", "active");
      drawerOverlay.setAttribute("aria-hidden", "true");
    }
    document.body.style.overflow = "";
  }

  function scrollToSectionSafely(targetId, shouldFocusUser = false) {
    const targetEl = document.getElementById(targetId);
    const headerEl = document.getElementById("fixedTopHeader");
    if (!targetEl) return;

    const headerHeight = headerEl ? headerEl.offsetHeight : 168;
    const safeGap = 14;
    const targetTop = targetEl.getBoundingClientRect().top + window.pageYOffset - headerHeight - safeGap;

    window.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth"
    });

    if (shouldFocusUser) {
      setTimeout(() => {
        const userInput = document.getElementById("username");
        if (userInput) userInput.focus({ preventScroll: true });
      }, 420);
    }
  }

  function syncTopHeaderPadding() {
    const headerEl = document.getElementById("fixedTopHeader");
    const wrapperEl = document.getElementById("mainWrapper");
    const loginEl = document.getElementById("loginSection");
    const resultEl = document.getElementById("resultTogelSection");

    if (headerEl && wrapperEl) {
      const headerHeight = headerEl.offsetHeight;
      wrapperEl.style.paddingTop = `${headerHeight}px`;
      if (loginEl) loginEl.style.scrollMarginTop = `${headerHeight + 14}px`;
      if (resultEl) resultEl.style.scrollMarginTop = `${headerHeight + 14}px`;
    }
  }

  function clearActiveBetFormInputs() {
    rows4dCount = 10;
    rowsMacauCount = 10;
    lastFocused4dBetInput = null;
    lastFocusedBetInput = null;
    pendingBetSubmission = null;
    const board = document.getElementById("tglBetBoardContainer");
    if (board) board.innerHTML = "";
  }

  function autoFitDrawerUsername() {
    if (!drawerUsername) return;
    const textLen = (drawerUsername.textContent || "").length;
    if (textLen > 18) drawerUsername.style.fontSize = "11px";
    else if (textLen > 14) drawerUsername.style.fontSize = "12.5px";
    else if (textLen > 11) drawerUsername.style.fontSize = "14px";
    else drawerUsername.style.fontSize = "15px";
  }

  function closeAllSubModals() {
    clearActiveBetFormInputs();
    [
      depositModal,
      withdrawModal,
      resultModal,
      invoiceModal,
      caraBermainModal,
      promosiModal,
      referralModal,
      togelLobbyModal,
      togelBetModal,
      prediksiModal,
      shioModal,
      kodeAlamModal
    ].forEach(el => {
      if (el) el.classList.add("hidden-view");
    });
  }

  function navigateBackOrHome() {
    const current = getCurrentOpenView();
    if (current.view === "home") {
      closeDrawerIfOpen();
      closeAllSubModals();
      return;
    }

    if (window.history && typeof window.history.back === "function" && window.history.length > 1) {
      window.history.back();
      return;
    }

    closeDrawerIfOpen();
    closeAllSubModals();
    recordHistoryStep("home", "", true);
  }

  function renderViewFromHistoryState(stateObj) {
    let viewName = stateObj?.kdView || "";
    let subOption = stateObj?.kdSub || "";

    if (!viewName) {
      const rawHash = String(window.location.hash || "").replace(/^#/, "").trim();
      if (!rawHash || rawHash === "home") {
        viewName = "home";
      } else {
        const parts = rawHash.split("/");
        const rawSlug = decodeURIComponent(parts[0] || "home");
        viewName = HASH_SLUG_TO_VIEW[rawSlug] || rawSlug;
        subOption = decodeURIComponent(parts.slice(1).join("/") || "");
      }
    }

    if (stateObj?.kdMarket) {
      selectedMarketName = stateObj.kdMarket;
    }

    isNavigatingHistory = true;
    try {
      if (viewName === "home") {
        closeDrawerIfOpen();
        closeAllSubModals();
        return;
      }
      if (viewName === "drawer") {
        closeAllSubModals();
        openDrawer(true);
        return;
      }
      if (viewName === "togelBetModal") {
        openTogelBetPage(subOption || selectedMarketName, null, true);
        return;
      }
      if (document.getElementById(viewName)) {
        openSubModal(viewName, subOption, true);
        return;
      }
      closeDrawerIfOpen();
      closeAllSubModals();
    } finally {
      isNavigatingHistory = false;
    }
  }

  window.addEventListener("popstate", function (event) {
    if (internalHistoryDepth > 0) {
      internalHistoryDepth -= 1;
    }
    const nextState = event.state;
    if (!nextState) {
      renderViewFromHistoryState({ kdView: "home", kdSub: "" });
      return;
    }
    renderViewFromHistoryState(nextState);
  });

  function syncAllBalanceUI() {
    const upperUser = (currentUser || "MEMBER_KING").toUpperCase();
    const formatted = formatIDR(saldoMember);
    if (heroUsername) heroUsername.textContent = upperUser;
    if (drawerUsername) {
      drawerUsername.textContent = upperUser;
      drawerUsername.setAttribute("title", upperUser);
      autoFitDrawerUsername();
    }
    if (heroSaldo) heroSaldo.textContent = formatted;
    if (drawerSaldo) drawerSaldo.textContent = formatted;
    if (wdModalSaldo) wdModalSaldo.textContent = formatted;
    safeStorageSet("kd_saldo", String(saldoMember));
  }

  function applyAuthViewState() {
    closeDrawerIfOpen();
    closeAllSubModals();
    if (currentUser) {
      document.body.classList.add("is-member-logged");
      guestElements.forEach(el => el.classList.add("hidden-view"));
      memberElements.forEach(el => el.classList.remove("hidden-view"));
      syncAllBalanceUI();
    } else {
      document.body.classList.remove("is-member-logged");
      memberElements.forEach(el => el.classList.add("hidden-view"));
      guestElements.forEach(el => el.classList.remove("hidden-view"));
    }
    renderAllSyncedMarketViews();
  }

  window.addEventListener("kd:account-updated", function (ev) {
    const detail = ev.detail || {};
    if (detail.username) {
      currentUser = detail.username;
    }
    if (typeof detail.saldo !== "undefined") {
      saldoMember = Math.max(0, toSafeInt(detail.saldo, saldoMember));
    }
    depoHistory = loadAccountHistory("kd_depo_history", DEFAULT_DEPO_HISTORY);
    wdHistory = loadAccountHistory("kd_wd_history", DEFAULT_WD_HISTORY);
    invoiceTogelData = loadAccountHistory("kd_invoices", DEFAULT_INVOICES);
    syncAllBalanceUI();
    renderDepositHistory();
    renderWithdrawHistory();
    renderInvoiceTogelList();
  });

  // =================================================================
  // MEJA PASANG TARUHAN TOGEL
  // =================================================================
  let lastMarketSelectSignature = "";

  function populateActiveMarketDropdown(forceRebuild) {
    const sel = document.getElementById("tglActiveMarketSelect");
    if (!sel) return;

    const sig = togelMarketsData
      .map(m => {
        const st = getMarketTimerState(m);
        return `${m.name}:${st.isClosed ? 1 : 0}:${st.isHoliday ? 1 : 0}`;
      })
      .join("|");

    if (!forceRebuild && sig === lastMarketSelectSignature) {
      if (sel.value !== selectedMarketName && Array.from(sel.options).some(o => o.value === selectedMarketName)) {
        sel.value = selectedMarketName;
      }
      return;
    }

    lastMarketSelectSignature = sig;
    sel.innerHTML = togelMarketsData.map(m => {
      const st = getMarketTimerState(m);
      const statusTag = st.isHoliday ? " (LIBUR)" : (st.isClosed ? " (TUTUP)" : "");
      return `
        <option value="${escapeHtml(m.name)}" ${m.name === selectedMarketName ? "selected" : ""} ${st.isClosed ? "disabled" : ""}>
          ${escapeHtml(m.name)}${statusTag}
        </option>
      `;
    }).join("");
    sel.value = selectedMarketName;
  }

  function updateBetModalMarketStatus() {
    const pill = document.getElementById("tglBetMarketStatusPill");
    if (!pill) return;
    const marketObj = togelMarketsData.find(m => m.name === selectedMarketName);
    const timerState = getMarketTimerState(marketObj);
    const nextText = timerState.isHoliday
      ? "LIBUR"
      : (timerState.isClosed ? "TUTUP" : `TUTUP ${timerState.label}`);

    if (pill.textContent !== nextText) {
      pill.textContent = nextText;
    }
    pill.classList.toggle("closed", timerState.isClosed);
    pill.classList.toggle("holiday", timerState.isHoliday);
  }

  function resolveCleanMarketName(rawCandidate, cardElement) {
    const cleaned = String(rawCandidate || "").trim().toUpperCase();

    if (cleaned && !/^\d+$/.test(cleaned)) {
      const exactMatch = togelMarketsData.find(
        m => m.name.toUpperCase() === cleaned || m.code.toUpperCase() === cleaned
      );
      if (exactMatch) return exactMatch.name;

      const partialMatch = togelMarketsData.find(
        m => cleaned.includes(m.name.toUpperCase()) || m.name.toUpperCase().includes(cleaned)
      );
      if (partialMatch) return partialMatch.name;
    }

    if (cardElement) {
      const barEl = cardElement.querySelector(".tgl-market-bar");
      if (barEl && barEl.textContent.trim()) {
        const barName = barEl.textContent.trim().toUpperCase();
        const matchBar = togelMarketsData.find(m => m.name.toUpperCase() === barName);
        return matchBar ? matchBar.name : barName;
      }
    }

    return togelMarketsData[0]?.name || "BULLSEYE";
  }

  function openGuest7DayResults(marketName, cardElement) {
    const resolvedName = resolveCleanMarketName(marketName, cardElement);
    selectedMarketName = resolvedName;

    syncResultFilterDropdown();
    const resSelect = document.getElementById("resPasaranFilter");
    if (resSelect) {
      const optExists = Array.from(resSelect.options).some(o => o.value === resolvedName);
      resSelect.value = optExists ? resolvedName : "ALL";
    }
    openSubModal("resultModal");
  }

  function openTogelBetPage(marketName, cardElement, fromHistory = false) {
    if (!togelBetModal) return;
    const resolvedName = resolveCleanMarketName(marketName, cardElement);
    const found = togelMarketsData.find(
      m => m.name.toUpperCase() === resolvedName.toUpperCase() || m.code.toUpperCase() === resolvedName.toUpperCase()
    );

    const targetMarket = found || togelMarketsData[0];
    const timerState = getMarketTimerState(targetMarket);
    if (timerState.isClosed) return;

    selectedMarketName = targetMarket.name;
    rows4dCount = 10;
    rowsMacauCount = 10;
    lastFocused4dBetInput = null;
    lastFocusedBetInput = null;
    pendingBetSubmission = null;

    closeDrawerIfOpen();
    closeAllSubModals();
    populateActiveMarketDropdown(true);
    updateBetModalMarketStatus();
    renderTogelBetBoard();
    togelBetModal.classList.remove("hidden-view");
    togelBetModal.scrollTop = 0;

    if (!fromHistory && !isNavigatingHistory) {
      recordHistoryStep("togelBetModal", targetMarket.name, false);
    }
  }

  function getUniquePermutations(str) {
    if (str.length <= 1) return [str];
    const result = new Set();
    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      const remaining = str.slice(0, i) + str.slice(i + 1);
      for (const perm of getUniquePermutations(remaining)) {
        result.add(char + perm);
      }
    }
    return Array.from(result);
  }

  function mergeBetBlocksBySameNominal(rawBlocks) {
    const groupedMap = new Map();

    rawBlocks.forEach(blk => {
      const jenis = blk.jenis || "";
      const betAmount = Number(blk.betAmount || 0);
      const payAmount = Number(blk.payAmount || 0);
      const key = `${jenis}__${betAmount}__${payAmount}`;

      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          jenis,
          betAmount,
          payAmount,
          numbers: [],
          betInfo: blk.betInfo || `Bet@${formatIDR(betAmount)} Pay@${formatIDR(payAmount)}`,
          qty: 0
        });
      }

      const target = groupedMap.get(key);
      const nums = Array.isArray(blk.numbers) ? blk.numbers : [];
      nums.forEach(n => {
        if (!target.numbers.includes(n)) {
          target.numbers.push(n);
        }
      });
      target.qty = target.numbers.length;
    });

    return Array.from(groupedMap.values());
  }

  function getMacau5DColokConfig(isMacau5D) {
    if (isMacau5D) {
      return {
        bebas: {
          desc: "Menebak posisi bebas 1 angka dari 5D (termasuk posisi AS 5D).",
          diskon: "4.5%",
          discRate: 0.955,
          hadiah: "1.1X | 2.2X | 3.3X | 4.4X | 5.5X"
        },
        macau: {
          desc: "Menebak posisi bebas 2 angka dari 5D.",
          diskon: "9%",
          discRate: 0.91,
          hadiah: "4.5X | 8X | 13X | 20X"
        },
        jitu: {
          desc: "Menebak 1 angka beserta posisinya dari 5D.",
          posisiInfo: "posisi 5D: ABCDE (A=AS5, B=AS, C=KOP, D=KEPALA, E=EKOR)",
          positions: ["As5", "As", "Kop", "Kepala", "Ekor"],
          diskon: "6%",
          discRate: 0.94,
          hadiah: "8X"
        }
      };
    }

    return {
      bebas: {
        desc: "Menebak posisi bebas 1 angka dari 4D.",
        diskon: "4.5%",
        discRate: 0.955,
        hadiah: "1.5X | 3X | 4.5X | 6X"
      },
      macau: {
        desc: "Menebak posisi bebas 2 angka dari 4D.",
        diskon: "9%",
        discRate: 0.91,
        hadiah: "6.5X | 11X | 18X"
      },
      jitu: {
        desc: "Menebak 1 angka beserta posisinya dari 4D.",
        posisiInfo: "posisi 4D: ABCD (A=AS, B=KOP, C=KEPALA, D=EKOR)",
        positions: ["As", "Kop", "Kepala", "Ekor"],
        diskon: "6%",
        discRate: 0.94,
        hadiah: "8X"
      }
    };
  }

  function renderTogelBetBoard() {
    const board = document.getElementById("tglBetBoardContainer");
    if (!board) return;

    lastFocused4dBetInput = null;
    lastFocusedBetInput = null;
    pendingBetSubmission = null;

    const marketObj = togelMarketsData.find(m => m.name === selectedMarketName);
    const timerState = getMarketTimerState(marketObj);
    const closedBannerHtml = timerState.isClosed ? `<div class="tgl-closed-notice"></div>` : "";
    const isMacau5D = isMacau5DMarket(marketObj || selectedMarketName);
    const maxAngkaDigits = getMaxAngkaDigitsForActiveMarket(marketObj);
    const colokCfg = getMacau5DColokConfig(isMacau5D);

    document.querySelectorAll("[data-tgl-game]").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-tgl-game") === activeTglGame);
    });

    const nominalBarHtml = renderNominalHistoryBar(activeTglGame);

    if (activeTglGame === "4d3d2d") {
      let oddsHtml = "";
      if (active4dMode === "diskon") {
        oddsHtml = `
          <table class="tgl-odds-table">
            <thead>
              <tr><th></th>${isMacau5D ? "<th>5D</th>" : ""}<th>4D</th><th>3D</th><th>2D</th></tr>
            </thead>
            <tbody>
              <tr><td>Diskon</td>${isMacau5D ? "<td>70%</td>" : ""}<td>67%</td><td>60%</td><td>30%</td></tr>
              <tr><td>Hadiah Diskon</td>${isMacau5D ? "<td>25000X</td>" : ""}<td>3300X</td><td>400X</td><td>70X</td></tr>
            </tbody>
          </table>
        `;
      } else if (active4dMode === "full") {
        oddsHtml = `
          <table class="tgl-odds-table">
            <thead>
              <tr><th></th>${isMacau5D ? "<th>5D</th>" : ""}<th>4D</th><th>3D</th><th>2D</th></tr>
            </thead>
            <tbody>
              <tr><td>Hadiah Full</td>${isMacau5D ? "<td>50000X</td>" : ""}<td>10000X</td><td>1000X</td><td>100X</td></tr>
            </tbody>
          </table>
        `;
      } else {
        oddsHtml = `
          <table class="tgl-odds-table">
            <thead>
              <tr><th></th>${isMacau5D ? "<th>5D</th>" : ""}<th>4D</th><th>3D</th><th>2D</th></tr>
            </thead>
            <tbody>
              <tr><td>Hadiah BB</td>${isMacau5D ? "<td>500X</td>" : ""}<td>200X</td><td>100X</td><td>20X</td></tr>
            </tbody>
          </table>
        `;
      }

      const showBbCol = active4dMode !== "bb";
      let rowsHtml = "";
      for (let i = 0; i < rows4dCount; i++) {
        rowsHtml += `
          <tr class="tgl-4d-row" data-row-idx="${i}">
            <td><input type="text" inputmode="numeric" maxlength="${maxAngkaDigits}" placeholder="${isMacau5D ? "5 Digit" : ""}" value="" class="tgl-pill-input inp-angka-4d" /></td>
            ${isMacau5D ? `
              <td><input type="number" min="${MIN_BET_432D}" step="100" placeholder="Min 500" value="" class="tgl-pill-input inp-bet-5d" /></td>
              <td style="width:22px;padding:0 2px;text-align:center;"><input type="checkbox" class="tgl-bb-check inp-sync-5d" title="Samakan nominal 5D ke semua angka" style="width:14px;height:14px;margin:0;" /></td>
            ` : ""}
            <td><input type="number" min="${MIN_BET_432D}" step="100" placeholder="Min 500" value="" class="tgl-pill-input inp-bet-4d" /></td>
            <td style="width:22px;padding:0 2px;text-align:center;"><input type="checkbox" class="tgl-bb-check inp-sync-4d" title="Samakan nominal 4D ke semua angka" style="width:14px;height:14px;margin:0;" /></td>
            <td><input type="number" min="${MIN_BET_432D}" step="100" placeholder="Min 500" value="" class="tgl-pill-input inp-bet-3d" /></td>
            <td style="width:22px;padding:0 2px;text-align:center;"><input type="checkbox" class="tgl-bb-check inp-sync-3d" title="Samakan nominal 3D ke semua angka" style="width:14px;height:14px;margin:0;" /></td>
            <td><input type="number" min="${MIN_BET_432D}" step="100" placeholder="Min 500" value="" class="tgl-pill-input inp-bet-2d" /></td>
            <td style="width:22px;padding:0 2px;text-align:center;"><input type="checkbox" class="tgl-bb-check inp-sync-2d" title="Samakan nominal 2D ke semua angka" style="width:14px;height:14px;margin:0;" /></td>
            ${showBbCol ? `<td><input type="checkbox" class="tgl-bb-check inp-bb-check" title="Bolak-Balik" /></td>` : ""}
          </tr>
        `;
      }

      board.innerHTML = `
        ${closedBannerHtml}
        <h2 class="tgl-board-title">${isMacau5D ? "5D 4D 3D 2D" : "4D 3D 2D"}</h2>
        <div class="tgl-board-desc">
          ${isMacau5D ? "Menebak tepat 2 angka, 3 angka, 4 angka dan 5 angka.<br />" : ""}
          <span class="tgl-min-badge">Minimal Bet ${isMacau5D ? "5D / " : ""}4D / 3D / 2D : 500</span>
        </div>
        ${oddsHtml}
        ${nominalBarHtml}
        <div class="tgl-subtabs">
          <button type="button" class="tgl-subtab-btn ${active4dMode === "diskon" ? "active" : ""}" data-4d-mode="diskon">Bet Diskon</button>
          <button type="button" class="tgl-subtab-btn ${active4dMode === "full" ? "active" : ""}" data-4d-mode="full">Bet Full</button>
          <button type="button" class="tgl-subtab-btn ${active4dMode === "bb" ? "active" : ""}" data-4d-mode="bb">Win BB</button>
        </div>
        <table class="tgl-bet-table">
          <thead>
            <tr>
              <th class="tgl-col-angka">Angka</th>
              ${isMacau5D ? `
                <th>5D</th>
                <th data-sync-col="5d" style="width:22px;padding:0 2px;font-size:10px;" title="Samakan Nominal 5D">=</th>
              ` : ""}
              <th>4D</th>
              <th data-sync-col="4d" style="width:22px;padding:0 2px;font-size:10px;" title="Samakan Nominal 4D">=</th>
              <th>3D</th>
              <th data-sync-col="3d" style="width:22px;padding:0 2px;font-size:10px;" title="Samakan Nominal 3D">=</th>
              <th>2D</th>
              <th data-sync-col="2d" style="width:22px;padding:0 2px;font-size:10px;" title="Samakan Nominal 2D">=</th>
              ${showBbCol ? `<th class="tgl-col-bb">BB</th>` : ""}
            </tr>
          </thead>
          <tbody id="tgl4dRowsBody">${rowsHtml}</tbody>
        </table>
        <button type="button" class="tgl-add-row-btn" id="btnAdd4dRow">+ Tambah Baris</button>
        <div class="tgl-action-btns">
          <button type="button" class="tgl-btn-pasang" id="btnSubmitTogelBet" ${timerState.isClosed ? "disabled" : ""}>Pasang</button>
          <button type="button" class="tgl-btn-hapus" id="btnResetTogelBet">Hapus</button>
        </div>
      `;

      board.querySelectorAll("[data-4d-mode]").forEach(btn => {
        btn.addEventListener("click", function () {
          active4dMode = this.getAttribute("data-4d-mode");
          renderTogelBetBoard();
        });
      });

      document.getElementById("btnAdd4dRow")?.addEventListener("click", function () {
        rows4dCount += 5;
        renderTogelBetBoard();
      });
    } else if (activeTglGame === "colok_bebas") {
      let rowsHtml = "";
      for (let n = 0; n <= 9; n++) {
        rowsHtml += `
          <tr class="tgl-cb-row" data-digit="${n}">
            <td class="tgl-fixed-label-cell">${n}</td>
            <td><input type="number" min="${MIN_BET_COLOK_SHIO}" step="500" placeholder="Min 5.000" value="" class="tgl-pill-input inp-bet-cb" /></td>
          </tr>
        `;
      }

      board.innerHTML = `
        ${closedBannerHtml}
        <h2 class="tgl-board-title">Colok Bebas</h2>
        <div class="tgl-board-desc">
          ${escapeHtml(colokCfg.bebas.desc)}<br />
          <span class="tgl-min-badge">Minimal Bet Colok Bebas : 5.000</span>
        </div>
        <div class="tgl-odds-inline">
          Diskon <span>${escapeHtml(colokCfg.bebas.diskon)}</span><br />
          Hadiah <span>${escapeHtml(colokCfg.bebas.hadiah)}</span>
        </div>
        ${nominalBarHtml}
        <table class="tgl-bet-table">
          <thead>
            <tr>
              <th class="tgl-col-half">Angka</th>
              <th>Bet</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="tgl-action-btns">
          <button type="button" class="tgl-btn-pasang" id="btnSubmitTogelBet" ${timerState.isClosed ? "disabled" : ""}>Pasang</button>
          <button type="button" class="tgl-btn-hapus" id="btnResetTogelBet">Hapus</button>
        </div>
      `;
    } else if (activeTglGame === "macau") {
      let rowsHtml = "";
      for (let i = 0; i < rowsMacauCount; i++) {
        rowsHtml += `
          <tr class="tgl-macau-row">
            <td><input type="text" inputmode="numeric" maxlength="2" placeholder="XX" value="" class="tgl-pill-input inp-angka-macau" /></td>
            <td><input type="number" min="${MIN_BET_COLOK_SHIO}" step="500" placeholder="Min 5.000" value="" class="tgl-pill-input inp-bet-macau" /></td>
          </tr>
        `;
      }

      board.innerHTML = `
        ${closedBannerHtml}
        <h2 class="tgl-board-title">Colok Macau</h2>
        <div class="tgl-board-desc">
          ${escapeHtml(colokCfg.macau.desc)}<br />
          <span class="tgl-min-badge">Minimal Bet Colok Macau : 5.000</span>
        </div>
        <div class="tgl-odds-inline">
          Diskon <span>${escapeHtml(colokCfg.macau.diskon)}</span><br />
          Hadiah <span>${escapeHtml(colokCfg.macau.hadiah)}</span>
        </div>
        ${nominalBarHtml}
        <table class="tgl-bet-table">
          <thead>
            <tr>
              <th class="tgl-col-half">Angka</th>
              <th>Bet</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <button type="button" class="tgl-add-row-btn" id="btnAddMacauRow">+ Tambah Baris</button>
        <div class="tgl-action-btns">
          <button type="button" class="tgl-btn-pasang" id="btnSubmitTogelBet" ${timerState.isClosed ? "disabled" : ""}>Pasang</button>
          <button type="button" class="tgl-btn-hapus" id="btnResetTogelBet">Hapus</button>
        </div>
      `;

      document.getElementById("btnAddMacauRow")?.addEventListener("click", function () {
        rowsMacauCount += 5;
        renderTogelBetBoard();
      });
    } else if (activeTglGame === "colok_jitu") {
      if (!colokCfg.jitu.positions.includes(activeJituPos)) {
        activeJituPos = colokCfg.jitu.positions[0];
      }

      let rowsHtml = "";
      for (let n = 0; n <= 9; n++) {
        rowsHtml += `
          <tr class="tgl-jitu-row" data-digit="${n}">
            <td class="tgl-fixed-label-cell">${n}</td>
            <td><input type="number" min="${MIN_BET_COLOK_SHIO}" step="500" placeholder="Min 5.000" value="" class="tgl-pill-input inp-bet-jitu" /></td>
          </tr>
        `;
      }

      board.innerHTML = `
        ${closedBannerHtml}
        <h2 class="tgl-board-title">Colok Jitu</h2>
        <div class="tgl-board-desc">
          ${escapeHtml(colokCfg.jitu.desc)}<br />
          ${escapeHtml(colokCfg.jitu.posisiInfo)}<br />
          <span class="tgl-min-badge">Minimal Bet Colok Jitu : 5.000</span>
        </div>
        <div class="tgl-odds-inline">
          Diskon <span>${escapeHtml(colokCfg.jitu.diskon)}</span><br />
          Hadiah <span>${escapeHtml(colokCfg.jitu.hadiah)}</span>
        </div>
        ${nominalBarHtml}
        <div class="tgl-subtabs">
          ${colokCfg.jitu.positions.map(pos => `
            <button type="button" class="tgl-subtab-btn ${activeJituPos === pos ? "active" : ""}" data-jitu-pos="${pos}">${pos}</button>
          `).join("")}
        </div>
        <table class="tgl-bet-table">
          <thead>
            <tr>
              <th class="tgl-col-half">Angka</th>
              <th>Bet</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="tgl-action-btns">
          <button type="button" class="tgl-btn-pasang" id="btnSubmitTogelBet" ${timerState.isClosed ? "disabled" : ""}>Pasang</button>
          <button type="button" class="tgl-btn-hapus" id="btnResetTogelBet">Hapus</button>
        </div>
      `;

      board.querySelectorAll("[data-jitu-pos]").forEach(btn => {
        btn.addEventListener("click", function () {
          activeJituPos = this.getAttribute("data-jitu-pos");
          renderTogelBetBoard();
        });
      });
    } else if (activeTglGame === "shio") {
      const shioGlobal = getGlobalShioList();
      const rowsHtml = shioGlobal.list.map(item => `
        <tr class="tgl-shio-row" data-shio="${escapeHtml(item.name)}">
          <td class="tgl-fixed-label-cell">${escapeHtml(item.name)}</td>
          <td><input type="number" min="${MIN_BET_COLOK_SHIO}" step="500" placeholder="Min 5.000" value="" class="tgl-pill-input inp-bet-shio" /></td>
        </tr>
      `).join("");

      board.innerHTML = `
        ${closedBannerHtml}
        <h2 class="tgl-board-title">SHIO (Tahun ${escapeHtml(shioGlobal.activeShioName)} ${shioGlobal.lunarYear})</h2>
        <div class="tgl-board-desc">
          Menebak SHIO dari posisi 2D<br />
          <span class="tgl-min-badge">Minimal Bet Shio : 5.000</span>
        </div>
        <div class="tgl-odds-inline">
          Diskon <span>9%</span><br />
          Hadiah <span>9.5X</span>
        </div>
        ${nominalBarHtml}
        <table class="tgl-bet-table">
          <thead>
            <tr>
              <th class="tgl-col-half">Tebakan</th>
              <th>Bet</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="tgl-action-btns">
          <button type="button" class="tgl-btn-pasang" id="btnSubmitTogelBet" ${timerState.isClosed ? "disabled" : ""}>Pasang</button>
          <button type="button" class="tgl-btn-hapus" id="btnResetTogelBet">Hapus</button>
        </div>
      `;
    }

    bindNominalChips(board, activeTglGame);

    document.getElementById("btnResetTogelBet")?.addEventListener("click", () => {
      renderTogelBetBoard();
    });

    document.getElementById("btnSubmitTogelBet")?.addEventListener("click", handleSubmitTogelBet);
  }

  function renderBetConfirmBox(board, draft) {
    if (!board || !draft) return;
    const existing = board.querySelector("#tglBetConfirmBox");
    if (existing) existing.remove();

    const sisaSaldoEstimasi = saldoMember - draft.totalPay;
    const itemsHtml = draft.betBlocks.map(b => {
      const subtotalGroup = (Number(b.payAmount || 0) * Number(b.qty || b.numbers.length || 0));
      return `
        <div class="tgl-confirm-item" style="padding:8px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;">
            <strong>${escapeHtml(b.jenis)}</strong>
            <span>Qty: ${escapeHtml(b.qty)}</span>
          </div>
          <div class="tgl-confirm-numbers" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;width:100%;">
            ${b.numbers.map(n => `<span style="padding:3px 8px;border-radius:999px;background:rgba(251,191,36,.18);color:#fde68a;font-size:12px;font-weight:600;white-space:nowrap;flex:0 0 auto;">${escapeHtml(n)}</span>`).join("")}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px;opacity:.9;">
            <span>${escapeHtml(b.betInfo)}</span>
            <strong>Total: ${formatIDR(subtotalGroup)} IDR</strong>
          </div>
        </div>
      `;
    }).join("");

    const confirmBox = document.createElement("div");
    confirmBox.id = "tglBetConfirmBox";
    confirmBox.className = "tgl-confirm-box";
    confirmBox.style.cssText = "margin-top:14px;padding:12px;border-radius:10px;background:#1b1d24;border:1px solid #f59e0b;color:#fff;";

    confirmBox.innerHTML = `
      <div style="font-weight:700;font-size:14px;margin-bottom:4px;color:#fbbf24;">
        Konfirmasi Pasangan — ${escapeHtml(draft.marketName)} (${escapeHtml(draft.periodeCode)})
      </div>
      <div style="font-size:12px;opacity:.9;margin-bottom:8px;">
        Sebelum diproses apakah pasangan di bawah ini sudah benar?
      </div>
      <div class="tgl-confirm-items-list" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
        ${itemsHtml}
      </div>
      <div style="font-size:13px;border-top:1px solid rgba(255,255,255,.15);padding-top:8px;margin-bottom:10px;line-height:1.5;">
        <div>Total Bayar: <strong>${formatIDR(draft.totalPay)} IDR</strong></div>
        <div>Saldo Saat Ini: ${formatIDR(saldoMember)} IDR</div>
        <div>Estimasi Sisa Saldo: ${formatIDR(sisaSaldoEstimasi)} IDR</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" id="btnConfirmContinueBet" class="tgl-btn-pasang" style="flex:1;">
          Ya, Lanjutkan
        </button>
        <button type="button" id="btnCancelConfirmBet" class="tgl-btn-hapus" style="flex:1;">
          Batal
        </button>
      </div>
    `;

    board.appendChild(confirmBox);

    document.getElementById("btnCancelConfirmBet")?.addEventListener("click", function () {
      pendingBetSubmission = null;
      confirmBox.remove();
    });

    document.getElementById("btnConfirmContinueBet")?.addEventListener("click", function () {
      finalizePendingBetSubmission();
    });
  }

  async function finalizePendingBetSubmission() {
    if (!pendingBetSubmission) return;
    const draft = pendingBetSubmission;
    pendingBetSubmission = null;

    const marketObj = togelMarketsData.find(m => m.name === draft.marketName);
    const timerState = getMarketTimerState(marketObj);
    if (timerState.isClosed) {
      renderTogelBetBoard();
      showBetNotice(`Pasaran ${draft.marketName} saat ini sudah TUTUP.`, "error");
      return;
    }

    if (draft.totalPay > saldoMember) {
      renderTogelBetBoard();
      showBetNotice(`Saldo Anda (${formatIDR(saldoMember)} IDR) tidak mencukupi untuk total bayar ${formatIDR(draft.totalPay)} IDR.`, "error");
      return;
    }

    const invNum = String(Math.floor(10000000 + Math.random() * 90000000));
    const txRes = await mutateMemberBalance({
      deltaSaldo: draft.totalPay,
      direction: "out",
      category: "togel_bet",
      refId: invNum,
      note: `Taruhan ${draft.marketName} (${draft.periodeCode})`
    });

    if (!txRes.ok) {
      renderTogelBetBoard();
      showBetNotice(txRes.error || "Gagal memotong saldo taruhan.", "error");
      return;
    }

    draft.recordsToSave.forEach(rec => recordUsedNominal(rec.gameKey, rec.amount));

    const currentValidResult = marketObj && isValidResultDigits(marketObj.nomor) ? marketObj.nomor : "----";

    const newInvoice = {
      periode: draft.periodeCode,
      result: currentValidResult,
      noInvoice: invNum,
      tglInvoice: getNowDateTimeFormatted(),
      totalBayar: draft.totalPay,
      totalHadiah: 0,
      totalRefundBayar: 0,
      totalMenang: 0,
      settled: false,
      bets: draft.betBlocks
    };

    invoiceTogelData.unshift(newInvoice);
    settleInvoicesWithLiveResults();
    saveAccountHistory("kd_invoices", invoiceTogelData);
    renderTogelBetBoard();

    showBetNotice(
      `Taruhan berhasil diproses pada ${draft.marketName}!\nTotal Bayar: ${formatIDR(draft.totalPay)} IDR\nNo Invoice: ${invNum}`,
      "success"
    );
  }

  function handleSubmitTogelBet() {
    const marketObj = togelMarketsData.find(m => m.name === selectedMarketName);
    const timerState = getMarketTimerState(marketObj);
    if (timerState.isClosed) {
      showBetNotice(`Pasaran ${selectedMarketName} saat ini sedang TUTUP.`, "error");
      return;
    }

    if (!currentUser) {
      showBetNotice("Silakan Login terlebih dahulu untuk memasang taruhan togel.", "warning");
      closeAllSubModals();
      const loginEl = document.getElementById("loginSection");
      if (loginEl) loginEl.scrollIntoView({ behavior: "smooth" });
      document.getElementById("username")?.focus();
      return;
    }

    const rawBetBlocks = [];
    const recordsToSave = [];
    const isMacau5D = isMacau5DMarket(marketObj || selectedMarketName);
    const colokCfg = getMacau5DColokConfig(isMacau5D);
    let totalPay = 0;

    if (activeTglGame === "4d3d2d") {
      const maxDigits = isMacau5D ? 5 : 4;
      const disc5d = active4dMode === "diskon" ? 0.30 : 1;
      const disc4d = active4dMode === "diskon" ? 0.33 : 1;
      const disc3d = active4dMode === "diskon" ? 0.40 : 1;
      const disc2d = active4dMode === "diskon" ? 0.70 : 1;
      const modeLabel = active4dMode === "diskon" ? "DISKON" : (active4dMode === "full" ? "FULL" : "BB");

      let minError = false;
      document.querySelectorAll(".tgl-4d-row").forEach(row => {
        if (minError) return;
        const rawAngka = (row.querySelector(".inp-angka-4d")?.value || "").replace(/\D/g, "").slice(0, maxDigits);
        const bet5d = parseInt(row.querySelector(".inp-bet-5d")?.value || "0", 10);
        const bet4d = parseInt(row.querySelector(".inp-bet-4d")?.value || "0", 10);
        const bet3d = parseInt(row.querySelector(".inp-bet-3d")?.value || "0", 10);
        const bet2d = parseInt(row.querySelector(".inp-bet-2d")?.value || "0", 10);
        const isBb = Boolean(row.querySelector(".inp-bb-check")?.checked);

        if (!rawAngka) return;

        const hasAnyBet =
          (!isNaN(bet5d) && bet5d > 0) ||
          (!isNaN(bet4d) && bet4d > 0) ||
          (!isNaN(bet3d) && bet3d > 0) ||
          (!isNaN(bet2d) && bet2d > 0);

        if (!hasAnyBet) {
          showBetNotice(`Silakan isi nominal taruhan untuk angka ${rawAngka}.`, "warning");
          minError = true;
          return;
        }

        if (isMacau5D && !isNaN(bet5d) && bet5d > 0 && bet5d < MIN_BET_432D) {
          showBetNotice(`Minimal taruhan 5D adalah ${formatIDR(MIN_BET_432D)} IDR.`, "warning");
          minError = true;
          return;
        }
        if (!isNaN(bet4d) && bet4d > 0 && bet4d < MIN_BET_432D) {
          showBetNotice(`Minimal taruhan 4D adalah ${formatIDR(MIN_BET_432D)} IDR.`, "warning");
          minError = true;
          return;
        }
        if (!isNaN(bet3d) && bet3d > 0 && bet3d < MIN_BET_432D) {
          showBetNotice(`Minimal taruhan 3D adalah ${formatIDR(MIN_BET_432D)} IDR.`, "warning");
          minError = true;
          return;
        }
        if (!isNaN(bet2d) && bet2d > 0 && bet2d < MIN_BET_432D) {
          showBetNotice(`Minimal taruhan 2D adalah ${formatIDR(MIN_BET_432D)} IDR.`, "warning");
          minError = true;
          return;
        }

        if (isMacau5D && !isNaN(bet5d) && bet5d >= MIN_BET_432D) {
          const base5d = rawAngka.length >= 5 ? rawAngka.slice(-5) : rawAngka.padStart(5, "0");
          const nums5d = isBb ? getUniquePermutations(base5d) : [base5d];
          const pay5d = Math.round(bet5d * disc5d);
          totalPay += pay5d * nums5d.length;
          recordsToSave.push({ gameKey: "4d3d2d", amount: bet5d });
          rawBetBlocks.push({
            jenis: `5D-${modeLabel}`,
            numbers: nums5d,
            betAmount: bet5d,
            payAmount: pay5d,
            betInfo: `Bet@${formatIDR(bet5d)} Pay@${formatIDR(pay5d)}`,
            qty: nums5d.length
          });
        }

        if (!isNaN(bet4d) && bet4d >= MIN_BET_432D) {
          const base4d = rawAngka.length >= 4 ? rawAngka.slice(-4) : rawAngka.padStart(4, "0");
          const nums4d = isBb ? getUniquePermutations(base4d) : [base4d];
          const pay4d = Math.round(bet4d * disc4d);
          totalPay += pay4d * nums4d.length;
          recordsToSave.push({ gameKey: "4d3d2d", amount: bet4d });
          rawBetBlocks.push({
            jenis: `4D-${modeLabel}`,
            numbers: nums4d,
            betAmount: bet4d,
            payAmount: pay4d,
            betInfo: `Bet@${formatIDR(bet4d)} Pay@${formatIDR(pay4d)}`,
            qty: nums4d.length
          });
        }

        if (!isNaN(bet3d) && bet3d >= MIN_BET_432D) {
          const base3d = rawAngka.length >= 3 ? rawAngka.slice(-3) : rawAngka.padStart(3, "0");
          const nums3d = isBb ? getUniquePermutations(base3d) : [base3d];
          const pay3d = Math.round(bet3d * disc3d);
          totalPay += pay3d * nums3d.length;
          recordsToSave.push({ gameKey: "4d3d2d", amount: bet3d });
          rawBetBlocks.push({
            jenis: `3D-${modeLabel}`,
            numbers: nums3d,
            betAmount: bet3d,
            payAmount: pay3d,
            betInfo: `Bet@${formatIDR(bet3d)} Pay@${formatIDR(pay3d)}`,
            qty: nums3d.length
          });
        }

        if (!isNaN(bet2d) && bet2d >= MIN_BET_432D) {
          const base2d = rawAngka.length >= 2 ? rawAngka.slice(-2) : rawAngka.padStart(2, "0");
          const nums2d = isBb ? getUniquePermutations(base2d) : [base2d];
          const pay2d = Math.round(bet2d * disc2d);
          totalPay += pay2d * nums2d.length;
          recordsToSave.push({ gameKey: "4d3d2d", amount: bet2d });
          rawBetBlocks.push({
            jenis: `2D-${modeLabel}`,
            numbers: nums2d,
            betAmount: bet2d,
            payAmount: pay2d,
            betInfo: `Bet@${formatIDR(bet2d)} Pay@${formatIDR(pay2d)}`,
            qty: nums2d.length
          });
        }
      });
      if (minError) return;
    } else if (activeTglGame === "colok_bebas") {
      let minError = false;
      document.querySelectorAll(".tgl-cb-row").forEach(row => {
        if (minError) return;
        const digit = row.getAttribute("data-digit");
        const betVal = parseInt(row.querySelector(".inp-bet-cb")?.value || "0", 10);
        if (isNaN(betVal) || betVal <= 0) return;
        if (betVal < MIN_BET_COLOK_SHIO) {
          showBetNotice(`Minimal taruhan Colok Bebas adalah ${formatIDR(MIN_BET_COLOK_SHIO)} IDR.`, "warning");
          minError = true;
          return;
        }
        const payVal = Math.round(betVal * colokCfg.bebas.discRate);
        totalPay += payVal;
        recordsToSave.push({ gameKey: "colok_bebas", amount: betVal });
        rawBetBlocks.push({
          jenis: "COLOK BEBAS",
          numbers: [digit],
          betAmount: betVal,
          payAmount: payVal,
          betInfo: `Bet@${formatIDR(betVal)} Pay@${formatIDR(payVal)}`,
          qty: 1
        });
      });
      if (minError) return;
    } else if (activeTglGame === "macau") {
      let minError = false;
      document.querySelectorAll(".tgl-macau-row").forEach(row => {
        if (minError) return;
        const pair = (row.querySelector(".inp-angka-macau")?.value || "").replace(/\D/g, "").trim();
        const betVal = parseInt(row.querySelector(".inp-bet-macau")?.value || "0", 10);
        if (!pair && (isNaN(betVal) || betVal <= 0)) return;
        if (pair.length !== 2) {
          showBetNotice("Angka Colok Macau harus 2 digit (contoh: 12).", "warning");
          minError = true;
          return;
        }
        if (isNaN(betVal) || betVal < MIN_BET_COLOK_SHIO) {
          showBetNotice(`Minimal taruhan Colok Macau adalah ${formatIDR(MIN_BET_COLOK_SHIO)} IDR.`, "warning");
          minError = true;
          return;
        }
        const payVal = Math.round(betVal * colokCfg.macau.discRate);
        totalPay += payVal;
        recordsToSave.push({ gameKey: "macau", amount: betVal });
        rawBetBlocks.push({
          jenis: "COLOK MACAU",
          numbers: [pair],
          betAmount: betVal,
          payAmount: payVal,
          betInfo: `Bet@${formatIDR(betVal)} Pay@${formatIDR(payVal)}`,
          qty: 1
        });
      });
      if (minError) return;
    } else if (activeTglGame === "colok_jitu") {
      let minError = false;
      document.querySelectorAll(".tgl-jitu-row").forEach(row => {
        if (minError) return;
        const digit = row.getAttribute("data-digit");
        const betVal = parseInt(row.querySelector(".inp-bet-jitu")?.value || "0", 10);
        if (isNaN(betVal) || betVal <= 0) return;
        if (betVal < MIN_BET_COLOK_SHIO) {
          showBetNotice(`Minimal taruhan Colok Jitu adalah ${formatIDR(MIN_BET_COLOK_SHIO)} IDR.`, "warning");
          minError = true;
          return;
        }
        const payVal = Math.round(betVal * colokCfg.jitu.discRate);
        totalPay += payVal;
        recordsToSave.push({ gameKey: "colok_jitu", amount: betVal });
        rawBetBlocks.push({
          jenis: `COLOK JITU (${activeJituPos.toUpperCase()})`,
          numbers: [digit],
          betAmount: betVal,
          payAmount: payVal,
          betInfo: `Bet@${formatIDR(betVal)} Pay@${formatIDR(payVal)}`,
          qty: 1
        });
      });
      if (minError) return;
    } else if (activeTglGame === "shio") {
      let minError = false;
      document.querySelectorAll(".tgl-shio-row").forEach(row => {
        if (minError) return;
        const shioName = row.getAttribute("data-shio");
        const betVal = parseInt(row.querySelector(".inp-bet-shio")?.value || "0", 10);
        if (isNaN(betVal) || betVal <= 0) return;
        if (betVal < MIN_BET_COLOK_SHIO) {
          showBetNotice(`Minimal taruhan Shio adalah ${formatIDR(MIN_BET_COLOK_SHIO)} IDR.`, "warning");
          minError = true;
          return;
        }
        const payVal = Math.round(betVal * 0.91);
        totalPay += payVal;
        recordsToSave.push({ gameKey: "shio", amount: betVal });
        rawBetBlocks.push({
          jenis: "SHIO",
          numbers: [shioName],
          betAmount: betVal,
          payAmount: payVal,
          betInfo: `Bet@${formatIDR(betVal)} Pay@${formatIDR(payVal)}`,
          qty: 1
        });
      });
      if (minError) return;
    }

    const betBlocks = mergeBetBlocksBySameNominal(rawBetBlocks);

    if (betBlocks.length === 0 || totalPay <= 0) {
      showBetNotice("Silakan masukkan angka dan nominal taruhan terlebih dahulu.", "warning");
      return;
    }

    if (totalPay > saldoMember) {
      showBetNotice(`Saldo Anda (${formatIDR(saldoMember)} IDR) tidak mencukupi untuk total bayar ${formatIDR(totalPay)} IDR.`, "error");
      return;
    }

    const periodeCode = marketObj ? marketObj.periode : `${selectedMarketName}-001`;

    pendingBetSubmission = {
      marketName: selectedMarketName,
      periodeCode,
      totalPay,
      betBlocks,
      recordsToSave
    };

    const board = document.getElementById("tglBetBoardContainer");
    renderBetConfirmBox(board, pendingBetSubmission);
    document.getElementById("tglBetConfirmBox")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // =================================================================
  // RENDER MODAL SUB-HALAMAN
  // =================================================================
  function openSubModal(modalId, subOption, fromHistory = false) {
    if (modalId === "togelBetModal") {
      openTogelBetPage(subOption || selectedMarketName, null, fromHistory);
      return;
    }

    closeDrawerIfOpen();
    closeAllSubModals();

    if (modalId === "depositModal") {
      switchDepoTab(subOption === "riwayat" ? "riwayat" : "qris");
      renderDepositHistory();
      renderDynamicQrisFromDepositInput();
      depositModal?.classList.remove("hidden-view");
    } else if (modalId === "withdrawModal") {
      syncAllBalanceUI();
      renderWithdrawHistory();
      withdrawModal?.classList.remove("hidden-view");
    } else if (modalId === "resultModal") {
      syncResultFilterDropdown();
      renderResultTogelTable();
      resultModal?.classList.remove("hidden-view");
    } else if (modalId === "invoiceModal") {
      settleInvoicesWithLiveResults();
      renderInvoiceTogelList();
      invoiceModal?.classList.remove("hidden-view");
    } else if (modalId === "caraBermainModal") {
      renderCaraBermainTab(subOption || "4d3d2d");
      caraBermainModal?.classList.remove("hidden-view");
    } else if (modalId === "promosiModal") {
      renderPromosiList();
      promosiModal?.classList.remove("hidden-view");
    } else if (modalId === "referralModal") {
      renderReferralPage();
      referralModal?.classList.remove("hidden-view");
    } else if (modalId === "togelLobbyModal") {
      renderTogelLobbyGrid();
      togelLobbyModal?.classList.remove("hidden-view");
    } else if (modalId === "prediksiModal") {
      renderPrediksiModalView();
      prediksiModal?.classList.remove("hidden-view");
    } else if (modalId === "shioModal") {
      renderShioModalView();
      shioModal?.classList.remove("hidden-view");
    } else if (modalId === "kodeAlamModal") {
      renderKodeAlamModalView(true);
      kodeAlamModal?.classList.remove("hidden-view");
    } else {
      const genericModal = document.getElementById(modalId);
      if (genericModal) genericModal.classList.remove("hidden-view");
    }

    if (!fromHistory && !isNavigatingHistory) {
      recordHistoryStep(modalId, subOption || "", false);
    }
  }

  function switchDepoTab(tabName) {
    if (!tabBtnQris || !tabBtnRiwayat || !tabContentQris || !tabContentRiwayat) return;
    if (tabName === "riwayat") {
      tabBtnRiwayat.classList.add("active");
      tabBtnQris.classList.remove("active");
      tabContentRiwayat.classList.remove("hidden-view");
      tabContentQris.classList.add("hidden-view");
      renderDepositHistory();
    } else {
      tabBtnQris.classList.add("active");
      tabBtnRiwayat.classList.remove("active");
      tabContentQris.classList.remove("hidden-view");
      tabContentRiwayat.classList.add("hidden-view");
      renderDynamicQrisFromDepositInput();
    }
  }

  function renderDepositHistory() {
    depoHistory = loadAccountHistory("kd_depo_history", DEFAULT_DEPO_HISTORY);
    const body = document.getElementById("depoHistoryBody");
    if (!body) return;
    body.innerHTML = depoHistory.map(item => {
      const statusBadge = item.status === "pending"
        ? ` <span style="font-size:11px;color:#fbbf24;">(Menunggu)</span>`
        : "";
      return `
        <tr>
          <td>
            <div class="tx-date">${escapeHtml(item.date)}${statusBadge}</div>
            <div class="tx-sub">RRN: ${escapeHtml(item.rrn)}</div>
          </td>
          <td class="tx-amount">${formatIDR(item.amount)}</td>
        </tr>
      `;
    }).join("");
  }

  window.kdRefreshDepositHistory = function () {
    renderDepositHistory();
  };

  function renderWithdrawHistory() {
    wdHistory = loadAccountHistory("kd_wd_history", DEFAULT_WD_HISTORY);
    const body = document.getElementById("wdHistoryBody");
    if (!body) return;
    body.innerHTML = wdHistory.map(item => `
      <tr>
        <td>
          <div class="tx-date">${escapeHtml(item.date)}</div>
          <div class="tx-sub">ID: ${escapeHtml(item.txId)}</div>
        </td>
        <td class="tx-amount">${formatIDR(item.amount)}</td>
      </tr>
    `).join("");
  }

  function renderResultTogelTable() {
    const body = document.getElementById("resTableBody");
    const filterVal = document.getElementById("resPasaranFilter")?.value || "ALL";
    const scheduleTextEl = document.getElementById("resScheduleText");
    if (!body) return;

    if (scheduleTextEl) {
      scheduleTextEl.textContent = "Data 7 Hari Terakhir";
    }

    let rows = [];
    if (filterVal === "ALL") {
      togelMarketsData.forEach(m => {
        const hist = Array.isArray(m.history7Days) && m.history7Days.length > 0
          ? m.history7Days
          : buildFallback7Days(m.code, 100, m.nomor);
        hist.forEach(h => {
          rows.push({
            tanggal: h.tanggal,
            periode: h.periode,
            nomor: h.nomor,
            pasaran: m.name,
            ts: parseDDMMYYYYToTimestamp(h.tanggal)
          });
        });
      });
      rows.sort((a, b) => b.ts - a.ts);
      rows = rows.slice(0, 21);
    } else {
      const m = togelMarketsData.find(item => item.name === filterVal);
      if (m) {
        const hist = Array.isArray(m.history7Days) && m.history7Days.length > 0
          ? m.history7Days
          : buildFallback7Days(m.code, 100, m.nomor);
        rows = [...hist]
          .sort((a, b) => parseDDMMYYYYToTimestamp(b.tanggal) - parseDDMMYYYYToTimestamp(a.tanggal))
          .slice(0, 7)
          .map(h => ({
            tanggal: h.tanggal,
            periode: h.periode,
            nomor: h.nomor,
            pasaran: m.name
          }));
      }
    }

    if (rows.length === 0) {
      body.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:16px;">Belum ada data result 7 hari terakhir.</td></tr>`;
      return;
    }

    body.innerHTML = rows.map(r => `
      <tr>
        <td>${escapeHtml(r.tanggal)}</td>
        <td>
          ${filterVal === "ALL" ? `<div class="res-market-tag">${escapeHtml(r.pasaran)}</div>` : ""}
          <div>${escapeHtml(r.periode)}</div>
        </td>
        <td class="res-num-cell">${escapeHtml(r.nomor)}</td>
      </tr>
    `).join("");
  }

  function renderInvoiceTogelList() {
    invoiceTogelData = loadAccountHistory("kd_invoices", DEFAULT_INVOICES);
    const container = document.getElementById("invoiceListContainer");
    if (!container) return;

    if (!Array.isArray(invoiceTogelData) || invoiceTogelData.length === 0) {
      container.innerHTML = `<div class="inv-card"><div class="inv-header-line">Belum ada invoice togel.</div></div>`;
      return;
    }

    container.innerHTML = invoiceTogelData.map(inv => {
      const totalBayarNum = Number(inv.totalBayar || 0);
      const totalMenangNum = Number(inv.totalMenang || 0);
      const hasValidRes = isValidResultDigits(inv.result);

      let statusBadgeHtml = "";
      if (!hasValidRes) {
        statusBadgeHtml = `<span style="color:#fbbf24;font-weight:700;">MENUNGGU RESULT</span>`;
      } else if (totalMenangNum > 0) {
        statusBadgeHtml = `<span style="color:#4ade80;font-weight:700;">MENANG +${formatIDR(totalMenangNum)} IDR</span>`;
      } else {
        statusBadgeHtml = `<span style="color:#f87171;font-weight:700;">KALAH</span>`;
      }

      const blocksHtml = (Array.isArray(inv.bets) ? inv.bets : []).map(b => {
        const pills = (Array.isArray(b.numbers) ? b.numbers : [])
          .map(num => `<span class="inv-num-pill">${escapeHtml(num)}</span>`)
          .join("");
        const winAmt = Number(b.winTotalAmt || 0);
        const rowWinNote = hasValidRes
          ? (winAmt > 0
              ? `<div style="margin-top:4px;font-size:12px;color:#4ade80;font-weight:700;">Menang: +${formatIDR(winAmt)} IDR</div>`
              : `<div style="margin-top:4px;font-size:11.5px;opacity:.7;">Status: Kalah</div>`)
          : "";

        return `
          <div class="inv-bet-block">
            <div class="inv-bet-jenis">${escapeHtml(b.jenis)}</div>
            <div class="inv-numbers-wrap">${pills}</div>
            <div class="inv-bet-meta-row">
              <span>${escapeHtml(b.betInfo)}</span>
              <span>Qty: ${escapeHtml(b.qty)}</span>
            </div>
            ${rowWinNote}
          </div>
        `;
      }).join("");

      return `
        <div class="inv-card">
          <div class="inv-header-line">Periode : <strong>${escapeHtml(inv.periode)}</strong></div>
          <div class="inv-header-line">Result : <strong>${escapeHtml(inv.result)}</strong></div>
          <div class="inv-header-line">No Invoice : <strong>${escapeHtml(inv.noInvoice)}</strong></div>
          <div class="inv-header-line">Tgl Invoice : <strong>${escapeHtml(inv.tglInvoice)}</strong></div>
          <div class="inv-header-line">Status : ${statusBadgeHtml}</div>
          ${blocksHtml}
          <div class="inv-total-bayar">Total Bayar : ${formatIDR(totalBayarNum)} IDR</div>
          ${totalMenangNum > 0 ? `<div class="inv-total-bayar" style="color:#4ade80;">Total Diterima : +${formatIDR(totalMenangNum)} IDR</div>` : ""}
        </div>
      `;
    }).join("");
  }

  function renderCaraBermainTab(tabKey) {
    document.querySelectorAll("[data-guide-tab]").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-guide-tab") === tabKey);
    });
    const area = document.getElementById("guideContentArea");
    if (area) {
      area.innerHTML = getCaraBermainContent(tabKey);
    }
  }

  // =================================================================
  // EVENT BINDING & INISIALISASI
  // =================================================================
  document.addEventListener("click", function (e) {
    const marketCard = e.target.closest("[data-select-market]");
    if (marketCard) {
      const rawMarket = marketCard.getAttribute("data-select-market");
      const isClosed = marketCard.getAttribute("data-market-closed") === "1";

      if (marketCard.closest("#pasaranGrid")) {
        openGuest7DayResults(rawMarket, marketCard);
        return;
      }

      if (isClosed) {
        return;
      }

      openTogelBetPage(rawMarket, marketCard);
      return;
    }

    const openBtn = e.target.closest("[data-open-modal]");
    if (openBtn) {
      e.preventDefault();
      const targetModal = openBtn.getAttribute("data-open-modal");
      const depoTab = openBtn.getAttribute("data-depo-tab");
      openSubModal(targetModal, depoTab);
      return;
    }

    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) {
      e.preventDefault();
      navigateBackOrHome();
      return;
    }

    const scrollLink = e.target.closest("[data-scroll-target]");
    if (scrollLink) {
      e.preventDefault();
      const targetId = scrollLink.getAttribute("data-scroll-target");
      const shouldFocus = scrollLink.getAttribute("data-focus-user") === "true";
      closeDrawerIfOpen();
      closeAllSubModals();
      recordHistoryStep("home", "", false);
      scrollToSectionSafely(targetId, shouldFocus);
    }
  });

  menuOpenBtn?.addEventListener("click", () => openDrawer(false));
  drawerCloseBtn?.addEventListener("click", () => navigateBackOrHome());
  drawerOverlay?.addEventListener("click", () => navigateBackOrHome());

  document.getElementById("btnBackToTogelLobby")?.addEventListener("click", function () {
    navigateBackOrHome();
  });

  document.getElementById("btnOpenMarketResult")?.addEventListener("click", function () {
    const currentSel = document.getElementById("tglActiveMarketSelect")?.value || selectedMarketName;
    openGuest7DayResults(currentSel, null);
  });

  document.getElementById("tglActiveMarketSelect")?.addEventListener("change", function () {
    const chosenName = this.value;
    const found = togelMarketsData.find(m => m.name === chosenName);
    const timerState = getMarketTimerState(found);
    if (timerState.isClosed) {
      this.value = selectedMarketName;
      return;
    }
    selectedMarketName = chosenName;
    updateBetModalMarketStatus();
    renderTogelBetBoard();
  });

  document.querySelectorAll("[data-tgl-game]").forEach(btn => {
    btn.addEventListener("click", function () {
      activeTglGame = this.getAttribute("data-tgl-game");
      renderTogelBetBoard();
    });
  });

  document.getElementById("searchPasaran")?.addEventListener("input", renderHomePasaranGrid);
  document.getElementById("tglLobbySearchInput")?.addEventListener("input", renderTogelLobbyGrid);
  document.getElementById("tglLobbySearchBtn")?.addEventListener("click", renderTogelLobbyGrid);
  document.getElementById("tglLobbySortSelect")?.addEventListener("change", renderTogelLobbyGrid);

  document.getElementById("prediksiPasaranSelect")?.addEventListener("change", renderPrediksiModalView);
  document.getElementById("btnRefreshPrediksi")?.addEventListener("click", function () {
    syncLiveDataFromFirebase();
    renderPrediksiModalView();
  });

  document.getElementById("kodeAlamPasaranSelect")?.addEventListener("change", function () {
    renderKodeAlamModalView(true);
  });
  document.getElementById("btnRefreshKodeAlam")?.addEventListener("click", function () {
    syncLiveDataFromFirebase();
    renderKodeAlamModalView(true);
  });

  document.getElementById("resPasaranFilter")?.addEventListener("change", renderResultTogelTable);

  tabBtnQris?.addEventListener("click", () => switchDepoTab("qris"));
  tabBtnRiwayat?.addEventListener("click", () => switchDepoTab("riwayat"));
  document.getElementById("depoJumlah")?.addEventListener("input", renderDynamicQrisFromDepositInput);

  document.getElementById("formWithdraw")?.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!currentUser) {
      showBetNotice("Silakan Login terlebih dahulu.", "warning");
      return;
    }
    const amt = parseInt(document.getElementById("wdJumlah")?.value || "0", 10);
    if (isNaN(amt) || amt < MIN_WITHDRAW) {
      showBetNotice(`Minimal withdraw adalah ${formatIDR(MIN_WITHDRAW)} IDR.`, "warning");
      return;
    }
    if (amt > saldoMember) {
      showBetNotice("Saldo tidak mencukupi untuk withdraw ini.", "error");
      return;
    }

    const txId = `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
    const bankInfo = document.getElementById("wdBankSelect")?.value || "Rekening Member";

    const txRes = await mutateMemberBalance({
      deltaSaldo: amt,
      direction: "out",
      category: "withdraw",
      refId: txId,
      note: `Withdraw ke ${bankInfo}`
    });

    if (!txRes.ok) {
      showBetNotice(txRes.error || "Gagal memproses withdraw.", "error");
      return;
    }

    wdHistory.unshift({
      date: getTodayFormatted(),
      txId,
      amount: amt
    });
    saveAccountHistory("kd_wd_history", wdHistory);
    renderWithdrawHistory();
    this.reset();
    showBetNotice(`Permintaan withdraw ${formatIDR(amt)} IDR berhasil dicatat.`, "success");
  });

  document.querySelectorAll("[data-guide-tab]").forEach(btn => {
    btn.addEventListener("click", function () {
      renderCaraBermainTab(this.getAttribute("data-guide-tab"));
    });
  });

  document.getElementById("btnCopyRefLink")?.addEventListener("click", function () {
    const txt = document.getElementById("refLinkDisplay")?.textContent || "";
    copyToClipboardWithFeedback(txt, this);
  });

  document.getElementById("btnCopyRefCode")?.addEventListener("click", function () {
    const txt = document.getElementById("refCodeDisplay")?.textContent || "";
    copyToClipboardWithFeedback(txt, this);
  });

  document.getElementById("memberLogoutBtn")?.addEventListener("click", function (e) {
    e.preventDefault();
    currentUser = "";
    saldoMember = DEFAULT_BALANCE;
    try {
      localStorage.removeItem("kd_user");
      localStorage.removeItem("kd_saldo");
    } catch (_) {}
    if (window.KD_ACCOUNT_STORE && typeof window.KD_ACCOUNT_STORE.clearMemberSession === "function") {
      try { window.KD_ACCOUNT_STORE.clearMemberSession(); } catch (_) {}
    } else if (window.KD_ACCOUNT_STORE && typeof window.KD_ACCOUNT_STORE.clearStoredSession === "function") {
      try { window.KD_ACCOUNT_STORE.clearStoredSession(); } catch (_) {}
    }
    applyAuthViewState();
    ensureHomeAnchorInSession();
  });

  function updateAllLiveMarketTimers() {
    let needsReorder = false;

    togelMarketsData.forEach(m => {
      const st = getMarketTimerState(m);
      const timerEls = document.querySelectorAll(`[data-market-timer="${CSS.escape(m.id)}"]`);
      timerEls.forEach(el => {
        if (el.textContent !== st.label) {
          el.textContent = st.label;
        }
        el.classList.toggle("is-closed", st.isClosed);
        el.classList.toggle("is-holiday", st.isHoliday);

        const parentCard = el.closest(".tgl-market-card");
        if (parentCard) {
          const prevClosed = parentCard.getAttribute("data-market-closed") === "1";
          const prevHoliday = parentCard.getAttribute("data-market-holiday") === "1";
          if (prevClosed !== st.isClosed || prevHoliday !== st.isHoliday) {
            needsReorder = true;
          }
          parentCard.setAttribute("data-market-closed", st.isClosed ? "1" : "0");
          parentCard.setAttribute("data-market-holiday", st.isHoliday ? "1" : "0");
          parentCard.classList.toggle("is-closing-soon", st.isClosingSoon);
          parentCard.classList.toggle("is-closed-card", st.isClosed);
          parentCard.classList.toggle("is-holiday-card", st.isHoliday);
        }
      });
    });

    updateBetModalMarketStatus();
    populateActiveMarketDropdown(false);

    if (needsReorder) {
      renderHomePasaranGrid();
      renderTogelLobbyGrid();
    }
  }

  syncTopHeaderPadding();
  window.addEventListener("resize", syncTopHeaderPadding);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncTopHeaderPadding);
  }

  applyAuthViewState();
  renderPromosiList();
  renderReferralPage();
  renderShioModalView();
  renderKodeAlamModalView(true);
  renderPrediksiModalView();
  settleInvoicesWithLiveResults();
  renderInvoiceTogelList();
  syncLiveDataFromFirebase();
  syncPromosiFromFirebase();
  updateAllLiveMarketTimers();
  ensureHomeAnchorInSession();

  setInterval(updateAllLiveMarketTimers, 1000);
  setInterval(syncLiveDataFromFirebase, 30000);
  setInterval(syncPromosiFromFirebase, 60000);
})();
