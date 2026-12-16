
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
  var activeQrisDownloadAmount = 0;
  var activeQrisBaseAmount = 0;
  var activeQrisUniqueCode = "000";
  var countdownTimerId = null;
  var isSettlingDeposit = false;
  var activePendingDeposit = null;
  var fallbackScriptInjected = false;
  var qrLibLoadFailed = false;

  var DEFAULT_STATIC_QRIS =
    "00020101021126570011ID.DANA.WWW011893600915302238711202090223871120303UMI51440014ID.CO.QRIS.WWW0215ID10265033997390303UMI5204599953033605802ID5918Member VIP, Retail6015Kota Jakarta Pu61051062063044AAE";

  // =====================================================
  // QR CODE LIBRARY
  // =====================================================

  function hasQrCodeLib() {
    return (
      typeof window.QRCode !== "undefined" &&
      typeof window.QRCode.toCanvas === "function"
    );
  }

  function ensureQrCodeLibLoaded(onReady, onError) {
    if (hasQrCodeLib()) {
      qrLibLoadFailed = false;
      if (typeof onReady === "function") onReady();
      return;
    }

    if (fallbackScriptInjected) return;
    fallbackScriptInjected = true;

    var cdnList = [
      "js/vendor/qrcode.min.js",
      "/js/vendor/qrcode.min.js",
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.min.js",
      "https://cdnjs.cloudflare.com/ajax/libs/qrcode/1.5.4/qrcode.min.js"
    ];

    var idx = 0;
    var finished = false;

    function fail() {
      if (finished) return;
      finished = true;
      qrLibLoadFailed = true;

      if (typeof onError === "function") {
        onError(
          "Library QRCode gagal dimuat. Periksa file js/vendor/qrcode.min.js."
        );
      }
    }

    function tryNext() {
      if (hasQrCodeLib()) {
        finished = true;
        qrLibLoadFailed = false;
        if (typeof onReady === "function") onReady();
        return;
      }

      if (idx >= cdnList.length) {
        fail();
        return;
      }

      var script = document.createElement("script");
      script.src = cdnList[idx++];
      script.async = true;

      script.onload = function () {
        if (hasQrCodeLib()) {
          finished = true;
          qrLibLoadFailed = false;
          if (typeof onReady === "function") onReady();
        } else {
          tryNext();
        }
      };

      script.onerror = tryNext;
      document.head.appendChild(script);
    }

    tryNext();
  }

  // =====================================================
  // DEPOSIT EVENT
  // =====================================================

  function dispatchDepositSync(eventName, item) {
    if (!item) return;

    window.dispatchEvent(
      new CustomEvent(eventName, {
        detail: item
      })
    );
  }

  function createDepositRecord(payload, status, extra) {
    var nowIso = new Date().toISOString();
    var baseAmt = Number(payload.baseAmount || payload.amount || 0);
    var totalAmt = Number(
      payload.totalPay || payload.totalAmount || payload.amount || baseAmt
    );

    var txStatus = status || "pending";

    return Object.assign(
      {
        id: payload.rrn,
        rrn: payload.rrn,
        date: payload.date || "",
        baseAmount: baseAmt,
        amount: totalAmt,
        uniqueCode: String(payload.uniqueCode || "000"),
        totalPay: totalAmt,
        totalAmount: totalAmt,
        promoCode: payload.promoCode || payload.promo || "",
        status: txStatus,
        settled: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        notifMessage:
          txStatus === "pending"
            ? "Menunggu pembayaran QRIS (saldo belum bertambah)"
            : ""
      },
      extra || {}
    );
  }

  function recordPendingDeposit(payload) {
    var item = createDepositRecord(payload, "pending", {
      notifMessage: "Menunggu transfer masuk via QRIS (saldo belum bertambah)"
    });

    activePendingDeposit = Object.assign({}, item, {
      payload: payload
    });

    dispatchDepositSync("kd:deposit-pending", item);

    return item;
  }

  function cancelActiveDeposit(rrn) {
    var targetRrn =
      rrn || (activePendingDeposit ? activePendingDeposit.rrn : "");

    if (!targetRrn) return null;

    var base =
      activePendingDeposit &&
      activePendingDeposit.rrn === targetRrn
        ? activePendingDeposit
        : { rrn: targetRrn, amount: 0, totalPay: 0 };

    if (base.settled) return base;

    var cancelledItem = Object.assign({}, base, {
      id: targetRrn,
      rrn: targetRrn,
      status: "cancelled",
      settled: false,
      cancelledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notifMessage: "Dibatalkan oleh pengguna — saldo tidak bertambah"
    });

    if (
      activePendingDeposit &&
      activePendingDeposit.rrn === targetRrn
    ) {
      activePendingDeposit = null;
    }

    dispatchDepositSync("kd:deposit-cancelled", cancelledItem);

    return cancelledItem;
  }

  function expireUnpaidDeposit(rrn) {
    var targetRrn =
      rrn || (activePendingDeposit ? activePendingDeposit.rrn : "");

    if (!targetRrn) return null;

    var base =
      activePendingDeposit &&
      activePendingDeposit.rrn === targetRrn
        ? activePendingDeposit
        : { rrn: targetRrn, amount: 0, totalPay: 0 };

    if (base.settled) return base;

    var expiredItem = Object.assign({}, base, {
      id: targetRrn,
      rrn: targetRrn,
      status: "expired",
      settled: false,
      expiredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notifMessage:
        "Batal otomatis: tidak ada transfer masuk hingga batas waktu habis (saldo tidak bertambah)"
    });

    if (
      activePendingDeposit &&
      activePendingDeposit.rrn === targetRrn
    ) {
      activePendingDeposit = null;
    }

    dispatchDepositSync("kd:deposit-expired", expiredItem);

    return expiredItem;
  }

  // Dipanggil oleh proses verifikasi admin, bukan saat QR dibuat.
  async function settleDepositTransaction(depositItem) {
    if (!depositItem || !depositItem.rrn || isSettlingDeposit) {
      return null;
    }

    if (depositItem.settled || depositItem.status === "paid") {
      return depositItem;
    }

    isSettlingDeposit = true;

    try {
      var creditAmount = Number(
        depositItem.totalPay ||
        depositItem.totalAmount ||
        depositItem.amount ||
        0
      );

      if (
        creditAmount > 0 &&
        window.KD_ACCOUNT_STORE &&
        typeof window.KD_ACCOUNT_STORE.adjustAccountNominal === "function"
      ) {
        var res = await window.KD_ACCOUNT_STORE.adjustAccountNominal({
          deltaSaldo: creditAmount,
          direction: "in",
          category: "deposit_qris",
          refId: depositItem.rrn,
          note:
            "Deposit QRIS RRN " +
            depositItem.rrn +
            (depositItem.promoCode
              ? " | Promo: " + depositItem.promoCode
              : "")
        });

        if (!res || !res.ok) {
          return null;
        }
      }

      var paidItem = Object.assign({}, depositItem, {
        id: depositItem.rrn,
        status: "paid",
        settled: true,
        paidAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        notifMessage:
          "Pembayaran terverifikasi — saldo bertambah +Rp " +
          creditAmount.toLocaleString("id-ID")
      });

      if (
        activePendingDeposit &&
        activePendingDeposit.rrn === depositItem.rrn
      ) {
        activePendingDeposit = null;
      }

      dispatchDepositSync("kd:deposit-settled", paidItem);

      return paidItem;
    } finally {
      isSettlingDeposit = false;
    }
  }

  // =====================================================
  // NOMINAL DAN KODE UNIK
  // =====================================================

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

    var code = Math.floor(
      minCode + Math.random() * (maxCode - minCode + 1)
    );

    return String(code).padStart(3, "0");
  }

  function fmtIdr(num) {
    return Number(num || 0).toLocaleString("id-ID");
  }

  // =====================================================
  // QRIS CRC DAN TLV
  // =====================================================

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

  function parseTlv(payload) {
    var fields = [];
    var pos = 0;

    while (pos < payload.length) {
      if (pos + 4 > payload.length) {
        throw new Error("Format QRIS tidak lengkap.");
      }

      var tag = payload.slice(pos, pos + 2);
      var lenText = payload.slice(pos + 2, pos + 4);

      console.log(
  "QRIS TLV:",
  "pos =", pos,
  "tag =", tag,
  "length =", lenText,
  "data =", payload.slice(pos, pos + 20)
);

      if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenText)) {
  throw new Error(
    "Format tag QRIS tidak valid pada posisi " +
    pos +
    ". Data terbaca: " +
    payload.slice(pos, pos + 12)
  );
}

      var len = Number(lenText);
      var start = pos + 4;
      var end = start + len;

      if (end > payload.length) {
        throw new Error("Panjang data QRIS tidak valid.");
      }

      fields.push({
        tag: tag,
        value: payload.slice(start, end)
      });

      pos = end;
    }

    return fields;
  }

  function buildDynamicQrisPayload(staticQris, amountInt) {
    try {
      var clean = String(
        staticQris || DEFAULT_STATIC_QRIS
      ).replace(/\s+/g, "").trim();
      console.log("QRIS YANG DIBACA:", JSON.stringify(clean));
      console.log("PANJANG QRIS:", clean.length);
      if (!clean || clean.includes("TEMPEL_HASIL_SALIN_QRIS")) {
        return "";
      }

      // Hapus CRC lama.
      clean = clean.replace(/6304[0-9A-Fa-f]{4}$/, "");

      var fields = parseTlv(clean);

      // Hilangkan tag nominal lama dan ubah QRIS statis menjadi dinamis.
      fields = fields.filter(function (field) {
        return field.tag !== "54";
      });

      fields.forEach(function (field) {
        if (field.tag === "01") {
          field.value = "12";
        }
      });

      var amount = Number(amountInt);

      if (!Number.isFinite(amount) || amount <= 0) {
        return "";
      }

      var currencyIndex = fields.findIndex(function (field) {
        return field.tag === "53";
      });

      if (currencyIndex < 0) {
        return "";
      }

      var amountField = {
        tag: "54",
        value: String(Math.round(amount))
      };

      // Tag 54 ditempatkan setelah tag 53 (currency).
      fields.splice(currencyIndex + 1, 0, amountField);

      var body = fields.map(function (field) {
        var value = String(field.value);

        if (value.length > 99) {
          throw new Error("Panjang data QRIS melebihi batas.");
        }

        return (
          field.tag +
          String(value.length).padStart(2, "0") +
          value
        );
      }).join("");

      // CRC dihitung atas seluruh payload termasuk 6304.
      var crcInput = body + "6304";

      return crcInput + crc16CcittFalse(crcInput);
    } catch (err) {
      console.error("Kesalahan payload QRIS:", err);

      if (scanNoteEl) {
        scanNoteEl.textContent =
          "Data QRIS tidak valid: " + err.message;
      }

      return "";
    }
  }

  // =====================================================
  // GAMBAR QRIS
  // =====================================================

  function renderQrisCanvas(totalAmount, baseAmount, uniqueCodeStr) {
    var cfg = window.APP_CONFIG || {};

    var validTotal =
      Number(totalAmount) > 0
        ? Math.round(Number(totalAmount))
        : 0;

    var validBase =
      Number(baseAmount) > 0
        ? Math.round(Number(baseAmount))
        : validTotal;

    var validUnique = String(uniqueCodeStr || "000");

    activeQrisDownloadAmount = validTotal;
    activeQrisBaseAmount = validBase;
    activeQrisUniqueCode = validUnique;

    if (nominalLabelEl) {
      nominalLabelEl.textContent =
        validTotal > 0
          ? "Nominal QRIS: Rp " + fmtIdr(validTotal)
          : "Nominal: Belum diisi";
    }

    if (uniqueDetailEl) {
      uniqueDetailEl.textContent =
        validTotal > 0
          ? "Dasar: Rp " +
            fmtIdr(validBase) +
            " + Kode Unik: +" +
            validUnique
          : "";
    }

    if (!canvasEl) return;

    if (!validTotal) {
      if (scanNoteEl) {
        scanNoteEl.textContent =
          "Masukkan nominal deposit terlebih dahulu.";
      }
      return;
    }

    var qrisText = buildDynamicQrisPayload(
      cfg.STATIC_QRIS || DEFAULT_STATIC_QRIS,
      validTotal
    );

    if (!qrisText) {
  if (scanNoteEl) {
    scanNoteEl.textContent =
      scanNoteEl.textContent.startsWith("Data QRIS tidak valid:")
        ? scanNoteEl.textContent
        : "QRIS gagal dibuat. Periksa STATIC_QRIS, nominal, dan tag mata uang.";
  }

  console.error("QRIS gagal dibuat. Konfigurasi:", cfg.STATIC_QRIS);
  return;
}

    if (!hasQrCodeLib()) {
      if (scanNoteEl) {
        scanNoteEl.textContent = "Memuat library QRCode...";
      }

      ensureQrCodeLibLoaded(
        function () {
          renderQrisCanvas(
            activeQrisDownloadAmount,
            activeQrisBaseAmount,
            activeQrisUniqueCode
          );
        },
        function (errMsg) {
          if (scanNoteEl) scanNoteEl.textContent = errMsg;
        }
      );

      return;
    }

    canvasEl.width = 220;
    canvasEl.height = 220;

    var ctx = canvasEl.getContext("2d");

    if (ctx) {
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }

    window.QRCode.toCanvas(
      canvasEl,
      qrisText,
      {
        width: 220,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#000000",
          light: "#ffffff"
        }
      },
      function (err) {
        if (scanNoteEl) {
          scanNoteEl.textContent = err
            ? "Gagal membuat QRIS: " + (err.message || err)
            : "Silakan scan QRIS dan bayar sesuai nominal yang tertera.";
        }

        if (err) {
          console.error("QRCode error:", err);
        }
      }
    );
  }

  // =====================================================
  // COUNTDOWN
  // =====================================================

  function formatDeadlinePlusMinutes(minutes) {
    var target = new Date(Date.now() + minutes * 60 * 1000);

    var months = [
      "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
      "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
    ];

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

  function startCountdownForRrn(seconds, rrn) {
    stopCountdown();

    var expiresAt =
      Date.now() + Math.max(0, Number(seconds) || 600) * 1000;

    function renderTick() {
      var remaining = Math.max(
        0,
        Math.floor((expiresAt - Date.now()) / 1000)
      );

      var hrs = Math.floor(remaining / 3600);
      var mins = Math.floor((remaining % 3600) / 60);
      var secs = remaining % 60;

      if (countdownTextEl) {
        countdownTextEl.textContent =
          hrs + "jam " + mins + "menit " + secs + "detik";
      }

      if (qrTimerTextEl) {
        qrTimerTextEl.textContent =
          "Sisa waktu: " +
          String(mins).padStart(2, "0") +
          ":" +
          String(secs).padStart(2, "0");
      }

      if (remaining <= 0) {
        stopCountdown();

        expireUnpaidDeposit(rrn);

        if (scanNoteEl) {
          scanNoteEl.textContent =
            "Waktu pembayaran habis. Silakan buat transaksi baru.";
        }
      }
    }

    renderTick();
    countdownTimerId = setInterval(renderTick, 1000);
  }

  // =====================================================
  // POPUP DAN RESET
  // =====================================================

  function hideConfirmPopup() {
    if (confirmOverlay) {
      confirmOverlay.classList.add("hidden-view");
      confirmOverlay.style.display = "none";
    }
  }

  function showConfirmPopup(draft) {
    if (confirmBaseText) {
      confirmBaseText.textContent =
        fmtIdr(draft.baseAmount) + " IDR";
    }

    if (confirmUniqueText) {
      confirmUniqueText.textContent = "+" + draft.uniqueCode;
    }

    if (confirmAmountText) {
      confirmAmountText.textContent =
        fmtIdr(draft.totalAmount) + " IDR";
    }

    if (confirmOverlay) {
      confirmOverlay.classList.remove("hidden-view");
      confirmOverlay.style.display = "flex";
    }
  }

  function resetDepositSteps() {
    stopCountdown();

    draftDeposit = null;
    activeQrisDownloadAmount = 0;
    activeQrisBaseAmount = 0;
    activeQrisUniqueCode = "000";

    hideConfirmPopup();

    if (qrisStepBox) {
      qrisStepBox.classList.add("hidden-view");
    }

    if (stepFormWrap) {
      stepFormWrap.classList.remove("hidden-view");
    }
  }

  // =====================================================
  // INPUT NOMINAL
  // =====================================================

  if (inputJumlah) {
    inputJumlah.addEventListener("input", function () {
      var amt = parseCleanAmount(inputJumlah.value);

      // Hanya pratinjau QR saat nominal valid.
      if (amt > 0) {
        renderQrisCanvas(amt, amt, "000");
      }
    });
  }

  // =====================================================
  // FORM DEPOSIT
  // =====================================================

  if (formDepo) {
    formDepo.addEventListener(
      "submit",
      function (e) {
        e.preventDefault();
        e.stopImmediatePropagation();

        var cfg = window.APP_CONFIG || {};
        var minDepo = Number(cfg.MIN_DEPOSIT) || 5000;

        var baseAmount = parseCleanAmount(
          inputJumlah ? inputJumlah.value : "0"
        );

        if (baseAmount < minDepo) {
          alert(
            "Minimal deposit adalah Rp " + fmtIdr(minDepo)
          );

          if (inputJumlah) inputJumlah.focus();

          return;
        }

        var uniqueCodeStr = generateUniqueCode3Digits();
        var uniqueCodeNum = parseInt(uniqueCodeStr, 10);
        var totalAmount = baseAmount + uniqueCodeNum;

        var now = new Date();

        var todayStr =
          String(now.getDate()).padStart(2, "0") +
          "-" +
          String(now.getMonth() + 1).padStart(2, "0") +
          "-" +
          now.getFullYear();

        var rrn = String(
          Math.floor(100000000000 + Math.random() * 900000000000)
        );

        draftDeposit = {
          date: todayStr,
          rrn: rrn,
          baseAmount: baseAmount,
          uniqueCode: uniqueCodeStr,
          amount: totalAmount,
          totalPay: totalAmount,
          totalAmount: totalAmount,
          promo: inputPromo ? inputPromo.value.trim() : "",
          promoCode: inputPromo ? inputPromo.value.trim() : "",
          status: "pending"
        };

        showConfirmPopup(draftDeposit);
      },
      true
    );
  }

  // =====================================================
  // TOMBOL POPUP KONFIRMASI
  // =====================================================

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
    btnContinueConfirm.addEventListener("click", function () {
      if (!draftDeposit) return;

      var activeDraft = Object.assign({}, draftDeposit);
      draftDeposit = null;

      hideConfirmPopup();

      if (stepFormWrap) {
        stepFormWrap.classList.add("hidden-view");
      }

      if (qrisStepBox) {
        qrisStepBox.classList.remove("hidden-view");
      }

      renderQrisCanvas(
        activeDraft.totalAmount,
        activeDraft.baseAmount,
        activeDraft.uniqueCode
      );

      if (deadlineTextEl) {
        deadlineTextEl.textContent = formatDeadlinePlusMinutes(10);
      }

      // Simpan status pending. Tidak menambah saldo.
      recordPendingDeposit(activeDraft);

      startCountdownForRrn(600, activeDraft.rrn);

      if (inputJumlah) inputJumlah.value = "";
      if (inputPromo) inputPromo.value = "";
    });
  }

  // =====================================================
  // DOWNLOAD GAMBAR QRIS
  // =====================================================

  if (btnDownloadQris) {
    btnDownloadQris.addEventListener("click", function () {
      if (!canvasEl || !activeQrisDownloadAmount) {
        alert("QRIS belum siap untuk diunduh.");
        return;
      }

      if (!hasQrCodeLib()) {
        alert("Library QRCode belum berhasil dimuat.");
        return;
      }

      try {
        var dataUrl = canvasEl.toDataURL("image/png");

        var fileName =
          "qris-deposit-" +
          activeQrisDownloadAmount +
          ".png";

        var link = document.createElement("a");

        link.href = dataUrl;
        link.download = fileName;

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (err) {
        console.error("Download QRIS gagal:", err);
        alert("Tidak dapat mengunduh gambar QRIS.");
      }
    });
  }

  // =====================================================
  // BATALKAN TRANSAKSI
  // =====================================================

  if (btnCancelSession) {
    btnCancelSession.addEventListener("click", function () {
      cancelActiveDeposit();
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

  // =====================================================
  // MUAT QR CODE SAAT HALAMAN SIAP
  // =====================================================

  function initializeQrisLibrary() {
    ensureQrCodeLibLoaded(
      function () {
        qrLibLoadFailed = false;

        if (scanNoteEl) {
          scanNoteEl.textContent =
            "Library QRCode berhasil dimuat.";
        }

        if (
          activeQrisDownloadAmount > 0 &&
          qrisStepBox &&
          !qrisStepBox.classList.contains("hidden-view")
        ) {
          renderQrisCanvas(
            activeQrisDownloadAmount,
            activeQrisBaseAmount,
            activeQrisUniqueCode
          );
        }
      },
      function (errMsg) {
        qrLibLoadFailed = true;

        if (scanNoteEl) {
          scanNoteEl.textContent = errMsg;
        }

        console.error(errMsg);
      }
    );
  }

  if (document.readyState === "complete") {
    initializeQrisLibrary();
  } else {
    window.addEventListener("load", initializeQrisLibrary);
  }

  // =====================================================
  // API UNTUK PANEL ADMIN
  // =====================================================

  window.KD_DEPOSIT_QRIS = {
    settleDepositTransaction: settleDepositTransaction,
    cancelActiveDeposit: cancelActiveDeposit,
    expireUnpaidDeposit: expireUnpaidDeposit
  };
})();
