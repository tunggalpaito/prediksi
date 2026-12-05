import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, query, orderByChild, limitToLast, onValue } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const LAST_DAYS_LIMIT = 7;
const FIREBASE_LIMIT_COUNT = 21;
const CACHE_BUILD_VERSION = "v61_hongkongpools_macau_jitu_inline_dl_fast";
window.TP_CACHE_BUILD_VERSION = CACHE_BUILD_VERSION;

const FIREBASE_DATA_HK_PATH = "live/data-hk";
const FIREBASE_BO_PATH = "live/bo-rekomendasi";
const FIREBASE_WA_PATH = "live/wa";

const CACHE_KEYS = {
  hk: `tp_cache_${CACHE_BUILD_VERSION}_data_hk`,
  bo: `tp_cache_${CACHE_BUILD_VERSION}_bo_link`,
  wa: `tp_cache_${CACHE_BUILD_VERSION}_wa_num`
};

const yearEl = document.getElementById("auto-year");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

// =========================================================================
// RUMUS COLOK MACAU & COLOK JITU HONGKONG (AS & KOP MANDIRI PER BARIS)
// =========================================================================
const RUMUS_HK_CONFIG = {
  markedDigits: [],
  markedPairs: [],
  macau: {
    weights: {
      hot: 34,
      cb: 30,
      am: 24,
      ak: 22,
      bbfs8: 16,
      weakPenalty: -65
    },
    fallbackSteps: [3, 6, 8]
  },
  jitu: {
    asSeed: function(ctx) {
      return (ctx.as * 3 + ctx.teysen[ctx.as] + ctx.indeks[ctx.kop] + ctx.mb[ctx.ek]) % 10;
    },
    asSteps: [2, 5, 7],
    kopSeed: function(ctx) {
      return (ctx.kop * 3 + ctx.ml[ctx.kop] + ctx.mb[ctx.as] + ctx.teysen[ctx.kep]) % 10;
    },
    kopSteps: [2, 4, 6],
    kepSeed: function(ctx) { return (ctx.kep + ctx.teysen[ctx.as] + ctx.indeks[ctx.ek]) % 10; },
    kepBbfsSteps: [0, 2, 5],
    ekSeed: function(ctx) {
      return (ctx.ek * 3 + ctx.mb[ctx.kop] + ctx.ml[ctx.as] + ctx.teysen[ctx.kep]) % 10;
    },
    ekBbfsSteps: [0, 1, 4]
  }
};

function mod10(n) {
  return ((Number(n) % 10) + 10) % 10;
}

function getRowLocalPhase(ctx) {
  return mod10(ctx.as + ctx.kop * 2 + ctx.kep * 3 + ctx.ek * 4);
}

function formatMarkedDigits(strVal, markedSet) {
  const s = String(strVal || "");
  if (!markedSet || markedSet.size === 0) return s;
  return s.split("").map(function(ch) {
    return markedSet.has(ch) ? `<span class="rumus-marked">${ch}</span>` : ch;
  }).join("");
}

function buildColokMacau(ctx) {
  const cfg = RUMUS_HK_CONFIG.macau;
  const w = cfg.weights;
  const rowPhase = getRowLocalPhase(ctx);

  const weakSet = new Set((ctx.angkaLemah || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; }));
  const cbSet = new Set((String(ctx.cb || "").match(/\d/g) || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; }));
  const hotSet = new Set((ctx.hotArr || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; }));
  const amSet = new Set((ctx.am || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; }));
  const akSet = new Set((ctx.angkaKuat || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; }));
  const bbfsArr = (ctx.bbfs8 || []).map(Number).filter(function(n) { return n >= 0 && n <= 9; });
  const bbfsSet = new Set(bbfsArr);

  const pullA = mod10(ctx.teysen[ctx.ek] + ctx.indeks[ctx.as] + rowPhase);
  const pullB = mod10(ctx.mb[ctx.kop] + ctx.ml[ctx.kep] + (rowPhase * 2));
  const pullC = mod10(ctx.teysen[ctx.kop] + ctx.indeks[ctx.ek] + (rowPhase * 3));
  const pullD = mod10(ctx.mb[ctx.ek] + ctx.ml[ctx.as] + ctx.kop + rowPhase);

  const candidatePool = [...new Set([
    ...akSet,
    ...cbSet,
    ...amSet,
    ...hotSet,
    pullA,
    pullB,
    pullC,
    pullD,
    ...bbfsArr,
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9
  ])];

  function digitScore(d) {
    let s = 0;
    if (hotSet.has(d)) s += w.hot;
    if (cbSet.has(d)) s += w.cb;
    if (amSet.has(d)) s += w.am;
    if (akSet.has(d)) s += w.ak;
    if (bbfsSet.has(d)) s += w.bbfs8;
    if (d === pullA || d === pullB || d === pullC || d === pullD) s += 14;
    if (weakSet.has(d)) s += w.weakPenalty;
    return s;
  }

  const rotatedPool = candidatePool.map(function(d, idx) {
    return { d: d, rot: (idx + rowPhase) % candidatePool.length };
  });

  const rankedDigits = rotatedPool.slice().sort(function(itemA, itemB) {
    const diff = digitScore(itemB.d) - digitScore(itemA.d);
    return diff !== 0 ? diff : itemA.rot - itemB.rot;
  }).map(function(item) { return item.d; });

  const pairs = [];
  const usedPairs = new Set();

  function addPair(a, b) {
    if (pairs.length >= 3) return;
    const x = mod10(a);
    const y = mod10(b);
    if (x === y) return;
    const keyExact = `${x}${y}`;
    const keyReverse = `${y}${x}`;
    if (usedPairs.has(keyExact) || usedPairs.has(keyReverse)) return;
    usedPairs.add(keyExact);
    pairs.push(keyExact);
  }

  const d1First = !weakSet.has(pullA) ? pullA : rankedDigits[0];
  const d1Second = rankedDigits.find(function(d) { return d !== d1First && !weakSet.has(d); }) ?? rankedDigits[1];
  addPair(d1First, d1Second);

  const d2First = (!weakSet.has(pullB) && pullB !== d1First && pullB !== d1Second)
    ? pullB
    : (rankedDigits.find(function(d) { return d !== d1First && d !== d1Second && !weakSet.has(d); }) ?? rankedDigits[2]);
  const d2Second = rankedDigits.find(function(d) {
    return d !== d2First && d !== d1First && !weakSet.has(d);
  }) ?? mod10(d2First + cfg.fallbackSteps[0]);
  addPair(d2First, d2Second);

  const d3First = (!weakSet.has(pullC) && pullC !== d1First && pullC !== d2First)
    ? pullC
    : ((!weakSet.has(pullD) && pullD !== d1First && pullD !== d2First)
      ? pullD
      : (rankedDigits.find(function(d) { return !weakSet.has(d) && d !== d1First && d !== d2First; }) ?? rankedDigits[3]));
  const d3Second = rankedDigits.find(function(d) {
    return d !== d3First && !weakSet.has(d);
  }) ?? mod10(d3First + cfg.fallbackSteps[1]);
  addPair(d3First, d3Second);

  for (let i = 0; i < rankedDigits.length && pairs.length < 3; i++) {
    for (let j = i + 1; j < rankedDigits.length && pairs.length < 3; j++) {
      addPair(rankedDigits[i], rankedDigits[j]);
    }
  }

  const markedDigitsSet = new Set((RUMUS_HK_CONFIG.markedDigits || []).map(String));
  const markedPairsSet = new Set((RUMUS_HK_CONFIG.markedPairs || []).map(String));

  const htmlParts = pairs.map(function(pair) {
    const pairMarked = markedPairsSet.has(pair);
    return pair.split("").map(function(ch) {
      return (pairMarked || markedDigitsSet.has(ch)) ? `<span class="rumus-marked">${ch}</span>` : ch;
    }).join("");
  });

  return {
    pairs: pairs,
    plainText: pairs.join(" "),
    htmlText: htmlParts.join(" ")
  };
}

function rankIndependentPositionCandidates(rawList, weakSet, anchorDigit, rowPhase) {
  const localPhase = mod10(rowPhase || 0);
  const anchor = mod10(anchorDigit);
  const unique = [...new Set(rawList.map(mod10))];
  for (let i = 0; i <= 9 && unique.length < 8; i++) {
    const cand = mod10(anchor + i + localPhase);
    if (!unique.includes(cand)) unique.push(cand);
  }

  unique.sort(function(a, b) {
    const scoreA =
      (weakSet.has(a) ? -80 : 25) +
      (a === anchor ? 15 : 0) +
      (10 - Math.min(Math.abs(a - anchor), 10 - Math.abs(a - anchor)));
    const scoreB =
      (weakSet.has(b) ? -80 : 25) +
      (b === anchor ? 15 : 0) +
      (10 - Math.min(Math.abs(b - anchor), 10 - Math.abs(b - anchor)));
    if (scoreB !== scoreA) return scoreB - scoreA;
    return rawList.indexOf(a) - rawList.indexOf(b);
  });

  return unique.slice(0, 4);
}

