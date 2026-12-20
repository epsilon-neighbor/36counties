<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:media="http://search.yahoo.com/mrss/">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="en">
      <head>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS Feed</title>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"/>
        <style>
          body {
            font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            background: #F8F7F4;
            color: #18181B;
            margin: 0;
            border-top: 3px solid #1E293B;
            line-height: 1.6;
          }
          .wrap {
            max-width: 46rem;
            margin: 2.5rem auto;
            padding: 0 1.25rem;
          }
          .banner {
            background: #FFFFFF;
            border: 1px solid #E4E1DA;
            border-left: 3px solid #C05621;
            border-radius: 5px;
            padding: 1.25rem 1.4rem;
            margin-bottom: 1.75rem;
          }
          .kicker {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.72rem;
            text-transform: uppercase;
            letter-spacing: 0.12em;
            color: #C05621;
            font-weight: 700;
            margin-bottom: 0.35rem;
          }
          h1 {
            font-family: Georgia, serif;
            font-size: 1.6rem;
            margin: 0 0 0.45rem;
            color: #18181B;
          }
          p.sub {
            margin: 0 0 0.9rem;
            color: #52525B;
            font-size: 0.94rem;
          }
          .url-row {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
            align-items: center;
          }
          code.feed-url {
            background: #F2F0EB;
            border: 1px solid #E4E1DA;
            border-radius: 4px;
            padding: 0.35rem 0.65rem;
            font-size: 0.85rem;
            color: #18181B;
          }
          .btn {
            padding: 0.38rem 0.85rem;
            background: #1E293B;
            color: #FFFFFF;
            border: none;
            border-radius: 4px;
            font-size: 0.82rem;
            font-weight: 600;
            cursor: pointer;
            text-decoration: none;
          }
          .btn:hover { background: #C05621; }
          .btn-secondary {
            background: #FFFFFF;
            color: #1E293B;
            border: 1px solid #E4E1DA;
          }
          .btn-secondary:hover {
            background: #F2F0EB;
            color: #1E293B;
          }
          .items { display: flex; flex-direction: column; gap: 0.9rem; }
          .item {
            background: #FFFFFF;
            border: 1px solid #E4E1DA;
            border-radius: 5px;
            padding: 1.05rem 1.25rem;
          }
          .item-title {
            font-family: Georgia, serif;
            font-size: 1.12rem;
            font-weight: 700;
            margin: 0 0 0.3rem;
          }
          .item-title a { color: #1E293B; text-decoration: none; }
          .item-title a:hover { color: #C05621; text-decoration: underline; }
          .item-desc { margin: 0 0 0.4rem; font-size: 0.92rem; color: #52525B; }
          .item-date {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.74rem;
            color: #71717A;
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="banner">
            <div class="kicker">RSS 2.0 Feed</div>
            <h1><xsl:value-of select="/rss/channel/title"/></h1>
            <p class="sub">
              This is an RSS feed for researchers, policy teams, newsrooms, and feed readers (Feedly, NetNewsWire, Slack RSS). Copy the feed URL below and paste it into your reader.
            </p>
            <div class="url-row">
              <code class="feed-url" id="rss-url"><xsl:value-of select="/rss/channel/atom:link/@href"/></code>
              <button type="button" class="btn" onclick="navigator.clipboard &amp;&amp; navigator.clipboard.writeText(document.getElementById('rss-url').textContent).then(() => {{ this.textContent = '✓ Copied'; setTimeout(() => this.textContent = 'Copy Feed URL', 2000); }})">Copy Feed URL</button>
              <a class="btn btn-secondary" href="/">← Back to 36counties.org</a>
            </div>
          </div>

          <div class="items">
            <xsl:for-each select="/rss/channel/item">
              <div class="item">
                <h2 class="item-title">
                  <a>
                    <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                    <xsl:value-of select="title"/>
                  </a>
                </h2>
                <p class="item-desc"><xsl:value-of select="description"/></p>
                <div class="item-date"><xsl:value-of select="pubDate"/></div>
              </div>
            </xsl:for-each>
          </div>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
