/* De Resetcamper: shared page script (nav, sticky booking button, one reveal, old #links) */
(function () {
  // Old links such as /#verhaal still land on the right page.
  var old = { verhaal: '/over-ons', pakket: '/camper', tracker: '/over-ons#resettracker', pilot: '/pilot', vragen: '/vragen', privacy: '/privacy', boeken: '/boeken' };
  var h = location.hash.slice(1);
  if ((location.pathname === '/' || /index(\.html)?$/.test(location.pathname)) && old[h]) { location.replace(old[h]); return; }

  var nv = document.querySelector('.nav'), tg = nv && nv.querySelector('.navtoggle');
  if (tg) {
    tg.addEventListener('click', function () { var o = nv.classList.toggle('open'); tg.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { nv.classList.remove('open'); tg.setAttribute('aria-expanded', 'false'); } });
    window.addEventListener('resize', function () { if (window.innerWidth > 960) { nv.classList.remove('open'); tg.setAttribute('aria-expanded', 'false'); } });
  }

  var st = document.getElementById('sticky');
  function syncSticky() { if (st) st.classList.toggle('on', window.scrollY > 420); }
  window.addEventListener('scroll', syncSticky, { passive: true }); syncSticky();

  var els = document.querySelectorAll('.rv');
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }); }, { threshold: 0.12 });
  els.forEach(function (e) { io.observe(e); });
})();
