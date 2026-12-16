import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

(function () {
  "use strict";

  const cfg = window.FIRESTORE_ACCOUNT_CONFIG || {};
  const COLLECTION_USERS = String(cfg.COLLECTION_USERS || "pendaftaran_akun").trim();
  const COLLECTION_TX = String(cfg.COLLECTION_TRANSACTIONS || "transaksi_akun").trim();
  const WEB_CFG = cfg.FIREBASE_WEB || {};

  let db = null;
  let popupEl = null;
  let popupTimer = null;
  let onPopupCloseCallback = null;

  function initDb() {
    if (db) return db;
    if (!WEB_CFG.apiKey || String(WEB_CFG.apiKey).includes("TEMPEL_")) return null;
    const app = getApps().length ? getApps()[0] : initializeApp(WEB_CFG);
    db = getFirestore(app);
    return db;
  }

  function normalizeAccountKey(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "");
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

  function getStoredSession() {
    const username = String(localStorage.getItem("kd_user") || "").trim();
    const accountKey = normalizeAccountKey(username);
    if (!username || !accountKey) return null;

    const saldoRaw = Number(localStorage.getItem("kd_saldo") || "0");
    return {
      username,
      accountKey,
      saldo: Number.isFinite(saldoRaw) ? Math.max(0, Math.round(saldoRaw)) : 0,
      bank: String(localStorage.getItem("kd_bank") || "").trim(),
      accountNumber: String(localStorage.getItem("kd_rekening") || "").trim(),
      accountName: String(localStorage.getItem("kd_nama_rekening") || "").trim()
    };
  }

  function saveMemberSession(userData) {
    const username = String(userData.username || "").trim();
    const saldo = Number(userData.saldo ?? 0);
    const bank = String(userData.bank || "").trim();
    const accountNumber = String(userData.accountNumber || "").trim();
    const accountName = String(userData.accountName || "").trim();
    const cleanSaldo = Number.isFinite(saldo) ? Math.max(0, Math.round(saldo)) : 0;

    localStorage.setItem("kd_user", username);
    localStorage.setItem("kd_saldo", String(cleanSaldo));
    localStorage.setItem("kd_bank", bank);
    localStorage.setItem("kd_rekening", accountNumber);
    localStorage.setItem("kd_nama_rekening", accountName);

    window.dispatchEvent(
      new CustomEvent("kd:account-updated", {
        detail: {
          username,
          accountKey: normalizeAccountKey(username),
          saldo: cleanSaldo,
          bank,
          accountNumber,
          accountName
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

    window.dispatchEvent(
      new CustomEvent("kd:account-updated", {
        detail: {
          username: "",
          accountKey: "",
          saldo: 0
        }
      })
    );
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
  }

  // =================================================================
  // PENCATATAN TRANSAKSI KELUAR/MASUK & PENARIKAN (ATOMIK)
  // =================================================================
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
          status: "completed",
          createdAt: serverTimestamp()
        });

        return { saldoBefore, saldoAfter, txId };
      });

      const currentSess = getStoredSession() || { username: accountKey };
      saveMemberSession({
        ...currentSess,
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

  // Pencatatan status non-saldo (pending / cancelled / expired) agar tidak mengubah saldo
  async function recordNonSettledDepositStatus(detail, statusLabel) {
    if (!detail || !detail.rrn) return;
    const sess = getStoredSession();
    const firestore = initDb();
    if (!sess || !firestore) return;

    const amount = Math.max(0, Math.round(Number(detail.totalPay || detail.amount || detail.totalAmount || 0)));
    const docId = `${sess.accountKey}_dep_${String(detail.rrn)}`;

    try {
      await setDoc(
        doc(firestore, COLLECTION_TX, docId),
        {
          txId: docId,
          refId: String(detail.rrn),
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
    } catch (_) {
      // Abaikan jika offline atau rules membatasi tulis status non-completed
    }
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
  }

  window.KD_ACCOUNT_STORE = {
    normalizeAccountKey,
    getStoredSession,
    saveMemberSession,
    clearMemberSession,
    syncMemberProfileUI,
    adjustAccountNominal
  };

  // =================================================================
  // POPUP & FEEDBACK INLINE
  // =================================================================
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

  // =================================================================
  // PENDAFTARAN MEMBER (ANTI AKUN GANDA VIA TRANSACTION)
  // =================================================================
  function bindRegisterForm() {
    const modal = document.getElementById("registerModal");
    const form = document.getElementById("formRegister");
    const feedback = document.getElementById("regFeedback");
    const submitBtn = document.getElementById("btnSubmitRegister");
    const goLoginBtn = document.getElementById("btnGoToLogin");
    const refInput = document.getElementById("regReferral");

    if (!modal || !form) return;

    const params = new URLSearchParams(window.location.search);
    const refParam = (params.get("r") || params.get("ref") || "").trim();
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
      const phone = (document.getElementById("regPhone")?.value || "").replace(/\s+/g, "").trim();
      const bank = (document.getElementById("regBank")?.value || "").trim().toUpperCase();
      const accountNumber = (document.getElementById("regAccountNumber")?.value || "").replace(/\s+/g, "").trim();
      const accountName = (document.getElementById("regAccountName")?.value || "").trim().toUpperCase();
      const referralCode = (document.getElementById("regReferral")?.value || "").trim();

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
        const userDocRef = doc(firestore, COLLECTION_USERS, usernameLower);
        const rekLockRef = doc(firestore, `${COLLECTION_USERS}_locks`, `rek_${bank}_${accountNumber}`);
        const passwordHash = await sha256Hex(password);

        await runTransaction(firestore, async (transaction) => {
          const userSnap = await transaction.get(userDocRef);
          if (userSnap.exists()) {
            throw new Error("DUPLICATE_USERNAME");
          }

          const rekSnap = await transaction.get(rekLockRef);
          if (rekSnap.exists()) {
            throw new Error("DUPLICATE_REKENING");
          }

          transaction.set(userDocRef, {
            username,
            usernameLower,
            passwordHash,
            email,
            phone,
            bank,
            accountNumber,
            accountName,
            referralCode,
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
        });

        form.reset();
        if (referralCode && refInput) refInput.value = referralCode;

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

        if (msg === "DUPLICATE_USERNAME" || code === "already-exists") {
          openPopup({
            title: "User Name Sudah Terdaftar",
            message: `Maaf, User Name "${username}" sudah digunakan oleh akun lain. Silakan gunakan User Name lain.`,
            ok: false,
            buttonText: "Ganti User Name",
            onClose: () => {
              const uInput = document.getElementById("regUsername");
              if (uInput) {
                uInput.focus();
                uInput.select();
              }
            }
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

        openPopup({
          title: "Pendaftaran Gagal",
          message: code === "permission-denied"
            ? "Akses tulis ke Firestore ditolak. Periksa Firestore Rules untuk koleksi pendaftaran_akun."
            : "Layanan pendaftaran sedang sibuk atau koneksi terputus. Silakan coba beberapa saat lagi.",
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

  // =================================================================
  // LOGIN MEMBER & SINKRONISASI SALDO TERBARU
  // =================================================================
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
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        } catch (_) {
          // Abaikan jika aturan Firestore membatasi update field timestamp setelah login
        }

        saveMemberSession({
          ...userData,
          username: userData.username || username
        });

        window.location.replace(window.location.href);
      } catch (err) {
        showInlineError(loginFeedback, "Gagal memproses login. Periksa koneksi internet Anda.");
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
      const snap = await getDoc(doc(firestore, COLLECTION_USERS, sess.accountKey));
      if (!snap.exists()) return;
      const data = snap.data() || {};
      saveMemberSession({
        ...sess,
        ...data,
        username: data.username || sess.username
      });
      syncMemberProfileUI();
    } catch (_) {
      // Gunakan cache lokal jika offline
    }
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
