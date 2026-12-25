/* De Resetcamper: shared page script (nav, sticky booking button, old #links) */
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
  var ft = document.querySelector('.foot');
  function syncSticky() { if (st) st.classList.toggle('on', window.scrollY > 420 && (!ft || ft.getBoundingClientRect().top > window.innerHeight - 40)); }
  window.addEventListener('scroll', syncSticky, { passive: true }); syncSticky();

  // "Hou me op de hoogte" in de footer
  var sf = document.getElementById('signup');
  if (sf) sf.addEventListener('submit', function (e) {
    e.preventDefault();
    var em = document.getElementById('s-email'), ok = document.getElementById('s-ok'), msg = document.getElementById('s-msg'), btn = sf.querySelector('button');
    var v = em.value.trim(), good = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    em.toggleAttribute('aria-invalid', !good); ok.toggleAttribute('aria-invalid', !ok.checked);
    if (!good) { msg.textContent = 'Vul een geldig e-mailadres in.'; em.focus(); return; }
    if (!ok.checked) { msg.textContent = 'Vink aan dat je nieuws wilt ontvangen.'; ok.focus(); return; }
    btn.disabled = true; msg.textContent = 'Even geduld...';
    fetch('/api/interest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: v, akkoord: true, website: document.getElementById('s-web').value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'fout'); }); })
      .then(function () { sf.reset(); msg.textContent = 'Dank je. Je staat op de lijst en hoort van ons als er nieuws is.'; })
      .catch(function (err) { msg.textContent = err.message && err.message !== 'fout' ? err.message : 'Inschrijven lukt nu niet. Probeer het later opnieuw.'; })
      .then(function () { btn.disabled = false; });
  });

  // Schermtijd-rekenaar op de home: uren per dag naar volle dagen per jaar.
  var rk = document.getElementById('reken');
  if (rk) {
    var ru = document.getElementById('reken-uren'), ro = document.getElementById('reken-uur'), rt = document.getElementById('reken-uit');
    rk.addEventListener('submit', function (e) { e.preventDefault(); });
    var fmt = function (n) { return String(n).replace('.', ','); };
    var sync = function () {
      var u = Number(ru.value), d = Math.round(u * 365 / 24);
      ro.textContent = fmt(u) + ' uur';
      ru.setAttribute('aria-valuetext', fmt(u) + ' uur per dag');
      rt.innerHTML = 'Dat is ongeveer <b>' + d + ' volle ' + (d === 1 ? 'dag' : 'dagen') + '</b> per jaar.';
    };
    ru.addEventListener('input', sync); sync();
  }

})();
