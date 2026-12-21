import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
  collection,
  query,
  where,
  getDocs,
  limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

(function () {
  "use strict";

  const cfg = window.FIRESTORE_ACCOUNT_CONFIG || {};
  const COLLECTION_USERS = String(cfg.COLLECTION_USERS || "pendaftaran_akun").trim();
  const COLLECTION_TX = String(cfg.COLLECTION_TRANSACTIONS || "transaksi_akun").trim();
  const COLLECTION_REF_COMM = String(cfg.COLLECTION_REFERRAL_COMMISSIONS || "referral_commissions").trim();
  const COLLECTION_LOCKS = `${COLLECTION_USERS}_locks`;
  const WEB_CFG = cfg.FIREBASE_WEB || {};
  const DEPOSIT_EXPIRE_MS = 10 * 60 * 1000;

  let db = null;
  let auth = null;
  let popupEl = null;
  let popupTimer = null;
  let onPopupCloseCallback = null;
  let refFriendsCache = [];
  let refFriendsPage = 1;

  function initFirebase() {
    if (db && auth) return { db, auth };
    if (!WEB_CFG.apiKey || String(WEB_CFG.apiKey).includes("TEMPEL_")) return null;
    const app = getApps().length ? getApps()[0] : initializeApp(WEB_CFG);
    db = getFirestore(app);
    auth = getAuth(app);
    return { db, auth };
  }

  function initDb() {
    const fb = initFirebase();
    return fb ? fb.db : null;
  }

  /**
   * Memastikan user memiliki sesi Firebase Auth aktif (Anonymous)
   * dan mengembalikan objek user beserta uid-nya.
   */
  async function ensureAuthSession() {
    const fb = initFirebase();
    if (!fb || !fb.auth) {
      throw new Error("FIREBASE_NOT_CONFIGURED");
    }
    if (fb.auth.currentUser) {
      return fb.auth.currentUser;
    }
    const cred = await signInAnonymously(fb.auth);
    return cred.user;
  }

  function normalizeAccountKey(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "");
  }

  function normalizeReferralCode(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "");
  }

  function normalizePhoneDigits(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (digits.startsWith("0062")) {
      digits = digits.slice(2);
    }
    if (digits.startsWith("0")) {
      digits = "62" + digits.slice(1);
    }
    return digits;
  }

  function normalizeBankCode(raw) {
    const b = String(raw || "").trim().toUpperCase();
    if (b === "CIMB NIAGA") return "CIMB";
    if (b === "BANK JAGO") return "JAGO";
    return b;
  }

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(String(text || ""));
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function formatRupiahNumber(val) {
    const num = Number(val || 0);
    return Number.isFinite(num) ? Math.round(num).toLocaleString("id-ID") : "0";
  }

  function formatDepositDateTime(isoOrMs) {
    if (!isoOrMs) return "-";
    if (typeof isoOrMs === "object" && typeof isoOrMs.toDate === "function") {
      isoOrMs = isoOrMs.toDate();
    }
    const d = new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function mapDepositStatus(status) {
    const s = String(status || "").toLowerCase();
    if (s === "paid" || s === "settled") {
      return { label: "Sukses", cls: "badge-success" };
    }
    if (s === "rejected" || s === "expired" || s === "cancelled") {
      return { label: "Ditolak", cls: "badge-danger" };
    }
    return { label: "Menunggu", cls: "badge-pending" };
  }

  function getHistoryStorageKey(accountKey) {
    return `kd_depo_history__${normalizeAccountKey(accountKey || "guest")}`;
  }

  function getDepositHistory(accountKeyOverride) {
    const sess = getStoredSession();
    const key = normalizeAccountKey(accountKeyOverride || (sess && sess.accountKey) || "guest");
    try {
      const raw = localStorage.getItem(getHistoryStorageKey(key));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveDepositHistory(accountKey, list) {
    const key = normalizeAccountKey(accountKey || "guest");
    try {
      localStorage.setItem(getHistoryStorageKey(key), JSON.stringify(list.slice(0, 50)));
    } catch (_) {}
    window.dispatchEvent(
      new CustomEvent("kd:deposit-history-updated", {
        detail: { accountKey: key, items: list }
      })
    );
  }

  function upsertDepositHistoryItem(detail, fallbackStatus) {
    if (!detail) return;
    const sess = getStoredSession();
    const accountKey = normalizeAccountKey((sess && sess.accountKey) || detail.userId || "guest");
    const orderId = String(detail.orderId || detail.rrn || detail.id || "").trim();
    if (!orderId) return;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextStatus = String(detail.status || fallbackStatus || "pending").toLowerCase();
    const amount = Math.max(
      0,
      Math.round(Number(detail.totalAmount || detail.totalPay || detail.amount || 0))
    );
    const baseAmount = Math.max(0, Math.round(Number(detail.baseAmount || amount)));

    const list = getDepositHistory(accountKey);
    const idx = list.findIndex(item => String(item.orderId || item.rrn) === orderId);
    const prev = idx >= 0 ? list[idx] : {};

    const createdAtVal = detail.createdAt || prev.createdAt || nowIso;
    const createdMs = typeof createdAtVal === "number" ? createdAtVal : Date.parse(createdAtVal);
    const expiresAtVal =
      detail.expiresAt ||
      prev.expiresAt ||
      (Number.isFinite(createdMs) ? createdMs + DEPOSIT_EXPIRE_MS : nowMs + DEPOSIT_EXPIRE_MS);

    const updated = {
      orderId,
      rrn: String(detail.rrn || prev.rrn || orderId),
      userId: accountKey,
      baseAmount: baseAmount || prev.baseAmount || 0,
      totalAmount: amount || prev.totalAmount || 0,
      status: nextStatus,
      reason: detail.reason || prev.reason || null,
      createdAt: createdAtVal,
      expiresAt: expiresAtVal,
      paidAt:
        nextStatus === "paid" || nextStatus === "settled"
          ? (detail.paidAt || prev.paidAt || nowIso)
          : (prev.paidAt || null),
      rejectedAt:
        nextStatus === "rejected" || nextStatus === "expired" || nextStatus === "cancelled"
          ? (detail.rejectedAt || prev.rejectedAt || nowIso)
          : (prev.rejectedAt || null),
      updatedAt: nowIso
    };

    if (idx >= 0) {
      list[idx] = Object.assign({}, prev, updated);
    } else {
      list.unshift(updated);
    }

    saveDepositHistory(accountKey, list);
  }

  function getStoredSession() {
    const username = String(localStorage.getItem("kd_user") || "").trim();
    const accountKey = normalizeAccountKey(username);
    if (!username || !accountKey) return null;

    const saldoRaw = Number(localStorage.getItem("kd_saldo") || "0");
    return {
      username,
      accountKey,
      authUid: String(localStorage.getItem("kd_auth_uid") || "").trim(),
      saldo: Number.isFinite(saldoRaw) ? Math.max(0, Math.round(saldoRaw)) : 0,
      bank: String(localStorage.getItem("kd_bank") || "").trim(),
      accountNumber: String(localStorage.getItem("kd_rekening") || "").trim(),
      accountName: String(localStorage.getItem("kd_nama_rekening") || "").trim(),
      referralCode: normalizeReferralCode(localStorage.getItem("kd_ref_code") || accountKey),
      referredBy: normalizeReferralCode(localStorage.getItem("kd_referred_by") || "")
    };
  }

  function saveMemberSession(userData) {
    const username = String(userData.username || "").trim();
    const saldo = Number(userData.saldo ?? 0);
    const bank = normalizeBankCode(userData.bank || "");
    const accountNumber = String(userData.accountNumber || "").trim();
    const accountName = String(userData.accountName || "").trim();
    const cleanSaldo = Number.isFinite(saldo) ? Math.max(0, Math.round(saldo)) : 0;
    const ownRef = normalizeReferralCode(userData.referralCode || username);
    const referredBy = normalizeReferralCode(userData.referredBy || "");
    const authUid = String(userData.authUid || (auth && auth.currentUser ? auth.currentUser.uid : "")).trim();

    localStorage.setItem("kd_user", username);
    localStorage.setItem("kd_saldo", String(cleanSaldo));
    localStorage.setItem("kd_bank", bank);
    localStorage.setItem("kd_rekening", accountNumber);
    localStorage.setItem("kd_nama_rekening", accountName);
    localStorage.setItem("kd_ref_code", ownRef);
    localStorage.setItem("kd_referred_by", referredBy);
    if (authUid) {
      localStorage.setItem("kd_auth_uid", authUid);
    }

    window.dispatchEvent(
      new CustomEvent("kd:account-updated", {
        detail: {
          username,
          accountKey: normalizeAccountKey(username),
          authUid,
          saldo: cleanSaldo,
          bank,
          accountNumber,
          accountName,
          referralCode: ownRef,
          referredBy
        }
      })
    );
  }

  function clearMemberSession() {
    localStorage.removeItem("kd_user");
    localStorage.removeItem("kd_saldo");
    localStorage.removeItem("kd_bank");
    localStorage.removeItem("kd_rekening");
    localStorage.removeItem("kd_nama_rekening");
    localStorage.removeItem("kd_ref_code");
    localStorage.removeItem("kd_referred_by");
    localStorage.removeItem("kd_auth_uid");

    if (auth) {
      signOut(auth).catch(() => {});
    }

    window.dispatchEvent(
      new CustomEvent("kd:account-updated", {
        detail: {
          username: "",
          accountKey: "",
          authUid: "",
          saldo: 0
        }
      })
    );
  }

  function renderReferralFriendsPage(pageNum) {
    const tbody = document.getElementById("refFriendsTableBody");
    const countEl = document.getElementById("refTotalFriendsCount");
    const pagerEl = document.getElementById("refFriendsPagination");
    const pageSize = 10;
    const total = refFriendsCache.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    refFriendsPage = Math.min(Math.max(1, Number(pageNum || 1)), totalPages);

    if (countEl) countEl.textContent = String(total);

    if (pagerEl) {
      let html = '<button type="button" class="res-page-btn label-btn">Page</button>';
      for (let p = 1; p <= totalPages; p++) {
        html += `<button type="button" class="res-page-btn ${p === refFriendsPage ? "active" : ""}" data-ref-page="${p}">${p}</button>`;
      }
      pagerEl.innerHTML = html;
      pagerEl.querySelectorAll("[data-ref-page]").forEach(btn => {
        btn.addEventListener("click", () => renderReferralFriendsPage(Number(btn.dataset.refPage)));
      });
    }

    if (!tbody) return;
    if (!total) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;opacity:0.75;">Belum ada teman referral.</td></tr>';
      return;
    }

    const start = (refFriendsPage - 1) * pageSize;
    const slice = refFriendsCache.slice(start, start + pageSize);
    tbody.innerHTML = slice.map(f => {
      const joined = formatDepositDateTime(f.createdAt);
      const lastLogin = formatDepositDateTime(f.lastLoginAt || f.updatedAt);
      const depFlag = Number(f.totalDeposited || 0) > 0 ? "Ya" : "Belum";
      return `
        <tr>
          <td>${joined}</td>
          <td>${f.username}</td>
          <td>${depFlag}</td>
          <td>${lastLogin}</td>
        </tr>
      `;
    }).join("");
  }

  async function refreshReferralDashboard(sess) {
    const firestore = initDb();
    if (!firestore || !sess || !sess.accountKey) return;

    const myCode = normalizeReferralCode(sess.referralCode || sess.accountKey);
    const linkEl = document.getElementById("refLinkDisplay");
    const codeEl = document.getElementById("refCodeDisplay");
    const k4d = document.getElementById("refKomisi4D");
    const k3d = document.getElementById("refKomisi3D");
    const k2d = document.getElementById("refKomisi2D");
    const kColok = document.getElementById("refKomisiColok");
    const commBody = document.getElementById("refKomisiHistoryBody");

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const refLink = `${baseUrl}?r=${encodeURIComponent(myCode)}`;
    if (linkEl) linkEl.textContent = refLink;
    if (codeEl) codeEl.textContent = myCode;

    const ratePct = `${Number(cfg.REFERRAL_COMMISSION_PERCENT || 1)}%`;
    if (k4d) k4d.textContent = ratePct;
    if (k3d) k3d.textContent = ratePct;
    if (k2d) k2d.textContent = ratePct;
    if (kColok) kColok.textContent = ratePct;

    const noteEl = document.getElementById("refKomisiNote");
    if (noteEl) {
      noteEl.textContent = `Bonus referral masuk ke saldo akun, dihitung dari deposit per 1 akun komisi ${ratePct}.`;
    }

    try {
      await ensureAuthSession();
      const friendsQ = query(
        collection(firestore, COLLECTION_USERS),
        where("referredBy", "==", myCode),
        limit(100)
      );
      const friendsSnap = await getDocs(friendsQ);
      refFriendsCache = friendsSnap.docs
        .map(d => d.data() || {})
        .filter(u => normalizeAccountKey(u.usernameLower || u.username) !== sess.accountKey)
        .sort((a, b) => {
          const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
          const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
          return tb - ta;
        });
      renderReferralFriendsPage(1);
    } catch (_) {
      renderReferralFriendsPage(1);
    }

    if (commBody) {
      try {
        const commQ = query(
          collection(firestore, COLLECTION_REF_COMM),
          where("referrerKey", "==", sess.accountKey),
          limit(30)
        );
        const commSnap = await getDocs(commQ);
        const rows = commSnap.docs
          .map(d => d.data() || {})
          .sort((a, b) => {
            const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
            const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
            return tb - ta;
          });

        if (!rows.length) {
          commBody.innerHTML = '<tr><td colspan="3" style="text-align:center;opacity:0.75;">Belum ada komisi referral.</td></tr>';
        } else {
          commBody.innerHTML = rows.map(r => `
            <tr>
              <td>${formatDepositDateTime(r.paidAt || r.createdAt)}</td>
              <td>${r.referredUserId || "-"}</td>
              <td class="align-right">+${formatRupiahNumber(r.commissionAmount || 0)} IDR</td>
            </tr>
          `).join("");
        }
      } catch (_) {
        commBody.innerHTML = '<tr><td colspan="3" style="text-align:center;opacity:0.75;">Riwayat komisi belum dapat dimuat.</td></tr>';
      }
    }
  }

  function syncMemberProfileUI() {
    const sess = getStoredSession();
    if (!sess) return;

    const formattedSaldo = formatRupiahNumber(sess.saldo);
    const drawerUser = document.getElementById("drawerUsername");
    const heroUser = document.getElementById("heroUsername");
    const drawerSaldo = document.getElementById("drawerSaldo");
    const heroSaldo = document.getElementById("heroSaldo");
    const wdSaldo = document.getElementById("wdModalSaldo");
    const wdSelect = document.getElementById("wdBankSelect");

    if (drawerUser) drawerUser.textContent = sess.username.toUpperCase();
    if (heroUser) heroUser.textContent = sess.username.toUpperCase();
    if (drawerSaldo) drawerSaldo.textContent = formattedSaldo;
    if (heroSaldo) heroSaldo.textContent = formattedSaldo;
    if (wdSaldo) wdSaldo.textContent = formattedSaldo;

    if (wdSelect && sess.bank && sess.accountNumber) {
      const memberAccountLabel = `${sess.bank} - ${sess.accountName || sess.username} - ${sess.accountNumber}`;
      const exists = Array.from(wdSelect.options).some(opt => opt.value === memberAccountLabel);
      if (!exists) {
        const opt = document.createElement("option");
        opt.value = memberAccountLabel;
        opt.textContent = memberAccountLabel;
        wdSelect.insertBefore(opt, wdSelect.firstChild);
      }
      wdSelect.value = memberAccountLabel;
    }

    refreshReferralDashboard(sess);
  }

  async function adjustAccountNominal({ usernameOrKey, deltaSaldo, direction, category, refId, note }) {
    const accountKey = normalizeAccountKey(usernameOrKey || localStorage.getItem("kd_user") || "");
    const amount = Math.abs(Math.round(Number(deltaSaldo || 0)));

    if (!accountKey) {
      return { ok: false, error: "Sesi akun tidak ditemukan. Silakan login kembali." };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Nominal transaksi tidak valid." };
    }

    const isIn = direction === "in" || (direction !== "out" && Number(deltaSaldo || 0) > 0);
    const firestore = initDb();

    if (!firestore) {
      return { ok: false, error: "Konfigurasi Firebase Firestore belum siap." };
    }

    const userDocRef = doc(firestore, COLLECTION_USERS, accountKey);
    const txId = `${accountKey}_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
    const txDocRef = doc(firestore, COLLECTION_TX, txId);

    try {
      const currentUser = await ensureAuthSession();

      const result = await runTransaction(firestore, async (transaction) => {
        const userSnap = await transaction.get(userDocRef);
        if (!userSnap.exists()) {
          throw new Error("ACCOUNT_NOT_FOUND");
        }

        const userData = userSnap.data() || {};
        if (userData.status && userData.status !== "active") {
          throw new Error("ACCOUNT_INACTIVE");
        }

        const saldoBefore = Math.max(0, Math.round(Number(userData.saldo || 0)));
        const saldoAfter = isIn ? saldoBefore + amount : saldoBefore - amount;

        if (!isIn && saldoAfter < 0) {
          throw new Error("INSUFFICIENT_BALANCE");
        }

        transaction.update(userDocRef, {
          saldo: saldoAfter,
          updatedAt: serverTimestamp()
        });

        transaction.set(txDocRef, {
          txId,
          refId: String(refId || txId),
          authUid: currentUser.uid,
          username: String(userData.username || accountKey),
          usernameLower: accountKey,
          direction: isIn ? "in" : "out",
          typeLabel: isIn ? "MASUK" : "KELUAR",
          category: String(category || (isIn ? "deposit" : "withdraw")),
          amount,
          signedAmount: isIn ? amount : -amount,
          saldoBefore,
          saldoAfter,
          note: String(note || ""),
          status: "pending",
          createdAt: serverTimestamp()
        });

        return { saldoBefore, saldoAfter, txId };
      });

      const currentSess = getStoredSession() || { username: accountKey };
      saveMemberSession({
        ...currentSess,
        authUid: currentUser.uid,
        saldo: result.saldoAfter
      });
      syncMemberProfileUI();

      return {
        ok: true,
        saldoBefore: result.saldoBefore,
        saldoAfter: result.saldoAfter,
        txId: result.txId
      };
    } catch (err) {
      const msg = String(err && err.message ? err.message : "");
      if (msg === "INSUFFICIENT_BALANCE") {
        return { ok: false, error: "Saldo tidak mencukupi untuk transaksi pengeluaran ini." };
      }
      if (msg === "ACCOUNT_NOT_FOUND") {
        return { ok: false, error: "Akun member tidak ditemukan di database." };
      }
      if (msg === "ACCOUNT_INACTIVE") {
        return { ok: false, error: "Akun sedang dinonaktifkan." };
      }
      return { ok: false, error: "Gagal mencatat transaksi ke Firebase. Periksa koneksi & Firestore Rules." };
    }
  }

  async function recordNonSettledDepositStatus(detail, statusLabel) {
    if (!detail || !(detail.rrn || detail.orderId)) return;
    upsertDepositHistoryItem(detail, statusLabel);

    const sess = getStoredSession();
    const firestore = initDb();
    if (!sess || !firestore) return;

    const refCode = String(detail.rrn || detail.orderId);
    const amount = Math.max(0, Math.round(Number(detail.totalPay || detail.amount || detail.totalAmount || 0)));
    const docId = `${sess.accountKey}_dep_${refCode}`;

    try {
      const currentUser = await ensureAuthSession();
      await setDoc(
        doc(firestore, COLLECTION_TX, docId),
        {
          txId: docId,
          refId: refCode,
          authUid: currentUser.uid,
          username: sess.username,
          usernameLower: sess.accountKey,
          direction: "in",
          typeLabel: "MASUK",
          category: "deposit_qris",
          amount,
          signedAmount: 0,
          settled: false,
          status: statusLabel,
          note: String(detail.notifMessage || `Deposit QRIS ${statusLabel}`),
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch (_) {}
  }

  function bindDepositEvents() {
    window.addEventListener("kd:deposit-pending", function (e) {
      recordNonSettledDepositStatus(e.detail, "pending");
    });
    window.addEventListener("kd:deposit-cancelled", function (e) {
      recordNonSettledDepositStatus(e.detail, "cancelled");
    });
    window.addEventListener("kd:deposit-expired", function (e) {
      recordNonSettledDepositStatus(e.detail, "expired");
    });
    window.addEventListener("kd:deposit-settled", function (e) {
      upsertDepositHistoryItem(Object.assign({}, e.detail || {}, { status: "paid" }), "paid");
      refreshSessionSaldoFromFirestore();
    });
  }

  window.KD_ACCOUNT_STORE = {
    normalizeAccountKey,
    normalizeReferralCode,
    normalizeBankCode,
    getStoredSession,
    saveMemberSession,
    clearMemberSession,
    syncMemberProfileUI,
    refreshReferralDashboard,
    adjustAccountNominal,
    getDepositHistory,
    upsertDepositHistoryItem,
    formatDepositDateTime,
    mapDepositStatus
  };

  function ensurePopup() {
    if (popupEl) return popupEl;

    popupEl = document.createElement("div");
    popupEl.id = "kdStatusPopup";
    popupEl.className = "kd-popup-backdrop hidden-view";
    popupEl.setAttribute("role", "dialog");
    popupEl.setAttribute("aria-modal", "true");
    popupEl.innerHTML = `
      <div class="kd-popup-card" id="kdStatusPopupCard">
        <div class="kd-popup-badge" id="kdStatusPopupBadge">✓</div>
        <h3 class="kd-popup-title" id="kdStatusPopupTitle">Pendaftaran Berhasil</h3>
        <p class="kd-popup-message" id="kdStatusPopupMessage"></p>
        <button type="button" class="kd-popup-btn" id="kdStatusPopupBtn">Lanjut Login</button>
      </div>
    `;

    document.body.appendChild(popupEl);

    const okBtn = popupEl.querySelector("#kdStatusPopupBtn");
    function closePopup() {
      if (popupTimer) {
        clearTimeout(popupTimer);
        popupTimer = null;
      }
      popupEl.classList.add("hidden-view");
      const cb = onPopupCloseCallback;
      onPopupCloseCallback = null;
      if (typeof cb === "function") cb();
    }

    okBtn.addEventListener("click", closePopup);
    popupEl.addEventListener("click", function (e) {
      if (e.target === popupEl) closePopup();
    });

    return popupEl;
  }

  function openPopup({ title, message, ok = true, buttonText = "OK", autoCloseMs = 0, onClose = null }) {
    const el = ensurePopup();
    const card = el.querySelector("#kdStatusPopupCard");
    const badge = el.querySelector("#kdStatusPopupBadge");
    const titleEl = el.querySelector("#kdStatusPopupTitle");
    const msgEl = el.querySelector("#kdStatusPopupMessage");
    const btnEl = el.querySelector("#kdStatusPopupBtn");

    if (popupTimer) {
      clearTimeout(popupTimer);
      popupTimer = null;
    }

    onPopupCloseCallback = onClose;
    card.classList.toggle("is-error", !ok);
    badge.textContent = ok ? "✓" : "!";
    titleEl.textContent = title;
    msgEl.textContent = message;
    btnEl.textContent = buttonText;

    el.classList.remove("hidden-view");

    if (autoCloseMs > 0) {
      popupTimer = setTimeout(() => {
        el.classList.add("hidden-view");
        const cb = onPopupCloseCallback;
        onPopupCloseCallback = null;
        if (typeof cb === "function") cb();
      }, autoCloseMs);
    }
  }

  function showInlineError(el, text) {
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden-view", "is-success");
    el.classList.add("is-error");
  }

  function clearInlineError(el) {
    if (!el) return;
    el.textContent = "";
    el.classList.add("hidden-view");
    el.classList.remove("is-error", "is-success");
  }

  function bindRegisterForm() {
    const modal = document.getElementById("registerModal");
    const form = document.getElementById("formRegister");
    const feedback = document.getElementById("regFeedback");
    const submitBtn = document.getElementById("btnSubmitRegister");
    const goLoginBtn = document.getElementById("btnGoToLogin");
    const refInput = document.getElementById("regReferral");

    if (!modal || !form) return;

    const params = new URLSearchParams(window.location.search);
    const refParam = normalizeReferralCode(params.get("r") || params.get("ref") || "");
    if (refParam && refInput && !refInput.value) {
      refInput.value = refParam;
    }

    function toggleModal(open) {
      modal.classList.toggle("hidden-view", !open);
      document.body.classList.toggle("modal-open", open);
      if (open) modal.scrollTop = 0;
    }

    document.addEventListener("click", function (e) {
      if (e.target.closest('[data-open-modal="registerModal"]')) {
        clearInlineError(feedback);
        const first = document.getElementById("regUsername");
        if (first) setTimeout(() => first.focus(), 60);
      }
    });

    if (goLoginBtn) {
      goLoginBtn.addEventListener("click", function () {
        toggleModal(false);
        const loginSec = document.getElementById("loginSection");
        const userInp = document.getElementById("username");
        if (loginSec) loginSec.scrollIntoView({ behavior: "smooth", block: "center" });
        if (userInp) setTimeout(() => userInp.focus(), 200);
      });
    }

    let busy = false;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busy) return;
      clearInlineError(feedback);

      const username = (document.getElementById("regUsername")?.value || "").trim();
      const usernameLower = normalizeAccountKey(username);
      const password = document.getElementById("regPassword")?.value || "";
      const confirmPassword = document.getElementById("regConfirmPassword")?.value || "";
      const email = (document.getElementById("regEmail")?.value || "").trim().toLowerCase();
      const rawPhone = (document.getElementById("regPhone")?.value || "").trim();
      const cleanPhone = normalizePhoneDigits(rawPhone);
      const bank = normalizeBankCode(document.getElementById("regBank")?.value || "");
      const accountNumber = (document.getElementById("regAccountNumber")?.value || "").replace(/\s+/g, "").trim();
      const accountName = (document.getElementById("regAccountName")?.value || "").trim().toUpperCase();
      const rawReferral = normalizeReferralCode(document.getElementById("regReferral")?.value || "");

      if (!username || !password || !confirmPassword || !bank || !accountNumber || !accountName) {
        showInlineError(feedback, "Lengkapi semua kolom wajib terlebih dahulu.");
        return;
      }
      if (!/^[a-zA-Z0-9_.-]{4,30}$/.test(username) || usernameLower.length < 4) {
        showInlineError(feedback, "User Name wajib 4-30 karakter (huruf, angka, titik, garis bawah, atau strip).");
        return;
      }
      if (password.length < 6) {
        showInlineError(feedback, "Password minimal 6 karakter.");
        return;
      }
      if (password !== confirmPassword) {
        showInlineError(feedback, "Konfirmasi Password tidak cocok.");
        return;
      }
      if (rawReferral && rawReferral === usernameLower) {
        showInlineError(feedback, "Kode referral tidak boleh menggunakan User Name sendiri.");
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showInlineError(feedback, "Format Email tidak valid.");
        return;
      }
      if (rawPhone && (!/^\d{8,16}$/.test(cleanPhone))) {
        showInlineError(feedback, "Format Nomor HP tidak valid (8-16 digit).");
        return;
      }
      if (!/^\d{5,25}$/.test(accountNumber)) {
        showInlineError(feedback, "Nomor Rekening wajib berupa angka 5-25 digit.");
        return;
      }

      const firestore = initDb();
      if (!firestore) {
        showInlineError(feedback, "Isi konfigurasi Firebase di config.js terlebih dahulu.");
        return;
      }

      busy = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Menyimpan...";
      }

      try {
        // Pastikan sesi Firebase Auth (Anonymous) aktif
        const currentUser = await ensureAuthSession();

        const userDocRef = doc(firestore, COLLECTION_USERS, usernameLower);
        const rekLockRef = doc(firestore, COLLECTION_LOCKS, `rek_${bank}_${accountNumber}`);
        const emailLockRef = email
          ? doc(firestore, COLLECTION_LOCKS, `email_${encodeURIComponent(email)}`)
          : null;
        const phoneLockRef = cleanPhone
          ? doc(firestore, COLLECTION_LOCKS, `phone_${cleanPhone}`)
          : null;

        let referredBy = "";
        if (rawReferral) {
          const refSnap = await getDoc(doc(firestore, COLLECTION_USERS, rawReferral));
          if (refSnap.exists()) {
            referredBy = rawReferral;
          } else {
            throw new Error("INVALID_REFERRAL");
          }
        }

        const passwordHash = await sha256Hex(password);

        await runTransaction(firestore, async (transaction) => {
          const [userSnap, rekSnap, emailSnap, phoneSnap] = await Promise.all([
            transaction.get(userDocRef),
            transaction.get(rekLockRef),
            emailLockRef ? transaction.get(emailLockRef) : Promise.resolve(null),
            phoneLockRef ? transaction.get(phoneLockRef) : Promise.resolve(null)
          ]);

          if (userSnap.exists()) throw new Error("DUPLICATE_USERNAME");
          if (rekSnap.exists()) throw new Error("DUPLICATE_REKENING");
          if (emailSnap && emailSnap.exists()) throw new Error("DUPLICATE_EMAIL");
          if (phoneSnap && phoneSnap.exists()) throw new Error("DUPLICATE_PHONE");

          transaction.set(userDocRef, {
            authUid: currentUser.uid,
            username,
            usernameLower,
            passwordHash,
            email,
            phone: cleanPhone || rawPhone,
            bank,
            accountNumber,
            accountName,
            referralCode: usernameLower,
            referredBy,
            totalDeposited: 0,
            totalReferralCommission: 0,
            saldo: 0,
            status: "active",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });

          transaction.set(rekLockRef, {
            usernameLower,
            bank,
            accountNumber,
            createdAt: serverTimestamp()
          });

          if (emailLockRef) {
            transaction.set(emailLockRef, {
              email,
              usernameLower,
              createdAt: serverTimestamp()
            });
          }

          if (phoneLockRef) {
            transaction.set(phoneLockRef, {
              phone: cleanPhone,
              usernameLower,
              createdAt: serverTimestamp()
            });
          }
        });

        form.reset();
        clearInlineError(feedback);
        if (refInput) refInput.value = referredBy || refParam || "";

        openPopup({
          title: "Selamat Bergabung!",
          message: `Akun "${username}" berhasil didaftarkan. Silakan login untuk mulai menggunakan akun Anda.`,
          ok: true,
          buttonText: "Login Sekarang",
          autoCloseMs: 2200,
          onClose: () => {
            toggleModal(false);
            const loginSec = document.getElementById("loginSection");
            const loginUser = document.getElementById("username");
            const loginPass = document.getElementById("password");
            if (loginSec) loginSec.scrollIntoView({ behavior: "smooth", block: "center" });
            if (loginUser) loginUser.value = username;
            if (loginPass) setTimeout(() => loginPass.focus(), 200);
          }
        });
      } catch (err) {
        const msg = String(err && err.message ? err.message : "");
        const code = String(err && err.code ? err.code : "");

        if (msg === "INVALID_REFERRAL") {
          openPopup({
            title: "Kode Referral Tidak Valid",
            message: `Kode referral "${rawReferral}" tidak ditemukan. Kosongkan jika tidak punya pengajak.`,
            ok: false,
            buttonText: "Periksa Kode"
          });
          return;
        }
        if (msg === "DUPLICATE_USERNAME" || code === "already-exists") {
          openPopup({
            title: "User Name Sudah Terdaftar",
            message: `Maaf, User Name "${username}" sudah digunakan oleh akun lain.`,
            ok: false,
            buttonText: "Ganti User Name"
          });
          return;
        }
        if (msg === "DUPLICATE_REKENING") {
          openPopup({
            title: "Rekening Sudah Terdaftar",
            message: `Nomor rekening ${bank} (${accountNumber}) sudah terdaftar pada akun lain.`,
            ok: false,
            buttonText: "Periksa Rekening"
          });
          return;
        }
        if (msg === "DUPLICATE_EMAIL") {
          openPopup({
            title: "Email Sudah Terdaftar",
            message: `Email "${email}" sudah terdaftar pada akun lain.`,
            ok: false,
            buttonText: "Ganti Email"
          });
          return;
        }
        if (msg === "DUPLICATE_PHONE") {
          openPopup({
            title: "Nomor HP Sudah Terdaftar",
            message: `Nomor HP "${rawPhone}" sudah terdaftar pada akun lain.`,
            ok: false,
            buttonText: "Ganti Nomor HP"
          });
          return;
        }

        openPopup({
          title: "Pendaftaran Gagal",
          message: code === "permission-denied"
            ? "Akses tulis ke Firestore ditolak. Periksa Firestore Rules & aktifkan Anonymous Sign-In di Firebase Authentication."
            : "Layanan pendaftaran sedang sibuk atau koneksi terputus.",
          ok: false,
          buttonText: "Tutup"
        });
      } finally {
        busy = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Daftar";
        }
      }
    }, true);
  }

  function bindLoginForm() {
    const loginForm = document.getElementById("loginSection");
    if (!loginForm) return;

    let loginFeedback = document.getElementById("loginFeedback");
    if (!loginFeedback) {
      loginFeedback = document.createElement("div");
      loginFeedback.id = "loginFeedback";
      loginFeedback.className = "reg-feedback hidden-view";
      loginFeedback.setAttribute("role", "alert");
      loginFeedback.setAttribute("aria-live", "polite");
      const btnRow = loginForm.querySelector(".btn-row");
      if (btnRow) {
        loginForm.insertBefore(loginFeedback, btnRow);
      } else {
        loginForm.appendChild(loginFeedback);
      }
    }

    let busy = false;
    loginForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (busy) return;
      clearInlineError(loginFeedback);

      const username = (document.getElementById("username")?.value || "").trim();
      const usernameLower = normalizeAccountKey(username);
      const password = document.getElementById("password")?.value || "";

      if (!username || !password) {
        showInlineError(loginFeedback, "Masukkan Username dan Password terlebih dahulu.");
        return;
      }

      if (!/^[a-zA-Z0-9_.-]{4,30}$/.test(username) || usernameLower.length < 4) {
        showInlineError(loginFeedback, "Format Username tidak valid (4-30 karakter).");
        return;
      }

      const firestore = initDb();
      if (!firestore) {
        showInlineError(loginFeedback, "Konfigurasi Firebase belum lengkap.");
        return;
      }

      const loginBtn = document.getElementById("btnSubmitLogin") || loginForm.querySelector('button[type="submit"]');
      const originalBtnText = loginBtn ? loginBtn.textContent : "Login";
      busy = true;
      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.textContent = "Memeriksa...";
      }

      try {
        // Pastikan sesi Firebase Auth (Anonymous) aktif saat login
        const currentUser = await ensureAuthSession();

        const userDocRef = doc(firestore, COLLECTION_USERS, usernameLower);
        const snap = await getDoc(userDocRef);

        if (!snap.exists()) {
          showInlineError(loginFeedback, "Username tidak ditemukan. Silakan daftar terlebih dahulu.");
          return;
        }

        const userData = snap.data() || {};
        if (userData.status && userData.status !== "active") {
          showInlineError(loginFeedback, "Akun sedang dinonaktifkan. Hubungi admin.");
          return;
        }

        const inputHash = await sha256Hex(password);
        if (!userData.passwordHash || inputHash !== userData.passwordHash) {
          showInlineError(loginFeedback, "Password salah. Silakan coba lagi.");
          return;
        }

        try {
          await updateDoc(userDocRef, {
            authUid: currentUser.uid,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        } catch (_) {}

        saveMemberSession({
          ...userData,
          authUid: currentUser.uid,
          username: userData.username || username
        });

        window.location.replace(window.location.href);
      } catch (err) {
        showInlineError(loginFeedback, "Gagal memproses login. Periksa koneksi & pastikan Anonymous Auth aktif.");
      } finally {
        busy = false;
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.textContent = originalBtnText;
        }
      }
    }, true);
  }

  async function refreshSessionSaldoFromFirestore() {
    const sess = getStoredSession();
    if (!sess) return;
    const firestore = initDb();
    if (!firestore) return;

    try {
      await ensureAuthSession();
      const snap = await getDoc(doc(firestore, COLLECTION_USERS, sess.accountKey));
      if (!snap.exists()) return;
      const data = snap.data() || {};
      saveMemberSession({
        ...sess,
        ...data,
        username: data.username || sess.username
      });
      syncMemberProfileUI();
    } catch (_) {}
  }

  function bindLogoutCleanup() {
    const logoutBtn = document.getElementById("memberLogoutBtn");
    if (!logoutBtn) return;
    logoutBtn.addEventListener("click", function () {
      clearMemberSession();
    }, true);
  }

  function onDomReady() {
    bindRegisterForm();
    bindLoginForm();
    bindLogoutCleanup();
    bindDepositEvents();
    syncMemberProfileUI();
    refreshSessionSaldoFromFirestore();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onDomReady);
  } else {
    onDomReady();
  }
})();
