<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9">
  <xsl:template match="/">
    <html>
      <head>
        <title>Sitemap XML - Tunggal Paito</title>
        <style>
          body { font-family: sans-serif; padding: 20px; background: #1a0a0d; color: #f5e6e8; }
          h2 { color: #e8b4bc; border-bottom: 2px solid #800020; padding-bottom: 8px; }
          table { width: 100%; border-collapse: collapse; background: #261015; box-shadow: 0 4px 12px rgba(0,0,0,0.4); }
          th, td { padding: 12px; border: 1px solid #4a1c26; text-align: left; }
          th { background: #800020; color: #ffffff; }
          tr:nth-child(even) { background: #2f141a; }
          tr:hover { background: #3d1a22; }
          a { color: #f2849e; text-decoration: none; }
          a:hover { color: #ffb3c6; text-decoration: underline; }
        </style>
      </head>
      <body>
        <h2>Sitemap Website Tunggal Paito</h2>
        <table>
          <tr>
            <th>URL</th>
            <th>Terakhir Diubah</th>
          </tr>
          <xsl:for-each select="s:urlset/s:url">
            <tr>
              <td><a href="{s:loc}"><xsl:value-of select="s:loc"/></a></td>
              <td><xsl:value-of select="s:lastmod"/></td>
            </tr>
          </xsl:for-each>
        </table>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
