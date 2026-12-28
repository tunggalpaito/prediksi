(function () {
  "use strict";

  const MEMBER_EMAIL = "tunggalpaito@gmail.com";
  const MEMBER_KEY = "tunggalpaito_at_gmail_com";
  const PRICE = 100000;
  const QRIS_URL = "https://tunggalpaito.online/4.jpeg";
  const MEMBER_PAGE_URL = "https://tunggalpaito.online/angka-kuat/member/";
  const STORAGE_KEY = "tp_ak_qris_session_v1";

  const cfg = window.TP_CONFIG || {};
  const FIRESTORE_PROJECT_ID = cfg.firestoreProjectId || "komentar-web-f9e2e";
  const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents`;

  const style = document.createElement("style");
  style.textContent = `
    html.tp-ak-locked body > *:not(#tpAkGate) { filter: blur(8px); pointer-events: none; user-select: none; }
    #tpAkGate {
      position: fixed; inset: 0; z-index: 100000;
      display: flex; align-items: center; justify-content: center; padding: 14px;
      background: rgba(18, 2, 6, 0.9); backdrop-filter: blur(5px);
      font-family: Arial, sans-serif;
    }
    .tp-ak-card {
      width: 100%; max-width: 340px; padding: 20px 16px; border-radius: 16px;
      background: linear-gradient(180deg, #4a0a18, #2b050d);
      border: 1.5px solid #a3e635; color: #fff; text-align: center;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.65);
    }
    .tp-ak-title { margin: 0 0 4px; font-size: 17px; font-weight: 900; color: #a3e635; }
    .tp-ak-sub { font-size: 12px; color: #fde047; margin-bottom: 10px; }
    .tp-ak-img {
      width: 175px; max-width: 100%; border-radius: 10px; background: #fff; padding: 4px;
      display: block; margin: 0 auto 12px;
    }
    .tp-ak-btn, .tp-ak-link {
      display: block; width: 100%; box-sizing: border-box; padding: 11px; border-radius: 10px;
      font-size: 13px; font-weight: 900; text-transform: uppercase; text-decoration: none;
      cursor: pointer; border: 0; margin-top: 8px;
    }
    .tp-ak-btn { background: linear-gradient(135deg, #a3e635, #65a30d); color: #2b050d; }
    .tp-ak-link { background: transparent; color: #fde047; border: 1px solid rgba(255,255,255,.3); }
    .tp-ak-msg { margin-top: 10px; font-size: 12px; color: #fde047; min-height: 18px; }
  `;
  document.head.appendChild(style);
  document.documentElement.classList.add("tp-ak-locked");

  function unlock(data) {
    document.documentElement.classList.remove("tp-ak-locked");
    document.getElementById("tpAkGate")?.remove();
    window.dispatchEvent(new CustomEvent("tp:ak-member-unlocked", { detail: data }));
  }

  async function fetchCloudMember() {
    const res = await fetch(`${FIRESTORE_BASE}/members/${MEMBER_KEY}`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    const f = json.fields || {};
    return {
      email: f.email?.stringValue || MEMBER_EMAIL,
      active: Boolean(f.active?.booleanValue),
      balance: Number(f.balance?.integerValue || f.balance?.doubleValue || 0),
      expiresAt: Number(f.expiresAt?.integerValue || f.expiresAt?.doubleValue || 0)
    };
  }

  function showGate(msg) {
    if (!document.getElementById("tpAkGate")) {
      const wrap = document.createElement("div");
      wrap.id = "tpAkGate";
      wrap.innerHTML = `
        <div class="tp-ak-card">
          <h2 class="tp-ak-title">AKSES MEMBER VIP</h2>
          <div class="tp-ak-sub">${MEMBER_EMAIL} • Rp 100.000</div>
          <img class="tp-ak-img" src="${QRIS_URL}" alt="QRIS DANA" />
          <button type="button" class="tp-ak-btn" id="tpAkLoginCheck">Login / Cek Saldo Cloud</button>
          <a class="tp-ak-link" href="${MEMBER_PAGE_URL}">Cetak QRIS &amp; Kirim Bukti TF</a>
          <div class="tp-ak-msg" id="tpAkMsg">${msg || ""}</div>
        </div>
      `;
      (document.body || document.documentElement).appendChild(wrap);
      document.getElementById("tpAkLoginCheck")?.addEventListener("click", () => verify(true));
    } else {
      const el = document.getElementById("tpAkMsg");
      if (el && msg) el.textContent = msg;
    }
  }

  async function verify(isManual) {
    if (isManual) showGate("Memverifikasi saldo di cloud...");
    const m = await fetchCloudMember().catch(() => null);
    const ok = Boolean(
      m &&
      m.email === MEMBER_EMAIL &&
      m.active === true &&
      Number(m.balance || 0) >= PRICE &&
      (!m.expiresAt || Date.now() <= m.expiresAt)
    );

    if (ok) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        email: MEMBER_EMAIL,
        verified: true,
        balance: m.balance,
        expiresAt: m.expiresAt
      }));
      window.TP_AK_SESSION = m;
      unlock(m);
      return;
    }

    localStorage.removeItem(STORAGE_KEY);
    showGate("Saldo belum masuk/terverifikasi di cloud. Kirim bukti TF lalu cek lagi.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => verify(false));
  } else {
    verify(false);
  }
})();
