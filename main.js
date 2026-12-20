const fs = require('fs');
const path = require('path');

const DOMAIN = 'https://tunggalpaito.online';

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

updateSitemap();
