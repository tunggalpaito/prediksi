const fs = require('fs');
const path = require('path');

const DOMAIN = 'https://tunggalpaito.online';
const FIREBASE_ARSIP_URL = 'https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/arsip.json';
const ARSIP_DIR = path.join('.', 'arsip');

const NAV_ITEMS = [
  { slug: 'cambodia',       label: 'CAMBODIA',     href: '/tunggal-paito/cambodia/' },
  { slug: 'sydney-pools',   label: 'SYDNEY POOLS', href: '/tunggal-paito/sydney-pools/' },
  { slug: 'sdy-lotto',      label: 'SYDNEY LOTTO', href: '/tunggal-paito/sdy-lotto/' },
  { slug: 'china',          label: 'CHINA',        href: '/tunggal-paito/china/' },
  { slug: 'japan',          label: 'JAPAN',        href: '/tunggal-paito/japan/' },
  { slug: 'sgp',            label: 'SGP',          href: '/tunggal-paito/sgp/' },
  { slug: 'taiwan',         label: 'TAIWAN',       href: '/tunggal-paito/taiwan/' },
  { slug: 'hongkong-pools', label: 'HK POOLS',     href: '/tunggal-paito/hongkong-pools/' },
  { slug: 'hk-lotto',       label: 'HK LOTTO',     href: '/tunggal-paito/hk-lotto/' },
  { slug: 'macau4d',        label: 'MACAU 4D',     href: '/tunggal-paito/macau4d/' },
  { slug: 'macau5d',        label: 'MACAU 5D',     href: '/tunggal-paito/macau5d/' },
  { slug: 'bullseye',       label: 'BULLSEYE',     href: '/tunggal-paito/bullseye/' }
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildNavHtml(activeSlug) {
  return NAV_ITEMS.map(item => {
    const activeCls = item.slug === activeSlug ? ' class="active"' : '';
    return `      <a href="${DOMAIN}${item.href}"${activeCls}>
        <span>${item.label}</span>
      </a>`;
  }).join('\n');
}

function parseLine2dList(raw) {
  if (Array.isArray(raw)) return raw.map(v => String(v).trim()).filter(Boolean);
  return String(raw || '')
    .split(/[\s,•|-]+/)
    .map(v => v.trim())
    .filter(Boolean);
}

// --- BANGUN HTML ARSIP 100% SAMA DENGAN DESAIN ASLI ---
function buildArchiveHtml(slug, dateKey, entry) {
  const namaPasaran = escapeHtml(String(entry.namaPasaran || slug.replace(/-/g, ' ')).toUpperCase());
  const namaPasaranTitle = escapeHtml(
    String(entry.namaPasaran || slug.replace(/-/g, ' '))
      .replace(/\b\w/g, c => c.toUpperCase())
  );
  const tanggal = escapeHtml(String(entry.tanggal || dateKey));
  const judul = escapeHtml(String(entry.judul || `Prediksi ${namaPasaranTitle} • ${tanggal}`));
  const result = escapeHtml(String(entry.result || '-'));
  const kepala = escapeHtml(String(entry.kepala || '---'));
  const ekor = escapeHtml(String(entry.ekor || '---'));
  const am = escapeHtml(String(entry.angkaMain || entry.am || entry.angkaTunggal || '--'));
  const bbfs = escapeHtml(String(entry.bbfs || '------'));
  const lines2d = parseLine2dList(entry.line2d);
  const line2dPills = lines2d.length
    ? lines2d.map(num => `<span class="pill-2d">${escapeHtml(num)}</span>`).join('')
    : '<span class="pill-2d">--</span>';
  const keywords = escapeHtml(
    String(
      entry.keywords ||
      `tunggal paito ${slug}, arsip prediksi ${slug} ${tanggal}, result ${slug} ${tanggal}, bbfs 6 digit, line 2d ${slug}`
    )
  );
  const description = escapeHtml(
    `Arsip ${judul}. Result: ${result}. Kepala: ${kepala}, Ekor: ${ekor}, Angka Main: ${am}, BBFS: ${bbfs}.`
  );
  const canonical = `${DOMAIN}/arsip/${slug}/${dateKey}`;
  const navHtml = buildNavHtml(slug);
  const year = new Date().getFullYear();

  const predPayload = JSON.stringify({
    pasaran: namaPasaran,
    slug,
    tanggal: String(entry.tanggal || dateKey),
    kepala: String(entry.kepala || '---'),
    ekor: String(entry.ekor || '---'),
    am: String(entry.angkaMain || entry.am || entry.angkaTunggal || '--'),
    bbfs: String(entry.bbfs || '------'),
    lines2d
  });

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Arsip ${judul} - TUNGGAL PAITO</title>
  <meta name="description" content="${description}" />
  <meta name="keywords" content="${keywords}" />
  <link rel="canonical" href="${canonical}" />
  <link rel="stylesheet" href="/tunggal-paito/style.css?v=4" />
  <link rel="stylesheet" href="/tunggal-paito/jp-trend.css?v=4" />
  <style>
    .apk-float-wrap {
      position: fixed;
      right: 16px;
      bottom: 22px;
      z-index: 9999;
      display: flex;
      align-items: center;
    }
    .apk-float-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 18px;
      background: linear-gradient(135deg, #4a0a18, #7a1228);
      color: #a3e635;
      font-family: sans-serif;
      font-size: 14px;
      font-weight: 800;
      letter-spacing: 1.5px;
      text-decoration: none;
      border-radius: 999px;
      border: 2px solid #a3e635;
      box-shadow: 0 0 10px rgba(163,230,53,.75), 0 0 22px rgba(163,230,53,.45), inset 0 0 8px rgba(163,230,53,.35);
      animation: apkGlowPulse 1.5s infinite ease-in-out;
    }
    .apk-float-close {
      position: absolute;
      top: -8px;
      right: -6px;
      width: 20px;
      height: 20px;
      border: 1.5px solid #a3e635;
      border-radius: 50%;
      background: #2b050d;
      color: #fff;
      font-size: 12px;
      font-weight: bold;
      cursor: pointer;
    }
    @keyframes apkGlowPulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.06); }
    }
  </style>
