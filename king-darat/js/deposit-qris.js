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
  var qrImageEl = document.getElementById("depoQrImage");
  var qrNominalTextEl = document.getElementById("depoQrNominalText");
  var qrUniqueDetailEl = document.getElementById("depoQrUniqueDetail");
  var qrTimerTextEl = document.getElementById("depoQrTimerText");
  var deadlineTextEl = document.getElementById("depoQrisDeadlineText");
  var countdownTextEl = document.getElementById("depoQrisCountdownText");
  var btnDownloadQris = document.getElementById("btnDownloadQrisImg");
  var btnCancelSession = document.getElementById("btnCancelDepositSession");
  var tabBtnQris = document.getElementById("tabBtnQris");
  var tabBtnRiwayat = document.getElementById("tabBtnRiwayat");

  var draftDeposit = null;
  var countdownTimerId = null;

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
        var mmStr = String(mins).padStart(2, "0");
        var ssStr = String(secs).padStart(2, "0");
        qrTimerTextEl.textContent = "Sisa waktu: " + mmStr + ":" + ssStr;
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
    if (confirmOverlay) confirmOverlay.classList.add("hidden-view");
  }

  function showConfirmPopup(draft) {
    if (confirmBaseText) confirmBaseText.textContent = fmtIdr(draft.baseAmount) + " IDR";
    if (confirmUniqueText) confirmUniqueText.textContent = "+" + draft.uniqueCode;
    if (confirmAmountText) confirmAmountText.textContent = fmtIdr(draft.totalAmount) + " IDR";
    if (confirmOverlay) confirmOverlay.classList.remove("hidden-view");
  }

  function resetDepositSteps() {
    stopCountdown();
    draftDeposit = null;
    hideConfirmPopup();
    if (qrisStepBox) qrisStepBox.classList.add("hidden-view");
    if (stepFormWrap) stepFormWrap.classList.remove("hidden-view");
  }

  if (qrImageEl) {
    qrImageEl.addEventListener("error", function () {
      var fallback = qrImageEl.getAttribute("data-fallback-qr");
      if (fallback && qrImageEl.getAttribute("src") !== fallback) {
        qrImageEl.src = fallback;
      }
    });
  }

  if (formDepo) {
    formDepo.addEventListener("submit", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();

      var cfg = window.APP_CONFIG || {};
      var minDepo = Number(cfg.MIN_DEPOSIT) || 5000;
      var baseAmount = parseCleanAmount(inputJumlah ? inputJumlah.value : "0");

      if (isNaN(baseAmount) || baseAmount < minDepo) {
        alert("Minimal deposit adalah Rp " + fmtIdr(minDepo));
        if (inputJumlah) inputJumlah.focus();
        return;
      }

      var uniqueCodeStr = generateUniqueCode3Digits();
      var uniqueCodeNum = parseInt(uniqueCodeStr, 10);
      var totalAmount = baseAmount + uniqueCodeNum;

      var now = new Date();
      var dd = String(now.getDate()).padStart(2, "0");
      var mm = String(now.getMonth() + 1).padStart(2, "0");
      var yyyy = now.getFullYear();
      var todayStr = dd + "-" + mm + "-" + yyyy;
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
    btnContinueConfirm.addEventListener("click", function () {
      if (!draftDeposit) return;
      hideConfirmPopup();
      if (stepFormWrap) stepFormWrap.classList.add("hidden-view");
      if (qrisStepBox) qrisStepBox.classList.remove("hidden-view");

      if (qrImageEl) {
        qrImageEl.style.display = "block";
        if (!qrImageEl.getAttribute("src")) {
          qrImageEl.src = "https://tunggalpaito.online/id";
        }
      }
      if (qrNominalTextEl) {
        qrNominalTextEl.textContent = "Total Bayar: Rp " + fmtIdr(draftDeposit.totalAmount);
      }
      if (qrUniqueDetailEl) {
        qrUniqueDetailEl.textContent = "Dasar: Rp " + fmtIdr(draftDeposit.baseAmount) + " + Kode Unik: " + draftDeposit.uniqueCode;
      }
      if (deadlineTextEl) {
        deadlineTextEl.textContent = formatDeadlinePlusMinutes(10);
      }

      startCountdown(600);
    });
  }

  if (btnDownloadQris) {
    btnDownloadQris.addEventListener("click", function () {
      var img = document.getElementById("depoQrImage");
      if (!img || !img.src) return;

      var fileName = "qris-deposit-" + (draftDeposit ? draftDeposit.totalAmount : "king-darat") + ".png";

      fetch(img.src, { mode: "cors" })
        .then(function (resp) {
          if (!resp.ok) throw new Error("fetch failed");
          return resp.blob();
        })
        .then(function (blob) {
          var url = URL.createObjectURL(blob);
          var link = document.createElement("a");
          link.href = url;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        })
        .catch(function () {
          window.open(img.src, "_blank", "noopener,noreferrer");
        });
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
