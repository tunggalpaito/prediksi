(function () {
  "use strict";

  const MACAU_4D_SCHEDULES = ["12:30", "15:30", "18:30", "21:30", "22:30", "23:30"];
  const MACAU_5D_SCHEDULES = ["15:00", "21:00"];

  window.APP_CONFIG = Object.freeze({
    FIREBASE_DB_URL: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app",
    DB_LIVE_URL: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/live",
    MIN_BET_432D: 500,
    MIN_BET_COLOK_SHIO: 5000,
    CLOSING_SOON_THRESHOLD_SEC: 3600,
    TOP_CLOSING_SOON_LIMIT: 6,
    MACAU_4D_SCHEDULES: MACAU_4D_SCHEDULES,
    MACAU_5D_SCHEDULES: MACAU_5D_SCHEDULES,
    MIN_DEPOSIT: 5000,
    MIN_WITHDRAW: 50000,
    DEPOSIT_UNIQUE_CODE_MIN: 101,
    DEPOSIT_UNIQUE_CODE_MAX: 999,
    DISCORD_DEPOSIT_WEBHOOK_URL: "",
    DEPOSIT_CREATE_URL: "https://kingdarat-webhook.tunggalpaito.workers.dev/api/deposit/create",
    DEPOSIT_STATUS_URL: "https://kingdarat-webhook.tunggalpaito.workers.dev/api/deposit/status",
    DEPOSIT_WEBHOOK_URL: "https://kingdarat-webhook.tunggalpaito.workers.dev/api/webhooks/qris",
    DEPOSIT_POLL_INTERVAL_MS: 5000,
    STATIC_QRIS: "00020101021126570011ID.DANA.WWW011893600915302238711202090223871120303UMI51440014ID.CO.QRIS.WWW0215ID10265033997390303UMI5204599953033605802ID5918Member VIP, Retail6015Kota Jakarta Pu61051062063044AAE"
  });

  window.PASARAN_LIST = [
    {
      id: "cambodia",
      title: "CAMBODIA",
      keywords: "cambodia cmd",
      node: "data-cambodia",
      schedules: [{ close: "11:35", label: "" }],
      offDays: [],
      drawDurationMin: 35
    },
    {
      id: "sdy",
      title: "SYDNEY POOLS",
      keywords: "sydney pools sdy",
      node: "data-sdy",
      schedules: [{ close: "13:35", label: "" }],
      offDays: [],
      drawDurationMin: 20
    },
    {
      id: "sdylotto",
      title: "SYDNEY LOTTO",
      keywords: "sydney lotto sdylotto sdy",
      node: "data-sdylotto",
      schedules: [{ close: "13:45", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "china",
      title: "CHINA",
      keywords: "china chn",
      node: "data-china",
      schedules: [{ close: "15:15", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "japan",
      title: "JAPAN",
      keywords: "japan jpn",
      node: "data-japan",
      schedules: [{ close: "17:00", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "sgp",
      title: "SINGAPORE",
      keywords: "singapore sgp",
      node: "data-sgp",
      schedules: [{ close: "17:30", label: "" }],
      offDays: [2, 5],
      drawDurationMin: 15
    },
    {
      id: "taiwan",
      title: "TAIWAN",
      keywords: "taiwan twn",
      node: "data-taiwan",
      schedules: [{ close: "20:35", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "hk",
      title: "HONGKONG POOLS",
      keywords: "hongkong pools hk",
      node: "data-hk",
      schedules: [{ close: "22:30", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "hklotto",
      title: "HONGKONG LOTTO",
      keywords: "hongkong lotto hklotto hk",
      node: "data-hklotto",
      schedules: [{ close: "22:45", label: "" }],
      offDays: [],
      drawDurationMin: 15
    },
    {
      id: "pcso",
      title: "PCSO",
      keywords: "pcso",
      node: "data-pcso",
      schedules: [{ close: "19:50", label: "" }],
      offDays: [0],
      drawDurationMin: 15
    },
    {
      id: "macau4d",
      title: "MACAU 4D",
      keywords: "macau 4d macau4d toto macau",
      node: "data-macau4d",
      schedules: [
        { close: "12:30", label: "P1" },
        { close: "15:30", label: "P2" },
        { close: "18:30", label: "P3" },
        { close: "21:30", label: "P4" },
        { close: "22:30", label: "P5" },
        { close: "23:30", label: "P6" }
      ],
      offDays: [],
      drawDurationMin: 10
    },
    {
      id: "macau5d",
      title: "MACAU 5D",
      keywords: "macau 5d macau5d toto macau",
      node: "data-macau5d",
      is5D: true,
      schedules: [
        { close: "15:00", label: "P1" },
        { close: "21:00", label: "P2" }
      ],
      offDays: [],
      drawDurationMin: 10
    }
  ];

  window.MASTER_PASARAN_CONFIG = [
    { firebaseKey: "data-bullseye",        name: "BULLSEYE",         code: "BLS",   jamTutup: "13:00", defaultNomor: "----", defaultPeriode: 742 },
    { firebaseKey: "data-cambodia",        name: "CAMBODIA",         code: "CMB",   jamTutup: "11:35", defaultNomor: "----", defaultPeriode: 742 },
    { firebaseKey: "data-china",           name: "CHINA",            code: "CHN",   jamTutup: "15:15", defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-florida-midday",  name: "FLORIDA MIDDAY",   code: "FLDM",  jamTutup: "00:20", defaultNomor: "----", defaultPeriode: 740 },
    { firebaseKey: "data-hk",              name: "HONGKONG POOLS",   code: "HKP",   jamTutup: "22:30", defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-hklotto",         name: "HONGKONG LOTTO",   code: "HKL",   jamTutup: "22:45", defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-indiana-midday",  name: "INDIANA MIDDAY",   code: "INDM",  jamTutup: "00:05", defaultNomor: "----", defaultPeriode: 740 },
    { firebaseKey: "data-japan",           name: "JAPAN",            code: "JPN",   jamTutup: "17:00", defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-kentucky-midday", name: "KENTUCKY MIDDAY",  code: "KYM",   jamTutup: "00:10", defaultNomor: "----", defaultPeriode: 740 },
    { firebaseKey: "data-macau4d",         name: "MACAU 4D",         code: "MC4D",  jamTutup: "23:30", schedules: MACAU_4D_SCHEDULES, defaultNomor: "xxxx", defaultPeriode: 742 },
    { firebaseKey: "data-macau5d",         name: "MACAU 5D",         code: "MC5D",  jamTutup: "21:00", schedules: MACAU_5D_SCHEDULES, defaultNomor: "xxxx", defaultPeriode: 742 },
    { firebaseKey: "data-pcso",            name: "PCSO",             code: "PCSO",  jamTutup: "19:50", closedDays: [0],    defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-sdy",             name: "SYDNEY POOLS",     code: "SDYP",  jamTutup: "13:35", defaultNomor: "----", defaultPeriode: 742 },
    { firebaseKey: "data-sdylotto",        name: "SYDNEY LOTTO",     code: "SDYL",  jamTutup: "13:45", defaultNomor: "----", defaultPeriode: 742 },
    { firebaseKey: "data-sgp",             name: "SINGAPORE",        code: "SGP",   jamTutup: "17:30", closedDays: [2, 5], defaultNomor: "----", defaultPeriode: 741 },
    { firebaseKey: "data-taiwan",          name: "TAIWAN",           code: "TWN",   jamTutup: "20:35", defaultNomor: "----", defaultPeriode: 741 }
  ];

  window.DEFAULT_PROMOSI_LIST = [
    {
      image: "https://tunggalpaito.online/king-darat-promosion.gif"
    }
  ];

  window.DEFAULT_REFERRAL_DATA = {
    code: "2oajlu",
    komisiRate: { slot: "%", casino: "%", sport: "%", togel: "%" },
    friends: [
      { tglGabung: "03-12-2026", username: "Pedagang", sudahDeposit: true, loginTerakhir: "08-12-2026" },
      { tglGabung: "01-12-2026", username: "Bulss", sudahDeposit: true, loginTerakhir: "01-12-2026" },
      { tglGabung: "26-11-2026", username: "Hasani", sudahDeposit: true, loginTerakhir: "13-12-2026" },
      { tglGabung: "22-11-2026", username: "Desa12", sudahDeposit: true, loginTerakhir: "12-12-2026" },
      { tglGabung: "22-11-2026", username: "Driverdm", sudahDeposit: true, loginTerakhir: "07-12-2026" }
    ],
    komisiHistory: [
      { tanggal: "07-12-2026", username: "Bulss", komisi: 176 },
      { tanggal: "07-12-2026", username: "Desa12", komisi: 0 },
      { tanggal: "07-12-2026", username: "Driverdm", komisi: 307 }
    ]
  };

  window.GLOBAL_SHIO_CONFIG = Object.freeze({
    CYCLE: [
      "Tikus", "Kerbau", "Harimau", "Kelinci", "Naga", "Ular",
      "Kuda", "Kambing", "Monyet", "Ayam", "Anjing", "Babi"
    ],
    LUNAR_NEW_YEAR: {
      2024: "2024-02-10",
      2025: "2025-01-29",
      2026: "2026-02-17",
      2027: "2027-02-06",
      2028: "2028-01-26",
      2029: "2029-02-13",
      2030: "2030-02-03"
    }
  });
})();

(function () {
  "use strict";

  window.FIRESTORE_ACCOUNT_CONFIG = Object.freeze({
    COLLECTION_USERS: "pendaftaran_akun",
    COLLECTION_TRANSACTIONS: "transaksi_akun",
    RTDB_ACCOUNTS_PATH: "pendaftaran_akun",
    FIREBASE_WEB: {
      apiKey: "AIzaSyCUaQixhT9BARrtqM6roT73FbDihy8WLAA",
      authDomain: "komentar-web-f9e2e.firebaseapp.com",
      databaseURL: "https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "komentar-web-f9e2e",
      storageBucket: "komentar-web-f9e2e.firebasestorage.app",
      messagingSenderId: "126095632925",
      appId: "1:126095632925:web:8b9d35fe4991cf187034f4",
      measurementId: "G-7T2DWXV086"
    }
  });
})();