</head>
<body>
  <div class="container">

    <!-- HEADER -->
    <header class="header">
      <div class="logo-wrap">
        <img src="https://tunggalpaito.online/logo.png" alt="Logo TUNGGAL PAITO" width="76" height="76" loading="eager" />
      </div>
      <h1>TUNGGAL PAITO</h1>
      <div class="accent-divider"></div>
      <div class="badge-live">
        <span class="badge-dot"></span>
        <span>Arsip : ${tanggal}</span>
      </div>
    </header>

    <!-- NAVIGASI ANTAR PASARAN -->
    <nav class="market-nav" aria-label="Navigasi Pasaran">
${navHtml}
    </nav>

    <!-- IKLAN BERJEJER 3 KE BAWAH -->
    <section class="ad-stack" aria-label="Sponsor">
      <div class="ad-slot">
        <script>
          atOptions = { 'key' : '119c8bb3217ed264a8fa223c3197bf69', 'format' : 'iframe', 'height' : 50, 'width' : 320, 'params' : {} };
        </script>
        <script src="https://crypotential.com/119c8bb3217ed264a8fa223c3197bf69/invoke.js"></script>
      </div>
      <div class="ad-slot">
        <script>
          atOptions = { 'key' : '119c8bb3217ed264a8fa223c3197bf69', 'format' : 'iframe', 'height' : 50, 'width' : 320, 'params' : {} };
        </script>
        <script src="https://crypotential.com/119c8bb3217ed264a8fa223c3197bf69/invoke.js"></script>
      </div>
      <div class="ad-slot">
        <script>
          atOptions = { 'key' : '119c8bb3217ed264a8fa223c3197bf69', 'format' : 'iframe', 'height' : 50, 'width' : 320, 'params' : {} };
        </script>
        <script src="https://crypotential.com/119c8bb3217ed264a8fa223c3197bf69/invoke.js"></script>
      </div>
    </section>

    <!-- PREDIKSI ARSIP -->
    <section class="card">
      <div class="card-title center">
        <span>${judul}</span>
      </div>

      <div class="pred-grid">
        <div class="pred-box">
          <div class="pred-label">Kepala</div>
          <div class="pred-value">${kepala}</div>
        </div>
        <div class="pred-box">
          <div class="pred-label">Ekor</div>
          <div class="pred-value">${ekor}</div>
        </div>
        <div class="pred-box highlight-lime bbfs-full">
          <div class="pred-label">Angka Main</div>
          <div class="pred-value">${am}</div>
        </div>
        <div class="pred-box highlight-maroon bbfs-full">
          <div class="pred-label">BBFS 6 Digit</div>
          <div class="pred-value">${bbfs}</div>
        </div>
      </div>

      <div class="line-2d-header">
        <span>LINE 2D</span>
        <span class="jp-accuracy-text">ARSIP ${tanggal}</span>
      </div>
      <div class="line-2d">
        ${line2dPills}
      </div>
    </section>

    <!-- TOMBOL DOWNLOAD GAMBAR -->
    <button type="button" class="btn-download" id="downloadBtn">
      Download Gambar Arsip ${namaPasaranTitle}
    </button>

    <!-- RESULT TANGGAL TERSEBUT -->
    <section class="card">
      <div class="card-title">
        <span>Hasil Result ${namaPasaranTitle}</span>
        <span class="card-sub">${tanggal}</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            <tr class="latest-row">
              <td>${tanggal}</td>
              <td><div class="result-row-grid"><span class="res-chip">${result}</span></div></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- KETERANGAN & KATA KUNCI -->
    <section class="card">
      <div class="card-title">
        <span>Keterangan :</span>
      </div>
      <div class="method-list">
        <div class="method-item">
          <strong>Arsip Prediksi ${namaPasaranTitle} (${tanggal})</strong>
          Halaman ini adalah catatan arsip prediksi dan hasil result ${namaPasaranTitle} untuk tanggal ${tanggal}.
        </div>
      </div>
      <p class="note-disclaimer">Kata Kunci : ${keywords}</p>
    </section>

    <!-- TOMBOL KEMBALI -->
    <div class="btn-glow-4d3d-wrap">
      <a href="${DOMAIN}/arsip/" class="btn-glow-4d3d">
        LIHAT SEMUA ARSIP PREDIKSI
      </a>
    </div>

    <footer>
      &copy; ${year} <span>TUNGGAL PAITO</span>
    </footer>
  </div>

  <!-- POPUP APK -->
  <div class="apk-float-wrap" id="apkPopup">
    <a href="https://drive.google.com/file/d/15KVjwLlZWT5Rzyp9C5dA-OUKTdilAj9G/view?usp=drivesdk" target="_blank" rel="noopener noreferrer" class="apk-float-btn" aria-label="Download APK">APK</a>
    <button type="button" class="apk-float-close" aria-label="Tutup popup APK" onclick="document.getElementById('apkPopup').style.display='none';">&times;</button>
  </div>

  <script>
    const ARCHIVE_DATA = ${predPayload};
    const AD_LINK = "https://crypotential.com/mgccvrvt?key=b52217ccca9c3fd4b13e5d26673bceec";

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

    document.getElementById("downloadBtn").addEventListener("click", () => {
      window.open(AD_LINK, "_blank", "noopener,noreferrer");
      const canvas = document.createElement("canvas");
      canvas.width = 820;
      canvas.height = 850;
      const ctx = canvas.getContext("2d");

      const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      grad.addColorStop(0, "#4A0A18");
      grad.addColorStop(0.55, "#7A1228");
      grad.addColorStop(1, "#3D0814");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = "#A3E635";
      ctx.lineWidth = 4;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 40px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("TUNGGAL PAITO", canvas.width / 2, 92);

      ctx.fillStyle = "#A3E635";
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(ARCHIVE_DATA.pasaran + " • " + ARCHIVE_DATA.tanggal, canvas.width / 2, 132);

      drawRoundRect(ctx, 70, 175, 320, 130, 14);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#7A1228";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("KEPALA", 230, 215);
      ctx.font = "bold 48px sans-serif";
      ctx.fillText(ARCHIVE_DATA.kepala, 230, 275);

      drawRoundRect(ctx, 430, 175, 320, 130, 14);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "#7A1228";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("EKOR", 590, 215);
      ctx.font = "bold 48px sans-serif";
      ctx.fillText(ARCHIVE_DATA.ekor, 590, 275);

      drawRoundRect(ctx, 70, 330, 680, 110, 14);
      ctx.fillStyle = "#ECFCCB";
      ctx.fill();
      ctx.strokeStyle = "#84CC16";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#4A0A18";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("ANGKA MAIN", canvas.width / 2, 368);
      ctx.font = "bold 44px sans-serif";
      ctx.fillText(ARCHIVE_DATA.am.split("").join("  "), canvas.width / 2, 418);

      drawRoundRect(ctx, 70, 465, 680, 110, 14);
      ctx.fillStyle = "#4A0A18";
      ctx.fill();
      ctx.strokeStyle = "#A3E635";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#A3E635";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("BBFS 6 DIGIT", canvas.width / 2, 502);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 44px sans-serif";
      ctx.fillText(ARCHIVE_DATA.bbfs.split("").join(" • "), canvas.width / 2, 554);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("LINE 2D • ARSIP " + ARCHIVE_DATA.tanggal, canvas.width / 2, 622);

      const pills = (ARCHIVE_DATA.lines2d || []).slice(0, 10);
      const cols = 5, pillW = 92, pillH = 44, pillGapX = 16, pillGapY = 16, startY = 642;
      pills.forEach((num, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const itemsInRow = Math.min(cols, pills.length - row * cols);
        const rowWidth = itemsInRow * pillW + (itemsInRow - 1) * pillGapX;
        const px = (canvas.width - rowWidth) / 2 + col * (pillW + pillGapX);
        const py = startY + row * (pillH + pillGapY);

        drawRoundRect(ctx, px, py, pillW, pillH, 22);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.strokeStyle = "#A3E635";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#7A1228";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText(num, px + pillW / 2, py + 30);
      });

      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.font = "16px sans-serif";
      ctx.fillText("© ${year} TUNGGAL PAITO", canvas.width / 2, 795);

      const link = document.createElement("a");
      link.download = "arsip-" + ARCHIVE_DATA.slug + "-" + ARCHIVE_DATA.tanggal + ".png";
      link.href = canvas.toDataURL("image/png");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });
  </script>
