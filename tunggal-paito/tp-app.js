(function (window) {
  const APP_VERSION = "3.3.5";
  const NAV_CACHE_KEY = "tp_nav_locked_cache_v4";
  const MODE_LOCK_KEY = "tp_mode_lock_v4";
  const NAV_LAST_CHECK_KEY = "tp_nav_last_check_v4";
  const NAV_CHECK_COOLDOWN = 5 * 60 * 1000; // 5 menit
  const AD_LINK = "https://crypotential.com/mgccvrvt?key=b52217ccca9c3fd4b13e5d26673bceec";
  const MAX_RESULTS = 7;
  const ACCURACY_DAYS = 3;

  // === TABEL PELARIAN LENGKAP ===
  const PELARIAN = [5, 6, 7, 8, 9, 0, 1, 2, 3, 4]; // Index bawaan
  const MISTIK_BARU = [8, 7, 6, 9, 5, 4, 2, 1, 0, 3];
  const MISTIK_LAMA = [1, 0, 6, 8, 7, 2, 2, 4, 3, 9];
  const TYSEN = [7, 4, 9, 6, 1, 8, 3, 0, 5, 2];

  const NAMA_HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const STRATEGY_CYCLE = ["normal", "balanced", "inverted"];

  const NAV_MARKETS = [
    { id: "navJpCambodia",    name: "Cambodia",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-cambodia.json", reverse: false, digits: 4 },
    { id: "navJpSydneyPools", name: "Sydney Pools", url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-sdy.json", reverse: false, digits: 4 },
    { id: "navJpSdyLotto",    name: "Sydney Lotto", url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-sdylotto.json", reverse: false, digits: 4 },
    { id: "navJpChina",       name: "China",        url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-china.json", reverse: false, digits: 4 },
    { id: "navJpJapan",       name: "Japan",        url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-japan.json", reverse: false, digits: 4 },
    { id: "navJpSgp",         name: "SGP",          url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-sgp.json", reverse: false, digits: 4 },
    { id: "navJpTaiwan",      name: "Taiwan",       url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-taiwan.json", reverse: false, digits: 4 },
    { id: "navJpHkPools",     name: "HK Pools",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-hk.json", reverse: false, digits: 4 },
    { id: "navJpHkLotto",     name: "HK Lotto",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-hklotto.json", reverse: false, digits: 4 },
    { id: "navJpMacau4d",     name: "Macau 4D",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-macau4d.json", reverse: true,  digits: 4 },
    { id: "navJpMacau5d",     name: "Macau 5D",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-macau5d.json", reverse: true,  digits: 5 },
    { id: "navJpBullseye",    name: "Bullseye",     url: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live/data-bullseye.json", reverse: false, digits: 4 }
  ];

  const marketEvalCache = {};
  let currentPrediction = {
    tanggal: "-",
    kepala: "---",
    ekor: "---",
    am: "--",
    bbfs: "------",
    lines2d: [],
    jpPercent: 50,
    trend: ""
  };

  function getPelarianVariants(digit) {
    const d = ((Number(digit) % 10) + 10) % 10;
    return Array.from(new Set([
      PELARIAN[d],
      (d + 1) % 10,          // naik 1
      (d + 2) % 10,          // naik 2
      (d + 9) % 10,          // turun 1
      (d + 8) % 10,          // turun 2
      MISTIK_BARU[d],        // mistik baru
      MISTIK_LAMA[d],        // mistik lama
      TYSEN[d]               // tysen
    ]));
  }

  function getNavCache() {
    try { return JSON.parse(localStorage.getItem(NAV_CACHE_KEY) || "{}"); }
    catch (e) { return {}; }
  }

  function saveNavCache(cache) {
    try { localStorage.setItem(NAV_CACHE_KEY, JSON.stringify(cache)); }
    catch (e) {}
  }

  function getModeLockCache() {
    try { return JSON.parse(localStorage.getItem(MODE_LOCK_KEY) || "{}"); }
    catch (e) { return {}; }
  }

  function saveModeLockCache(cache) {
    try { localStorage.setItem(MODE_LOCK_KEY, JSON.stringify(cache)); }
    catch (e) {}
  }

  function getJpColorClass(pct) {
    const safePct = Math.max(1, Number(pct) || 1);
    if (safePct >= 80) return "jp-high";
    if (safePct >= 60) return "jp-mid";
    return "jp-low";
  }

  function renderAccuracyElement(el, prefixText, pct, trend) {
    if (!el) return;
    const safePct = Math.max(1, Number(pct) || 1);
    const colorClass = getJpColorClass(safePct);
    const arrowClass = trend === "↑" ? "trend-up" : trend === "↓" ? "trend-down" : "";
    const arrowHtml = trend
      ? `<span class="trend-arrow ${arrowClass}">${trend}</span>`
      : `<span class="trend-arrow"></span>`;

    el.innerHTML = `<span class="jp-val">${prefixText}${safePct}%</span>${arrowHtml}`;
    el.classList.remove("jp-high", "jp-mid", "jp-low");
    el.classList.add(colorClass);
  }

  function renderLockedNavFromCache() {
    const cache = getNavCache();
    NAV_MARKETS.forEach((market) => {
      const saved = cache[market.id];
      const el = document.getElementById(market.id);
      if (saved && el) {
        renderAccuracyElement(el, "", Math.max(1, Number(saved.pct) || 1), saved.trend);
        if (saved.evalData) marketEvalCache[market.id] = saved.evalData;
      }
    });
  }

  window.renderNavFromCacheInstant = renderLockedNavFromCache;

  function parseDDMMYYYY(dateStr) {
    const parts = String(dateStr || "").trim().split("-");
    if (parts.length !== 3) return 0;
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    if (Number.isNaN(d) || Number.isNaN(m) || Number.isNaN(y)) return 0;
    return new Date(y, m, d).getTime();
  }

  function getNextDateStr(dateStr, skipDays = []) {
    const ts = parseDDMMYYYY(dateStr);
    if (!ts) return dateStr;
    const dt = new Date(ts);
    do { dt.setDate(dt.getDate() + 1); } while (skipDays.includes(dt.getDay()));
    return `${String(dt.getDate()).padStart(2, "0")}-${String(dt.getMonth() + 1).padStart(2, "0")}-${dt.getFullYear()}`;
  }

  function formatHariTanggal(dateStr) {
    const ts = parseDDMMYYYY(dateStr);
    if (!ts) return dateStr;
    return `${NAMA_HARI[new Date(ts).getDay()]}, ${dateStr}`;
  }

  function extractDraws(rawValue) {
    if (Array.isArray(rawValue)) return rawValue.map(v => String(v).replace(/[^0-9]/g, "")).filter(Boolean);
    return String(rawValue || "").split(/[,|\s/;-]+/).map(v => v.replace(/[^0-9]/g, "")).filter(Boolean);
  }

  function getPrevRoundEntries(allEntries, reverseDraws = false) {
    if (!allEntries.length) return [];
    const latestDate = allEntries[0][0];
    const latestDraws = extractDraws(allEntries[0][1]);

    if (reverseDraws && latestDraws.length > 1) {
      const trimmed = [...latestDraws];
      trimmed.pop();
      return [[latestDate, trimmed.join(", ")], ...allEntries.slice(1)];
    }

    return allEntries.slice(1);
  }

  function getDraws7(historyEntries, reverseDraws = false, digitLen = 4) {
    const draws7 = [];
    for (const [, rawVal] of historyEntries) {
      const list = reverseDraws ? extractDraws(rawVal).reverse() : extractDraws(rawVal);
      for (const d of list) {
        if (draws7.length >= 7) break;
        draws7.push(d.slice(-digitLen).padStart(digitLen, "0"));
      }
      if (draws7.length >= 7) break;
    }
    return draws7;
  }

  function getEntryLockSignature(allEntries, reverseDraws = false, digitLen = 4) {
    if (!allEntries || !allEntries.length) return "empty";
    const draws7 = getDraws7(allEntries, reverseDraws, digitLen);
    return `${allEntries[0][0]}|${draws7.join(",")}`;
  }

  function getNextStepDigit(last4Arr) {
    if (last4Arr.length < 4) return null;
    const up = last4Arr[0] === last4Arr[1] + 1 && last4Arr[1] === last4Arr[2] + 1 && last4Arr[2] === last4Arr[3] + 1;
    if (up && last4Arr[0] + 1 <= 9) return last4Arr[0] + 1;
    const down = last4Arr[0] === last4Arr[1] - 1 && last4Arr[1] === last4Arr[2] - 1 && last4Arr[2] === last4Arr[3] - 1;
    if (down && last4Arr[0] - 1 >= 0) return last4Arr[0] - 1;
    return null;
  }

  // === ATURAN PEMANGKASAN DIGIT BARU ===
  function getPrunedDigits(draws7, digitLen = 4) {
    const prunedKepala = new Set();
    const prunedEkor = new Set();
    const prunedOff2d = new Set();
    const kIdx = digitLen - 2;
    const eIdx = digitLen - 1;

    for (let win = 3; win <= 7; win++) {
      if (draws7.length < win) continue;
      const slice = draws7.slice(0, win);
      const c2d = Array(10).fill(0);
      for (const draw of slice) {
        const digits = draw.split("").map(Number);
        c2d[digits[kIdx]]++;
        c2d[digits[eIdx]]++;
      }
      for (let d = 0; d < 10; d++) {
        if (c2d[d] >= win) prunedOff2d.add(d);
      }
    }

    const kCount7 = Array(10).fill(0);
    const eCount7 = Array(10).fill(0);
    for (const draw of draws7) {
      const digits = draw.split("").map(Number);
      kCount7[digits[kIdx]]++;
      eCount7[digits[eIdx]]++;
    }
    for (let d = 0; d < 10; d++) {
      if (kCount7[d] >= 3) prunedKepala.add(d);
      if (eCount7[d] >= 3) prunedEkor.add(d);
    }

    if (draws7.length >= 5) {
      const kSeq = draws7.slice(0, 5).map(d => Number(d[kIdx]));
      const eSeq = draws7.slice(0, 5).map(d => Number(d[eIdx]));

      if (kSeq.every(d => d <= 4)) [0, 1, 2, 3, 4].forEach(d => prunedKepala.add(d));
      if (kSeq.every(d => d >= 5)) [5, 6, 7, 8, 9].forEach(d => prunedKepala.add(d));
      if (eSeq.every(d => d <= 4)) [0, 1, 2, 3, 4].forEach(d => prunedEkor.add(d));
      if (eSeq.every(d => d >= 5)) [5, 6, 7, 8, 9].forEach(d => prunedEkor.add(d));
    }

    if (draws7.length >= 4) {
      const k4 = draws7.slice(0, 4).map(d => Number(d[kIdx]));
      const e4 = draws7.slice(0, 4).map(d => Number(d[eIdx]));
      const nextK = getNextStepDigit(k4);
      const nextE = getNextStepDigit(e4);
      if (nextK !== null) prunedKepala.add(nextK);
      if (nextE !== null) prunedEkor.add(nextE);
    }

    return { prunedKepala, prunedEkor, prunedOff2d };
  }

  // === ATURAN BLOKIR LINE 2D BARU ===
  function isLineBlockedByCustomRules(line2d, draws7) {
    if (!draws7 || !draws7.length) return false;
    const d2List = draws7.map(d => d.slice(-2).padStart(2, "0"));
    const k = Number(line2d[0]);
    const e = Number(line2d[1]);
    const val = parseInt(line2d, 10);
    const sum = k + e;
    const shio = val % 12;

    if (d2List.includes(line2d)) return true;
    if (d2List.filter(x => parseInt(x, 10) % 12 === shio).length >= 4) return true;
    if (d2List.filter(x => (Number(x[0]) + Number(x[1])) === sum).length >= 4) return true;

    if (d2List.length >= 3) {
      const t0 = parseInt(d2List[0], 10);
      const t1 = parseInt(d2List[1], 10);
      const t2 = parseInt(d2List[2], 10);
      if (t0 - t1 === 11 && t1 - t2 === 11 && val === t0 + 11) return true;
      if (t1 - t0 === 11 && t2 - t1 === 11 && val === t0 - 11) return true;
    }

    if (d2List.length >= 4) {
      const last4 = d2List.slice(0, 4).map(x => parseInt(x, 10));
      if (last4.every(x => x % 2 === 1) && val % 2 === 1) return true;
      if (last4.every(x => x % 2 === 0) && val % 2 === 0) return true;
      if (last4.every(x => x >= 50) && val >= 50) return true;
      if (last4.every(x => x < 50) && val < 50) return true;
      if (d2List.slice(0, 4).every(x => x[0] === x[1]) && k === e) return true;
    }

    return false;
  }

  function rankPoolByMode(pool, freqPos, freqAll, lastSeen, pelarianPool, lastDrawNum, mode) {
    return [...pool].sort((a, b) => {
      if (mode === "balanced") {
        const sA = lastSeen[a] * 2 - freqPos[a] + (pelarianPool.includes(a) ? 1 : 0);
        const sB = lastSeen[b] * 2 - freqPos[b] + (pelarianPool.includes(b) ? 1 : 0);
        return sB - sA || ((a + lastDrawNum) % 10) - ((b + lastDrawNum) % 10);
      }
      if (mode === "inverted") {
        return freqPos[a] - freqPos[b] || lastSeen[b] - lastSeen[a] || freqAll[a] - freqAll[b];
      }
      return (pelarianPool.includes(b) ? 1 : 0) - (pelarianPool.includes(a) ? 1 : 0) ||
        freqPos[a] - freqPos[b] || freqAll[b] - freqAll[a];
    });
  }

  // === HITUNG PREDIKSI DENGAN MODE PER-KOMPONEN ===
  function computePredictionWithModes(historyEntries, reverseDraws, modes, digitLen = 4) {
    const mKepala = modes.kepala || "normal";
    const mEkor   = modes.ekor   || "normal";
    const mAm     = modes.am     || "normal";
    const mBbfs   = modes.bbfs   || "normal";
    const mLine2d = modes.line2d || "normal";

    const draws7 = getDraws7(historyEntries, reverseDraws, digitLen);
    const { prunedKepala, prunedEkor, prunedOff2d } = getPrunedDigits(draws7, digitLen);
    const freqAll = Array(10).fill(0);
    const freqKepala = Array(10).fill(0);
    const freqEkor = Array(10).fill(0);
    const lastSeen = Array(10).fill(99);
    const kIdx = digitLen - 2, eIdx = digitLen - 1;

    draws7.forEach((draw, idx) => {
      const digits = draw.split("").map(Number);
      digits.forEach(d => { freqAll[d]++; if (lastSeen[d] === 99) lastSeen[d] = idx; });
      freqKepala[digits[kIdx]]++;
      freqEkor[digits[eIdx]]++;
    });

    const lastDrawNum = draws7.length ? parseInt(draws7[0].slice(-2), 10) : 0;
    const rankedHot = Array.from({ length: 10 }, (_, d) => ({ d, f: freqAll[d], ls: lastSeen[d] }))
      .sort((a, b) => b.f - a.f || a.ls - b.ls || ((a.d + lastDrawNum) % 10) - ((b.d + lastDrawNum) % 10));
    const rankedCold = Array.from({ length: 10 }, (_, d) => ({ d, f: freqAll[d], ls: lastSeen[d] }))
      .sort((a, b) => a.f - b.f || b.ls - a.ls || ((a.d + lastDrawNum) % 10) - ((b.d + lastDrawNum) % 10));

    const pelarianPool = [];
    for (const item of rankedHot) {
      for (const pel of getPelarianVariants(item.d)) {
        if (!pelarianPool.includes(pel) && !prunedOff2d.has(pel)) pelarianPool.push(pel);
      }
    }

    const validKepalaBase = Array.from({ length: 10 }, (_, d) => d).filter(d => !prunedKepala.has(d) && !prunedOff2d.has(d));
    const validEkorBase   = Array.from({ length: 10 }, (_, d) => d).filter(d => !prunedEkor.has(d) && !prunedOff2d.has(d));

    const kepalaArr = rankPoolByMode(validKepalaBase, freqKepala, freqAll, lastSeen, pelarianPool, lastDrawNum, mKepala).slice(0, 3);
    const ekorArr   = rankPoolByMode(validEkorBase.filter(d => !kepalaArr.includes(d)), freqEkor, freqAll, lastSeen, pelarianPool, lastDrawNum, mEkor).slice(0, 3);

    const fallbackOrder = Array.from({ length: 10 }, (_, d) => d).filter(d => !prunedOff2d.has(d)).concat(Array.from({ length: 10 }, (_, d) => d));
    for (const d of fallbackOrder) { if (kepalaArr.length >= 3) break; if (!kepalaArr.includes(d) && !prunedKepala.has(d)) kepalaArr.push(d); }
    for (const d of fallbackOrder) { if (kepalaArr.length >= 3) break; if (!kepalaArr.includes(d)) kepalaArr.push(d); }
    for (const d of fallbackOrder) { if (ekorArr.length >= 3) break; if (!kepalaArr.includes(d) && !ekorArr.includes(d) && !prunedEkor.has(d)) ekorArr.push(d); }
    for (const d of fallbackOrder) { if (ekorArr.length >= 3) break; if (!kepalaArr.includes(d) && !ekorArr.includes(d)) ekorArr.push(d); }

    const pool6 = [...kepalaArr, ...ekorArr].filter(d => !prunedOff2d.has(d));
    const basePool6 = pool6.length >= 2 ? pool6 : [...kepalaArr, ...ekorArr];
    const pool6RankedHot  = [...basePool6].sort((a, b) => freqAll[b] - freqAll[a] || lastSeen[a] - lastSeen[b] || a - b);
    const pool6RankedCold = [...basePool6].sort((a, b) => freqAll[a] - freqAll[b] || lastSeen[b] - lastSeen[a] || a - b);

    let hotDigit, coldDigit;
    if (mAm === "inverted") {
      hotDigit = pool6RankedCold[0];
      coldDigit = pool6RankedCold[1] ?? basePool6[1];
    } else if (mAm === "balanced") {
      hotDigit = pool6RankedHot[0];
      coldDigit = pool6RankedCold[1] ?? pool6RankedCold[0];
      if (coldDigit === hotDigit) coldDigit = basePool6[1];
    } else {
      hotDigit = pool6RankedHot[0];
      coldDigit = pool6RankedCold[0];
      if (coldDigit === hotDigit) coldDigit = pool6RankedCold[1] ?? basePool6[1];
    }
    const angkaMain = [hotDigit, coldDigit];

    const rawLineSet = new Set();
    const buildOrder = mLine2d === "inverted"
      ? () => {
          for (const k of kepalaArr) for (const e of ekorArr) if (k !== e) rawLineSet.add(`${k}${e}`);
          angkaMain.forEach(am => {
            ekorArr.forEach(e => { if (am !== e) rawLineSet.add(`${am}${e}`); });
            kepalaArr.forEach(k => { if (k !== am) rawLineSet.add(`${k}${am}`); });
          });
        }
      : () => {
          angkaMain.forEach(am => {
            ekorArr.forEach(e => { if (am !== e) rawLineSet.add(`${am}${e}`); });
            kepalaArr.forEach(k => { if (k !== am) rawLineSet.add(`${k}${am}`); });
          });
          for (const k of kepalaArr) for (const e of ekorArr) if (k !== e) rawLineSet.add(`${k}${e}`);
        };
    buildOrder();

    const filteredLines = Array.from(rawLineSet).filter(l => !isLineBlockedByCustomRules(l, draws7));
    let lines2d = (filteredLines.length >= 6 ? filteredLines : Array.from(rawLineSet));
    if (mLine2d === "balanced") lines2d = [...lines2d].reverse();
    lines2d = lines2d.slice(0, 10);

    const bbfsSet = new Set();
    for (const line of lines2d) {
      if (bbfsSet.size >= 6) break;
      const d0 = Number(line[0]), d1 = Number(line[1]);
      if (!prunedOff2d.has(d0)) bbfsSet.add(d0);
      if (bbfsSet.size >= 6) break;
      if (!prunedOff2d.has(d1)) bbfsSet.add(d1);
    }
    const fillerSource = mBbfs === "inverted" ? rankedCold : rankedHot;
    if (mBbfs === "balanced") {
      for (const item of rankedHot) { if (bbfsSet.size >= 6) break; if (!prunedOff2d.has(item.d)) bbfsSet.add(item.d); }
      for (const item of rankedCold) { if (bbfsSet.size >= 6) break; if (!prunedOff2d.has(item.d)) bbfsSet.add(item.d); }
    } else {
      for (const p of pelarianPool) { if (bbfsSet.size >= 6) break; if (!prunedOff2d.has(p)) bbfsSet.add(p); }
      for (const item of fillerSource) { if (bbfsSet.size >= 6) break; if (!prunedOff2d.has(item.d)) bbfsSet.add(item.d); }
    }
    for (let d = 0; d < 10 && bbfsSet.size < 6; d++) bbfsSet.add(d);

    return {
      kepala: kepalaArr.join(""),
      ekor: ekorArr.join(""),
      am: angkaMain.join(""),
      bbfs: Array.from(bbfsSet).slice(0, 6).join(""),
      lines2d
    };
  }

  function evaluateComponentHits(draws, pred) {
    const d2List = draws.map(d => d.slice(-2).padStart(2, "0"));
    return {
      line2d: d2List.some(d2 => pred.lines2d.includes(d2)) ? 1 : 0,
      bbfs:   d2List.some(d2 => pred.bbfs.includes(d2[0]) && pred.bbfs.includes(d2[1])) ? 1 : 0,
      am:     d2List.some(d2 => pred.am.includes(d2[0]) || pred.am.includes(d2[1])) ? 1 : 0,
      kepala: d2List.some(d2 => pred.kepala.includes(d2[0])) ? 1 : 0,
      ekor:   d2List.some(d2 => pred.ekor.includes(d2[1])) ? 1 : 0
    };
  }

  function evaluateRoundScore(draws, pred) {
    const h = evaluateComponentHits(draws, pred);
    return (h.line2d * 35) + (h.bbfs * 25) + (h.am * 15) + (h.kepala * 12.5) + (h.ekor * 12.5);
  }

  // === KOREKSI OTOMATIS: PELARIAN LENGKAP + ZERO-ZONK 7 PUTARAN + LOCK ===
  function resolveAutoCorrectedModes(allEntries, reverseDraws = false, digitLen = 4, lockScope = "") {
    const defaultModes = { kepala: "normal", ekor: "normal", am: "normal", bbfs: "normal", line2d: "normal" };
    if (allEntries.length < 2) return defaultModes;

    const lockKey = lockScope ? `${lockScope}|${digitLen}|${reverseDraws ? 1 : 0}` : "";
    const sig = getEntryLockSignature(allEntries, reverseDraws, digitLen);

    if (lockKey) {
      const lockCache = getModeLockCache();
      if (lockCache[lockKey] && lockCache[lockKey].sig === sig && lockCache[lockKey].modes) {
        return lockCache[lockKey].modes;
      }
    }

    const components = ["kepala", "ekor", "am", "bbfs", "line2d"];
    const testSteps = Math.min(7, allEntries.length - 1);

    const scoreMap = {};
    const missCountMap = {};
    const lastHitMap = {};
    const pelarianHitMap = {};

    components.forEach((comp) => {
      scoreMap[comp] = { normal: 0, balanced: 0, inverted: 0 };
      missCountMap[comp] = { normal: 0, balanced: 0, inverted: 0 };
      lastHitMap[comp] = { normal: 0, balanced: 0, inverted: 0 };
      pelarianHitMap[comp] = { normal: 0, balanced: 0, inverted: 0 };
    });

    for (let i = 0; i < testSteps; i++) {
      const targetDraws = extractDraws(allEntries[i][1]);
      if (!targetDraws.length) continue;

      const priorEntries = allEntries.slice(i + 1);
      const weight = testSteps - i;
      const d2Targets = targetDraws.map(d => d.slice(-2).padStart(2, "0"));

      STRATEGY_CYCLE.forEach((mode) => {
        const testModes = { kepala: mode, ekor: mode, am: mode, bbfs: mode, line2d: mode };
        const pred = computePredictionWithModes(priorEntries, reverseDraws, testModes, digitLen);
        const hits = evaluateComponentHits(targetDraws, pred);

        components.forEach((comp) => {
          if (hits[comp] === 1) {
            scoreMap[comp][mode] += weight;
            if (i === 0) lastHitMap[comp][mode] = 1;
          } else {
            missCountMap[comp][mode] += 1;
          }

          const pelMatch = d2Targets.some((d2) => {
            const pKList = getPelarianVariants(Number(d2[0])).map(String);
            const pEList = getPelarianVariants(Number(d2[1])).map(String);
            if (comp === "kepala") return pKList.some(pk => pred.kepala.includes(pk));
            if (comp === "ekor") return pEList.some(pe => pred.ekor.includes(pe));
            if (comp === "am") return pKList.some(pk => pred.am.includes(pk)) || pEList.some(pe => pred.am.includes(pe));
            if (comp === "bbfs") return pKList.some(pk => pred.bbfs.includes(pk)) && pEList.some(pe => pred.bbfs.includes(pe));
            return pKList.some(pk => pEList.some(pe => pred.lines2d.includes(`${pk}${pe}`)));
          });
          if (pelMatch) pelarianHitMap[comp][mode] += weight;
        });
      });
    }

    const bestModes = {};
    components.forEach((comp) => {
      const zeroZonkModes = STRATEGY_CYCLE.filter(m => missCountMap[comp][m] === 0);
      const minMiss = Math.min(...STRATEGY_CYCLE.map(m => missCountMap[comp][m]));
      const pool = zeroZonkModes.length
        ? zeroZonkModes
        : STRATEGY_CYCLE.filter(m => missCountMap[comp][m] === minMiss);

      bestModes[comp] = [...pool].sort((a, b) => {
        if (scoreMap[comp][b] !== scoreMap[comp][a]) return scoreMap[comp][b] - scoreMap[comp][a];
        if (pelarianHitMap[comp][b] !== pelarianHitMap[comp][a]) return pelarianHitMap[comp][b] - pelarianHitMap[comp][a];
        if (lastHitMap[comp][b] !== lastHitMap[comp][a]) return lastHitMap[comp][b] - lastHitMap[comp][a];
        return 0;
      })[0];
    });

    if (lockKey) {
      const lockCache = getModeLockCache();
      lockCache[lockKey] = { sig, modes: bestModes, lockedAt: Date.now() };
      saveModeLockCache(lockCache);
    }

    return bestModes;
  }

  function computePrediction(historyEntries, reverseDraws = false, modesOverride = null, digitLen = 4, lockScope = "") {
    const modes = modesOverride || resolveAutoCorrectedModes(historyEntries, reverseDraws, digitLen, lockScope);
    return computePredictionWithModes(historyEntries, reverseDraws, modes, digitLen);
  }

  function calculateAccuracy(allEntries, days = ACCURACY_DAYS, reverseDraws = false, digitLen = 4, lockScope = "") {
    const scores = [];
    for (let i = 0; i < allEntries.length && scores.length < days; i++) {
      const draws = extractDraws(allEntries[i][1]);
      if (!draws.length) continue;
      const priorEntries = allEntries.slice(i + 1);
      if (!priorEntries.length) break;
      const scopeStep = lockScope ? `${lockScope}|step${i}` : "";
      const modes = resolveAutoCorrectedModes(priorEntries, reverseDraws, digitLen, scopeStep);
      scores.push(evaluateRoundScore(draws, computePredictionWithModes(priorEntries, reverseDraws, modes, digitLen)));
    }
    const activeModes = resolveAutoCorrectedModes(allEntries, reverseDraws, digitLen, lockScope);
    if (!scores.length) {
      return { pct: 50, trend: "↑", diff: 0, modes: activeModes, scores: [] };
    }
    const rawPct = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const pct = Math.max(1, rawPct);
    const diff = scores.length >= 2 ? Math.round((scores[0] - scores[1]) * 10) / 10 : 0;
    const trend = scores.length >= 2 ? (scores[0] >= scores[1] ? "↑" : "↓") : (scores[0] >= 50 ? "↑" : "↓");
    return { pct, trend, diff, modes: activeModes, scores };
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function highlightDigits(str, targetSet) {
    return String(str || "").split("").map(ch =>
      targetSet.has(ch) ? `<span class="hit-pink">${ch}</span>` : `<span class="miss-chip">${ch}</span>`
    ).join("");
  }

  window.initTunggalPaito = function (config) {
    const { name, slug, navId, firebaseUrl, versionKey, reverse = false, digits = 4, skipDays = [], minDrawsForNextDay = 1 } = config;
    const lockScope = slug || navId || name;

    try {
      const savedVersion = localStorage.getItem(versionKey);
      if (savedVersion !== APP_VERSION) {
        localStorage.setItem(versionKey, APP_VERSION);
        localStorage.removeItem("tp_nav_locked_cache_v1");
        localStorage.removeItem("tp_nav_locked_cache_v2");
        localStorage.removeItem("tp_nav_locked_cache_v3");
        localStorage.removeItem(NAV_CACHE_KEY);
        localStorage.removeItem(MODE_LOCK_KEY);
        localStorage.removeItem(NAV_LAST_CHECK_KEY);
        if ("caches" in window) caches.keys().then(names => names.forEach(n => caches.delete(n)));
      }
    } catch (e) {}

    const yearEl = document.getElementById("yearAuto");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    function runStageFromSeed(targetId, seedText, finalText) {
      return new Promise((resolve) => {
        const el = document.getElementById(targetId);
        if (!el) return resolve();

        const targetStr = String(finalText || "");
        const seedStr = String(seedText || "");

        el.textContent = seedStr;
        el.classList.remove("tp-reveal");

        setTimeout(() => {
          let steps = 0;
          const totalSteps = 14;
          const spinInterval = setInterval(() => {
            steps++;
            if (steps < totalSteps) {
              el.textContent = targetStr.replace(/\d/g, () => Math.floor(Math.random() * 10));
            } else {
              clearInterval(spinInterval);
              el.textContent = targetStr;
              void el.offsetWidth;
              el.classList.add("tp-reveal");
              setTimeout(resolve, 650);
            }
          }, 105);
        }, 450);
      });
    }

    async function animateFromLastResult(lastResultStr, pred) {
      const cleanRes = String(lastResultStr || "").replace(/[^0-9]/g, "");
      const resPad = cleanRes.padStart(4, "0");
      const last2 = resPad.slice(-2);

      const seedKepala = last2[0] || "-";
      const seedEkor   = last2[1] || "-";
      const seedAm     = last2 || "--";
      const seedBbfs   = cleanRes || "----";

      const elK = document.getElementById("kepalaVal");
      const elE = document.getElementById("ekorVal");
      const elA = document.getElementById("amVal");
      const elB = document.getElementById("bbfsVal");
      const elLine2d = document.getElementById("line2dWrap");

      if (elK) elK.textContent = seedKepala;
      if (elE) elE.textContent = seedEkor;
      if (elA) elA.textContent = seedAm;
      if (elB) elB.textContent = seedBbfs;
      if (elLine2d) elLine2d.innerHTML = `<span class="pill-2d">--</span>`;

      await new Promise(r => setTimeout(r, 1000));

      await runStageFromSeed("kepalaVal", seedKepala, pred.kepala);
      await runStageFromSeed("ekorVal",   seedEkor,   pred.ekor);
      await runStageFromSeed("amVal",     seedAm,     pred.am);
      await runStageFromSeed("bbfsVal",   seedBbfs,   pred.bbfs);

      if (elLine2d) {
        elLine2d.innerHTML = pred.lines2d.map(n => `<span class="pill-2d">${n}</span>`).join("");
      }
    }

    async function loadMainMarket() {
      const statusEl = document.getElementById("statusText");
      const tbody = document.getElementById("historyBody");
      try {
        const res = await fetch(`${firebaseUrl}?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error("Gagal mengambil data");
        const data = await res.json();
        if (!data || typeof data !== "object") throw new Error("Format data kosong");

        const allEntries = Object.entries(data)
          .filter(([key]) => parseDDMMYYYY(key) > 0)
          .sort((a, b) => parseDDMMYYYY(b[0]) - parseDDMMYYYY(a[0]));
        if (!allEntries.length) throw new Error("Data kosong");

        const latestRawDate = allEntries[0][0];
        const latestDraws = extractDraws(allEntries[0][1]);
        const targetDate = latestDraws.length >= minDrawsForNextDay ? getNextDateStr(latestRawDate, skipDays) : latestRawDate;
        const latestDate = formatHariTanggal(targetDate);

        const { pct: jpPercent, trend, modes, diff } = calculateAccuracy(allEntries, ACCURACY_DAYS, reverse, digits, lockScope);
        const pred = computePrediction(allEntries, reverse, modes, digits, lockScope);

        currentPrediction = { tanggal: latestDate, kepala: pred.kepala, ekor: pred.ekor, am: pred.am, bbfs: pred.bbfs, lines2d: pred.lines2d, jpPercent, trend };

        const predTitleEl = document.getElementById("predTitle");
        if (predTitleEl) {
          if (minDrawsForNextDay > 1 && latestDraws.length > 0) {
            const putaranLabel = latestDraws.length < minDrawsForNextDay
              ? `Putaran ${latestDraws.length}`
              : "Putaran 1";
            predTitleEl.textContent = `Prediksi ${name} • ${putaranLabel} • ${latestDate}`;
          } else {
            predTitleEl.textContent = `Prediksi ${name} • ${latestDate}`;
          }
        }

        const lastResSeed = (reverse ? [...latestDraws].reverse()[0] : latestDraws[0]) || "";
        animateFromLastResult(lastResSeed, pred);

        renderAccuracyElement(document.getElementById(navId), "", jpPercent, trend);
        renderAccuracyElement(document.getElementById("line2dJpVal"), "AKURASI JP ", jpPercent, trend);

        let evalData = null;
        if (allEntries.length >= 2) {
          const prevEntries = getPrevRoundEntries(allEntries, reverse);
          const prevDraws = reverse ? extractDraws(allEntries[0][1]).reverse() : extractDraws(allEntries[0][1]);
          const prevScope = `${lockScope}|prev`;
          const prevAcc = calculateAccuracy(prevEntries, ACCURACY_DAYS, reverse, digits, prevScope);
          evalData = {
            name,
            resultPrev: prevDraws[0] || (digits === 5 ? "-----" : "----"),
            predPrev: computePrediction(prevEntries, reverse, prevAcc.modes, digits, prevScope),
            diff,
            pct: jpPercent
          };
          marketEvalCache[navId] = evalData;
        }

        const latestKey = `${allEntries[0][0]}|${JSON.stringify(allEntries[0][1])}`;
        const cache = getNavCache();
        if (!cache[navId] || cache[navId].latestKey !== latestKey) {
          cache[navId] = { latestKey, pct: jpPercent, trend, evalData };
          saveNavCache(cache);
        }

        tbody.innerHTML = allEntries.slice(0, MAX_RESULTS).map(([tanggal, result], idx) => {
          const cls = idx === 0 ? 'class="latest-row"' : "";
          const draws = extractDraws(result);
          const gridHtml = draws.length ? `<div class="result-row-grid">${draws.map(n => `<span class="res-chip">${n}</span>`).join("")}</div>` : String(result);
          return `<tr ${cls}><td>${tanggal}</td><td>${gridHtml}</td></tr>`;
        }).join("");

        statusEl.textContent = `Update : ${allEntries[0][0]}`;
      } catch (err) {
        statusEl.textContent = "Gagal memuat data Update";
        tbody.innerHTML = `<tr><td colspan="2" style="text-align:center;">Tidak dapat memuat data</td></tr>`;
      }
    }

    async function loadAllNavAccuracies() {
      renderLockedNavFromCache();
      const lastCheck = Number(localStorage.getItem(NAV_LAST_CHECK_KEY) || 0);
      if (Date.now() - lastCheck < NAV_CHECK_COOLDOWN) return;

      const cache = getNavCache();
      const ts = Date.now();

      await Promise.allSettled(
        NAV_MARKETS.map(async (market) => {
          const el = document.getElementById(market.id);
          if (!el) return;
          try {
            const res = await fetch(`${market.url}?t=${ts}`, { cache: "no-store" });
            if (!res.ok) return;
            const data = await res.json();
            if (!data || typeof data !== "object") return;
            const entries = Object.entries(data).filter(([key]) => parseDDMMYYYY(key) > 0).sort((a, b) => parseDDMMYYYY(b[0]) - parseDDMMYYYY(a[0]));
            if (!entries.length) return;

            const latestKey = `${entries[0][0]}|${JSON.stringify(entries[0][1])}`;
            const saved = cache[market.id];
            if (saved && saved.latestKey === latestKey && Number(saved.pct) > 0) return;

            const scope = market.id;
            const { pct, trend, diff } = calculateAccuracy(entries, ACCURACY_DAYS, !!market.reverse, market.digits || 4, scope);
            renderAccuracyElement(el, "", pct, trend);

            let evalData = null;
            if (entries.length >= 2) {
              const prevEntries = getPrevRoundEntries(entries, !!market.reverse);
              const prevDraws = market.reverse ? extractDraws(entries[0][1]).reverse() : extractDraws(entries[0][1]);
              const prevScope = `${scope}|prev`;
              const prevAcc = calculateAccuracy(prevEntries, ACCURACY_DAYS, !!market.reverse, market.digits || 4, prevScope);
              evalData = {
                name: market.name,
                resultPrev: prevDraws[0] || ((market.digits || 4) === 5 ? "-----" : "----"),
                predPrev: computePrediction(prevEntries, !!market.reverse, prevAcc.modes, market.digits || 4, prevScope),
                diff,
                pct
              };
              marketEvalCache[market.id] = evalData;
            }

            cache[market.id] = { latestKey, pct, trend, evalData };
            saveNavCache(cache);
          } catch (e) {}
        })
      );

      try { localStorage.setItem(NAV_LAST_CHECK_KEY, String(Date.now())); } catch (e) {}
    }

    const evalModal = document.getElementById("evalModal");
    let pendingNavUrl = null;

    function openEvalModal(marketId, marketName, href) {
      pendingNavUrl = href;
      const data = marketEvalCache[marketId];
      const padLen = marketId === "navJpMacau5d" ? 5 : 4;
      document.getElementById("evalModalTitle").textContent = `Selamat datang di halaman prediksi ${data ? data.name : marketName}`;

      if (!data) {
        document.getElementById("evalResultPrev").textContent = "Memuat...";
        ["evalKepala", "evalEkor", "evalAm", "evalBbfs", "evalLine2d"].forEach(id => { document.getElementById(id).textContent = "-"; });
        const tEl = document.getElementById("evalTrendInfo");
        tEl.className = "tp-trend-info flat";
        tEl.textContent = "Data evaluasi sebelumnya belum tersedia.";
      } else {
        const resStr = String(data.resultPrev).padStart(padLen, "0");
        const d2 = resStr.slice(-2), kHit = d2[0], eHit = d2[1];
        document.getElementById("evalResultPrev").textContent = resStr;
        document.getElementById("evalKepala").innerHTML = highlightDigits(data.predPrev.kepala, new Set([kHit]));
        document.getElementById("evalEkor").innerHTML = highlightDigits(data.predPrev.ekor, new Set([eHit]));
        document.getElementById("evalAm").innerHTML = highlightDigits(data.predPrev.am, new Set([kHit, eHit]));
        document.getElementById("evalBbfs").innerHTML = highlightDigits(data.predPrev.bbfs, new Set([kHit, eHit]));
        document.getElementById("evalLine2d").innerHTML = (data.predPrev.lines2d || []).map(l =>
          l === d2 ? `<span class="hit-pink">${l}</span>` : `<span class="miss-chip">${l}</span>`
        ).join("");
        const tEl = document.getElementById("evalTrendInfo");
        const scoreLast = evaluateRoundScore([resStr], data.predPrev);
        tEl.className = scoreLast >= 50 ? "tp-trend-info up" : (scoreLast > 0 ? "tp-trend-info down" : "tp-trend-info flat");
        tEl.textContent = `Pencapaian putaran sebelumnya: ${scoreLast}% (Akurasi JP saat ini: ${data.pct}%)`;
      }
      evalModal.classList.add("show");
    }

    document.querySelectorAll(".market-nav a").forEach(link => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        openEvalModal(link.dataset.marketId, link.dataset.marketName || link.textContent.trim(), link.href);
      });
    });

    document.getElementById("evalBtnCancel")?.addEventListener("click", () => { evalModal.classList.remove("show"); pendingNavUrl = null; });
    document.getElementById("evalBtnContinue")?.addEventListener("click", () => { evalModal.classList.remove("show"); if (pendingNavUrl) window.location.href = pendingNavUrl; });

    document.getElementById("downloadBtn")?.addEventListener("click", () => {
      window.open(AD_LINK, "_blank", "noopener,noreferrer");
      const canvas = document.createElement("canvas");
      canvas.width = 820; canvas.height = 850;
      const ctx = canvas.getContext("2d");

      const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      grad.addColorStop(0, "#4A0A18"); grad.addColorStop(0.55, "#7A1228"); grad.addColorStop(1, "#3D0814");
      ctx.fillStyle = grad; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#A3E635"; ctx.lineWidth = 4; ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      ctx.fillStyle = "#FFFFFF"; ctx.font = "bold 40px sans-serif"; ctx.textAlign = "center"; ctx.fillText("TUNGGAL PAITO", canvas.width / 2, 92);
      const predTitleText = (document.getElementById("predTitle")?.textContent || "").replace(/^Prediksi\s+/i, "").trim();
      ctx.fillStyle = "#A3E635"; ctx.font = "bold 24px sans-serif";
      ctx.fillText(predTitleText ? predTitleText.toUpperCase() : `${name.toUpperCase()} • ${currentPrediction.tanggal}`, canvas.width / 2, 132);

      drawRoundRect(ctx, 70, 175, 320, 130, 14); ctx.fillStyle = "#FFFFFF"; ctx.fill();
      ctx.fillStyle = "#7A1228"; ctx.font = "bold 18px sans-serif"; ctx.fillText("KEPALA", 230, 215); ctx.font = "bold 48px sans-serif"; ctx.fillText(currentPrediction.kepala, 230, 275);

      drawRoundRect(ctx, 430, 175, 320, 130, 14); ctx.fillStyle = "#FFFFFF"; ctx.fill();
      ctx.fillStyle = "#7A1228"; ctx.font = "bold 18px sans-serif"; ctx.fillText("EKOR", 590, 215); ctx.font = "bold 48px sans-serif"; ctx.fillText(currentPrediction.ekor, 590, 275);

      drawRoundRect(ctx, 70, 330, 680, 110, 14); ctx.fillStyle = "#ECFCCB"; ctx.fill(); ctx.strokeStyle = "#84CC16"; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = "#4A0A18"; ctx.font = "bold 18px sans-serif"; ctx.fillText("ANGKA MAIN", canvas.width / 2, 368); ctx.font = "bold 44px sans-serif"; ctx.fillText(currentPrediction.am.split("").join("  "), canvas.width / 2, 418);

      drawRoundRect(ctx, 70, 465, 680, 110, 14); ctx.fillStyle = "#4A0A18"; ctx.fill(); ctx.strokeStyle = "#A3E635"; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = "#A3E635"; ctx.font = "bold 18px sans-serif"; ctx.fillText("BBFS 6 DIGIT", canvas.width / 2, 502); ctx.fillStyle = "#FFFFFF"; ctx.font = "bold 44px sans-serif"; ctx.fillText(currentPrediction.bbfs.split("").join(" • "), canvas.width / 2, 554);

      ctx.fillStyle = "#FFFFFF"; ctx.font = "bold 18px sans-serif"; ctx.fillText(`LINE 2D AKURASI JP ${currentPrediction.jpPercent}% ${currentPrediction.trend}`, canvas.width / 2, 622);

      const pills = currentPrediction.lines2d.slice(0, 10);
      const cols = 5, pillW = 92, pillH = 44, pillGapX = 16, pillGapY = 16, startY = 642;
      pills.forEach((num, idx) => {
        const row = Math.floor(idx / cols), col = idx % cols;
        const itemsInRow = Math.min(cols, pills.length - row * cols);
        const rowWidth = itemsInRow * pillW + (itemsInRow - 1) * pillGapX;
        const px = (canvas.width - rowWidth) / 2 + col * (pillW + pillGapX);
        const py = startY + row * (pillH + pillGapY);
        drawRoundRect(ctx, px, py, pillW, pillH, 22); ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.strokeStyle = "#A3E635"; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#7A1228"; ctx.font = "bold 24px sans-serif"; ctx.fillText(num, px + pillW / 2, py + 30);
      });

      ctx.fillStyle = "rgba(255, 255, 255, 0.85)"; ctx.font = "16px sans-serif"; ctx.fillText(`© ${new Date().getFullYear()} TUNGGAL PAITO`, canvas.width / 2, 795);

      const link = document.createElement("a");
      link.download = `tunggal-paito-${slug}-${currentPrediction.tanggal}.png`;
      link.href = canvas.toDataURL("image/png");
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
    });

    document.addEventListener("contextmenu", e => e.preventDefault());
    document.addEventListener("copy", e => e.preventDefault());
    document.addEventListener("cut", e => e.preventDefault());
    document.addEventListener("selectstart", e => e.preventDefault());
    document.addEventListener("dragstart", e => e.preventDefault());
    document.addEventListener("keydown", e => {
      const k = e.key.toLowerCase();
      if (e.key === "F12" || (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(k)) || (e.ctrlKey && ["u", "s", "c", "a", "p"].includes(k))) {
        e.preventDefault(); return false;
      }
    });

    loadMainMarket();
    loadAllNavAccuracies();
  };
})(window);
