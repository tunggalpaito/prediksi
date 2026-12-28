(function () {
  "use strict";

  const MEMBER_EMAIL = "tunggalpaito@gmail.com";
  const MEMBER_KEY = "tunggalpaito_at_gmail_com";
  const BASE_PRICE = 100000;
  const PLAN_DAYS = 30;
  const QRIS_IMAGE_URL = "https://tunggalpaito.online/4.jpeg";
  const STORAGE_KEY = "tp_ak_qris_session_v1";

  const cfg = window.TP_CONFIG || {};
  const FIRESTORE_PROJECT_ID = cfg.firestoreProjectId || "komentar-web-f9e2e";
  const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents`;

  const style = document.createElement("style");
  style.textContent = `
    html.tp-ak-locked body > *:not(#tpAkQrisGate) { filter: blur(8px); pointer-events: none; user-select: none; }
    #tpAkQrisGate {
      position: fixed; inset: 0; z-index: 100000;
      display: flex; align-items: center; justify-content: center; padding: 14px;
      background: rgba(18, 2, 6, 0.9); backdrop-filter: blur(5px);
      font-family: Arial, sans-serif;
    }
    .tp-ak-qris-card {
      width: 100%; max-width: 350px; padding: 20px 16px; border-radius: 16px;
      background: linear-gradient(180deg, #4a0a18, #2b050d);
      border: 1.5px solid #a3e635; color: #fff; text-align: center;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.65);
    }
    .tp-ak-qris-title { margin: 0 0 4px; font-size: 17px; font-weight: 900; color: #a3e635; }
    .tp-ak-qris-email { font-size: 12px; color: #fde047; font-weight: 700; margin-bottom: 8px; }
    .tp-ak-qris-total { font-size: 21px; font-weight: 900; color: #fff; margin: 4px 0; }
    .tp-ak-qris-code { font-size: 12px; color: #86efac; margin-bottom: 10px; }
    .tp-ak-qris-img {
      width: 180px; max-width: 100%; border-radius: 10px; background: #fff; padding: 4px;
      display: block; margin: 0 auto 10px;
    }
    .tp-ak-qris-btn {
      width: 100%; padding: 11px; border: 0; border-radius: 10px; cursor: pointer;
      background: linear-gradient(135deg, #a3e635, #65a30d); color: #2b050d;
      font-weight: 900; font-size: 13px; text-transform: uppercase;
    }
    .tp-ak-qris-status { margin-top: 10px; font-size: 12px; color: #fde047; min-height: 18px; }
  `;
  document.head.appendChild(style);
  document.documentElement.classList.add("tp-ak-locked");

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch (_) {
      return null;
    }
  }

  function saveSession(payload) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function getUniqueCode() {
    const saved = readSession();
    if (saved && saved.uniqueCode && Date.now() < Number(saved.draftExpiresAt || 0)) {
      return String(saved.uniqueCode);
    }
    const bucket = Math.floor(Date.now() / 600000);
    const seed = `${MEMBER_EMAIL}|${bucket}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) % 900;
    }
    return String(100 + hash).padStart(3, "0");
  }

  function unlock(meta) {
    document.documentElement.classList.remove("tp-ak-locked");
    document.getElementById("tpAkQrisGate")?.remove();
    window.dispatchEvent(new CustomEvent("tp:ak-member-unlocked", { detail: meta }));
  }

  async function fetchMemberDoc() {
    const res = await fetch(`${FIRESTORE_BASE}/members/${MEMBER_KEY}`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    const f = json.fields || {};
    return {
      email: f.email?.stringValue || MEMBER_EMAIL,
      active: Boolean(f.active?.booleanValue),
      expiresAt: Number(f.expiresAt?.integerValue || f.expiresAt?.doubleValue || 0),
      uniqueCode: f.uniqueCode?.stringValue || ""
    };
  }

  async function createInvoice(uniqueCode, totalAmount) {
    const invoiceId = `${MEMBER_KEY}_${uniqueCode}`;
    await fetch(`${FIRESTORE_BASE}/qris_invoices?documentId=${encodeURIComponent(invoiceId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          email: { stringValue: MEMBER_EMAIL },
          uniqueCode: { stringValue: uniqueCode },
          baseAmount: { integerValue: String(BASE_PRICE) },
          totalAmount: { integerValue: String(totalAmount) },
          planDays: { integerValue: String(PLAN_DAYS) },
          status: { stringValue: "PENDING" },
          createdAtMs: { integerValue: String(Date.now()) }
        }
      })
    }).catch(() => {});
  }

  function renderGate(uniqueCode, statusText) {
    const totalAmount = BASE_PRICE + Number(uniqueCode);
    if (!document.getElementById("tpAkQrisGate")) {
      const wrap = document.createElement("div");
      wrap.id = "tpAkQrisGate";
      wrap.innerHTML = `
        <div class="tp-ak-qris-card">
          <h2 class="tp-ak-qris-title">ANGKA KUAT VIP QRIS</h2>
          <div class="tp-ak-qris-email">${MEMBER_EMAIL}</div>
          <div class="tp-ak-qris-total">Rp ${totalAmount.toLocaleString("id-ID")}</div>
          <div class="tp-ak-qris-code">Kode Unik: +${uniqueCode} (${PLAN_DAYS} Hari)</div>
          <img class="tp-ak-qris-img" src="${QRIS_IMAGE_URL}" alt="QRIS Pembayaran" />
          <button type="button" class="tp-ak-qris-btn" id="tpAkCheckBtn">Cek Status Pembayaran</button>
          <div class="tp-ak-qris-status" id="tpAkQrisStatus">${statusText || ""}</div>
        </div>
      `;
      (document.body || document.documentElement).appendChild(wrap);

      document.getElementById("tpAkCheckBtn")?.addEventListener("click", async () => {
        const el = document.getElementById("tpAkQrisStatus");
        if (el) el.textContent = "Memeriksa status...";
        await checkAccess(true);
      });
    } else {
      const el = document.getElementById("tpAkQrisStatus");
      if (el && statusText) el.textContent = statusText;
    }
  }

  async function checkAccess(isManual) {
    const uniqueCode = getUniqueCode();
    const totalAmount = BASE_PRICE + Number(uniqueCode);
    const member = await fetchMemberDoc().catch(() => null);

    const active = Boolean(
      member &&
      member.email === MEMBER_EMAIL &&
      member.active === true &&
      (!member.expiresAt || Date.now() <= member.expiresAt)
    );

    if (active) {
      const session = {
        email: MEMBER_EMAIL,
        uniqueCode: member.uniqueCode || uniqueCode,
        expiresAt: member.expiresAt || (Date.now() + PLAN_DAYS * 86400000)
      };
      saveSession(session);
      window.TP_AK_SESSION = session;
      unlock(session);
      return;
    }

    if (!isManual) {
      await createInvoice(uniqueCode, totalAmount);
      saveSession({ uniqueCode, draftExpiresAt: Date.now() + 600000 });
    }

    renderGate(
      uniqueCode,
      member?.expiresAt && Date.now() > member.expiresAt
        ? "Masa aktif habis. Transfer nominal kode unik baru."
        : "Menunggu pembayaran QRIS sesuai kode unik."
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => checkAccess(false));
  } else {
    checkAccess(false);
  }
})();
