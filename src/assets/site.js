(() => {
  'use strict';
  const root = document.documentElement;
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const themeButton = document.querySelector('[data-theme-toggle]');
  const currentTheme = () => root.dataset.theme || (systemTheme.matches ? 'dark' : 'light');
  function renderTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    themeButton?.setAttribute('aria-label', `Switch to the ${next} theme`);
    themeButton?.setAttribute('title', `Switch to the ${next} theme`);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', currentTheme() === 'dark' ? '#151c18' : '#f8f9f6');
  }
  themeButton?.addEventListener('click', () => {
    root.dataset.theme = currentTheme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (_) { /* Theme still works without storage. */ }
    renderTheme();
  });
  systemTheme.addEventListener('change', renderTheme);
  renderTheme();

  const filter = document.querySelector('[data-research-filter]');
  const search = document.querySelector('#paper-search');
  if (filter && search) {
    filter.hidden = false;
    const papers = [...document.querySelectorAll('[data-paper]')];
    const normalize = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const text = papers.map(paper => normalize(paper.textContent));
    const count = document.querySelector('[data-filter-count]');
    const empty = document.querySelector('[data-filter-empty]');
    search.addEventListener('input', () => {
      const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
      let matched = 0;
      papers.forEach((paper, i) => {
        paper.hidden = !terms.every(term => text[i].includes(term));
        if (!paper.hidden) matched++;
      });
      count.textContent = terms.length ? `${matched} / ${papers.length}` : '';
      empty.hidden = matched !== 0;
    });
    search.addEventListener('keydown', event => {
      if (event.key === 'Escape') { search.value = ''; search.dispatchEvent(new Event('input')); search.blur(); }
    });
  }

  document.querySelectorAll('pre > code').forEach(code => {
    if (!navigator.clipboard?.writeText) return;
    const button = document.createElement('button');
    button.className = 'copy-code';
    button.type = 'button';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code');
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = 'Copied';
        setTimeout(() => { button.textContent = 'Copy'; }, 1800);
      } catch (_) {
        button.textContent = 'Select code';
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });
    code.parentNode.prepend(button);
  });
})();
