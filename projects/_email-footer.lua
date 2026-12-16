function Pandoc(doc)
  local footer = pandoc.RawBlock('html', [[
<div class="project-email-footer" style="margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--c-border); font-size: 0.9rem; color: var(--c-ink-muted);">
  <p style="margin: 0;"><strong style="color: var(--c-ink);">Get new Oregon data briefs by email:</strong> <a href="https://buttondown.com/36counties" target="_blank" rel="noopener">Subscribe for free alerts</a> &middot; No ads, no spam, unsubscribe anytime.</p>
</div>
]])
  table.insert(doc.blocks, footer)
  return doc
end
