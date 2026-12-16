function Pandoc(doc)
  local footer = pandoc.RawBlock('html', [[
<div class="project-email-footer" style="margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--c-border); font-size: 0.9rem; color: var(--c-ink-muted);">
  <p style="margin: 0;"><a href="/subscribe.html">Subscribe</a> to receive an email alert when a new data brief is published.</p>
</div>
]])
  table.insert(doc.blocks, footer)
  return doc
end
