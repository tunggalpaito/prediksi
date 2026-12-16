(function () {
  "use strict";

  var formDepo = document.getElementById("formDepositQris");
  var inputJumlah = document.getElementById("depoJumlah");
  var inputPromo = document.getElementById("depoPromo");

  var confirmOverlay = document.getElementById("depoConfirmOverlay");
  var confirmBaseText = document.getElementById("depoConfirmBaseText");
  var confirmUniqueText = document.getElementById("depoConfirmUniqueText");
  var confirmAmountText = document.getElementById("depoConfirmAmountText");
  var btnCloseX = document.getElementById("btnCloseDepoConfirmX");
  var btnCancelConfirm = document.getElementById("btnCancelDepoConfirm");
  var btnContinueConfirm = document.getElementById("btnContinueDepoConfirm");

  var stepFormWrap = document.getElementById("depoStepFormWrap");
  var qrisStepBox = document.getElementById("depoQrisStepBox");
  var canvasEl = document.getElementById("qrisDynamicCanvas");
  var nominalLabelEl = document.getElementById("qrisDynamicNominalLabel");
  var uniqueDetailEl = document.getElementById("depoQrUniqueDetail");
  var scanNoteEl = document.getElementById("qrisScanNote");
  var qrTimerTextEl = document.getElementById("depoQrTimerText");
  var deadlineTextEl = document.getElementById("depoQrisDeadlineText");
  var countdownTextEl = document.getElementById("depoQrisCountdownText");

  var btnDownloadQris = document.getElementById("btnDownloadQrisImg");
  var btnCancelSession = document.getElementById("btnCancelDepositSession");
  var tabBtnQris = document.getElementById("tabBtnQris");
  var tabBtnRiwayat = document.getElementById("tabBtnRiwayat");

  var draftDeposit = null;
  var countdownTimerId = null;
  var isCommittingDeposit = false;

let activePendingDeposit = null;

function dispatchDepositSync(eventName, item) {
  if (!item) return;
  window.dispatchEvent(new CustomEvent(eventName, { detail: item }));
}

function createDepositRecord(payload, status = "pending", extra = {}) {
  const nowIso = new Date().toISOString();
  return {
    id: payload.rrn,
    rrn: payload.rrn,
    amount: Number(payload.amount || 0),
    uniqueCode: String(payload.uniqueCode || "000"),
    totalPay: Number(payload.totalPay || payload.amount || 0),
    promoCode: payload.promoCode || "",
    status, // "pending" | "paid" | "cancelled" | "expired"
    settled: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    notifMessage:
      status === "pending"
        ? "Menunggu pembayaran QRIS (saldo belum bertambah)"
        : "",
    ...extra,
  };
}

// Dipanggil saat klik "Lanjutkan" (#btnContinueDepoConfirm) -> TIDAK menambah saldo
function recordPendingDeposit(payload) {
  const item = createDepositRecord(payload, "pending", {
    notifMessage: "Menunggu transfer masuk via QRIS (saldo belum bertambah)",
  });
  activePendingDeposit = { ...item, payload };
  dispatchDepositSync("kd:deposit-pending", item);
  return item;
}

// Dipanggil saat klik "Batal Deposit" (#btnCancelDepoQris)
function cancelActiveDeposit(rrn) {
  const targetRrn = rrn || activePendingDeposit?.rrn;
  if (!targetRrn) return null;

  const base =
    activePendingDeposit && activePendingDeposit.rrn === targetRrn
      ? activePendingDeposit
      : { rrn: targetRrn, amount: 0, totalPay: 0 };

  if (base.settled) return base;

  const cancelledItem = {
    ...base,
    id: targetRrn,
    rrn: targetRrn,
    status: "cancelled",
    settled: false,
    cancelledAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    notifMessage: "Dibatalkan oleh pengguna — saldo tidak bertambah",
  };

  if (activePendingDeposit?.rrn === targetRrn) {
    activePendingDeposit = null;
  }

  dispatchDepositSync("kd:deposit-cancelled", cancelledItem);
  return cancelledItem;
}

// Dipanggil otomatis saat countdown habis & tidak ada transfer masuk
function expireUnpaidDeposit(rrn) {
  const targetRrn = rrn || activePendingDeposit?.rrn;
  if (!targetRrn) return null;

  const base =
    activePendingDeposit && activePendingDeposit.rrn === targetRrn
      ? activePendingDeposit
      : { rrn: targetRrn, amount: 0, totalPay: 0 };

  if (base.settled) return base;

  const expiredItem = {
    ...base,
    id: targetRrn,
    rrn: targetRrn,
    status: "expired",
    settled: false,
    expiredAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    notifMessage:
      "Batal otomatis: tidak ada transfer masuk hingga batas waktu habis (saldo tidak bertambah)",
  };

  if (activePendingDeposit?.rrn === targetRrn) {
    activePendingDeposit = null;
  }

  dispatchDepositSync("kd:deposit-expired", expiredItem);
  return expiredItem;
}

// Dipanggil HANYA saat pembayaran benar-benar terverifikasi (webhook / konfirmasi valid)
async function settleDepositTransaction(depositItem) {
  if (!depositItem || !depositItem.rrn) return null;
  if (depositItem.settled || depositItem.status === "paid") {
    return depositItem;
  }

  const creditAmount = Number(depositItem.amount || depositItem.totalPay || 0);
  if (
    creditAmount > 0 &&
    window.KD_ACCOUNT_STORE &&
    typeof window.KD_ACCOUNT_STORE.adjustAccountNominal === "function"
  ) {
    await window.KD_ACCOUNT_STORE.adjustAccountNominal({
      delta: creditAmount,
      type: "deposit",
      note: `Deposit QRIS RRN ${depositItem.rrn}`,
    });
  }

  const paidItem = {
    ...depositItem,
    id: depositItem.rrn,
    status: "paid",
    settled: true,
    paidAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    notifMessage: `Pembayaran terverifikasi — saldo bertambah +Rp ${creditAmount.toLocaleString("id-ID")}`,
  };

  if (activePendingDeposit?.rrn === depositItem.rrn) {
    activePendingDeposit = null;
  }

  dispatchDepositSync("kd:deposit-settled", paidItem);
  return paidItem;
}


  function parseCleanAmount(rawVal) {
    var digitsOnly = String(rawVal || "").replace(/[^\d]/g, "");
    var n = parseInt(digitsOnly, 10);
    return isNaN(n) ? 0 : n;
  }

  function generateUniqueCode3Digits() {
    var cfg = window.APP_CONFIG || {};
    var minCode = Number(cfg.DEPOSIT_UNIQUE_CODE_MIN) || 101;
    var maxCode = Number(cfg.DEPOSIT_UNIQUE_CODE_MAX) || 999;
    if (maxCode < minCode) maxCode = 999;
    var code = Math.floor(minCode + Math.random() * (maxCode - minCode + 1));
    return String(code).padStart(3, "0");
  }

  function fmtIdr(num) {
    return Number(num || 0).toLocaleString("id-ID");
  }

  function crc16CcittFalse(str) {
    var crc = 0xffff;
    for (var i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (var bit = 0; bit < 8; bit++) {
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
    var clean = String(staticQris || "").trim();
    if (!clean || clean.includes("TEMPEL_HASIL_SALIN_QRIS")) return "";

    var withoutCrc = clean.replace(/6304[0-9A-Fa-f]{4}$/, "");
    var payload = withoutCrc.replace("010211", "010212");
    payload = payload.replace(/54\d{2}\d+(\.\d+)?/, "");

    var hasAmount = Number.isFinite(Number(amountInt)) && Number(amountInt) > 0;
    var amtStr = String(Math.round(Number(amountInt || 0)));
    var tag54 = hasAmount
      ? "54" + String(amtStr.length).padStart(2, "0") + amtStr
      : "";

    var bodyWithAmount = payload + tag54 + "6304";
    return bodyWithAmount + crc16CcittFalse(bodyWithAmount);
  }

  function renderQrisCanvas(totalAmount, baseAmount, uniqueCodeStr) {
    var cfg = window.APP_CONFIG || {};
    var validTotal = Number(totalAmount) > 0 ? Math.round(Number(totalAmount)) : 0;

    if (nominalLabelEl) {
      nominalLabelEl.textContent = validTotal > 0
        ? "Nominal QRIS: Rp " + fmtIdr(validTotal)
        : "Nominal: Belum diisi (QRIS Standar)";
    }

    if (uniqueDetailEl) {
      uniqueDetailEl.textContent = validTotal > 0
        ? "Dasar: Rp " + fmtIdr(baseAmount) + " + Kode Unik: +" + uniqueCodeStr
        : "";
    }

    if (!canvasEl) return;
    var qrisText = buildDynamicQrisPayload(cfg.STATIC_QRIS, validTotal);
    if (!qrisText) {
      if (scanNoteEl) scanNoteEl.textContent = "STATIC_QRIS belum dikonfigurasi dengan benar.";
      return;
    }

    if (typeof window.QRCode === "undefined" || typeof window.QRCode.toCanvas !== "function") {
      if (scanNoteEl) scanNoteEl.textContent = "Library QRCode belum termuat.";
      return;
    }

    var ctx = canvasEl.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    window.QRCode.toCanvas(canvasEl, qrisText, {
      width: 210,
      margin: 1,
      errorCorrectionLevel: "M"
    }, function (err) {
      if (scanNoteEl) {
        scanNoteEl.textContent = err
          ? "Gagal membuat QRIS: " + (err.message || err)
          : "Scan atau simpan QRIS ini lalu bayar sesuai nominal tertera.";
      }
    });
  }

  function formatDeadlinePlusMinutes(minutes) {
    var target = new Date(Date.now() + minutes * 60 * 1000);
    var months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    var dd = String(target.getDate()).padStart(2, "0");
    var mmm = months[target.getMonth()];
    var yyyy = target.getFullYear();
    var hh = String(target.getHours()).padStart(2, "0");
    var mm = String(target.getMinutes()).padStart(2, "0");
    return dd + "-" + mmm + "-" + yyyy + " " + hh + ":" + mm;
  }

  function stopCountdown() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }
  }

  function startCountdown(seconds) {
    stopCountdown();
    var remaining = Math.max(0, Number(seconds) || 600);

    function renderTick() {
      var hrs = Math.floor(remaining / 3600);
      var mins = Math.floor((remaining % 3600) / 60);
      var secs = remaining % 60;
      if (countdownTextEl) {
        countdownTextEl.textContent = hrs + "jam " + mins + "menit " + secs + "detik";
      }
      if (qrTimerTextEl) {
        qrTimerTextEl.textContent = "Sisa waktu: " + String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
      }
      if (remaining <= 0) {
        stopCountdown();
      } else {
        remaining -= 1;
      }
    }

    renderTick();
    countdownTimerId = setInterval(renderTick, 1000);
  }

  function hideConfirmPopup() {
    if (confirmOverlay) {
      confirmOverlay.classList.add("hidden-view");
      confirmOverlay.style.display = "none";
    }
  }

  function showConfirmPopup(draft) {
    if (confirmBaseText) confirmBaseText.textContent = fmtIdr(draft.baseAmount) + " IDR";
    if (confirmUniqueText) confirmUniqueText.textContent = "+" + draft.uniqueCode;
    if (confirmAmountText) confirmAmountText.textContent = fmtIdr(draft.totalAmount) + " IDR";
    if (confirmOverlay) {
      confirmOverlay.classList.remove("hidden-view");
      confirmOverlay.style.display = "flex";
    }
  }

  function resetDepositSteps() {
    stopCountdown();
    draftDeposit = null;
    hideConfirmPopup();
    if (qrisStepBox) qrisStepBox.classList.add("hidden-view");
    if (stepFormWrap) stepFormWrap.classList.remove("hidden-view");
  }

  async function commitDepositTransaction(draft) {
    if (!draft || isCommittingDeposit) return;
    isCommittingDeposit = true;
    try {
      if (window.KD_ACCOUNT_STORE && typeof window.KD_ACCOUNT_STORE.adjustAccountNominal === "function") {
        var res = await window.KD_ACCOUNT_STORE.adjustAccountNominal({
          deltaSaldo: draft.totalAmount,
          direction: "in",
          category: "deposit_qris",
          refId: draft.rrn,
          note: "Deposit QRIS (Dasar " + draft.baseAmount + " + Unik " + draft.uniqueCode + ")" + (draft.promo ? " | Promo: " + draft.promo : "")
        });
        if (!res || !res.ok) {
          alert(res?.error || "Gagal mencatat saldo deposit.");
          return;
        }
      }

      window.dispatchEvent(new CustomEvent("kd:deposit-recorded", {
        detail: {
          date: draft.date,
          rrn: draft.rrn,
          amount: draft.totalAmount,
          baseAmount: draft.baseAmount,
          uniqueCode: draft.uniqueCode,
          promo: draft.promo
        }
      }));

      if (inputJumlah) inputJumlah.value = "";
      if (inputPromo) inputPromo.value = "";
    } finally {
      isCommittingDeposit = false;
    }
  }

  if (inputJumlah) {
    inputJumlah.addEventListener("input", function () {
      var amt = parseCleanAmount(inputJumlah.value);
      renderQrisCanvas(amt, amt, "000");
    });
  }

  if (formDepo) {
    formDepo.addEventListener("submit", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();

      var cfg = window.APP_CONFIG || {};
      var minDepo = Number(cfg.MIN_DEPOSIT) || 5000;
      var baseAmount = parseCleanAmount(inputJumlah ? inputJumlah.value : "0");

      if (baseAmount < minDepo) {
        alert("Minimal deposit adalah Rp " + fmtIdr(minDepo));
        if (inputJumlah) inputJumlah.focus();
        return;
      }

      var uniqueCodeStr = generateUniqueCode3Digits();
      var uniqueCodeNum = parseInt(uniqueCodeStr, 10);
      var totalAmount = baseAmount + uniqueCodeNum;

      var now = new Date();
      var todayStr =
        String(now.getDate()).padStart(2, "0") + "-" +
        String(now.getMonth() + 1).padStart(2, "0") + "-" +
        now.getFullYear();
      var rrn = String(Math.floor(100000000000 + Math.random() * 900000000000));

      draftDeposit = {
        date: todayStr,
        rrn: rrn,
        baseAmount: baseAmount,
        uniqueCode: uniqueCodeStr,
        amount: totalAmount,
        totalAmount: totalAmount,
        promo: inputPromo ? inputPromo.value.trim() : "",
        status: "pending"
      };

      showConfirmPopup(draftDeposit);
    }, true);
  }

  if (btnCloseX) {
    btnCloseX.addEventListener("click", function () {
      draftDeposit = null;
      hideConfirmPopup();
    });
  }

  if (btnCancelConfirm) {
    btnCancelConfirm.addEventListener("click", function () {
      draftDeposit = null;
      hideConfirmPopup();
    });
  }

  if (btnContinueConfirm) {
    btnContinueConfirm.addEventListener("click", async function () {
      if (!draftDeposit) return;
      var activeDraft = draftDeposit;
      hideConfirmPopup();
      if (stepFormWrap) stepFormWrap.classList.add("hidden-view");
      if (qrisStepBox) qrisStepBox.classList.remove("hidden-view");

      renderQrisCanvas(activeDraft.totalAmount, activeDraft.baseAmount, activeDraft.uniqueCode);
      if (deadlineTextEl) {
        deadlineTextEl.textContent = formatDeadlinePlusMinutes(10);
      }
      startCountdown(600);
      await commitDepositTransaction(activeDraft);
    });
  }

  if (btnDownloadQris) {
    btnDownloadQris.addEventListener("click", function () {
      if (!canvasEl) return;
      try {
        var dataUrl = canvasEl.toDataURL("image/png");
        var fileName = "qris-deposit-" + (draftDeposit ? draftDeposit.totalAmount : "king-darat") + ".png";
        var link = document.createElement("a");
        link.href = dataUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (_) {
        alert("Tidak dapat mengunduh gambar QRIS dari canvas.");
      }
    });
  }

  if (btnCancelSession) {
    btnCancelSession.addEventListener("click", function () {
      resetDepositSteps();
    });
  }

  if (tabBtnQris) {
    tabBtnQris.addEventListener("click", function () {
      resetDepositSteps();
    });
  }

  if (tabBtnRiwayat) {
    tabBtnRiwayat.addEventListener("click", function () {
      hideConfirmPopup();
      stopCountdown();
    });
  }
})();
