const fs = require('fs');
const path = require('path');

const DOMAIN = 'https://tunggalpaito.online';
const FIREBASE_ARSIP_URL = 'https://komentar-web-f9e2e-default-rtdb.asia-southeast1.firebasedatabase.app/arsip.json';
const ARSIP_DIR = path.join('.', 'arsip');

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// --- BANGUN HTML STATIS PER PASARAN & TANGGAL ---
function buildArchiveHtml(slug, dateKey, entry) {
    const namaPasaran = escapeHtml(String(entry.namaPasaran || slug).toUpperCase());
    const tanggal = escapeHtml(String(entry.tanggal || dateKey));
    const judul = escapeHtml(String(entry.judul || `Prediksi ${namaPasaran} ${tanggal}`));
    const result = escapeHtml(String(entry.result || '-'));
    const bbfs = escapeHtml(String(entry.bbfs || '-'));
    const cb = escapeHtml(String(entry.colokBebas || '-'));
    const tunggal = escapeHtml(String(entry.angkaTunggal || '-'));
    const line2dRaw = String(entry.line2d || '').trim();
    const line2dBlock = line2dRaw
        ? `<div class="item full"><small>Line 2D</small><b>${escapeHtml(line2dRaw)}</b></div>`
        : '';
    const keywords = escapeHtml(String(entry.keywords || `prediksi ${slug}, hasil ${slug} ${tanggal}`));
    const description = escapeHtml(`${judul}. Result: ${result}. BBFS: ${bbfs}, Colok Bebas: ${cb}, Angka Tunggal: ${tunggal}.`);
    const canonical = `${DOMAIN}/arsip/${slug}/${dateKey}`;

    return `<!doctype html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${judul} - Tunggal Paito</title>
<meta name="description" content="${description}">
<meta name="keywords" content="${keywords}">
<link rel="canonical" href="${canonical}">
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background:#12060a; color:#fff5f7; margin:0; padding:20px 14px; line-height:1.5; }
  .wrap { max-width:680px; margin:0 auto; background:#1d0a10; border:1px solid rgba(251,113,133,.2); border-radius:14px; padding:18px; }
  h1 { font-size:20px; color:#fde68a; margin:0 0 8px; }
  .meta { font-size:12px; color:#c9a7b0; margin-bottom:14px; }
  .result { background:rgba(110,231,183,.08); border:1px solid rgba(110,231,183,.3); border-radius:10px; padding:12px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; }
  .result span { font-size:12px; color:#6ee7b7; font-weight:700; text-transform:uppercase; }
  .result b { font-size:20px; color:#fde68a; font-family:monospace; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:14px; }
  .item { background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); border-radius:8px; padding:8px 10px; }
  .item.full { grid-column:span 2; }
  .item small { display:block; font-size:10px; color:#c9a7b0; text-transform:uppercase; }
  .item b { font-family:monospace; font-size:14px; word-break:break-word; }
  .kw { font-size:11px; color:#c9a7b0; border-top:1px dashed rgba(255,255,255,.1); padding-top:10px; margin-top:12px; }
  .links { display:flex; gap:8px; flex-wrap:wrap; margin-top:16px; }
  .btn { text-decoration:none; font-size:12px; font-weight:800; padding:8px 16px; border-radius:999px; background:linear-gradient(135deg,#fde68a,#fbbf24); color:#12060a; display:inline-flex; align-items:center; gap:6px; }
  .btn.alt { background:rgba(251,113,133,.16); color:#fff5f7; border:1px solid rgba(251,113,133,.35); }
  .btn svg { width:14px; height:14px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>${judul}</h1>
  <div class="meta">Pasaran: <b>${namaPasaran}</b> &bull; Tanggal: <b>${tanggal}</b></div>
  <div class="result"><span>Result</span><b>${result}</b></div>
  <div class="grid">
    <div class="item"><small>BBFS</small><b>${bbfs}</b></div>
    <div class="item"><small>Colok Bebas</small><b>${cb}</b></div>
    <div class="item full"><small>Angka Tunggal</small><b>${tunggal}</b></div>
    ${line2dBlock}
  </div>
  <div class="links">
    <a class="btn" href="${DOMAIN}/angka-tunggal/sydney-pools">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 16L3 6l5.5 4L12 4l3.5 6L21 6l-2 10H5zm0 2h14v2H5v-2z"/></svg>
      TUNGGAL PAITO
    </a>
    <a class="btn alt" href="${DOMAIN}/arsip/">Semua Arsip</a>
  </div>
  <div class="kw">${keywords}</div>
</div>
</body>
</html>
`;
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

                // Tulis hanya jika file belum ada atau isinya berubah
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

        // Lewatkan direktori atau file sistem yang tidak perlu dimasukkan ke sitemap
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
                mtime: stat.mtime // Mengambil tanggal modifikasi file asli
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
        // Format tanggal update otomatis (YYYY-MM-DD)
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
