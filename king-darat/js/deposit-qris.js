(function () {
  "use strict";

  var CLOUD_DISCORD_NOTIF_URL = "https://notif-member-vip.tunggalpaito.workers.dev";

  function sendCloudDiscordNotif(title, description, color) {
    if (!CLOUD_DISCORD_NOTIF_URL) return Promise.resolve(false);
    var body = JSON.stringify({
      title: String(title || "Notifikasi Deposit"),
      description: String(description || ""),
      color: typeof color === "number" ? color : 0xff3b6b
    });

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        var sent = navigator.sendBeacon(
          CLOUD_DISCORD_NOTIF_URL,
          new Blob([body], { type: "text/plain;charset=UTF-8" })
        );
        if (sent) return Promise.resolve(true);
      } catch (_) {}
    }

    return fetch(CLOUD_DISCORD_NOTIF_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: body,
      keepalive: true
    })
      .then(function (res) { return res.ok; })
      .catch(function () { return false; });
  }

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
  var scanNoteEl = document.getElementById("qrisScanNote");
  var qrTimerTextEl = document.getElementById("depoQrTimerText");
  var deadlineTextEl = document.getElementById("depoQrisDeadlineText");
  var countdownTextEl = document.getElementById("depoQrisCountdownText");

  var btnDownloadQris = document.getElementById("btnDownloadQrisImg");
  var btnCancelSession = document.getElementById("btnCancelDepositSession");
  var tabBtnQris = document.getElementById("tabBtnQris");
  var tabBtnRiwayat = document.getElementById("tabBtnRiwayat");

  var draftDeposit = null;
  var activeSession = null;
  var sessionSeq = 0;
  var countdownTimerId = null;
  var pollTimerId = null;
  var pollAbortCtrl = null;
  var isCreatingOrder = false;
  var libLoadPromise = null;

  var DEFAULT_STATIC_QRIS =
    "00020101021126570011ID.DANA.WWW011893600915302238711202090223871120303UMI51440014ID.CO.QRIS.WWW0215ID10265033997390303UMI5204599953033605802ID5918Member VIP, Retail6015Kota Jakarta Pu61051062063044AAE";

  function getConfig() {
    return window.APP_CONFIG || {};
  }

  function fmtIdr(num) {
    return Number(num || 0).toLocaleString("id-ID");
  }

  function parseCleanAmount(rawVal) {
    var digitsOnly = String(rawVal || "").replace(/[^\d]/g, "");
    var n = parseInt(digitsOnly, 10);
    return isNaN(n) ? 0 : n;
  }

  function crc16Ccitt(str) {
    var crc = 0xffff;
    for (var i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (var b = 0; b < 8; b++) {
        crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
        crc &= 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildDynamicQris(staticPayload, amount) {
    var raw = String(staticPayload || "").trim();
    var nominal = Math.round(Number(amount || 0));
    if (!raw || nominal <= 0) return "";

    var crcIdx = raw.lastIndexOf("6304");
    if (crcIdx === -1) return "";

    var body = raw.slice(0, crcIdx).replace("010211", "010212");
    var amtStr = String(nominal);
    var tag54 = "54" + String(amtStr.length).padStart(2, "0") + amtStr;

    var countryIdx = body.indexOf("5802ID");
    if (countryIdx === -1) return "";

    var beforeCountry = body.slice(0, countryIdx).replace(/54\d{2}\d+(?=5303360|$)/, "");
    var afterCountry = body.slice(countryIdx);
    var finalBody = beforeCountry + tag54 + afterCountry + "6304";
    return finalBody + crc16Ccitt(finalBody);
  }

  function hasQrCodeLib() {
    return typeof window.QRCode !== "undefined" && typeof window.QRCode.toCanvas === "function";
  }

  function loadQrCodeLib() {
    if (hasQrCodeLib()) return Promise.resolve(true);
    if (libLoadPromise) return libLoadPromise;

    var sources = [
      "js/vendor/qrcode.min.js",
      "/js/vendor/qrcode.min.js",
      "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js",
      "https://unpkg.com/qrcode@1.5.4/build/qrcode.min.js"
    ];

    libLoadPromise = new Promise(function (resolve) {
      var idx = 0;
      function next() {
        if (hasQrCodeLib()) return resolve(true);
        if (idx >= sources.length) return resolve(false);

        var existing = document.querySelector('script[data-kd-qr="' + idx + '"]');
        if (existing) {
          idx++;
          return next();
        }

        var script = document.createElement("script");
        script.src = sources[idx];
        script.async = true;
        script.setAttribute("data-kd-qr", String(idx));
        idx++;
        script.onload = function () { resolve(hasQrCodeLib()); };
        script.onerror = next;
        document.head.appendChild(script);
      }
      next();
    });

    return libLoadPromise;
  }

  function dispatchDepositSync(eventName, detail) {
    if (!detail) return;
    window.dispatchEvent(new CustomEvent(eventName, { detail: detail }));
  }

  function generateUniqueCode3Digits() {
    var cfg = getConfig();
    var minCode = Number(cfg.DEPOSIT_UNIQUE_CODE_MIN) || 101;
    var maxCode = Number(cfg.DEPOSIT_UNIQUE_CODE_MAX) || 999;
    if (maxCode < minCode) maxCode = 999;
    return String(Math.floor(minCode + Math.random() * (maxCode - minCode + 1))).padStart(3, "0");
  }

  function formatDeadline(expiresAtMs) {
    var target = new Date(expiresAtMs);
    var months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return (
      String(target.getDate()).padStart(2, "0") + "-" + months[target.getMonth()] + "-" + target.getFullYear() + " " +
      String(target.getHours()).padStart(2, "0") + ":" + String(target.getMinutes()).padStart(2, "0")
    );
  }

  function drawQrImageToCanvas(imgUrl) {
    return new Promise(function (resolve, reject) {
      if (!canvasEl) return reject(new Error("Canvas tidak tersedia"));
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        var ctx = canvasEl.getContext("2d");
        canvasEl.width = 400;
        canvasEl.height = 400;
        if (ctx) {
          ctx.clearRect(0, 0, 400, 400);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, 400, 400);
          ctx.drawImage(img, 16, 16, 368, 368);
        }
        resolve(true);
      };
      img.onerror = function () { reject(new Error("Gagal memuat gambar QRIS")); };
      img.src = imgUrl;
    });
  }

  async function renderQrisPayload(opts) {
    var totalAmount = Number(opts.totalAmount || 0);
    var isDynamic = Boolean(opts.isDynamic);
    var qrString = String(opts.qrString || "").trim();
    var qrImageUrl = String(opts.qrImageUrl || "").trim();

    if (nominalLabelEl) {
      nominalLabelEl.textContent =
        totalAmount > 0
          ? (isDynamic ? "Nominal : Rp " : "Target Bayar: Rp ") + fmtIdr(totalAmount)
          : "Nominal: Belum diisi";
    }

    if (!canvasEl || totalAmount <= 0) return;

    if (qrImageUrl) {
      try {
        await drawQrImageToCanvas(qrImageUrl);
        if (scanNoteEl) {
          scanNoteEl.textContent = "Scan QRIS dinamis ini. Nominal Rp " + fmtIdr(totalAmount);
        }
        return;
      } catch (_) {}
    }

    var payload = qrString || String(getConfig().STATIC_QRIS || DEFAULT_STATIC_QRIS).trim();
    var ready = await loadQrCodeLib();
    if (!ready || !hasQrCodeLib()) {
      if (scanNoteEl) scanNoteEl.textContent = "Library QRIS belum siap.";
      return;
    }

    canvasEl.width = 400;
    canvasEl.height = 400;
    var ctx = canvasEl.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 400, 400);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 400, 400);
    }

    window.QRCode.toCanvas(
      canvasEl,
      payload,
      { width: 400, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } },
      function (err) {
        if (!scanNoteEl) return;
        scanNoteEl.textContent = err
          ? "Gagal membuat QRIS: " + (err.message || err)
          : "Scan QRIS ini. Nominal Rp " + fmtIdr(totalAmount);
      }
    );
  }

  function stopTimers() {
    if (countdownTimerId) { clearInterval(countdownTimerId); countdownTimerId = null; }
    if (pollTimerId) { clearInterval(pollTimerId); pollTimerId = null; }
    if (pollAbortCtrl) { try { pollAbortCtrl.abort(); } catch (_) {} pollAbortCtrl = null; }
  }

  function startCountdown(expiresAtMs, seq) {
    if (countdownTimerId) clearInterval(countdownTimerId);

    function tick() {
      if (!activeSession || activeSession._seq !== seq) {
        clearInterval(countdownTimerId);
        return;
      }
      var remaining = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      var hrs = Math.floor(remaining / 3600);
      var mins = Math.floor((remaining % 3600) / 60);
      var secs = remaining % 60;

      if (countdownTextEl) countdownTextEl.textContent = hrs + "jam " + mins + "menit " + secs + "detik";
      if (qrTimerTextEl) {
        qrTimerTextEl.textContent = "Sisa waktu: " + String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
      }

      if (remaining <= 0) {
        var expiredItem = Object.assign({}, activeSession, { status: "expired" });
        stopTimers();
        activeSession = null;
        if (scanNoteEl) scanNoteEl.textContent = "Waktu pembayaran habis. Silakan buat transaksi baru.";
        dispatchDepositSync("kd:deposit-expired", expiredItem);
      }
    }

    tick();
    countdownTimerId = setInterval(tick, 1000);
  }

  function startStatusPolling(orderId, seq) {
    var cfg = getConfig();
    var statusUrl = cfg.DEPOSIT_STATUS_URL;
    if (!statusUrl || !orderId) return;

    if (pollTimerId) clearInterval(pollTimerId);

    pollTimerId = setInterval(async function () {
      if (!activeSession || activeSession.orderId !== orderId || activeSession._seq !== seq) {
        clearInterval(pollTimerId);
        return;
      }
      if (typeof document !== "undefined" && document.hidden) return;

      if (pollAbortCtrl) { try { pollAbortCtrl.abort(); } catch (_) {} }
      pollAbortCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;

      try {
        var sep = statusUrl.indexOf("?") === -1 ? "?" : "&";
        var res = await fetch(statusUrl + sep + "orderId=" + encodeURIComponent(orderId), {
          cache: "no-store",
          signal: pollAbortCtrl ? pollAbortCtrl.signal : undefined
        });
        if (!res.ok) return;
        var data = await res.json();
        var status = String((data && data.status) || "").toLowerCase();

        if (!activeSession || activeSession._seq !== seq) return;

        if (status === "paid" || status === "settled") {
          var paidItem = Object.assign({}, activeSession, {
            status: "paid",
            settled: true,
            paidAt: data.paidAt || new Date().toISOString()
          });
          stopTimers();
          activeSession = null;
          if (scanNoteEl) scanNoteEl.textContent = "Pembayaran terverifikasi. Saldo sedang diperbarui.";
          dispatchDepositSync("kd:deposit-settled", paidItem);
        } else if (status === "expired" || status === "cancelled") {
          var endItem = Object.assign({}, activeSession, { status: status });
          stopTimers();
          activeSession = null;
          dispatchDepositSync(status === "expired" ? "kd:deposit-expired" : "kd:deposit-cancelled", endItem);
        }
      } catch (_) {}
    }, Number(cfg.DEPOSIT_POLL_INTERVAL_MS) || 5000);
  }

  async function createDynamicQrisOrder(draft) {
    var createUrl = getConfig().DEPOSIT_CREATE_URL;
    if (!createUrl) return null;

    var storedUser = "";
    try { storedUser = String(localStorage.getItem("kd_user") || "").trim(); } catch (_) {}

    var userId =
      String(
        (window.CURRENT_USER && window.CURRENT_USER.username) ||
        (window.KD_AUTH_USER && window.KD_AUTH_USER.username) ||
        storedUser ||
        "guest"
      ).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "") || "guest";

    var res = await fetch(createUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: draft.orderId,
        userId: userId,
        baseAmount: draft.baseAmount,
        totalAmount: draft.totalAmount,
        promoCode: draft.promoCode || "",
        expiresAt: draft.expiresAt,
        rrn: draft.rrn
      })
    });

    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }

  function hideConfirmPopup() {
    if (!confirmOverlay) return;
    confirmOverlay.classList.add("hidden-view");
    confirmOverlay.style.display = "none";
  }

  function showConfirmPopup(draft) {
    if (confirmBaseText) confirmBaseText.textContent = fmtIdr(draft.baseAmount) + " IDR";
    if (confirmUniqueText) confirmUniqueText.textContent = draft.isDynamicHint ? "Otomatis" : "+" + draft.uniqueCode;
    if (confirmAmountText) confirmAmountText.textContent = fmtIdr(draft.totalAmount) + " IDR";
    if (confirmOverlay) {
      confirmOverlay.classList.remove("hidden-view");
      confirmOverlay.style.display = "flex";
    }
  }

  function resetDepositSteps() {
    stopTimers();
    draftDeposit = null;
    activeSession = null;
    hideConfirmPopup();
    if (qrisStepBox) qrisStepBox.classList.add("hidden-view");
    if (stepFormWrap) stepFormWrap.classList.remove("hidden-view");
  }

  if (formDepo) {
    formDepo.addEventListener("submit", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();

      var cfg = getConfig();
      var minDepo = Number(cfg.MIN_DEPOSIT) || 5000;
      var baseAmount = parseCleanAmount(inputJumlah ? inputJumlah.value : "0");

      if (baseAmount < minDepo) {
        alert("Minimal deposit adalah Rp " + fmtIdr(minDepo));
        if (inputJumlah) inputJumlah.focus();
        return;
      }

      var uniqueCodeStr = generateUniqueCode3Digits();
      var totalAmount = baseAmount + parseInt(uniqueCodeStr, 10);
      var rrn = String(Math.floor(100000000000 + Math.random() * 900000000000));
      var expiresAt = Date.now() + 10 * 60 * 1000;

      draftDeposit = {
        rrn: rrn,
        orderId: rrn,
        baseAmount: baseAmount,
        uniqueCode: uniqueCodeStr,
        totalAmount: totalAmount,
        promoCode: inputPromo ? inputPromo.value.trim() : "",
        expiresAt: expiresAt,
        isDynamicHint: Boolean(cfg.DEPOSIT_CREATE_URL)
      };

      showConfirmPopup(draftDeposit);
    }, true);
  }

  if (btnCloseX) {
    btnCloseX.addEventListener("click", function () { draftDeposit = null; hideConfirmPopup(); });
  }
  if (btnCancelConfirm) {
    btnCancelConfirm.addEventListener("click", function () { draftDeposit = null; hideConfirmPopup(); });
  }

  if (btnContinueConfirm) {
    btnContinueConfirm.addEventListener("click", async function () {
      if (!draftDeposit || isCreatingOrder) return;
      isCreatingOrder = true;

      var activeDraft = Object.assign({}, draftDeposit);
      draftDeposit = null;
      hideConfirmPopup();

      if (stepFormWrap) stepFormWrap.classList.add("hidden-view");
      if (qrisStepBox) qrisStepBox.classList.remove("hidden-view");
      if (scanNoteEl) scanNoteEl.textContent = "Menyiapkan QRIS...";

      var seq = ++sessionSeq;
      var expiresAtMs = activeDraft.expiresAt || (Date.now() + 10 * 60 * 1000);
      var qrString = "";
      var qrImageUrl = "";
      var isDynamic = false;
      var finalTotal = activeDraft.totalAmount;
      var finalUnique = activeDraft.uniqueCode;
      var orderId = activeDraft.orderId || activeDraft.rrn;

      try {
        var apiData = await createDynamicQrisOrder(activeDraft);
        var orderObj = apiData && apiData.order ? apiData.order : null;

        if (orderObj && orderObj.orderId) orderId = String(orderObj.orderId);
        else if (apiData && apiData.orderId) orderId = String(apiData.orderId);

        if (orderObj && Number(orderObj.totalAmount) > 0) finalTotal = Number(orderObj.totalAmount);
        else if (apiData && Number(apiData.totalAmount) > 0) finalTotal = Number(apiData.totalAmount);

        if (orderObj && Number(orderObj.expiresAt) > Date.now()) expiresAtMs = Number(orderObj.expiresAt);

        if (apiData && (apiData.qrString || apiData.qrImageUrl)) {
          isDynamic = true;
          qrString = String(apiData.qrString || "").trim();
          qrImageUrl = String(apiData.qrImageUrl || "").trim();
          finalUnique = "000";
          if (apiData.expiresAt) {
            var parsedExp = Date.parse(apiData.expiresAt);
            if (!isNaN(parsedExp) && parsedExp > Date.now()) expiresAtMs = parsedExp;
          }
        }
      } catch (err) {
        console.warn("API QRIS dinamis gagal, konversi QRIS lokal:", err);
      }

      if (!isDynamic) {
        var baseStatic = String(getConfig().STATIC_QRIS || DEFAULT_STATIC_QRIS).trim();
        var dynamicLocal = buildDynamicQris(baseStatic, finalTotal);
        isDynamic = Boolean(dynamicLocal);
        qrString = dynamicLocal || baseStatic;
      }

      isCreatingOrder = false;

      activeSession = {
        _seq: seq,
        id: orderId,
        rrn: orderId,
        orderId: orderId,
        baseAmount: activeDraft.baseAmount,
        uniqueCode: finalUnique,
        amount: finalTotal,
        totalPay: finalTotal,
        totalAmount: finalTotal,
        promoCode: activeDraft.promoCode,
        isDynamic: isDynamic,
        status: "pending",
        settled: false,
        createdAt: Date.now(),
        expiresAt: expiresAtMs
      };

      if (deadlineTextEl) deadlineTextEl.textContent = formatDeadline(expiresAtMs);

      await renderQrisPayload({
        totalAmount: finalTotal,
        baseAmount: activeDraft.baseAmount,
        uniqueCode: finalUnique,
        isDynamic: isDynamic,
        qrString: qrString,
        qrImageUrl: qrImageUrl
      });

      if (!activeSession || activeSession._seq !== seq) return;

      dispatchDepositSync("kd:deposit-pending", Object.assign({}, activeSession));

      var storedUser = "";
      try { storedUser = String(localStorage.getItem("kd_user") || "").trim(); } catch (_) {}

      sendCloudDiscordNotif(
        "Pengajuan Deposit QRIS (Menunggu ACC)",
        "Akun: **" + (storedUser || "guest") + "**\n" +
          "Order ID: **" + orderId + "**\n" +
          "Nominal Deposit: **Rp" + fmtIdr(activeDraft.baseAmount) + "**\n" +
          "Total Bayar (Kode Unik): **Rp" + fmtIdr(finalTotal) + "**\n" +
          "Batas Waktu: **" + formatDeadline(expiresAtMs) + "**",
        0xf59e0b
      );

      startCountdown(expiresAtMs, seq);
      startStatusPolling(orderId, seq);

      if (inputJumlah) inputJumlah.value = "";
      if (inputPromo) inputPromo.value = "";
    });
  }

  if (btnDownloadQris) {
    btnDownloadQris.addEventListener("click", function () {
      if (!canvasEl || !activeSession) { alert("QRIS belum siap untuk diunduh."); return; }
      try {
        var link = document.createElement("a");
        link.href = canvasEl.toDataURL("image/png");
        link.download = "qris-deposit-" + activeSession.totalAmount + ".png";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (err) {
        console.error("Download QRIS gagal:", err);
        alert("Tidak dapat mengunduh gambar QRIS.");
      }
    });
  }

  if (btnCancelSession) {
    btnCancelSession.addEventListener("click", function () {
      var cancelled = activeSession ? Object.assign({}, activeSession, { status: "cancelled" }) : null;
      resetDepositSteps();
      if (cancelled) dispatchDepositSync("kd:deposit-cancelled", cancelled);
    });
  }

  if (tabBtnQris) { tabBtnQris.addEventListener("click", function () { resetDepositSteps(); }); }
  if (tabBtnRiwayat) { tabBtnRiwayat.addEventListener("click", function () { hideConfirmPopup(); stopTimers(); }); }

  window.KD_DEPOSIT_QRIS = {
    cancelActiveDeposit: function () { if (btnCancelSession) btnCancelSession.click(); },
    expireUnpaidDeposit: function () { stopTimers(); activeSession = null; }
  };
})();
