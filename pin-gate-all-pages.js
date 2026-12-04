(function () {
  const PIN_PLAIN = "123456"; // Ganti dengan PIN rahasia kamu
  const LATEST_AT_TOP = false; // Ubah ke true jika baris terbaru ada di paling atas

  // Halaman umum yang dikecualikan agar tidak pernah disentuh
  const EXCLUDED_PATHS = new Set([
    "/",
    "/index.html",
    "/kontak",
    "/tentang",
    "/privacy",
    "/privacy-policy",
    "/disclaimer",
    "/faq"
  ]);

  const currentPath = (window.location.pathname || "/").toLowerCase().replace(/\/+$/, "") || "/";
  if (EXCLUDED_PATHS.has(currentPath)) return;

  function getTodayDayNameId() {
    return new Date().toLocaleDateString("id-ID", { weekday: "long" }).toLowerCase().trim();
  }

  function capitalizeDayName(dayName) {
    if (!dayName) return "";
    return dayName.charAt(0).toUpperCase() + dayName.slice(1);
  }

  const todayDayName = getTodayDayNameId();
  const todayDayLabel = capitalizeDayName(todayDayName);
  const UNLOCK_KEY = `tp_latest_row_unlocked_${todayDayName}`;

  function isUnlockedToday() {
    try {
      return window.sessionStorage.getItem(UNLOCK_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function markUnlockedToday() {
    try {
      window.sessionStorage.setItem(UNLOCK_KEY, "1");
    } catch (_) {}
  }

  async function sha256Hex(value) {
    const encoded = new TextEncoder().encode(String(value));
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  const styleEl = document.createElement("style");
  styleEl.id = "tp-pin-gate-style";
  styleEl.textContent = `
    .tp-latest-row-locked {
      filter: blur(6px);
      user-select: none;
      pointer-events: none;
    }
    .tp-latest-row-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      padding: 8px 12px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.95);
      border: 1px solid rgba(255, 204, 0, 0.45);
      font-size: 12px;
      color: #e2e8f0;
    }
    .tp-latest-row-bar button {
      background: #ffcc00;
      color: #070b14;
      border: 0;
      border-radius: 7px;
      padding: 6px 10px;
      font-size: 11px;
      font-weight: 800;
      cursor: pointer;
      white-space: nowrap;
    }
    #tp-row-pin-modal {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      background: rgba(2, 6, 23, 0.82);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    #tp-row-pin-modal.show {
      display: flex;
    }
    .tp-row-pin-box {
      width: 100%;
      max-width: 330px;
      background: #0d1527;
      border: 1px solid rgba(255, 204, 0, 0.55);
      border-radius: 16px;
      padding: 18px;
      text-align: center;
      color: #f8fafc;
    }
    .tp-row-pin-box h3 {
      font-size: 13px;
      color: #ffcc00;
      margin-bottom: 6px;
    }
    .tp-row-pin-box input {
      width: 100%;
      padding: 10px;
      margin: 10px 0;
      border-radius: 9px;
      border: 1px solid rgba(59, 130, 246, 0.45);
      background: #070b14;
      color: #fff;
      font-size: 16px;
      font-weight: 800;
      text-align: center;
      letter-spacing: 5px;
    }
    .tp-row-pin-actions {
      display: flex;
      gap: 8px;
    }
    .tp-row-pin-actions button {
      flex: 1;
      padding: 9px;
      border-radius: 9px;
      border: 0;
      font-weight: 800;
      cursor: pointer;
    }
    .tp-row-pin-error {
      min-height: 18px;
      margin-top: 8px;
      font-size: 12px;
      font-weight: 700;
      color: #ff4d6d;
    }
  `;
  document.head.appendChild(styleEl);

  function ensureModal() {
    if (document.getElementById("tp-row-pin-modal") || !document.body) return;
    const modal = document.createElement("div");
    modal.id = "tp-row-pin-modal";
    modal.innerHTML = `
      <div class="tp-row-pin-box" role="dialog" aria-modal="true">
        <h3>BUKA RESULT HARI ${todayDayLabel.toUpperCase()}</h3>
        <input type="password" id="tp-row-pin-input" inputmode="numeric" maxlength="12" placeholder="••••" autocomplete="off">
        <div class="tp-row-pin-actions">
          <button type="button" id="tp-row-pin-cancel" style="background:#1e293b;color:#cbd5e1;">Batal</button>
          <button type="button" id="tp-row-pin-ok" style="background:#2563eb;color:#fff;">Buka</button>
        </div>
        <div id="tp-row-pin-err" class="tp-row-pin-error"></div>
      </div>
    `;
    document.body.appendChild(modal);

    const input = document.getElementById("tp-row-pin-input");
    const okBtn = document.getElementById("tp-row-pin-ok");
    const cancelBtn = document.getElementById("tp-row-pin-cancel");
    const errEl = document.getElementById("tp-row-pin-err");

    async function submitPin() {
      const code = (input && input.value ? input.value : "").trim();
      if (!code) {
        if (errEl) errEl.textContent = "Masukkan PIN terlebih dahulu.";
        return;
      }
      if ((await sha256Hex(code)) === (await sha256Hex(PIN_PLAIN))) {
        markUnlockedToday();
        modal.classList.remove("show");
        applyLockState();
      } else if (errEl) {
        errEl.textContent = "PIN salah.";
      }
    }

    if (okBtn) okBtn.addEventListener("click", submitPin);
    if (cancelBtn) cancelBtn.addEventListener("click", () => modal.classList.remove("show"));
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") submitPin();
      });
    }
  }

  function openPinModal() {
    ensureModal();
    const modal = document.getElementById("tp-row-pin-modal");
    const input = document.getElementById("tp-row-pin-input");
    const errEl = document.getElementById("tp-row-pin-err");
    if (errEl) errEl.textContent = "";
    if (modal) modal.classList.add("show");
    if (input) {
      input.value = "";
      setTimeout(() => input.focus(), 50);
    }
  }

  function findLatestRowElement() {
    const selectors = [
      "#result-7rows-container .result-row",
      ".rows-container .result-row",
      ".result-row",
      "table.result-table tbody tr",
      "table tbody tr",
      ".prediction-row"
    ];

    for (const sel of selectors) {
      const rows = Array.from(document.querySelectorAll(sel));
      if (rows.length > 0) {
        return LATEST_AT_TOP ? rows[0] : rows[rows.length - 1];
      }
    }
    return null;
  }

  let isApplying = false;

  function applyLockState() {
    if (isApplying) return;
    isApplying = true;

    try {
      ensureModal();
      const unlocked = isUnlockedToday();
      const latestRow = findLatestRowElement();

      document.querySelectorAll(".tp-latest-row-locked").forEach((el) => {
        el.classList.remove("tp-latest-row-locked");
      });
      document.querySelectorAll(".tp-latest-row-bar").forEach((el) => el.remove());

      if (!latestRow || unlocked || !latestRow.parentNode) return;

      latestRow.classList.add("tp-latest-row-locked");

      const bar = document.createElement("div");
      bar.className = "tp-latest-row-bar";
      bar.innerHTML = `
        <span>Result hari ${todayDayLabel} terkunci PIN.</span>
        <button type="button" id="tp-open-latest-pin">Buka PIN</button>
      `;
      latestRow.parentNode.insertBefore(bar, latestRow);

      const openBtn = document.getElementById("tp-open-latest-pin");
      if (openBtn) openBtn.addEventListener("click", openPinModal);
    } finally {
      isApplying = false;
    }
  }

  const observer = new MutationObserver(() => {
    if (!isApplying) applyLockState();
  });

  function start() {
    applyLockState();
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
