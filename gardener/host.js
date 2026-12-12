// The host of Gardener in Gardener: an editor over the editor's services (GardenerServices: the files, parsed;
// their highlighting), connected to a guest in a frame (the engine with the DOM it renders: Gardener's own
// preview, from gardener-engine.js), by messages only, as Gardener's editor is to its preview. The guest builds
// and shows the page, patched; the host asks it what the name at the caret means, what can be typed there, and
// where a definition is. A click in the page puts the caret on its source; a link inside the site follows.
(async () => {
  const box = document.getElementById('gig');
  if (!box || typeof GardenerServices === 'undefined') return;
  const $ = s => box.querySelector(s);
  const ta = $('.gig-ta'), hl = $('.gig-hl'), tabs = $('.gig-files'), status = $('.gig-status');
  const info = $('.gig-info'), comp = $('.gig-comp'), pick = $('.gig-pages'), view = $('.gig-view');

  const files = {};
  for (const t of box.querySelectorAll('.gig-src textarea[data-path]')) files[t.dataset.path] = t.value;
  const site = GardenerServices.create(files);
  status.textContent = 'Starting the engine…';
  const program = await (await fetch('gardener-engine.js')).text();
  const engine = site.connect(view, { engine: program, page: 'index.dj' });
  let current = 'index.dj', errors = [], builds = 0;

  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ---- the editor: the textarea over its highlighted copy ----
  const paint = () => {
    const t = site.file(current) || '';
    hl.innerHTML = site.highlight(current) + (t === '' || t.endsWith('\n') ? ' ' : '');
    hl.scrollTop = ta.scrollTop;
  };
  const showTabs = () => {
    tabs.replaceChildren(...site.paths().map(p => {
      const b = document.createElement('button');
      b.textContent = p;
      b.className = (p === current ? 'on' : '') + (errors.some(e => e.file === p) ? ' err' : '');
      b.onclick = () => open(p);
      return b;
    }));
  };
  const open = (p, sel) => {
    current = p;
    ta.value = site.file(p) || '';
    last = ta.value;
    if (sel) { ta.focus(); ta.setSelectionRange(sel[0], sel[1]); }
    cursor();
    closeComp();
    showTabs();
    paint();
    hint();
  };
  ta.addEventListener('scroll', () => { hl.scrollTop = ta.scrollTop; });

  // an edit, as one delta (the common prefix and suffix kept), to the services, which tell the engine
  let last = '';
  const edited = () => {
    const v = ta.value;
    let s = 0;
    while (s < last.length && s < v.length && last[s] === v[s]) s++;
    let e = 0;
    while (e < last.length - s && e < v.length - s && last[last.length - 1 - e] === v[v.length - 1 - e]) e++;
    site.edit(current, s, last.length - e, v.slice(s, v.length - e));
    last = v;
    paint();
  };
  ta.addEventListener('input', () => { edited(); hint(); if (!comp.hidden) complete(); });

  // the caret, shown in the guest's page too (where its source is)
  const cursor = () => engine.cursor(current, ta.selectionStart, ta.selectionEnd, document.activeElement === ta);
  for (const ev of ['keyup', 'click', 'focus', 'blur', 'select']) ta.addEventListener(ev, () => setTimeout(cursor));

  // ---- the info line: what the name at the caret means ----
  let asked = 0;
  const hint = () => {
    const n = ++asked, at = ta.selectionStart;
    engine.ask('hint', current, at).then(h => {
      if (n !== asked) return;
      if (h.t === 'name') {
        const doc = (h.r.doc || '').split('\n')[0];
        info.innerHTML = `${esc(h.what)}<b>${esc(h.r.kind)}</b> <code>${esc(h.r.sig)}</code>${doc ? ' — ' + esc(doc) : ''}`;
      } else if (h.t === 'label') {
        info.innerHTML = `label <code>${esc(h.label)}</code>` + (h.row ? ` — ${esc(h.row[0])} ${esc(h.row[1])} ${esc(h.row[2])}` : ' (not asserted)');
      } else info.textContent = ' ';
    }, () => {});
  };
  for (const ev of ['click', 'keyup']) ta.addEventListener(ev, e => { if (!(e.key && /^(Arrow|Home|End|Page)/.test(e.key)) && ev === 'keyup') return; hint(); });

  // ---- completion (Ctrl+Space) ----
  let items = [], range = null, on = 0;
  const closeComp = () => { comp.hidden = true; items = []; };
  const showComp = () => {
    comp.replaceChildren(...items.map((x, i) => {
      const li = document.createElement('li');
      li.innerHTML = `${esc(x.label)}<small>${esc(x.detail)}</small>`;
      li.className = i === on ? 'on' : '';
      li.title = x.doc;
      li.onmousedown = e => { e.preventDefault(); accept(i); };
      return li;
    }));
    comp.hidden = items.length === 0;
    comp.children[on]?.scrollIntoView({ block: 'nearest' });
  };
  const complete = () => {
    const at = ta.selectionStart;
    engine.ask('completion', current, at).then(c => {
      const word = ta.value.slice(c.range[0], at);
      items = c.items.filter(x => x.label.startsWith(word));
      range = c.range;
      on = 0;
      showComp();
    }, closeComp);
  };
  const accept = i => {
    const x = items[i];
    if (!x) return;
    ta.setRangeText(x.label, range[0], ta.selectionStart, 'end');
    closeComp();
    edited();
    hint();
  };

  // ---- go to definition (F12) ----
  const definition = () => {
    engine.ask('definition', current, ta.selectionStart).then(d => {
      if (d.t === 'goto') open(d.at[0], [d.at[1], d.at[2]]);
      else if (d.t === 'nosource') info.innerHTML = `<code>${esc(d.r.sig)}</code> is ${d.r.kind === 'form' ? 'a special form' : 'a builtin'}: no source`;
      else info.textContent = 'No definition here.';
    }, () => {});
  };

  ta.addEventListener('keydown', e => {
    if (!comp.hidden) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; showComp(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); accept(on); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeComp(); return; }
    }
    if (e.key === ' ' && e.ctrlKey) { e.preventDefault(); complete(); }
    else if (e.key === 'F12') { e.preventDefault(); definition(); }
    else if (e.key === 'Enter' && ta.selectionStart === ta.selectionEnd) {
      // in code, a new line indented two past the paren still open
      const col = site.openerCol(current, ta.selectionStart);
      if (col !== null) { e.preventDefault(); ta.setRangeText('\n' + ' '.repeat(col + 2), ta.selectionStart, ta.selectionEnd, 'end'); edited(); }
    }
  });

  // ---- the inner site's pages: the guest shows one, a module; the select names it by its output ----
  let outs = [];
  const pages = async () => {
    outs = ((await engine.request('paths').catch(() => null)) || []).filter(([p]) => p.endsWith('.html'));
    const keep = pick.value;
    pick.replaceChildren(...outs.map(([p]) => new Option(p, p)));
    if (outs.some(([p]) => p === keep)) pick.value = keep;
    else if (outs.some(([p]) => p === 'index.html')) pick.value = 'index.html';
  };
  pick.addEventListener('change', () => { const o = outs.find(([p]) => p === pick.value); if (o) engine.page(o[1]); });
  // a link followed in the guest: the module it shows now
  engine.on('page', m => { const o = outs.find(([, q]) => q === m); if (o) pick.value = o[0]; });
  // a click in its page: the caret on the source
  engine.on('open', o => { if (o.file !== current) open(o.file, o.start === undefined ? null : [o.start, o.end]); });
  engine.on('select', s => open(s.file, [s.start, s.end]));

  // ---- after each build ----
  engine.on('report', r => {
    errors = r.errors;
    status.textContent = `Built (${++builds}): ${r.run.what}, ${r.run.ms.toFixed(1)} ms` +
      (errors.length ? ' · ' + errors.map(e => `${e.module}: ${e.message}`).join(' · ') : ' · no errors');
    status.classList.toggle('err', errors.length > 0);
    showTabs();
    paint();
    hint();
    pages();
  });

  open(current);
})();