</body>
</html>`;
}

// --- TARIK DATA ARSIP & BUAT HALAMAN HTML STATIS ---
async function generateArchivePages() {
  try {
    const res = await fetch(FIREBASE_ARSIP_URL, {
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    if (!res.ok) {
      console.warn(`Gagal mengambil data arsip (HTTP ${res.status}). Lanjut update sitemap...`);
      return;
    }

    const data = await res.json();
    if (!data || typeof data !== 'object') {
      console.log('Belum ada data arsip di database.');
      return;
    }

    let createdOrUpdated = 0;

    for (const [slug, dates] of Object.entries(data)) {
      if (!dates || typeof dates !== 'object') continue;
      const marketDir = path.join(ARSIP_DIR, slug);
      fs.mkdirSync(marketDir, { recursive: true });

      for (const [dateKey, entry] of Object.entries(dates)) {
        if (!entry || typeof entry !== 'object') continue;

        const outFile = path.join(marketDir, `${dateKey}.html`);
        const htmlContent = buildArchiveHtml(slug, dateKey, entry);

        const existing = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : null;
        if (existing !== htmlContent) {
          fs.writeFileSync(outFile, htmlContent, 'utf8');
          createdOrUpdated++;
        }
      }
    }

    console.log(`Arsip statis selesai dicek: ${createdOrUpdated} halaman baru/diperbarui.`);
  } catch (err) {
    console.warn('Gagal memproses arsip otomatis:', err.message);
  }
}

// --- FUNGSI REKURSIF MENARIK DAFTAR FILE HTML & MD ---
function getFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    const normalizedPath = filePath.replace(/\\/g, '/');

    if (
      normalizedPath.includes('node_modules') ||
      normalizedPath.includes('.git') ||
      normalizedPath.includes('.github') ||
      normalizedPath.includes('data') ||
      normalizedPath.includes('admin') ||
      normalizedPath.includes('.admin') ||
      normalizedPath === 'ads' ||
      normalizedPath.startsWith('ads/') ||
      normalizedPath.includes('/ads/') ||
      file.startsWith('.') ||
      file.toLowerCase() === 'readme.md' ||
      file === 'sitemap.xml' ||
      file === '404.html' ||
      file === 'robots.txt'
    ) return;

    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      getFiles(filePath, fileList);
    } else if (file.endsWith('.html') || file.endsWith('.md')) {
      fileList.push({
        path: filePath,
        mtime: stat.mtime
      });
    }
  });

  return fileList;
}

// --- UPDATE SITEMAP & ROBOTS.TXT ---
function updateSitemap() {
  const files = getFiles('.');
  let sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

  files.forEach(fileObj => {
    let cleanPath = fileObj.path
      .replace(/\\/g, '/')
      .replace(/^\.\//, '')
      .replace(/\/index\.html$/, '')
      .replace(/\.html$/, '')
      .replace(/\.md$/, '');

    if (cleanPath === 'index' || cleanPath === '') cleanPath = '';

    const url = `${DOMAIN}/${cleanPath}`;
    const lastMod = fileObj.mtime.toISOString().split('T')[0];

    sitemap += `  <url>\n    <loc>${url}</loc>\n    <lastmod>${lastMod}</lastmod>\n  </url>\n`;
  });

  sitemap += `</urlset>`;

  const robotsTxt = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /ads/',
    'Disallow: /README',
    '',
    `Sitemap: ${DOMAIN}/sitemap.xml`,
    ''
  ].join('\n');

  fs.writeFileSync('sitemap.xml', sitemap);
  fs.writeFileSync('robots.txt', robotsTxt);
  console.log('Sitemap dan Robots.txt berhasil diperbarui secara otomatis dengan tanggal terbaru!');
}

async function run() {
  await generateArchivePages();
  updateSitemap();
}

run();