function rankJituCandidates(rawList, weakSet, amSet, akSet, bbfsSet, hotSet, rowPhase) {
  const localPhase = mod10(rowPhase || 0);
  const unique = [...new Set(rawList.map(mod10))];
  for (let i = 0; i <= 9 && unique.length < 8; i++) {
    const cand = mod10(i + localPhase);
    if (!unique.includes(cand)) unique.push(cand);
  }

  unique.sort(function(a, b) {
    const scoreA =
      (weakSet.has(a) ? -65 : 20) +
      (hotSet && hotSet.has(a) ? 16 : 0) +
      (bbfsSet.has(a) ? 14 : 0) +
      (amSet.has(a) ? 12 : 0) +
      (akSet.has(a) ? 12 : 0);
    const scoreB =
      (weakSet.has(b) ? -65 : 20) +
      (hotSet && hotSet.has(b) ? 16 : 0) +
      (bbfsSet.has(b) ? 14 : 0) +
      (amSet.has(b) ? 12 : 0) +
      (akSet.has(b) ? 12 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return rawList.indexOf(a) - rawList.indexOf(b);
  });

  return unique.slice(0, 4);
}

function buildColokJitu(ctx) {
  const cfg = RUMUS_HK_CONFIG.jitu;
  const markedDigitsSet = new Set((RUMUS_HK_CONFIG.markedDigits || []).map(String));
  const weakSet = new Set((ctx.angkaLemah || []).map(Number));
  const amSet = new Set((ctx.am || []).map(Number));
  const akSet = new Set((ctx.angkaKuat || []).map(Number));
  const bbfsSet = new Set((ctx.bbfs8 || []).map(Number));
  const hotSet = new Set((ctx.hotArr || []).map(Number));
  const len = ctx.bbfs8.length;
  const rowPhase = getRowLocalPhase(ctx);

  const asSeed = mod10(cfg.asSeed(ctx));
  const asRaw = [
    ctx.as,
    asSeed,
    ctx.teysen[ctx.as],
    ctx.indeks[ctx.as],
    ctx.mb[mod10(ctx.as + ctx.kop)],
    ctx.ml[mod10(asSeed + cfg.asSteps[0])],
    mod10(asSeed + cfg.asSteps[1]),
    mod10(ctx.as + cfg.asSteps[2])
  ];
  const cjAsArr = rankIndependentPositionCandidates(asRaw, weakSet, asSeed, rowPhase);

  const kopSeed = mod10(cfg.kopSeed(ctx));
  const kopRaw = [
    ctx.kop,
    kopSeed,
    ctx.ml[ctx.kop],
    ctx.indeks[ctx.kop],
    ctx.teysen[mod10(ctx.kop + ctx.ek)],
    ctx.mb[mod10(kopSeed + cfg.kopSteps[0])],
    mod10(kopSeed + cfg.kopSteps[1]),
    mod10(ctx.kop + cfg.kopSteps[2])
  ];
  const cjKopArr = rankIndependentPositionCandidates(kopRaw, weakSet, kopSeed, rowPhase);

  const kepSeed = mod10(cfg.kepSeed(ctx));
  const kepRaw = [
    kepSeed,
    ...cfg.kepBbfsSteps.map(function(step) { return ctx.bbfs8[(ctx.kep + step) % len]; }),
    ctx.indeks[kepSeed]
  ];
  const cjKepArr = rankJituCandidates(kepRaw, weakSet, amSet, akSet, bbfsSet, hotSet, rowPhase);

  const ekSeed = mod10(cfg.ekSeed(ctx));
  const ekRaw = [
    ekSeed,
    ...cfg.ekBbfsSteps.map(function(step) { return ctx.bbfs8[(ctx.ek + step + rowPhase) % len]; }),
    ctx.teysen[mod10(ekSeed + ctx.kop)],
    ctx.indeks[ekSeed],
    ctx.ml[mod10(ekSeed + ctx.as)]
  ];
  const cjEkArr = rankJituCandidates(ekRaw, weakSet, amSet, akSet, bbfsSet, hotSet, rowPhase);

  const asStr = cjAsArr.join("");
  const kopStr = cjKopArr.join("");
  const kepStr = cjKepArr.join("");
  const ekStr = cjEkArr.join("");

  return {
    asStr: asStr,
    kopStr: kopStr,
    kepStr: kepStr,
    ekStr: ekStr,
    asHtml: formatMarkedDigits(asStr, markedDigitsSet),
    kopHtml: formatMarkedDigits(kopStr, markedDigitsSet),
    kepHtml: formatMarkedDigits(kepStr, markedDigitsSet),
    ekHtml: formatMarkedDigits(ekStr, markedDigitsSet)
  };
}

const FIREBASE_DB_URL = window.TP_FIREBASE_DB_URL || "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/";
const app = initializeApp({ databaseURL: FIREBASE_DB_URL });
const db = getDatabase(app);

const PASARAN_LABEL = "PREDIKSI HONGKONG POOLS";
const HARI_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const HARI_LIBUR = new Set();
const BULAN_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

const SIKLUS_SHIO = [
  "Tikus", "Babi", "Anjing", "Ayam", "Monyet", "Kambing",
  "Kuda", "Ular", "Naga", "Kelinci", "Macan", "Kerbau"
];

function readCache(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeCache(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

function getShioMapByYear(targetYear) {
  const year = Number(targetYear) || new Date().getFullYear();
  const baseYear = 2026;
  const baseIndex = 6;
  const diff = year - baseYear;
  const startIndex = (((baseIndex - diff) % 12) + 12) % 12;

  const map = {};
  for (let i = 1; i <= 12; i++) {
    map[i] = SIKLUS_SHIO[(startIndex + (i - 1)) % 12];
  }
  return map;
}

function getShioFrom2D(num2dStr, targetYear) {
  const shioMap = getShioMapByYear(targetYear);
  const val = parseInt(num2dStr, 10);
  if (isNaN(val)) return { nomor: 1, nama: shioMap[1], shioMap: shioMap };
  const shioNum = val === 0 ? 4 : ((val - 1) % 12) + 1;
  return {
    nomor: shioNum,
    nama: shioMap[shioNum],
    shioMap: shioMap
  };
}

function parseDateKey(dateStr) {
  if (!dateStr) return null;
  const clean = String(dateStr).trim();
  let d, m, y;

  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(clean)) {
    const parts = clean.split(/[-/]/);
    d = Number(parts[0]);
    m = Number(parts[1]) - 1;
    y = Number(parts[2]);
  } else if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(clean)) {
    const parts = clean.split(/[-/]/);
    y = Number(parts[0]);
    m = Number(parts[1]) - 1;
    d = Number(parts[2]);
  } else {
    return null;
  }

  const dt = new Date(y, m, d, 12, 0, 0, 0);
  if (
    isNaN(dt.getTime()) ||
    dt.getFullYear() !== y ||
    dt.getMonth() !== m ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatTanggalTanpaKurung(dateObj) {
  const hari = HARI_ID[dateObj.getDay()];
  const tgl = String(dateObj.getDate()).padStart(2, "0");
  const bulan = BULAN_ID[dateObj.getMonth()];
  const tahun = dateObj.getFullYear();
  return `${hari}, ${tgl} ${bulan} ${tahun}`;
}

function hitungJadwalBerikutnya(baseDateObj) {
  const nextDraw = new Date(baseDateObj.getTime());
  nextDraw.setDate(nextDraw.getDate() + 1);

  while (HARI_LIBUR.has(nextDraw.getDay())) {
    nextDraw.setDate(nextDraw.getDate() + 1);
  }

  return nextDraw;
}

let lastRenderedDateHeaderKey = "";

function updateJudulPrediksiHk(latestDateObj) {
  const baseDate = latestDateObj instanceof Date && !isNaN(latestDateObj.getTime())
    ? latestDateObj
    : new Date();

  const nextDraw = hitungJadwalBerikutnya(baseDate);
  const labelJadwal = formatTanggalTanpaKurung(nextDraw);
  const headerKey = `${labelJadwal}|${baseDate.getTime()}`;

  if (headerKey === lastRenderedDateHeaderKey) return;
  lastRenderedDateHeaderKey = headerKey;

  const titleEl = document.getElementById("main-title");
  if (titleEl) {
    titleEl.innerHTML = `${PASARAN_LABEL}<br><span class="pred-date-sub" id="pred-date-sub">${labelJadwal}</span>`;
  }

  document.querySelectorAll("[data-sync-date='true']").forEach(function(el) {
    el.textContent = `${labelJadwal} • TUNGGAL PAITO`;
  });

  document.title = `Prediksi & Analisa Hongkong Pools ${labelJadwal} - Tunggal Paito`;
}

function extract4DResults(rawValue) {
  if (rawValue === null || rawValue === undefined) return [];
  if (typeof rawValue === "object" && !Array.isArray(rawValue)) {
    const vals = Object.values(rawValue);
    return vals.flatMap(extract4DResults);
  }

  const str = String(rawValue).trim();
  if (!str) return [];

  if (str.includes(",")) {
    return str
      .split(",")
      .map(function(s) { return s.trim().split(":")[0].trim(); })
      .filter(function(s) {
        const digits = s.replace(/\D/g, "");
        return digits.length >= 4 && !/^(x|o|-)4$/i.test(s);
      })
      .map(function(s) { return s.replace(/\D/g, "").slice(-4); });
  }

  const cleanHead = str.split(":")[0].trim();
  const digitsOnly = cleanHead.replace(/\D/g, "");
  if (digitsOnly.length >= 4) {
    return [digitsOnly.slice(-4)];
  }

  return [];
}

function pilihDariBBFS(kandidatArr, bbfsArr, jumlahTarget, reverseFallback) {
  const hasil = [];
  const sumber = Array.isArray(bbfsArr) ? bbfsArr : [];

  for (let i = 0; i < kandidatArr.length && hasil.length < jumlahTarget; i++) {
    const d = kandidatArr[i];
    if (typeof d === "number" && d >= 0 && d <= 9 && sumber.includes(d) && !hasil.includes(d)) {
      hasil.push(d);
    }
  }

  if (reverseFallback) {
    for (let i = sumber.length - 1; i >= 0 && hasil.length < jumlahTarget; i--) {
      if (!hasil.includes(sumber[i])) hasil.push(sumber[i]);
    }
  } else {
    for (let i = 0; i < sumber.length && hasil.length < jumlahTarget; i++) {
      if (!hasil.includes(sumber[i])) hasil.push(sumber[i]);
    }
  }

  for (let i = 0; i <= 9 && hasil.length < jumlahTarget; i++) {
    if (!hasil.includes(i)) hasil.push(i);
  }

  return hasil.slice(0, jumlahTarget);
}

function buildLine2DHkHotBBFSAmAk(hot2DArr, bbfs8Arr, amArr, akArr, lemah2DArr) {
  const bbfsDigits = [...new Set((bbfs8Arr || []).map(Number).filter(function(n) { return !Number.isNaN(n) && n >= 0 && n <= 9; }))];
  const bbfsSet = new Set(bbfsDigits);
  const hotDigits = [...new Set((hot2DArr || []).map(Number).filter(function(n) { return !Number.isNaN(n) && n >= 0 && n <= 9; }))];
  const amSet = new Set((amArr || []).map(Number).filter(function(n) { return !Number.isNaN(n); }));
  const akSet = new Set((akArr || []).map(Number).filter(function(n) { return !Number.isNaN(n); }));
  const lemahSet = new Set((lemah2DArr || []).map(Number).filter(function(n) { return !Number.isNaN(n); }));

  function lolosBBFSdanBuangOff(pair2D) {
    const d1 = Number(pair2D[0]);
    const d2 = Number(pair2D[1]);
    if (d1 === d2) return false;
    if (!bbfsSet.has(d1) || !bbfsSet.has(d2)) return false;
    if (lemahSet.has(d1) || lemahSet.has(d2)) return false;
    return true;
  }

  const kandidatHotBB = [];
  hotDigits.forEach(function(h) {
    bbfsDigits.forEach(function(b) {
      if (h !== b) {
        const p1 = `${h}${b}`;
        const p2 = `${b}${h}`;
        if (!kandidatHotBB.includes(p1)) kandidatHotBB.push(p1);
        if (!kandidatHotBB.includes(p2)) kandidatHotBB.push(p2);
      }
    });
  });

  const kandidatBBFS = [];
  bbfsDigits.forEach(function(d1) {
    bbfsDigits.forEach(function(d2) {
      if (d1 !== d2) {
        const p = `${d1}${d2}`;
        if (!kandidatBBFS.includes(p)) kandidatBBFS.push(p);
      }
    });
  });

  const poolValid = [
    ...kandidatHotBB.filter(lolosBBFSdanBuangOff),
    ...kandidatBBFS.filter(function(p) { return !kandidatHotBB.includes(p) && lolosBBFSdanBuangOff(p); })
  ];

  function hitungSkor(pair2D) {
    const d1 = Number(pair2D[0]);
    const d2 = Number(pair2D[1]);
    const dariHot = kandidatHotBB.includes(pair2D);
    const adaAM = amSet.has(d1) || amSet.has(d2);
    const adaAK = akSet.has(d1) || akSet.has(d2);
    const keduaKuat = (amSet.has(d1) || akSet.has(d1)) && (amSet.has(d2) || akSet.has(d2));

    let skor = 0;
    if (dariHot) skor += 100;
    if (adaAM && adaAK) skor += 40;
    else if (adaAM || adaAK) skor += 20;
    if (keduaKuat) skor += 10;
    return skor;
  }

  const prioritasAmAk = poolValid.filter(function(pair2D) {
    const d1 = Number(pair2D[0]);
    const d2 = Number(pair2D[1]);
    return amSet.has(d1) || amSet.has(d2) || akSet.has(d1) || akSet.has(d2);
  });

  const sisaValid = poolValid.filter(function(p) {
    return !prioritasAmAk.includes(p);
  });

  const terurut = [...prioritasAmAk, ...sisaValid].sort(function(a, b) {
    return hitungSkor(b) - hitungSkor(a);
  });

  const hasil = [];
  terurut.forEach(function(pair2D) {
    if (hasil.length < 8 && !hasil.includes(pair2D)) {
      hasil.push(pair2D);
    }
  });

  return hasil.slice(0, 8);
}

function hitungAnalisa4D(resNum, drawYear) {
  const activeYear = Number(drawYear) || new Date().getFullYear();
  const as = parseInt(resNum[0], 10);
  const kop = parseInt(resNum[1], 10);
  const kep = parseInt(resNum[2], 10);
  const ek = parseInt(resNum[3], 10);

  const mb = [8, 7, 6, 9, 5, 4, 2, 1, 0, 3];
  const ml = [1, 0, 5, 8, 7, 2, 9, 4, 3, 6];
  const teysen = [7, 4, 9, 6, 1, 8, 3, 0, 5, 2];
  const indeks = [5, 6, 7, 8, 9, 0, 1, 2, 3, 4];

  const angka2DDepan = as * 10 + kop;
  const angka2DTengah = kop * 10 + kep;
  const angka2DBelakang = kep * 10 + ek;
  const selisihUtuh = Math.abs(angka2DDepan - angka2DBelakang) % 10;
  const ekorSelisihUtuh = Math.abs(angka2DTengah - angka2DBelakang) % 10;
  const bbfsRaw = [
    angka2DDepan % 10,
    angka2DBelakang % 10,
    selisihUtuh,
    ekorSelisihUtuh,
    teysen[angka2DDepan % 10],
    indeks[angka2DBelakang % 10],
    mb[selisihUtuh],
    ml[ekorSelisihUtuh]
  ];
  const bbfs8 = [...new Set(bbfsRaw)];
  for (let i = 0; i <= 9 && bbfs8.length < 8; i++) {
    if (!bbfs8.includes(i)) bbfs8.push(i);
  }

  const am = pilihDariBBFS([bbfs8[0], bbfs8[2], bbfs8[5], bbfs8[7]], bbfs8, 4, false);
  const akB2 = Math.abs((mb[ek] * mb[ek]) - (mb[as] * mb[as])) % 10;
  const angkaKuat = pilihDariBBFS([akB2, (akB2 + 2) % 10, (akB2 + 8) % 10, teysen[akB2]], bbfs8, 4, false);

  const cb1Kandidat = (ek + 3) % 10;
  const cb2Kandidat = (kep + 7) % 10;
  const cbArr = pilihDariBBFS([cb1Kandidat, cb2Kandidat, mb[cb1Kandidat], ml[cb2Kandidat]], bbfs8, 2, true);
  const cb = `${cbArr[0]}/${cbArr[1]}`;

  const selMLAK_70 = Math.abs(ml[as] - ml[kep]);
  const jmlIndKE_70 = (indeks[kop] + indeks[ek]) % 10;
  const lemahRaw = [selMLAK_70, jmlIndKE_70 === selMLAK_70 ? teysen[selMLAK_70] : jmlIndKE_70];
  const angkaLemah = [...new Set(lemahRaw)];
  for (let i = 0; i <= 9 && angkaLemah.length < 2; i++) {
    if (!angkaLemah.includes(i)) angkaLemah.push(i);
  }

  const selUtuh29 = Math.abs((as * 10 + kop) - (kep * 10 + ek));
  const mandiri29 = (((Math.floor(selUtuh29 / 10) + (selUtuh29 % 10)) - 1) % 9 + 1) % 10;

  const kuatAM = pilihDariBBFS([...am], bbfs8, 1, false)[0];
  const kuatMandiri = pilihDariBBFS([mandiri29, indeks[mandiri29]], bbfs8.filter(function(d) { return d !== kuatAM; }), 1, false)[0];

  const hotSisaArr = [kuatAM, kuatMandiri !== undefined ? kuatMandiri : bbfs8.find(function(d) { return d !== kuatAM; })];
  const hotSisaStr = `${hotSisaArr[0]}${hotSisaArr[1]}`;

  const ctx = {
    as: as,
    kop: kop,
    kep: kep,
    ek: ek,
    am: am,
    angkaKuat: angkaKuat,
    angkaLemah: angkaLemah,
    cb: cb,
    bbfs8: bbfs8,
    hotArr: hotSisaArr,
    mb: mb,
    ml: ml,
    teysen: teysen,
    indeks: indeks
  };

  const macauObj = buildColokMacau(ctx);
  const jituObj = buildColokJitu(ctx);

  const shioResultObj = getShioFrom2D(resNum.slice(-2), activeYear);
  const shioMap = (shioResultObj && shioResultObj.shioMap) || {};
  const shioFallback = ['Tikus', 'Kerbau', 'Macan', 'Kelinci', 'Naga', 'Ular', 'Kuda', 'Kambing', 'Monyet', 'Ayam', 'Anjing', 'Babi'];
  const safeBbfs = Array.isArray(bbfs8) && bbfs8.length ? bbfs8 : [0, 1, 2, 3, 4, 5, 6, 7];

  const predShioNums = (function() {
    const akD = angkaKuat.map(function(x) { return ((Number(x) || 0) % 10 + 10) % 10; });
    const amD = am.map(function(x) { return ((Number(x) || 0) % 10 + 10) % 10; });
    const kGanjil = akD.filter(function(d) { return d % 2 === 1; });
    const mGenap = amD.filter(function(d) { return d % 2 === 0; });
    const k1 = kGanjil.length > 0 ? kGanjil[0] : (akD[0] !== undefined ? akD[0] : (kep % 10));
    const k2 = kGanjil.length > 1 ? kGanjil[1] : (akD[1] !== undefined ? akD[1] : (ek % 10));
    const e1 = mGenap.length > 0 ? mGenap[0] : (amD[0] !== undefined ? amD[0] : (ek % 10));
    const e2 = mGenap.length > 1 ? mGenap[1] : (amD[1] !== undefined ? amD[1] : (kep % 10));

    const angka2D = [
      k1 * 10 + e1,
      k2 * 10 + e2,
      k1 * 10 + e2,
      k2 * 10 + e1
    ];
    const kandidatShio = angka2D.map(function(d2) {
      const info = getShioFrom2D(String(d2).padStart(2, '0'), activeYear);
      const rawNum = info && typeof info.shioNumber === 'number' ? info.shioNumber : (((d2 - 1) % 12) + 12) % 12 + 1;
      return ((rawNum - 1) % 12 + 12) % 12 + 1;
    });

    const hasil = [];
    kandidatShio.forEach(function(n) {
      if (safeBbfs.includes(n % 10) && !hasil.includes(n) && hasil.length < 4) hasil.push(n);
    });
    kandidatShio.forEach(function(n) {
      if (!hasil.includes(n) && hasil.length < 4) hasil.push(n);
    });
    for (let step = 1; hasil.length < 4; step++) {
      const alt = (((k1 * 10 + e1 + step * 3) % 12) + 12) % 12 + 1;
      if (!hasil.includes(alt)) hasil.push(alt);
    }
    return hasil.slice(0, 4);
  })();

  const predShioNames = predShioNums.map(function(n) {
    return shioMap[n] || shioFallback[(n - 1) % 12];
  });

  const line2D8 = buildLine2DHkHotBBFSAmAk(
    hotSisaArr,
    bbfs8,
    am,
    angkaKuat,
    angkaLemah
  );

  return {
    am: am.join(""),
    angkaKuat: angkaKuat.join(""),
    cb: cb,
    angkaLemah: angkaLemah.join(""),
    bbfs8Arr: bbfs8,
    bbfs8Str: bbfs8.join(""),
    hotSisaArr: hotSisaArr,
    hotSisaStr: hotSisaStr,
    colokMacauPairs: macauObj.pairs,
    colokMacauStr: macauObj.plainText,
    colokMacauHtml: macauObj.htmlText,
    cjAs: jituObj.asStr,
    cjKop: jituObj.kopStr,
    cjKep: jituObj.kepStr,
    cjEk: jituObj.ekStr,
    cjAsHtml: jituObj.asHtml,
    cjKopHtml: jituObj.kopHtml,
    cjKepHtml: jituObj.kepHtml,
    cjEkHtml: jituObj.ekHtml,
    shioResult: shioResultObj.nama,
    predShioNames: predShioNames,
    line2D8: line2D8
  };
}

let lastRenderedDataSignature = "";
let renderRafId = null;

function renderHkPredictions(data) {
  const summaryContainer = document.getElementById("latest-summary-cards");
  const tableContainer = document.getElementById("analisa-summary-container");
  const macauContainer = document.getElementById("macau-summary-container");
  const jituContainer = document.getElementById("jitu-summary-container");
  const hot2dContainer = document.getElementById("hot2d-summary-container");
  const shioContainer = document.getElementById("shio-summary-container");
  const line2dContainer = document.getElementById("line2d-summary-container");
  const trekContainer = document.getElementById("result-7rows-container");

  if (!data || typeof data !== "object") {
    updateJudulPrediksiHk(null);
    return;
  }

  const validKeyItems = Object.keys(data)
    .map(function(dateStr) {
      const dt = parseDateKey(dateStr);
      return dt ? { dateStr: dateStr, dateObj: dt, ts: dt.getTime() } : null;
    })
    .filter(Boolean)
    .sort(function(a, b) {
      if (a.ts !== b.ts) return a.ts - b.ts;
      return a.dateStr.localeCompare(b.dateStr);
    });

  if (validKeyItems.length === 0) {
    updateJudulPrediksiHk(null);
    return;
  }

  const allEntries = [];
  let latestDateObj = null;

  validKeyItems.forEach(function(entry) {
    const list4d = extract4DResults(data[entry.dateStr]);
    if (list4d.length > 0) {
      latestDateObj = entry.dateObj;
    }
    const entryYear = entry.dateObj.getFullYear();
    list4d.forEach(function(val4d, idx) {
      allEntries.push({
        label: list4d.length > 1 ? `${entry.dateStr} #${idx + 1}` : entry.dateStr,
        resNum: val4d,
        year: entryYear,
        ts: entry.ts
      });
    });
  });

  updateJudulPrediksiHk(latestDateObj);

  if (allEntries.length === 0) return;

  const last7Entries = allEntries.slice(-LAST_DAYS_LIMIT);
  const signature = last7Entries.map(function(e) { return `${e.label}:${e.resNum}:${e.year}`; }).join("|");
  if (signature === lastRenderedDataSignature) return;
  lastRenderedDataSignature = signature;

  const latestItem = last7Entries[last7Entries.length - 1];
  const latestAnalisa = hitungAnalisa4D(latestItem.resNum, latestItem.year);

  let tableRows = "";
  let macauRows = "";
  let jituRows = "";
  let hot2dRows = "";
  let shioRows = "";
  let line2dRows = "";
  let trekRowsHtml = "";

  last7Entries.forEach(function(item, idx) {
    const a = hitungAnalisa4D(item.resNum, item.year);
    const isLatest = idx === last7Entries.length - 1;
    const rowCls = isLatest ? "row-latest" : "";

    const globalIdx = allEntries.length - last7Entries.length + idx;
    const nextEntry = globalIdx + 1 < allEntries.length ? allEntries[globalIdx + 1] : null;
    const nextRes = nextEntry ? nextEntry.resNum : null;
    const nextAs = nextRes ? nextRes[0] : null;
    const nextKop = nextRes ? nextRes[1] : null;
    const nextKep = nextRes ? nextRes[2] : null;
    const nextEk = nextRes ? nextRes[3] : null;
    const next2D = nextRes ? nextRes.slice(-2) : null;

    tableRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td class="mono" style="color:#16ff6e;font-weight:900;">${a.am}</td>
        <td class="mono" style="color:#38bdf8;font-weight:900;">${a.angkaKuat}</td>
        <td class="mono" style="color:#d946ef;font-weight:900;">${a.cb}</td>
        <td class="mono" style="color:#ff2a55;font-weight:900;">${a.angkaLemah}</td>
      </tr>
    `;

    let macauSts = `<span class="status-badge" style="color:#ffd60a;border:1px solid #800f2f;">?</span>`;
    if (nextRes) {
      const isMacauHit = a.colokMacauPairs.some(function(pair) {
        return nextRes.includes(pair[0]) && nextRes.includes(pair[1]);
      });
      macauSts = isMacauHit
        ? `<span class="status-badge" style="color:#39ff14;background:#052410;border:1px solid #16ff6e;">✔</span>`
        : `<span class="status-badge" style="color:#ff2a55;background:#29050f;border:1px solid #ff2a55;">✕</span>`;
    }
    macauRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td><span class="macau-line mono">${a.colokMacauHtml}</span></td>
        <td>${macauSts}</td>
      </tr>
    `;

    const asZonkCls = (nextRes && !a.cjAs.includes(nextAs)) ? " jitu-zonk" : "";
    const kopZonkCls = (nextRes && !a.cjKop.includes(nextKop)) ? " jitu-zonk" : "";
    const kepZonkCls = (nextRes && !a.cjKep.includes(nextKep)) ? " jitu-zonk" : "";
    const ekZonkCls = (nextRes && !a.cjEk.includes(nextEk)) ? " jitu-zonk" : "";

    jituRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td class="mono${asZonkCls}" style="color:#16ff6e;font-weight:900;">${a.cjAsHtml}</td>
        <td class="mono${kopZonkCls}" style="color:#38bdf8;font-weight:900;">${a.cjKopHtml}</td>
        <td class="mono${kepZonkCls}" style="color:#ffd60a;font-weight:900;">${a.cjKepHtml}</td>
        <td class="mono${ekZonkCls}" style="color:#d946ef;font-weight:900;">${a.cjEkHtml}</td>
      </tr>
    `;

    let hotStatus = `<span class="status-badge" style="color:#ffd60a;border:1px solid #800f2f;">?</span>`;
    let isHotHit = false;
    if (nextEntry) {
      const nextKepNum = Number(nextEntry.resNum[2]);
      const nextEkorNum = Number(nextEntry.resNum[3]);
      if (a.hotSisaArr.includes(nextKepNum) || a.hotSisaArr.includes(nextEkorNum)) {
        isHotHit = true;
        hotStatus = `<span class="status-badge" style="color:#39ff14;background:#052410;border:1px solid #16ff6e;">✔</span>`;
      } else {
        hotStatus = `<span class="status-badge" style="color:#ff2a55;background:#29050f;border:1px solid #ff2a55;">✕</span>`;
      }
    }

    hot2dRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td><span class="hot2d-badge mono ${isHotHit ? "hit" : ""}">${a.hotSisaStr}</span></td>
        <td>${hotStatus}</td>
      </tr>
    `;

    const nextShioName = nextEntry ? getShioFrom2D(nextEntry.resNum.slice(-2), nextEntry.year).nama : null;
    let shioStatus = `<span class="status-badge" style="color:#ffd60a;border:1px solid #800f2f;">?</span>`;
    if (nextShioName) {
      if (a.predShioNames.includes(nextShioName)) {
        shioStatus = `<span class="status-badge" style="color:#39ff14;background:#052410;border:1px solid #16ff6e;">✔</span>`;
      } else {
        shioStatus = `<span class="status-badge" style="color:#ff2a55;background:#29050f;border:1px solid #ff2a55;">✕</span>`;
      }
    }

    const chipsHtml = a.predShioNames.map(function(sName) {
      const isHit = nextShioName && sName === nextShioName;
      return `<span class="shio-chip ${isHit ? "hit" : ""}">${sName}</span>`;
    }).join("");

    shioRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td><span class="shio-res-badge">${a.shioResult}</span></td>
        <td><div class="shio-pred-list">${chipsHtml}</div></td>
        <td>${shioStatus}</td>
      </tr>
    `;

    let lineStatus = `<span class="status-badge" style="color:#ffd60a;border:1px solid #800f2f;">?</span>`;
    if (next2D) {
      if (a.line2D8.includes(next2D)) {
        lineStatus = `<span class="status-badge" style="color:#39ff14;background:#052410;border:1px solid #16ff6e;">✔</span>`;
      } else {
        lineStatus = `<span class="status-badge" style="color:#ff2a55;background:#29050f;border:1px solid #ff2a55;">✕</span>`;
      }
    }

    const lineChipsHtml = a.line2D8.map(function(l2d) {
      const isHit = next2D && l2d === next2D;
      return `<span class="line2d-chip mono ${isHit ? "hit" : ""}">${l2d}</span>`;
    }).join("");

    line2dRows += `
      <tr class="${rowCls}">
        <td class="mono" style="color:#ffd60a;font-weight:900;">${item.resNum}</td>
        <td><div class="line2d-grid">${lineChipsHtml}</div></td>
        <td>${lineStatus}</td>
      </tr>
    `;

    const bbfsStr = a.bbfs8Str;
    let statusBadge = `<span class="status-badge" style="color:#ffd60a;border:1px solid #800f2f;">?</span>`;
    if (nextEntry) {
      const nextKepNum = Number(nextEntry.resNum[2]);
      const nextEkorNum = Number(nextEntry.resNum[3]);
      if (a.bbfs8Arr.includes(nextKepNum) && a.bbfs8Arr.includes(nextEkorNum)) {
        statusBadge = `<span class="status-badge" style="color:#39ff14;background:#052410;border:1px solid #16ff6e;">✔</span>`;
      } else {
        statusBadge = `<span class="status-badge" style="color:#ff2a55;background:#29050f;border:1px solid #ff2a55;">✕</span>`;
      }
    }

    trekRowsHtml += `
      <div class="trek-row">
        <div class="trek-left mono">RESULT : <span>${item.resNum}</span></div>
        <div class="trek-right">
          <span class="bbfs-label">BBFS 8D:</span>
          <span class="bbfs-pill mono">${bbfsStr}</span>
          ${statusBadge}
        </div>
      </div>
    `;
  });

  if (renderRafId) cancelAnimationFrame(renderRafId);
  renderRafId = requestAnimationFrame(function() {
    if (summaryContainer) {
      summaryContainer.innerHTML = `
        <div class="pred-stat-card featured">
          <div class="pred-stat-label">BBFS 8 DIGIT HONGKONG POOLS</div>
          <div class="pred-stat-value mono">${latestAnalisa.bbfs8Str}</div>
        </div>
        <div class="pred-stat-card">
          <div class="pred-stat-label">Angka Main</div>
          <div class="pred-stat-value val-neon-emerald mono">${latestAnalisa.am}</div>
        </div>
        <div class="pred-stat-card">
          <div class="pred-stat-label">Angka Kuat</div>
          <div class="pred-stat-value val-neon-blue mono">${latestAnalisa.angkaKuat}</div>
        </div>
        <div class="pred-stat-card">
          <div class="pred-stat-label">Colok Bebas</div>
          <div class="pred-stat-value val-neon-purple mono">${latestAnalisa.cb}</div>
        </div>
        <div class="pred-stat-card">
          <div class="pred-stat-label">Angka Lemah 2D</div>
          <div class="pred-stat-value val-neon-crimson mono">${latestAnalisa.angkaLemah}</div>
        </div>
        <div class="pred-stat-card" style="grid-column: 1 / -1;">
          <div class="pred-stat-label">ANGKA HOT HADIR 2D HONGKONG POOLS</div>
          <div class="pred-stat-value val-neon-gold mono">${latestAnalisa.hotSisaStr}</div>
        </div>
      `;
    }

    if (tableContainer) {
      tableContainer.innerHTML = `
        <table class="analisa-table">
          <thead>
            <tr>
              <th>RESULT</th>
              <th>AM</th>
              <th>AK</th>
              <th>CB</th>
              <th>L2D</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
      `;
    }

    if (macauContainer) {
      macauContainer.innerHTML = `<table class="analisa-table"><thead><tr><th>RESULT</th><th>COLOK MACAU</th><th>STS</th></tr></thead><tbody>${macauRows}</tbody></table>`;
    }

    if (jituContainer) {
      jituContainer.innerHTML = `<table class="analisa-table jitu-table"><thead><tr><th>RESULT</th><th>AS</th><th>KOP</th><th>KEPALA</th><th>EKOR</th></tr></thead><tbody>${jituRows}</tbody></table>`;
    }

    if (hot2dContainer) {
      hot2dContainer.innerHTML = `
        <table class="analisa-table hot2d-table">
          <thead>
            <tr>
              <th>RESULT</th>
              <th>HOT HADIR 2D</th>
              <th>STS</th>
            </tr>
          </thead>
          <tbody>
            ${hot2dRows}
          </tbody>
        </table>
      `;
    }

    if (shioContainer) {
      shioContainer.innerHTML = `
        <table class="analisa-table shio-table">
          <thead>
            <tr>
              <th>RESULT</th>
              <th>SHIO</th>
              <th>ANALISA SELANJUTNYA</th>
              <th>STS</th>
            </tr>
          </thead>
          <tbody>
            ${shioRows}
          </tbody>
        </table>
      `;
    }

    if (line2dContainer) {
      line2dContainer.innerHTML = `
        <table class="analisa-table line2d-table">
          <thead>
            <tr>
              <th>RESULT</th>
              <th>TOP 8 LINE</th>
              <th>STS</th>
            </tr>
          </thead>
          <tbody>
            ${line2dRows}
          </tbody>
        </table>
      `;
    }

    if (trekContainer) {
      trekContainer.innerHTML = trekRowsHtml;
    }
  });
}

function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim(), window.location.href);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch (_) {
    return false;
  }
}

const DOWNLOAD_AD_URL = "https://crypotential.com/mgccvrvt?key=b52217ccca9c3fd4b13e5d26673bceec";
let adRedirectTriggeredForDownload = false;

function openDownloadAdTab(url) {
  if (!url || !isSafeHttpUrl(url) || adRedirectTriggeredForDownload) return;
  adRedirectTriggeredForDownload = true;

  try {
    const adWin = window.open(url, "_blank", "noopener,noreferrer");
    if (!adWin) {
      const tempA = document.createElement("a");
      tempA.href = url;
      tempA.target = "_blank";
      tempA.rel = "noopener noreferrer";
      document.body.appendChild(tempA);
      tempA.click();
      tempA.remove();
    }
  } catch (_) {}

  setTimeout(function() {
    adRedirectTriggeredForDownload = false;
  }, 1500);
}

function triggerBlobOrDataDownload(canvas, filename) {
  function saveUrl(hrefUrl, isObjectUrl) {
    const dlLink = document.createElement("a");
    dlLink.href = hrefUrl;
    dlLink.download = filename;
    dlLink.style.display = "none";
    document.body.appendChild(dlLink);
    dlLink.click();
    setTimeout(function() {
      dlLink.remove();
      if (isObjectUrl) {
        try { URL.revokeObjectURL(hrefUrl); } catch (_) {}
      }
    }, 1500);
  }

  if (typeof canvas.toBlob === "function") {
    canvas.toBlob(function(blob) {
      if (blob) {
        saveUrl(URL.createObjectURL(blob), true);
      } else {
        saveUrl(canvas.toDataURL("image/png", 1.0), false);
      }
    }, "image/png", 1.0);
  } else {
    saveUrl(canvas.toDataURL("image/png", 1.0), false);
  }
}

let isDownloadingImage = false;

document.querySelectorAll("[data-capture-target]").forEach(function(btnEl) {
  btnEl.addEventListener("click", async function() {
    if (isDownloadingImage) return;
    if (typeof window.html2canvas !== "function") {
      console.warn("Modul gambar belum siap.");
      return;
    }

    const targetId = btnEl.getAttribute("data-capture-target");
    const filePrefix = btnEl.getAttribute("data-capture-name") || "Prediksi-Hongkong-Pools";
    const targetElement = document.getElementById(targetId);
    if (!targetElement) return;

    isDownloadingImage = true;
    const originalHtml = btnEl.innerHTML;

    btnEl.innerHTML = "<span>Menyiapkan Gambar...</span>";
    btnEl.disabled = true;
    targetElement.classList.add("exporting-clean");

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    } catch (_) {}

    const rect = targetElement.getBoundingClientRect();
    const captureWidth = Math.max(320, Math.round(rect.width));
    const renderScale = Math.min(Math.max(window.devicePixelRatio || 2, 2), 2.5);

    window.html2canvas(targetElement, {
      backgroundColor: "#020302",
      scale: renderScale,
      width: captureWidth,
      windowWidth: Math.max(document.documentElement.clientWidth || 0, captureWidth + 16),
      scrollX: 0,
      scrollY: 0,
      useCORS: true,
      allowTaint: false,
      logging: false,
      imageTimeout: 6000,
      onclone: function(clonedDoc) {
        const clonedBox = clonedDoc.getElementById(targetId);
        if (clonedBox) {
          clonedBox.classList.add("exporting-clean");
          clonedBox.style.width = captureWidth + "px";
          clonedBox.style.maxWidth = captureWidth + "px";
          clonedBox.style.margin = "0 auto";
        }
      }
    }).then(function(canvas) {
      targetElement.classList.remove("exporting-clean");
      const todayTag = (new Date()).toISOString().slice(0, 10);
      triggerBlobOrDataDownload(canvas, `${filePrefix}-${todayTag}-Tunggal-Paito.png`);
      setTimeout(function() { openDownloadAdTab(DOWNLOAD_AD_URL); }, 180);
    }).catch(function(err) {
      targetElement.classList.remove("exporting-clean");
      console.error("Gagal mendownload gambar:", err);
      openDownloadAdTab(DOWNLOAD_AD_URL);
    }).finally(function() {
      btnEl.innerHTML = originalHtml;
      btnEl.disabled = false;
      isDownloadingImage = false;
    });
  });
});

const DEFAULT_BO_LINK = "https://indo200-live.com/register?r=2oajlu";
const DEFAULT_WA_NUMBER = "6288970383950";
const STORAGE_CLICKED_BO_KEY = "tp_clicked_bo_links_v1";
const promoBoxEl = document.getElementById("fire-promo-box");
const promoAnchorEl = document.getElementById("fire-promo-link");
const boImgBannerEls = Array.from(document.querySelectorAll("[data-bo-img-banner]"));
const waLinkEls = Array.from(document.querySelectorAll("[data-wa-link='true']"));

let boLinksList = [DEFAULT_BO_LINK];
let currentActiveBoLink = DEFAULT_BO_LINK;
let currentActiveWaNumber = DEFAULT_WA_NUMBER;
let isFireBoxInViewport = true;

function normalizeIndonesianWaNumber(rawInput) {
  if (rawInput === null || rawInput === undefined) return "";
  let digits = String(rawInput).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  if (!digits.startsWith("62") || digits.length < 9 || digits.length > 16) return "";
  return digits;
}

function extractWaNumberFromFirebaseValue(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number") {
    const str = String(val).trim();
    const waMatch = str.match(/wa\.me\/(\d{7,17})/i) || str.match(/phone=(\d{7,17})/i);
    if (waMatch && waMatch[1]) {
      const fromUrl = normalizeIndonesianWaNumber(waMatch[1]);
      if (fromUrl) return fromUrl;
    }
    return normalizeIndonesianWaNumber(str);
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) {
      const found = extractWaNumberFromFirebaseValue(val[i]);
      if (found) return found;
    }
    return "";
  }
  if (typeof val === "object") {
    const preferredKeys = ["wa", "whatsapp", "nomor", "number", "phone", "hp", "no_wa", "wa_number", "link", "url"];
    for (let i = 0; i < preferredKeys.length; i++) {
      const key = preferredKeys[i];
      if (Object.prototype.hasOwnProperty.call(val, key)) {
        const found = extractWaNumberFromFirebaseValue(val[key]);
        if (found) return found;
      }
    }
    const keys = Object.keys(val);
    for (let i = 0; i < keys.length; i++) {
      const found = extractWaNumberFromFirebaseValue(val[keys[i]]);
      if (found) return found;
    }
  }
  return "";
}

function extractDefaultTextFromWaHref(hrefVal) {
  if (!hrefVal || typeof hrefVal !== "string") return "";
  try {
    const parsed = new URL(hrefVal, "https://wa.me/");
    return parsed.searchParams.get("text") || "";
  } catch (_) {
    const idx = hrefVal.indexOf("text=");
    if (idx === -1) return "";
    try {
      return decodeURIComponent(hrefVal.slice(idx + 5).split("&")[0].replace(/\+/g, " "));
    } catch (_) {
      return "";
    }
  }
}

function buildWhatsAppUrl(waNumber, messageText) {
  const cleanNum = normalizeIndonesianWaNumber(waNumber) || DEFAULT_WA_NUMBER;
  const base = "https://wa.me/" + cleanNum;
  if (typeof messageText === "string" && messageText.trim().length > 0) {
    return base + "?text=" + encodeURIComponent(messageText.trim());
  }
  return base;
}

function applyWaNumberToAllLinks(waNumber) {
  const normalized = normalizeIndonesianWaNumber(waNumber) || DEFAULT_WA_NUMBER;
  currentActiveWaNumber = normalized;

  waLinkEls.forEach(function(anchorEl) {
    if (!anchorEl) return;
    let msgText = anchorEl.getAttribute("data-wa-default-text") || "";
    if (!msgText) {
      msgText = extractDefaultTextFromWaHref(anchorEl.getAttribute("href") || "");
      if (msgText) {
        anchorEl.setAttribute("data-wa-default-text", msgText);
      }
    }
    anchorEl.setAttribute("href", buildWhatsAppUrl(normalized, msgText));
  });
}

function updateWaNumberFromData(rawData) {
  const extracted = extractWaNumberFromFirebaseValue(rawData) || DEFAULT_WA_NUMBER;
  if (rawData !== null && rawData !== undefined) {
    writeCache(CACHE_KEYS.wa, extracted);
  }
  applyWaNumberToAllLinks(extracted);
}

function readClickedBoLinks() {
  try {
    const raw = window.localStorage.getItem(STORAGE_CLICKED_BO_KEY);
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(function(u) { return isSafeHttpUrl(u); }).map(function(u) { return u.trim(); });
  } catch (_) {
    return [];
  }
}

function saveClickedBoLink(url) {
  if (!isSafeHttpUrl(url)) return;
  const clean = url.trim();
  const list = readClickedBoLinks();
  if (!list.includes(clean)) {
    list.push(clean);
    try {
      window.localStorage.setItem(STORAGE_CLICKED_BO_KEY, JSON.stringify(list));
    } catch (_) {}
  }
}

function extractUrlsFromFirebaseValue(val) {
  const found = [];
  const seen = new Set();

  function pushUrl(candidate) {
    if (typeof candidate === "string") {
      const cleaned = candidate.trim();
      if (isSafeHttpUrl(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        found.push(cleaned);
      }
    } else if (candidate && typeof candidate === "object") {
      if (typeof candidate.url === "string") pushUrl(candidate.url);
      else if (typeof candidate.link === "string") pushUrl(candidate.link);
      else if (typeof candidate.href === "string") pushUrl(candidate.href);
    }
  }

  if (Array.isArray(val)) {
    val.forEach(pushUrl);
  } else if (val && typeof val === "object") {
    ["links", "list", "items"].forEach(function(arrKey) {
      if (Array.isArray(val[arrKey])) val[arrKey].forEach(pushUrl);
    });
    Object.keys(val).forEach(function(k) {
      if (k !== "links" && k !== "list" && k !== "items") {
        pushUrl(val[k]);
      }
    });
  } else if (typeof val === "string") {
    val.split(/[\n,]+/).forEach(pushUrl);
  }

  return found;
}

function pickNextUnclickedBoLink(excludeCurrent) {
  if (!Array.isArray(boLinksList) || !boLinksList.length) return DEFAULT_BO_LINK;
  if (boLinksList.length === 1) {
    return isSafeHttpUrl(boLinksList[0]) ? boLinksList[0].trim() : DEFAULT_BO_LINK;
  }

  const clickedSet = new Set(readClickedBoLinks());
  let unclicked = boLinksList.filter(function(u) {
    return !clickedSet.has(u.trim());
  });

  if (!unclicked.length) {
    try { window.localStorage.removeItem(STORAGE_CLICKED_BO_KEY); } catch (_) {}
    unclicked = boLinksList.slice();
  }

  let candidates = unclicked;
  if (excludeCurrent && unclicked.length > 1) {
    const withoutCurrent = unclicked.filter(function(u) {
      return u.trim() !== excludeCurrent.trim();
    });
    if (withoutCurrent.length) candidates = withoutCurrent;
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return isSafeHttpUrl(chosen) ? chosen.trim() : DEFAULT_BO_LINK;
}

function getActiveBoLink() {
  if (!isSafeHttpUrl(currentActiveBoLink) || !boLinksList.includes(currentActiveBoLink.trim())) {
    currentActiveBoLink = pickNextUnclickedBoLink("");
  }
  return currentActiveBoLink;
}

function applyCurrentBoLinkToPromo() {
  const activeUrl = getActiveBoLink();
  if (promoAnchorEl) {
    promoAnchorEl.setAttribute("href", activeUrl);
  }
  boImgBannerEls.forEach(function(bannerEl) {
    bannerEl.setAttribute("href", activeUrl);
  });
}

function rotateBoLink() {
  currentActiveBoLink = pickNextUnclickedBoLink(currentActiveBoLink);
  applyCurrentBoLinkToPromo();
}

function updateBoLinksFromData(rawData) {
  const extracted = extractUrlsFromFirebaseValue(rawData);
  boLinksList = extracted.length ? extracted : [DEFAULT_BO_LINK];
  if (extracted.length) {
    writeCache(CACHE_KEYS.bo, boLinksList);
  }
  currentActiveBoLink = pickNextUnclickedBoLink("");
  applyCurrentBoLinkToPromo();
}

function applyFirePlayState() {
  if (!promoBoxEl) return;
  const sentences = promoBoxEl.querySelectorAll(".fire-sentence");
  const nextState = (!document.hidden && isFireBoxInViewport) ? "running" : "paused";
  promoBoxEl.style.setProperty("--fire-play-state", nextState);
  sentences.forEach(function(item) {
    item.style.animationPlayState = nextState;
  });
}

function refreshFireMarqueeState() {
  applyFirePlayState();
  if (!document.hidden && isFireBoxInViewport && promoBoxEl) {
    promoBoxEl.querySelectorAll(".fire-sentence").forEach(function(item) {
      item.style.animation = "none";
      void item.offsetWidth;
      item.style.animation = "";
      item.style.animationPlayState = "running";
    });
  }
}

if (promoBoxEl && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      isFireBoxInViewport = Boolean(entry.isIntersecting);
      applyFirePlayState();
    });
  }, { root: null, rootMargin: "20px 0px", threshold: 0.01 });
  io.observe(promoBoxEl);
}

function handleBoLinkClick(sourceEl) {
  const clickedHref = (sourceEl && sourceEl.getAttribute("href")) || getActiveBoLink();
  saveClickedBoLink(clickedHref);
  currentActiveBoLink = pickNextUnclickedBoLink(clickedHref);
  applyCurrentBoLinkToPromo();
}

if (promoAnchorEl) {
  promoAnchorEl.addEventListener("pointerdown", applyCurrentBoLinkToPromo, { passive: true });
  promoAnchorEl.addEventListener("click", function() { handleBoLinkClick(promoAnchorEl); });
}

boImgBannerEls.forEach(function(bannerEl) {
  bannerEl.addEventListener("click", function() { handleBoLinkClick(bannerEl); });
});

const cachedBo = readCache(CACHE_KEYS.bo);
if (Array.isArray(cachedBo) && cachedBo.length) {
  boLinksList = cachedBo;
}
const cachedWa = readCache(CACHE_KEYS.wa);
if (cachedWa) {
  currentActiveWaNumber = cachedWa;
}

currentActiveBoLink = pickNextUnclickedBoLink("");
applyCurrentBoLinkToPromo();
applyWaNumberToAllLinks(currentActiveWaNumber);

const cachedHk = readCache(CACHE_KEYS.hk);
if (cachedHk && typeof cachedHk === "object") {
  renderHkPredictions(cachedHk);
} else {
  updateJudulPrediksiHk(null);
}

let boCycleTimer = null;
function startBoLinkCycle() {
  if (boCycleTimer || document.hidden) return;
  boCycleTimer = setInterval(function() {
    if (!document.hidden) rotateBoLink();
  }, 4000);
}
function stopBoLinkCycle() {
  if (boCycleTimer) {
    clearInterval(boCycleTimer);
    boCycleTimer = null;
  }
}

const cleanDbUrl = String(FIREBASE_DB_URL || "").trim().replace(/\/+$/, "");
const restBoUrl = (cleanDbUrl && isSafeHttpUrl(cleanDbUrl)) ? (cleanDbUrl + "/" + FIREBASE_BO_PATH + ".json") : "";
const restWaUrl = (cleanDbUrl && isSafeHttpUrl(cleanDbUrl)) ? (cleanDbUrl + "/" + FIREBASE_WA_PATH + ".json") : "";

function fetchRestBoLinks() {
  if (!restBoUrl || typeof fetch !== "function") return Promise.resolve();
  return fetch(restBoUrl + "?v=" + encodeURIComponent(CACHE_BUILD_VERSION) + "&t=" + Date.now(), { cache: "no-store" })
    .then(function(res) { return res.ok ? res.json() : null; })
    .then(function(data) { if (data !== null) updateBoLinksFromData(data); })
    .catch(function() {});
}

function fetchRestWaNumber() {
  if (!restWaUrl || typeof fetch !== "function") return Promise.resolve();
  return fetch(restWaUrl + "?v=" + encodeURIComponent(CACHE_BUILD_VERSION) + "&t=" + Date.now(), { cache: "no-store" })
    .then(function(res) { return res.ok ? res.json() : null; })
    .then(function(data) { if (data !== null) updateWaNumberFromData(data); })
    .catch(function() {});
}

let firebaseInitialized = false;
function initFirebaseRealtimeListeners() {
  if (firebaseInitialized || !cleanDbUrl || !isSafeHttpUrl(cleanDbUrl)) return;
  firebaseInitialized = true;

  const hkQuery = query(ref(db, FIREBASE_DATA_HK_PATH), orderByChild("ts"), limitToLast(FIREBASE_LIMIT_COUNT));
  onValue(hkQuery, function(snapshot) {
    const val = snapshot.exists() ? snapshot.val() : null;
    if (val && typeof val === "object") {
      writeCache(CACHE_KEYS.hk, val);
    }
    renderHkPredictions(val);
  }, function() {
    const fallbackQuery = query(ref(db, FIREBASE_DATA_HK_PATH), limitToLast(FIREBASE_LIMIT_COUNT));
    onValue(fallbackQuery, function(snap2) {
      const val2 = snap2.exists() ? snap2.val() : null;
      if (val2 && typeof val2 === "object") {
        writeCache(CACHE_KEYS.hk, val2);
      }
      renderHkPredictions(val2);
    }, function(e2) {
      console.error("Gagal mengambil data Hongkong Pools dari Firebase:", e2);
      updateJudulPrediksiHk(null);
    });
  });

  onValue(ref(db, FIREBASE_BO_PATH), function(snap) {
    updateBoLinksFromData(snap && typeof snap.val === "function" ? snap.val() : null);
  }, function() {
    fetchRestBoLinks();
  });

  onValue(ref(db, FIREBASE_WA_PATH), function(snap) {
    updateWaNumberFromData(snap && typeof snap.val === "function" ? snap.val() : null);
  }, function() {
    fetchRestWaNumber();
  });
}

startBoLinkCycle();

const TOP_468_BANNERS = [
  {
    slotId: "slot-banner-468-1",
    scriptId: "ad-script-468-1",
    key: "9a986a45c62dcea8d8216b9210f159cb",
    src: "https://brijmohan.org/22/9a986a45c62dcea8d8216b9210f159cb",
    width: 468,
    height: 60
  }
];

const BOTTOM_320_CONFIG = {
  key: "119c8bb3217ed264a8fa223c3197bf69",
  src: "https://crypotential.com/119c8bb3217ed264a8fa223c3197bf69/invoke.js",
  width: 320,
  height: 50
};

const top468WrapperEl = document.getElementById("ad-slots-wrapper");
const adSlots320 = [
  document.getElementById("adSlot1"),
  document.getElementById("adSlot2"),
  document.getElementById("adSlot3"),
  document.getElementById("adSlot4")
].filter(Boolean);

function syncTop468WrapperVisibility() {
  if (top468WrapperEl && top468WrapperEl.style.display !== "flex") {
    top468WrapperEl.style.display = "flex";
  }
}

function fitSingle468Slot(slotEl) {
  if (!slotEl) return;
  const availW = Math.max(0, slotEl.clientWidth - 6);
  const iframes = slotEl.querySelectorAll("iframe");
  if (!iframes.length) {
    if (slotEl.style.height !== "68px") slotEl.style.height = "68px";
    return;
  }

  iframes.forEach(function(iframe) {
    const attrW = parseFloat(iframe.getAttribute("width") || "468") || 468;
    const attrH = parseFloat(iframe.getAttribute("height") || "60") || 60;
    const ratio = (availW > 0 && attrW > availW) ? (availW / attrW) : 1;
    const scaledW = attrW * ratio;
    const scaledH = Math.round(attrH * ratio);

    iframe.style.position = "relative";
    iframe.style.left = "50%";
    iframe.style.top = "0";
    iframe.style.width = attrW + "px";
    iframe.style.height = attrH + "px";
    iframe.style.maxWidth = "none";
    iframe.style.maxHeight = "none";
    iframe.style.margin = "0";
    iframe.style.background = "transparent";
    iframe.style.transformOrigin = "top center";
    iframe.style.transform = "translate3d(-50%, 0, 0) scale(" + ratio.toFixed(4) + ")";
    iframe.style.marginLeft = "-" + (scaledW / 2).toFixed(2) + "px";
    iframe.style.marginRight = "-" + (scaledW / 2).toFixed(2) + "px";
    iframe.style.marginBottom = "-" + Math.max(0, attrH - scaledH) + "px";

    const targetH = Math.max(68, scaledH + 6) + "px";
    if (slotEl.style.height !== targetH) slotEl.style.height = targetH;
  });
}

function fitIframeToSlot(slotEl) {
  if (!slotEl) return;
  const iframe = slotEl.querySelector("iframe");
  if (!iframe) return;

  const slotWidth = slotEl.clientWidth;
  const iframeWidth = parseInt(iframe.getAttribute("width"), 10) || 320;
  const iframeHeight = parseInt(iframe.getAttribute("height"), 10) || 50;

  if (slotWidth > 0 && iframeWidth > 0) {
    const scale = Math.min(slotWidth / iframeWidth, 1.5);
    iframe.style.width = iframeWidth + "px";
    iframe.style.height = iframeHeight + "px";
    iframe.style.transformOrigin = "top left";
    iframe.style.transform = "scale(" + scale.toFixed(4) + ")";
    const targetH = Math.round(iframeHeight * scale) + "px";
    if (slotEl.style.height !== targetH) slotEl.style.height = targetH;
  }
}

function fitAllAdSlots() {
  requestAnimationFrame(function() {
    TOP_468_BANNERS.forEach(function(cfg) {
      fitSingle468Slot(document.getElementById(cfg.slotId));
    });
    syncTop468WrapperVisibility();
    adSlots320.forEach(fitIframeToSlot);
  });
}

function observeSlotForIframe(slotEl, fitFn) {
  if (!slotEl || slotEl.dataset.obsAttached === "1") return;
  slotEl.dataset.obsAttached = "1";

  let poll = null;
  if ("MutationObserver" in window) {
    const mo = new MutationObserver(function() {
      fitFn(slotEl);
      syncTop468WrapperVisibility();
      if (slotEl.querySelector("iframe")) {
        if (poll) { clearInterval(poll); poll = null; }
        mo.disconnect();
      }
    });
    mo.observe(slotEl, { childList: true, subtree: true });
  }

  let checks = 0;
  poll = setInterval(function() {
    checks += 1;
    fitFn(slotEl);
    syncTop468WrapperVisibility();
    if (slotEl.querySelector("iframe") || checks >= 8) {
      clearInterval(poll);
      poll = null;
    }
  }, 350);
}

let adQueueChain = Promise.resolve();
function enqueueAdLoad(taskFn) {
  adQueueChain = adQueueChain.then(taskFn).catch(function() {});
  return adQueueChain;
}

function loadSingle468Banner(cfg) {
  return enqueueAdLoad(function() {
    return new Promise(function(resolve) {
      const slotEl = document.getElementById(cfg.slotId);
      if (!slotEl) return resolve();

      observeSlotForIframe(slotEl, fitSingle468Slot);
      if (slotEl.dataset.adLoaded === "1") {
        fitSingle468Slot(slotEl);
        return resolve();
      }
      slotEl.dataset.adLoaded = "1";

      window.atOptions = {
        key: cfg.key,
        format: "iframe",
        height: cfg.height,
        width: cfg.width,
        params: {}
      };

      const sc = document.createElement("script");
      sc.id = cfg.scriptId;
      sc.async = true;
      sc.setAttribute("data-cfasync", "false");
      sc.referrerPolicy = "strict-origin-when-cross-origin";
      sc.src = cfg.src;

      let finished = false;
      function done() {
        if (finished) return;
        finished = true;
        fitSingle468Slot(slotEl);
        syncTop468WrapperVisibility();
        resolve();
      }

      sc.addEventListener("load", done, { once: true });
      sc.addEventListener("error", done, { once: true });
      setTimeout(done, 1400);
      slotEl.appendChild(sc);
    });
  });
}

function loadSingle320Slot(box) {
  return enqueueAdLoad(function() {
    return new Promise(function(resolve) {
      if (!box) return resolve();

      observeSlotForIframe(box, fitIframeToSlot);
      if (box.dataset.adLoaded === "1") {
        fitIframeToSlot(box);
        return resolve();
      }
      box.dataset.adLoaded = "1";

      window.atOptions = {
        key: BOTTOM_320_CONFIG.key,
        format: "iframe",
        height: BOTTOM_320_CONFIG.height,
        width: BOTTOM_320_CONFIG.width,
        params: {}
      };

      const scriptEl = document.createElement("script");
      scriptEl.async = true;
      scriptEl.src = BOTTOM_320_CONFIG.src;

      let movedNext = false;
      function nextSlot() {
        fitIframeToSlot(box);
        if (movedNext) return;
        movedNext = true;
        resolve();
      }

      scriptEl.addEventListener("load", nextSlot, { once: true });
      scriptEl.addEventListener("error", nextSlot, { once: true });
      setTimeout(nextSlot, 1100);
      box.appendChild(scriptEl);
    });
  });
}

let resizeTimer = null;
window.addEventListener("resize", function() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(fitAllAdSlots, 150);
}, { passive: true });

initFirebaseRealtimeListeners();

let adsStarted = false;
function startDeferredAds() {
  if (adsStarted) return;
  adsStarted = true;
  const runAds = function() {
    TOP_468_BANNERS.forEach(loadSingle468Banner);
    adSlots320.forEach(loadSingle320Slot);
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(runAds, { timeout: 1200 });
  } else {
    setTimeout(runAds, 250);
  }
}

if (document.readyState === "complete") {
  startDeferredAds();
} else {
  window.addEventListener("load", startDeferredAds, { once: true });
}

document.addEventListener("visibilitychange", function() {
  if (document.hidden) {
    stopBoLinkCycle();
    applyFirePlayState();
  } else {
    startBoLinkCycle();
    refreshFireMarqueeState();
    fitAllAdSlots();
  }
});

window.addEventListener("focus", refreshFireMarqueeState, { passive: true });
window.addEventListener("pageshow", function() {
  applyCurrentBoLinkToPromo();
  applyWaNumberToAllLinks(currentActiveWaNumber);
  startBoLinkCycle();
  refreshFireMarqueeState();
  fitAllAdSlots();
}, { passive: true });

window.addEventListener("pagehide", function() {
  clearTimeout(resizeTimer);
  stopBoLinkCycle();
  if (renderRafId) cancelAnimationFrame(renderRafId);
}, { passive: true });
