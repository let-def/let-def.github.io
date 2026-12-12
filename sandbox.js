// The sandbox page's glue: an inner site over the text areas' files, run by GardenerEngine; its pages shown in a
// frame (stylesheets inlined: the frame has no address of its own); an edit rebuilds what it touches.
(() => {
  const box = document.getElementById('sandbox');
  if (!box || typeof GardenerEngine === 'undefined') return;
  const areas = [...box.querySelectorAll('textarea[data-path]')];
  const status = box.querySelector('.sb-status'), pick = box.querySelector('.sb-pages'), view = box.querySelector('.sb-view');
  const files = {};
  for (const a of areas) files[a.dataset.path] = a.value;
  let t0 = performance.now();
  const site = GardenerEngine.create(files);
  const report = what => {
    const errs = site.errors();
    status.textContent = `${what} in ${(performance.now() - t0).toFixed(1)} ms` +
      (errs.length ? ' · ' + errs.map(e => `${e.module}: ${e.message}`).join(' · ') : ' · no errors');
    status.classList.toggle('sb-err', errs.length > 0);
  };
  const pages = () => site.outputs().filter(([p]) => p.endsWith('.html'));
  const show = () => {
    const outs = pages();
    const keep = pick.value;
    pick.replaceChildren(...outs.map(([p]) => new Option(p, p)));
    if (outs.some(([p]) => p === keep)) pick.value = keep;
    const doc = new DOMParser().parseFromString(site.output(pick.value) || '', 'text/html');
    for (const l of doc.querySelectorAll('link[rel=stylesheet]')) {
      const s = doc.createElement('style');
      s.textContent = site.output(l.getAttribute('href').replace(/^(\.\.\/)+/, '')) || '';
      l.replaceWith(s);
    }
    view.srcdoc = '<!DOCTYPE html>' + doc.documentElement.outerHTML;
  };
  report('Built');
  show();
  pick.addEventListener('change', show);
  for (const a of areas) {
    let last = a.value;
    a.addEventListener('input', () => {
      // the change as one delta: the common prefix and suffix kept
      const v = a.value;
      let s = 0;
      while (s < last.length && s < v.length && last[s] === v[s]) s++;
      let e = 0;
      while (e < last.length - s && e < v.length - s && last[last.length - 1 - e] === v[v.length - 1 - e]) e++;
      t0 = performance.now();
      site.edit(a.dataset.path, s, last.length - e, v.slice(s, v.length - e));
      last = v;
      report('Rebuilt');
      show();
    });
  }
})();
