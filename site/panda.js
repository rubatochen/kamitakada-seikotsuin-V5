// Living pandas: swaps each <img src="images/panda-*.svg"> for the same drawing inline,
// so it can breathe, blink and react to a tap. The motion itself is in style.css.
// Without this file (or with "reduce motion" on) the still pictures simply stay.
(function () {
  if (!window.fetch || !window.IntersectionObserver || !window.MutationObserver) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // length of each reaction in ms (same numbers as in style.css)
  var ACT = { wave: 1600, stretch: 1700, tea: 2400, clipboard: 2100, happy: 2200, read: 1900, point: 1400, sleep: 2600, peek: 1700, 'peek-side': 1700 };
  var SEL = 'img[src*="images/panda-"]';
  var files = {}, uid = 0, live = new Set();

  function load(src) {
    return files[src] || (files[src] = fetch(src).then(function (r) { if (!r.ok) throw 0; return r.text(); }));
  }

  function swap(img) {
    if (img.dataset.panda) return;
    img.dataset.panda = '1';
    var src = img.getAttribute('src');
    load(src).then(function (text) {
      if (!img.isConnected) return;
      var n = ++uid, box = document.createElement('template');
      // the same panda can appear twice in one document: keep the ids apart
      box.innerHTML = text.replace(/ id="([\w-]+)"/g, ' id="$1-' + n + '"').replace(/url\(#([\w-]+)\)/g, 'url(#$1-' + n + ')');
      var svg = box.content.querySelector('svg');
      if (!svg) return;
      ['id', 'width', 'height', 'style'].forEach(function (a) { if (img.hasAttribute(a)) svg.setAttribute(a, img.getAttribute(a)); });
      svg.setAttribute('class', ('panda ' + img.className).trim());
      svg.setAttribute('data-p', src.replace(/^.*panda-|\.svg.*$/g, ''));
      svg.setAttribute('aria-hidden', 'true');
      img.replaceWith(svg);
      seen.observe(svg);
    }).catch(function () { /* the still picture stays */ });
  }

  // only pandas on screen move
  var seen = new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      e.target.classList.toggle('is-live', e.isIntersecting);
      live[e.isIntersecting ? 'add' : 'delete'](e.target);
    });
  });

  function play(svg, cls, ms) {
    svg.classList.add(cls);
    setTimeout(function () { svg.classList.remove(cls); }, ms);
  }

  // every few seconds one of them does something small (blink, sway…): one at a time, never all together
  setInterval(function () {
    if (document.hidden) return;
    live.forEach(function (s) { if (!s.isConnected) { live.delete(s); seen.unobserve(s); } });
    var idle = Array.from(live).filter(function (s) { return !s.classList.contains('is-act') && !s.classList.contains('is-idle'); });
    if (idle.length) play(idle[Math.floor(Math.random() * idle.length)], 'is-idle', 1300);
  }, 2200);

  document.addEventListener('click', function (e) {
    var svg = e.target.closest && e.target.closest('svg.panda');
    if (!svg || svg.classList.contains('is-act')) return;
    svg.classList.remove('is-idle');
    play(svg, 'is-act', ACT[svg.dataset.p] || 1600);
  });

  function scan() { document.querySelectorAll(SEL).forEach(swap); }
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
})();
