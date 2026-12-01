(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var utm = window.__utm || {};
  var noQuery = window.__noQuery === true;   /* hosts that cannot serve query strings */

  function byId(id) { return doc.getElementById(id); }
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }

  /* ---- UTM: every link to sign-up / login keeps the campaign tags ---- */
  function withUtm(url) {
    if (noQuery || !url || url.charAt(0) === '#') return url;
    var hash = '', query = '';
    var i = url.indexOf('#');
    if (i > -1) { hash = url.slice(i); url = url.slice(0, i); }
    i = url.indexOf('?');
    if (i > -1) { query = url.slice(i + 1); url = url.slice(0, i); }
    var params = new URLSearchParams(query);
    Object.keys(utm).forEach(function (key) {
      if (!params.has(key)) params.set(key, utm[key]);
    });
    var str = params.toString();
    return url + (str ? '?' + str : '') + hash;
  }

  all('a[data-utm]').forEach(function (a) {
    a.setAttribute('href', withUtm(a.getAttribute('href')));
  });

  /* ---- Language switch: same page, same query string and anchor ---- */
  all('a[data-lang]').forEach(function (a) {
    var base = a.getAttribute('href');
    function update() {
      a.setAttribute('href', (noQuery ? base : withUtm(base + location.search)) + location.hash);
    }
    update();
    a.addEventListener('click', function () {
      update();
      try { localStorage.setItem('lang', a.getAttribute('data-lang')); } catch (e) {}
    });
  });

  /* ---- Header: thin border once the page is scrolled ---- */
  var header = byId('header');
  if (header) {
    var onScroll = function () {
      header.classList.toggle('is-stuck', window.scrollY > 4);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---- Mobile menu ---- */
  var menu = byId('menu');
  var burger = doc.querySelector('.burger');
  if (menu && burger) {
    var openMenu = function () {
      if (menu.showModal) menu.showModal(); else menu.setAttribute('open', '');
      burger.setAttribute('aria-expanded', 'true');
      root.classList.add('menu-open');
    };
    var afterClose = function () {
      burger.setAttribute('aria-expanded', 'false');
      root.classList.remove('menu-open');
    };
    var closeMenu = function () {
      if (menu.close) menu.close(); else { menu.removeAttribute('open'); afterClose(); }
    };
    burger.addEventListener('click', openMenu);
    menu.addEventListener('close', afterClose);
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a, .menu-close')) closeMenu();
    });
    if (window.matchMedia) {
      var wide = window.matchMedia('(min-width: 1080px)');
      var onWide = function (e) { if (e.matches && menu.open) closeMenu(); };
      if (wide.addEventListener) wide.addEventListener('change', onWide); else wide.addListener(onWide);
    }
  }

  /* ---- Partner bar: closing hides the bar, the bonus stays ---- */
  var pbarClose = byId('pbar-close');
  if (pbarClose) {
    pbarClose.addEventListener('click', function () {
      root.setAttribute('data-pbar-closed', '');
      try { sessionStorage.setItem('pbar', 'closed'); } catch (e) {}
    });
  }

  /* ---- Calculator ---- */
  var dataEl = byId('calc-data');
  var cfg = dataEl ? JSON.parse(dataEl.textContent) : null;   /* rates and labels, shared with the cabinet placeholder */
  var coinByTicker = {};
  if (cfg) cfg.coins.forEach(function (c) { coinByTicker[c.ticker] = c; });
  var fmt = function (n, digits) {
    return n.toLocaleString(cfg.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };
  var fmtRate = function (r) {
    return r.toLocaleString(cfg.locale, { maximumFractionDigits: 2 }) + '% ' + cfg.perMonth;
  };
  /* Swaps a coin disc to the given coin: its colour class and its glyph. */
  var setCoinIcon = function (el, coin) {
    if (!el) return;
    el.className = el.className.replace(/\bcoin-(?!sm\b|xs\b)[a-z0-9]+\b/g, '').replace(/\s+/g, ' ').trim() + ' coin-' + coin.icon;
    var use = el.querySelector('use');
    if (use) use.setAttribute('href', '#i-' + coin.icon);
  };
  var CALC_KEY = 'calc';   /* last valid calculation, for hosts that cannot pass it in the link */

  var form = byId('calc-form');
  if (cfg && form) {
    var coinSel = byId('coin');
    var amountEl = byId('amount');
    var errEl = byId('amount-err');
    var unitEl = byId('amount-unit');
    var coinIcon = byId('coin-icon');
    var cta = byId('calc-cta');
    var outIncome = byId('res-income');
    var outTotal = byId('res-total');
    var outRate = byId('res-rate');
    var outMonth = byId('res-month');
    var outQuick = byId('calc-quick-value');   /* short result next to the field, phones only */
    var quickBox = byId('calc-quick');
    var warnEl = byId('res-warn');
    var resultBox = doc.querySelector('.result');
    var slider = byId('amount-slider');
    var rangeBox = byId('amount-range');
    var outEnds = byId('res-ends');
    var outMin = byId('range-min');
    var outMax = byId('range-max');
    var limitMsg = '';
    var dateFmt = new Intl.DateTimeFormat(cfg.locale, { day: 'numeric', month: 'long', year: 'numeric' });
    var DASH = '—';

    var lastCalc = null;
    var picker = null;

    /* Accepts "1000", "1 000", "1000,5", "1000.5"; in English also "1,000.50". */
    var parseAmount = function (raw) {
      var s = raw.replace(/[\s  ]/g, '');
      if (s === '') return null;
      s = s.replace(/[.,]$/, '');   /* "12," while the decimals are still being typed */
      if (cfg.decimal === '.' && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
      if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
      return parseFloat(s);
    };

    var term = function () {
      var checked = form.querySelector('input[name="term"]:checked');
      return checked ? parseInt(checked.value, 10) : cfg.term;
    };

    var setError = function (msg) {
      errEl.textContent = msg || '';
      if (msg) amountEl.setAttribute('aria-invalid', 'true'); else amountEl.removeAttribute('aria-invalid');
    };

    /* Writes the three figures. `low` = a real number below the plan minimum: the figures stay
       visible but muted, and the panel repeats the reason, so it never reads as a valid offer. */
    var show = function (income, total, monthly, low) {
      outIncome.textContent = income;
      outIncome.setAttribute('data-size', income.length > 20 ? 's' : income.length > 14 ? 'm' : 'l');
      outTotal.textContent = total;
      outMonth.textContent = monthly;
      if (outQuick) outQuick.textContent = income;
      if (quickBox) quickBox.classList.toggle('is-low', !!low);
      if (resultBox) resultBox.classList.toggle('is-low', !!low);
      if (warnEl) { warnEl.textContent = low ? limitMsg : ''; warnEl.hidden = !low; }
    };

    /* The sign-up link carries the calculation only when it is one the plan accepts. */
    var setLink = function (coin, amount, months) {
      var base = cta.getAttribute('data-base');
      lastCalc = coin ? { coin: coin.ticker, amount: String(amount), term: String(months) } : null;
      if (noQuery || !coin) { cta.setAttribute('href', withUtm(base)); return; }
      var sep = base.indexOf('?') > -1 ? '&' : '?';
      cta.setAttribute('href', withUtm(base + sep + 'coin=' + encodeURIComponent(coin.ticker) +
        '&amount=' + encodeURIComponent(String(amount)) + '&term=' + months));
    };

    var blank = function () {
      show(DASH, DASH, DASH, false);
      setLink(null);
      if (outEnds) outEnds.textContent = DASH;
    };

    /* Amount slider on a logarithmic scale between the coin's min and max (100 steps), as in the
       partner's cabinet: equal travel per order of magnitude, amounts rounded to two significant digits. */
    var amountText = function (n, coin) { return fmt(n, n >= 1 ? (coin.decimals > 2 ? 2 : 0) : coin.decimals).replace(/([.,]\d*?)0+$/, '$1').replace(/[.,]$/, '') + ' ' + coin.ticker; };
    var toSlider = function (n, coin) {
      if (!(n > coin.min)) return 0;
      if (n >= coin.max) return 100;
      return Math.round(Math.log(n / coin.min) / Math.log(coin.max / coin.min) * 100);
    };
    var fromSlider = function (p, coin) {
      if (p <= 0) return coin.min;
      if (p >= 100) return coin.max;
      var v = coin.min * Math.pow(coin.max / coin.min, p / 100);
      var unit = Math.pow(10, Math.floor(Math.log10(v)) - 1);
      return Number((Math.round(v / unit) * unit).toPrecision(12));
    };
    var inputText = function (n) {
      var s = String(n);
      return cfg.decimal === ',' ? s.replace('.', ',') : s;
    };
    var paintSlider = function (p) {
      if (!slider) return;
      slider.value = p;
      slider.style.setProperty('--fill', p + '%');
    };

    var update = function () {
      var coin = coinByTicker[coinSel.value];
      var months = term();
      var amount = parseAmount(amountEl.value);
      unitEl.textContent = coin.ticker;
      setCoinIcon(coinIcon, coin);
      if (picker) picker.sync();
      outRate.textContent = fmtRate(coin.rate);

      var hasRange = !!(coin.min && coin.max);
      if (rangeBox) rangeBox.hidden = !hasRange;
      if (hasRange) {
        outMin.textContent = amountText(coin.min, coin);
        outMax.textContent = amountText(coin.max, coin);
        if (slider) slider.setAttribute('aria-label', cfg.sliderLabel.replace('{asset}', coin.ticker));
      }

      if (amount === null) { setError(''); blank(); paintSlider(0); return; }
      if (isNaN(amount) || !isFinite(amount)) { setError(cfg.errNan); blank(); return; }
      if (hasRange && document.activeElement !== slider) paintSlider(toSlider(amount, coin));
      if (slider) slider.setAttribute('aria-valuetext', amountText(amount, coin));

      var below = !!coin.min && amount < coin.min;
      var above = !!coin.max && amount > coin.max;
      limitMsg = below ? cfg.errMin.replace('{amount}', amountText(coin.min, coin))
               : above ? cfg.errMax.replace('{amount}', amountText(coin.max, coin)) : '';
      if (amount === 0) { setError(coin.min ? limitMsg : cfg.errNan); blank(); return; }
      var low = below || above;
      setError(limitMsg);
      if (outEnds) outEnds.textContent = dateFmt.format(new Date(Date.now() + Math.round(months / 12 * 365) * 864e5));

      var monthly = amount * coin.rate / 100;
      var income = monthly * months;
      show('+' + fmt(income, coin.decimals) + ' ' + coin.ticker,
        fmt(amount + income, coin.decimals) + ' ' + coin.ticker,
        fmt(monthly, coin.decimals) + ' ' + coin.ticker, low);
      if (low) setLink(null); else setLink(coin, amount, months);
    };

    /* Stablecoins and BTC/ETH live on different scales, so each group keeps its own amount.
       Switching groups restores what was typed there before; an untouched default is swapped
       for the other group's default; a typed amount is never silently replaced. */
    /* Each coin keeps its own amount: a coin opened for the first time starts at its default
       (1000 USDT, 0.05 BTC, 1 ETH), and going back to a coin restores what was typed there. */
    var saved = {};
    var current = coinSel.value;

    var onCoinChange = function () {
      var next = coinSel.value;
      if (next !== current) {
        saved[current] = amountEl.value;
        var c = coinByTicker[next];
        amountEl.value = saved[next] !== undefined ? saved[next] : (c.default != null ? inputText(c.default) : amountEl.value);
        current = next;
      }
      update();
    };

    coinSel.addEventListener('change', onCoinChange);

    /* Coin picker: a native <select> cannot show icons, so the field becomes a button with a
       listbox. The <select> stays in the page as the source of truth (and as the fallback without JS). */
    picker = (function () {
      var wrap = coinSel.parentElement;
      var opts = Array.prototype.slice.call(coinSel.options);
      var labelId = 'coin-label';
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.id = 'coin-btn';
      btn.className = 'control coin-btn';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', 'coin-list');
      btn.setAttribute('aria-labelledby', labelId + ' coin-btn');
      var list = doc.createElement('ul');
      list.id = 'coin-list';
      list.className = 'coin-list';
      list.setAttribute('role', 'listbox');
      list.setAttribute('tabindex', '-1');
      list.setAttribute('aria-labelledby', labelId);
      list.hidden = true;
      var items = opts.map(function (o, i) {
        var coin = coinByTicker[o.value];
        var li = doc.createElement('li');
        li.id = 'coin-opt-' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('data-value', o.value);
        li.innerHTML = '<span class="coin coin-xs coin-' + coin.icon + '" aria-hidden="true"><svg><use href="#i-' + coin.icon + '"/></svg></span><span></span>';
        li.lastChild.textContent = o.textContent;
        list.appendChild(li);
        return li;
      });
      var active = 0;
      var setActive = function (i) {
        active = (i + items.length) % items.length;
        items.forEach(function (li, k) { li.classList.toggle('is-active', k === active); });
        list.setAttribute('aria-activedescendant', items[active].id);
        items[active].scrollIntoView({ block: 'nearest' });
      };
      var open = function () {
        list.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        setActive(coinSel.selectedIndex);
        list.focus();
      };
      var close = function (refocus) {
        list.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        if (refocus) btn.focus();
      };
      var choose = function (i) {
        if (coinSel.selectedIndex !== i) {
          coinSel.selectedIndex = i;
          coinSel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        close(true);
      };
      btn.addEventListener('click', function () { if (list.hidden) open(); else close(true); });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); }
      });
      list.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
        else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
        else if (e.key === 'End') { e.preventDefault(); setActive(items.length - 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
        else if (e.key === 'Escape') { e.preventDefault(); close(true); }
        else if (e.key === 'Tab') { close(false); }
        else if (e.key.length === 1) {
          var ch = e.key.toLowerCase();
          for (var k = 1; k <= items.length; k++) {
            var j = (active + k) % items.length;
            if (opts[j].value.toLowerCase().charAt(0) === ch) { setActive(j); break; }
          }
        }
      });
      list.addEventListener('click', function (e) {
        var li = e.target.closest('[role="option"]');
        if (li) choose(items.indexOf(li));
      });
      list.addEventListener('mousemove', function (e) {
        var li = e.target.closest('[role="option"]');
        if (li && items.indexOf(li) !== active) setActive(items.indexOf(li));
      });
      doc.addEventListener('pointerdown', function (e) {
        if (!list.hidden && !wrap.contains(e.target)) close(false);
      });
      wrap.appendChild(btn);
      wrap.appendChild(list);
      wrap.classList.add('is-enhanced');
      byId(labelId).setAttribute('for', 'coin-btn');
      return {
        sync: function () {
          btn.textContent = opts[coinSel.selectedIndex].textContent;
          items.forEach(function (li, k) { li.setAttribute('aria-selected', k === coinSel.selectedIndex ? 'true' : 'false'); });
        }
      };
    })();
    amountEl.addEventListener('input', update);
    if (slider) {
      slider.addEventListener('input', function () {
        var coin = coinByTicker[coinSel.value];
        var p = Number(slider.value);
        slider.style.setProperty('--fill', p + '%');
        amountEl.value = inputText(fromSlider(p, coin));
        update();
      });
    }
    all('input[name="term"]', form).forEach(function (r) { r.addEventListener('change', update); });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    /* A row in the rate card opens the calculator with that coin selected. */
    all('.rate-row[data-coin]').forEach(function (row) {
      row.addEventListener('click', function () {
        var ticker = row.getAttribute('data-coin');
        if (coinByTicker[ticker]) { coinSel.value = ticker; onCoinChange(); }
      });
    });

    /* The calculator's own button hands the calculation to the next page; any other
       sign-up button starts clean, so an old calculation is never shown as the visitor's choice. */
    all('a[data-utm]').forEach(function (a) {
      a.addEventListener('click', function () {
        try {
          if (a === cta && lastCalc) sessionStorage.setItem(CALC_KEY, JSON.stringify(lastCalc));
          else sessionStorage.removeItem(CALC_KEY);
        } catch (e) {}
      });
    });

    update();
  }

  /* ---- Cabinet placeholder: show the calculation the visitor arrived with ---- */
  var stubCalc = byId('stub-calc');
  if (cfg && stubCalc) {
    var query = new URLSearchParams(location.search);
    var picked = { coin: query.get('coin'), amount: query.get('amount'), term: query.get('term') };
    if (!picked.coin) {
      try { picked = JSON.parse(sessionStorage.getItem(CALC_KEY) || 'null') || picked; } catch (e) {}
    }
    var pCoin = coinByTicker[picked.coin];
    var pAmount = /^\d+(\.\d+)?$/.test(String(picked.amount)) ? parseFloat(picked.amount) : NaN;
    var pMonths = parseInt(picked.term, 10);
    var pTerm = cfg.terms.filter(function (t) { return t.m === pMonths; })[0];
    if (pCoin && pTerm && pAmount > 0 && pAmount < 1e12 && !(pCoin.min && pAmount < pCoin.min) && !(pCoin.max && pAmount > pCoin.max)) {
      byId('stub-coin').textContent = pCoin.ticker + ', ' + fmtRate(pCoin.rate);
      setCoinIcon(byId('stub-coin-icon'), pCoin);
      byId('stub-amount').textContent = fmt(pAmount, pCoin.decimals) + ' ' + pCoin.ticker;
      byId('stub-term').textContent = pTerm.label;
      byId('stub-income').textContent = '+' + fmt(pAmount * pCoin.rate / 100 * pMonths, pCoin.decimals) + ' ' + pCoin.ticker;
      stubCalc.hidden = false;
    }
  }
})();

/* The income-source drawings are still by default and move only while the pointer is over their card
   (CSS pauses the CSS animations; the SVG motion paths are paused and resumed here). Reduced motion keeps them still. */
(function () {
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.src-tile').forEach(function (card) {
    var svg = card.querySelector('.src-art svg');
    if (!svg || !svg.pauseAnimations) return;
    svg.pauseAnimations();
    if (still) return;
    card.addEventListener('pointerenter', function () { svg.unpauseAnimations(); });
    card.addEventListener('pointerleave', function () { svg.pauseAnimations(); });
  });
})();

/* "schema" style: the first screen's backdrop, an ASCII flow field (after "Background ASCII Flow").
   A grid of short strokes | / - \ is laid over the hero; each stroke turns with a slowly drifting
   flow (smooth 3D value noise over x, y and time) and fades in and out with a second noise layer,
   so only a scatter of strokes is visible at a time. A few strokes take the brand green; strokes
   near the pointer brighten. Stops off-screen and in hidden tabs; reduced motion draws one still frame. */
(function () {
  'use strict';
  var canvas = document.querySelector('canvas.flute');
  if (!canvas) return;
  var host = canvas.parentElement;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* smooth value noise */
  function hash(x, y, z) { var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
  function fade(t) { return t * t * (3 - 2 * t); }
  function noise(x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    var u = fade(xf), v = fade(yf), w = fade(zf);
    function L(a, b, t) { return a + (b - a) * t; }
    return L(L(L(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), L(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
             L(L(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), L(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
  }

  var W = 0, H = 0, dpr = 1, cell = 16, cols = 0, rows = 0, ink = '#eef1f0', acc = '#4fcb9d';
  var mx = -1e4, my = -1e4, hx = 0, hy = 0, hr = 0;
  function size() {
    var r = host.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cell = W < 768 ? 20 : 22;
    cols = Math.ceil(W / cell); rows = Math.ceil(H / cell);
    var cs = getComputedStyle(canvas);
    ink = cs.getPropertyValue('--ink').trim() || ink;
    acc = cs.getPropertyValue('--sc-node').trim() || acc;
    /* the "holo" variant keeps the strokes away from its object */
    var holo = host.querySelector('.holo'), hb = holo && holo.offsetWidth ? holo.getBoundingClientRect() : null;
    if (hb) { hx = hb.left - r.left + hb.width / 2; hy = hb.top - r.top + hb.height / 2; hr = Math.min(hb.width, hb.height) * 0.5; } else hr = 0;
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    var s = 0.05, tt = t * 0.1, len = cell * 0.24;
    var dim = new Path2D(), mid = new Path2D(), lit = new Path2D(), green = new Path2D();
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var x = i * cell + cell / 2, y = j * cell + cell / 2;
        var dx = x - mx, dy = y - my, near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 170);
        /* a sparse scatter: each cell shows a stroke with a small chance that drifts with the flow */
        var density = 0.07 + 0.16 * noise(i * 0.08 + 31.7, j * 0.08 + 7.3, tt);
        var r0 = hash(i, j, 1.7);
        if (r0 > density + near * 0.5) continue;
        if (hr) { var ex = (x - hx) / hr, ey = (y - hy) / hr, e = ex * ex + ey * ey; if (e < 1 && hash(i, j, 9.1) > e * e) continue; }
        /* each stroke breathes in and out on its own phase */
        var vis = 0.5 + 0.5 * Math.sin(t * (0.6 + hash(i, j, 5.3) * 0.9) + r0 * 40);
        vis = Math.max(vis, near);
        if (vis < 0.08) continue;
        var a = noise(i * s, j * s, tt) * Math.PI * 2.2 + Math.PI / 2;  /* the flow direction, leaning upright */
        if (near > 0) a = a * (1 - near) + Math.atan2(dy, dx) * near;
        var c = Math.cos(a) * len, sn = Math.sin(a) * len;
        var path = hash(i, j, 3.1) > 0.9 ? green : vis > 0.75 ? lit : vis > 0.4 ? mid : dim;
        path.moveTo(x - c, y - sn); path.lineTo(x + c, y + sn);
      }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.22; ctx.stroke(dim);
    ctx.globalAlpha = 0.45; ctx.stroke(mid);
    ctx.globalAlpha = 0.8; ctx.stroke(lit);
    ctx.globalAlpha = 0.9; ctx.strokeStyle = acc; ctx.stroke(green);
    ctx.globalAlpha = 1;
  }

  var raf = 0, t0 = 0, last = 0, visible = true;
  function loop(ms) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (!t0) t0 = ms;
    if (ms - last > 33) { draw((ms - t0) / 1000); last = ms; }
    if (!still) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function redo() { size(); last = 0; kick(); }
  size();
  canvas.classList.add('is-on'); host.classList.add('has-flute');
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(redo, 120); });
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    host.addEventListener('pointermove', function (e) { var r = host.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    host.addEventListener('pointerleave', function () { mx = my = -1e4; });
  }
  document.addEventListener('visibilitychange', kick);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(host);
  new MutationObserver(redo).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener('change', redo) : mq.addListener(redo)); }
  kick();
})();

/* Step pictures as glyph sculptures (after Unkey): each step's object is ray-marched into a sparse
   grid of "1", "0" and "·" whose density follows the light; dark parts stay empty. The object sways
   slowly while its column is on screen. 01 a phone, 02 an ID card with its photo window,
   03 a spinning coin, 04 a stack of coins that grows. The SVG stays as the fallback without scripting;
   reduced motion draws one still frame. */
(function () {
  'use strict';
  var arts = document.querySelectorAll('.step-art[data-shape], .trust-art[data-shape]');
  if (!arts.length || !window.requestAnimationFrame) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function len3(x, y, z) { return Math.sqrt(x * x + y * y + z * z); }
  function box(px, py, pz, bx, by, bz, r) {
    var qx = Math.abs(px) - bx + r, qy = Math.abs(py) - by + r, qz = Math.abs(pz) - bz + r;
    return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - r;
  }
  function cyl(px, py, pz, r, h) {   /* axis along y */
    var dx = Math.sqrt(px * px + pz * pz) - r, dy = Math.abs(py) - h;
    return Math.min(Math.max(dx, dy), 0) + Math.sqrt(Math.max(dx, 0) * Math.max(dx, 0) + Math.max(dy, 0) * Math.max(dy, 0));
  }
  function torus(px, py, pz, R, r) {   /* ring in the x-y plane, facing the viewer */
    var q = Math.sqrt(px * px + py * py) - R;
    return Math.sqrt(q * q + pz * pz) - r;
  }
  function capsule(px, py, pz, ax, ay, bx, by, r) {   /* segment in the x-y plane */
    var pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
    var h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
    return len3(pax - bax * h, pay - bay * h, pz) - r;
  }
  function U(a, b) { return Math.min(a, b); }
  function S(a, b) { return Math.max(a, -b); }   /* a minus b */
  function reeded(px, py, pz, r, h, n, depth) {   /* coin edge with n grooves; axis along z */
    var ang = Math.atan2(py, px), rr = r - (Math.sin(ang * n) > 0 ? 0 : depth);
    return cyl(px, pz, py, rr, h);
  }
  function coinFace(x, y, z, r, h) {   /* a coin facing the viewer: reeded edge, raised rim, recessed field */
    var d = reeded(x, y, z, r, h, 48, 0.035);
    d = S(d, cyl(x, z + h + 0.02, y, r * 0.82, 0.05));        /* recessed field inside the rim */
    return d;
  }
  var SHAPES = {
    s01: function (x, y, z) {   /* phone: body, screen, camera, side keys, form fields and a button on screen */
      var d = box(x, y, z, 0.6, 1.12, 0.09, 0.16);
      d = S(d, box(x, y + 0.02, z + 0.11, 0.5, 0.96, 0.05, 0.06));            /* screen */
      d = U(d, cyl(x, z + 0.07, y - 0.98, 0.045, 0.03));                        /* camera dot */
      d = U(d, box(x - 0.63, y - 0.35, z, 0.03, 0.14, 0.04, 0.02));            /* volume key */
      d = U(d, box(x - 0.63, y - 0.02, z, 0.03, 0.09, 0.04, 0.02));
      d = U(d, box(x + 0.63, y - 0.25, z, 0.03, 0.2, 0.04, 0.02));             /* side key */
      d = U(d, box(x, y - 0.55, z + 0.06, 0.38, 0.11, 0.02, 0.03));            /* field 1 */
      d = U(d, box(x, y - 0.22, z + 0.06, 0.38, 0.11, 0.02, 0.03));            /* field 2 */
      d = U(d, box(x + 0.16, y + 0.2, z + 0.06, 0.22, 0.1, 0.03, 0.05));       /* button */
      d = U(d, box(x - 0.18, y - 0.82, z + 0.06, 0.2, 0.03, 0.02, 0.01));      /* title line */
      return d;
    },
    s02: function (x, y, z) {   /* ID card: photo with a head and shoulders, text lines, chip */
      var d = box(x, y, z, 1.2, 0.78, 0.06, 0.1);
      d = S(d, box(x + 0.6, y - 0.04, z + 0.08, 0.32, 0.42, 0.04, 0.05));    /* photo window */
      d = U(d, len3(x + 0.6, y - 0.14, (z + 0.03) * 2) - 0.13);                /* head */
      d = U(d, S(cyl(x + 0.6, y + 0.32, z + 0.04, 0.24, 0.02), box(x + 0.6, y + 0.48, z, 0.4, 0.14, 0.5, 0)));  /* shoulders */
      for (var i = 0; i < 3; i++) d = U(d, box(x - 0.35, y - 0.32 + i * 0.22, z + 0.07, 0.42 - i * 0.08, 0.035, 0.02, 0.01));  /* text lines */
      d = U(d, box(x - 0.55, y - 0.58, z + 0.07, 0.15, 0.11, 0.02, 0.02));     /* chip */
      d = U(d, box(x, y + 0.6, z + 0.07, 1.0, 0.03, 0.015, 0.01));             /* machine-readable line */
      return d;
    },
    s03: function (x, y, z) {   /* coin: reeded edge, rim, a raised currency mark (a T with a bar, as on USDT) */
      var d = coinFace(x, y, z, 1.0, 0.12);
      d = U(d, box(x, y + 0.32, z + 0.11, 0.42, 0.08, 0.04, 0.02));            /* top bar */
      d = U(d, box(x, y - 0.12, z + 0.11, 0.08, 0.46, 0.04, 0.02));            /* stem */
      d = U(d, box(x, y + 0.05, z + 0.11, 0.3, 0.05, 0.04, 0.02));             /* cross bar */
      return d;
    },
    s04: function (x, y, z, t) {   /* stack of coins, each with a rim, growing through the loop */
      var n = 2 + Math.floor((t % 6) / 6 * 5), d = 1e9;
      for (var i = 0; i < n; i++) {
        var cy0 = y + 0.7 - i * 0.27, cx0 = x + (i % 2 ? 0.04 : -0.04);
        var c = cyl(cx0, cy0, z, 0.85, 0.11);
        if (i === n - 1) c = S(c, cyl(cx0, cy0 - 0.12, z, 0.68, 0.04));        /* top coin shows its field and rim */
        d = U(d, c);
      }
      return d;
    },
    't-id': function (x, y, z) { return SHAPES.s02(x, y, z); },
    't-check': function (x, y, z) {   /* AML filter: rimmed discs narrowing into a spout */
      var d = 1e9;
      for (var i = 0; i < 4; i++) {
        var r = 1.05 - i * 0.22, yy = y - 0.62 + i * 0.32;
        var disc = S(cyl(x, yy, z, r, 0.08), cyl(x, yy - 0.08, z, r - 0.1, 0.04));
        d = U(d, disc);
      }
      d = U(d, cyl(x, y - 0.62 + 4 * 0.32 + 0.12, z, 0.14, 0.22));             /* spout */
      return d;
    },
    't-wallet': function (x, y, z) {   /* magnifier: rim, glass with a highlight bar, handle with grip rings */
      var d = torus(x + 0.25, y - 0.25, z, 0.62, 0.12);
      d = U(d, cyl(x + 0.25, z, y - 0.25, 0.55, 0.025));                       /* glass */
      d = U(d, box(x + 0.05, y - 0.45, z + 0.04, 0.2, 0.025, 0.02, 0.01));     /* highlight */
      d = U(d, capsule(x, y, z, 0.25, -0.25, 1.05, -1.05, 0.12));
      for (var i = 0; i < 3; i++) { var p = 0.72 + i * 0.12; d = U(d, len3((x - p) * 0.7 + (y + p) * 0.7, (x - p) * 0.7 - (y + p) * 0.7, z) - 0.15); }
      return d;
    },
    't-building': function (x, y, z) {   /* cold storage: a block of cubes, each face with a recessed panel */
      var d = 1e9;
      for (var i = 0; i < 3; i++) for (var j = 0; j < 2; j++) for (var k = 0; k < 2; k++) {
        var qx = x - (i - 1) * 0.62, qy = y - (j - 0.5) * 0.62, qz = z - (k - 0.5) * 0.62;
        var c = box(qx, qy, qz, 0.27, 0.27, 0.27, 0.04);
        c = S(c, box(qx, qy, qz, 0.2, 0.2, 0.32, 0.02));                       /* front and back panels */
        c = S(c, box(qx, qy, qz, 0.32, 0.2, 0.2, 0.02));                       /* side panels */
        d = U(d, c);
      }
      return d;
    }
  };
  var TILT = { s01: 0.35, s02: 0.5, s03: 0.3, s04: 0.5, 't-id': 0.5, 't-check': 0.45, 't-wallet': 0.25, 't-building': 0.5 };
  var SPIN = { 't-check': true, 't-building': true };   /* flat objects sway so their face stays readable */

  function setup(art, n) {
    var idx = art.getAttribute('data-shape');
    var sdf = SHAPES[idx];
    if (!sdf) return;
    var cv = document.createElement('canvas');
    cv.className = 'step-glyphs';
    art.appendChild(cv);
    art.classList.add('has-glyphs');
    var ctx = cv.getContext('2d');
    var cw = 6, ch = 7, cols = 0, rows = 0, dpr = 1, W = 0, H = 0, ink = '#eef1f0', acc = '#35c795';

    function size() {
      var r = art.getBoundingClientRect();
      if (!r.width) return false;
      W = r.width; H = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cols = Math.floor(W / cw); rows = Math.floor(H / ch);
      var cs = getComputedStyle(art);
      ink = cs.getPropertyValue('--ink').trim() || ink;
      acc = cs.getPropertyValue('--sc-node').trim() || acc;
      return true;
    }
    var LX = -0.42, LY = 0.42, LZ = -0.8;   /* key light from the upper left, mostly from the viewer */   /* light from the upper left side, so the faces read apart */

    function draw(t) {
      if (!cols && !size()) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var ay = SPIN[idx] ? t * 0.45 : 0.45 + Math.sin(t * 0.45 + n) * 0.5, ax = (TILT[idx] || 0.4) + Math.sin(t * 0.3 + n) * 0.12;
      var cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      var k = 3.3 / Math.min(W, H * 1.2);   /* object units per pixel: the objects sit at about two thirds of their earlier size */
      /* the viewing direction in object space, for the rim */
      var vy1 = -sx, vz1 = cx, vx = vz1 * sy, vy = vy1, vz = vz1 * cy;
      /* the light stays put relative to the viewer: bring it into object space with the same turn as the rays */
      var ly1 = LY * cx - LZ * sx, lz1 = LY * sx + LZ * cx;
      var lx = LX * cy + lz1 * sy, ly = ly1, lz = -LX * sy + lz1 * cy;
      var R = 1.75;   /* every object fits in this sphere: rays that miss it are skipped */
      /* letters of a repeating word fill the surface row by row (after the reference video):
         lit faces in the ink colour, half-lit in the brand green, the dark side thins out to small dots */
      var WORD = 'grove', wl = WORD.length;
      /* cells are grouped by look and drawn group by group, so the canvas state changes only five times a frame */
      var G = [[], [], [], [], []];   /* 0 dark dot, 1 dim dot, 2 dim green, 3 green, 4 ink */
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < cols; i++) {
          var u = (i + 0.5) * cw - W / 2, v = H / 2 - (j + 0.5) * ch;
          u *= k; v *= k;
          var r2 = u * u + v * v;
          if (r2 > R * R) continue;
          var z = -Math.sqrt(R * R - r2), zEnd = -z, hit = false, d, px = 0, py = 0, pz = 0;
          for (var s = 0; s < 32; s++) {
            var y1 = v * cx - z * sx, z1 = v * sx + z * cx;
            px = u * cy + z1 * sy; py = y1; pz = -u * sy + z1 * cy;
            d = sdf(px, py, pz, t);
            if (d < 0.004) { hit = true; break; }
            z += d; if (z > zEnd) break;
          }
          if (!hit) continue;
          var e = 0.01;
          var nx = sdf(px + e, py, pz, t) - sdf(px - e, py, pz, t);
          var ny = sdf(px, py + e, pz, t) - sdf(px, py - e, pz, t);
          var nz = sdf(px, py, pz + e, t) - sdf(px, py, pz - e, t);
          var nl = len3(nx, ny, nz) || 1;
          var b = Math.max(0, (nx * lx + ny * ly + nz * lz) / nl);
          var grp = b < 0.1 ? 0 : b < 0.22 ? 1 : b < 0.42 ? 2 : b < 0.7 ? 3 : 4;
          G[grp].push(i * cw + cw / 2, j * ch + ch / 2, (i + j * 3) % wl);
        }
      }
      ctx.font = '600 8px ui-monospace,"SFMono-Regular","SF Mono",Menlo,Consolas,monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var LOOK = [[ink, 0.22, true], [acc, 0.45, true], [acc, 0.55, false], [acc, 0.92, false], [ink, 0.95, false]];
      for (var q = 0; q < 5; q++) {
        var L = G[q]; if (!L.length) continue;
        ctx.fillStyle = LOOK[q][0]; ctx.globalAlpha = LOOK[q][1];
        var dot = LOOK[q][2];
        for (var m = 0; m < L.length; m += 3) ctx.fillText(dot ? '·' : WORD.charAt(L[m + 2]), L[m], L[m + 1]);
      }
      ctx.globalAlpha = 1;
    }

    var raf = 0, t0 = 0, shown = false, last = 0;
    function loop(ms) {
      raf = 0;
      if (!shown || document.hidden) return;
      if (!t0) t0 = ms;
      if (ms - last > 50) { draw((ms - t0) / 1000); last = ms; }   /* about 30 frames a second is plenty for glyphs */
      if (!still) raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && shown) raf = requestAnimationFrame(loop); }
    function redo() { cols = 0; last = 0; kick(); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { shown = e[0].isIntersecting; kick(); }).observe(art);
    else { shown = true; kick(); }
    document.addEventListener('visibilitychange', kick);
    window.addEventListener('resize', redo);
    new MutationObserver(redo).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener('change', redo) : mq.addListener(redo)); }
  }
  Array.prototype.forEach.call(arts, setup);
})();

/* "holo" style: the first screen's object as a real 3D model (after the owner's brief "3D Model Prompt"):
   a full cube of twelve hollow triangular frames, two on each of its six faces, every face split along the
   same diagonal, so the three faces toward the viewer read as the reference render and it stays a cube from
   every side. Frames stand back from the cube's edges by their own depth, so neighbours on adjacent faces
   never cut into each other. Each frame is a solid sweep: a rounded-rectangle section (the bevel)
   carried round a triangle with rounded corners, so the mesh is closed and smooth from every side.
   Material per the brief: electric cobalt chrome (base #0033DD, metallic 1, roughness about 0.1) under a
   clear coat; drawn with WebGL and a small studio of soft boxes, so the reflections slide over the bars as
   it turns. No library.
   It turns slowly with a gentle wobble and every 8-12 s makes a full flip. Drag it: it turns the way it is
   pulled; a throw keeps it spinning and it slows down by itself.
   It comes apart under the cursor: every frame is cut into its three corner pieces (36 in all, each closed
   with end caps); while the pointer moves over the cube the pieces fly off, away from the centre and from
   the cursor, tumbling, the nearer ones further; when the pointer rests or leaves, springs pull them back
   and the cube snaps together again. The camera eases back a little so the pieces stay in the frame.
   Without WebGL the rendered picture (the next block) stays instead. Stops off-screen and in hidden tabs;
   reduced motion draws a still model that dragging still turns, without the throw. */
(function () {
  'use strict';
  var box = document.querySelector('.holo');
  if (!box || !window.requestAnimationFrame || !window.Float32Array) return;
  var canvas = document.createElement('canvas');
  canvas.className = 'holo-gl';
  var gl = null;
  try { gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }) || canvas.getContext('experimental-webgl'); } catch (e) {}
  if (!gl) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mulv(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  /* ---- the model ---- */
  var BW = 0.18, BD = 0.11, BEV = 0.036, GAP = 0.09, EGAP = 0.03, RC = 0.13;   /* bar width, depth, bevel, gap across a face's diagonal, gap at the cube's edges, corner radius */
  var pos = [], nrm = [], cen = [], pid = [], idx = [], pieces = [];
  /* the section: a rounded rectangle across the bar (u, outward in the face) and into the cube (v) */
  var prof = [];
  (function () {
    var hu = BW / 2 - BEV, steps = 5;
    var cs = [[hu, -BEV, 0], [-hu, -BEV, Math.PI / 2], [-hu, -BD + BEV, Math.PI], [hu, -BD + BEV, Math.PI * 1.5]];
    cs.forEach(function (c) {
      for (var s = 0; s <= steps; s++) {
        var a = c[2] + s / steps * Math.PI / 2, nu = Math.cos(a), nv = Math.sin(a);
        prof.push([c[0] + nu * BEV, c[1] + nv * BEV, nu, nv]);
      }
    });
  })();
  function vert(p, m, c, k) { pos.push(p[0], p[1], p[2]); nrm.push(m[0], m[1], m[2]); cen.push(c[0], c[1], c[2]); pid.push(k); return pos.length / 3 - 1; }
  function piece(path, n, I) {   /* one open sweep along path, closed with flat end caps */
    var k = pieces.length, c = [0, 0, 0];
    path.forEach(function (pt) { c = add(c, pt.p); });
    c = mulv(c, 1 / path.length);
    pieces.push({ c: c });
    var o = pos.length / 3, np = path.length, nq = prof.length;
    function ring(pt, fn) {
      var out = cross(pt.t, n);
      if (dot(out, sub(pt.p, I)) < 0) out = mulv(out, -1);   /* across the bar, pointing away from the hole */
      return prof.map(function (q) {
        var p = add(add(pt.p, mulv(out, q[0])), mulv(n, q[1]));
        return vert(p, fn ? fn : norm(add(mulv(out, q[2]), mulv(n, q[3]))), c, k);
      });
    }
    path.forEach(function (pt) { ring(pt); });
    for (var i = 0; i < np - 1; i++) for (var j = 0; j < nq; j++) {
      var a0 = o + i * nq + j, a1 = o + (i + 1) * nq + j, b0 = o + i * nq + (j + 1) % nq, b1 = o + (i + 1) * nq + (j + 1) % nq;
      idx.push(a0, a1, b1, a0, b1, b0);
    }
    [[path[0], -1], [path[np - 1], 1]].forEach(function (e) {   /* the cut faces */
      var fn = mulv(e[0].t, e[1]), r = ring(e[0], fn), mid = [0, 0, 0];
      r.forEach(function (vi) { mid = add(mid, [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]]); });
      var ci = vert(mulv(mid, 1 / r.length), fn, c, k);
      for (var j = 0; j < r.length; j++) idx.push(ci, r[j], r[(j + 1) % r.length]);
    });
  }
  function frame(P, n) {   /* P: the bar's centre line, a triangle in the face plane; n: the face's outward normal */
    var I = mulv(add(add(P[0], P[1]), P[2]), 1 / 3);
    /* round each corner with radius RC (tangents exact), then cut the frame into its three corners,
       each with half of the two straight bars beside it */
    var arcs = [];
    for (var i = 0; i < 3; i++) {
      var V = P[i], Vp = P[(i + 2) % 3], Vn = P[(i + 1) % 3];
      var a = norm(sub(V, Vp)), b = norm(sub(Vn, V));
      var th = Math.acos(Math.max(-1, Math.min(1, -dot(a, b))));
      var t = RC / Math.tan(th / 2), cn = add(V, mulv(norm(sub(b, a)), RC / Math.sin(th / 2)));
      var S = sub(V, mulv(a, t)), E = add(V, mulv(b, t));
      var sv = norm(sub(S, cn)), ev = norm(sub(E, cn)), ph = Math.acos(Math.max(-1, Math.min(1, dot(sv, ev))));
      var sg = dot(cross(n, sv), a) < 0 ? -1 : 1, steps = 14, arc = [];
      for (var s = 0; s <= steps; s++) {
        var q = s / steps, w1 = Math.sin((1 - q) * ph) / Math.sin(ph), w2 = Math.sin(q * ph) / Math.sin(ph);
        var r = norm(add(mulv(sv, w1), mulv(ev, w2)));
        arc.push({ p: add(cn, mulv(r, RC)), t: mulv(cross(n, r), sg) });
      }
      arcs.push(arc);
    }
    for (var k = 0; k < 3; k++) {
      var prev = arcs[(k + 2) % 3], next = arcs[(k + 1) % 3], cur = arcs[k];
      var e0 = prev[prev.length - 1].p, s0 = cur[0].p, e1 = cur[cur.length - 1].p, s1 = next[0].p;
      var m0 = { p: mulv(add(e0, s0), 0.5), t: norm(sub(s0, e0)) }, m1 = { p: mulv(add(e1, s1), 0.5), t: norm(sub(s1, e1)) };
      piece([m0].concat(cur, [m1]), n, I);
    }
  }
  /* all six faces of the cube [-1,1]^3. On a face with local axes (u, v), the two triangles share the
     diagonal u = v. Each centre line is the triangle pulled in from the cube's edges by the bar's depth,
     the edge gap and half the bar, and from the diagonal by half the gap and half the bar. */
  var e = BD + EGAP + BW / 2, dg = (GAP / 2 + BW / 2) * Math.SQRT2, lo = -1 + e, hi = 1 - e;
  var T1 = [[lo + dg, lo], [hi, lo], [hi, hi - dg]], T2 = [[lo, lo + dg], [hi - dg, hi], [lo, hi]];
  [0, 1, 2].forEach(function (ax) {
    [1, -1].forEach(function (sg) {
      var u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = sg;
      var at = function (q) { var p = [0, 0, 0]; p[ax] = sg; p[u] = q[0]; p[v] = q[1]; return p; };
      frame(T1.map(at), n); frame(T2.map(at), n);
    });
  });

  /* ---- shaders ---- */
  var NP = pieces.length;
  /* each piece turns about its own centre by a quaternion and is pushed by an offset in view space */
  var VS = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;attribute float aI;uniform mat3 uM;uniform float uD,uF,uA;' +
    'uniform vec4 uQ[' + NP + '];uniform vec3 uO[' + NP + '];varying vec3 vN;varying vec3 vP;' +
    'vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}' +
    'void main(){int i=int(aI+.5);vec4 q=uQ[i];vec3 w=uM*(aC+qr(q,aP-aC))+uO[i];vN=uM*qr(q,aN);vP=w;' +
    'float d=uD-w.z;gl_Position=vec4(w.x*uF/uA,w.y*uF,(d-uD)/4.0*d,d);}';
  var FS = 'precision highp float;varying vec3 vN;varying vec3 vP;uniform float uD;uniform vec3 uBase;' +
    /* the studio: a dark blue room, a wide soft box overhead, a key strip upper left, a cyan rim on the right, a faint blue floor */
    'vec3 env(vec3 r,float g){' +
    'vec3 c=mix(vec3(.002,.004,.016),vec3(.012,.022,.08),smoothstep(-.6,.8,r.y));' +
    'c+=vec3(.55,.65,1.)*.75*smoothstep(.45,1.,r.z)*smoothstep(-.7,.5,r.y+r.x*.3);' +                       /* a broad front panel: the faces toward the viewer read saturated blue */
    'c+=vec3(1.,1.04,1.12)*3.2*smoothstep(.76-g,.9+g,r.y)*smoothstep(-.9,.3,r.z);' +                 /* the soft box overhead */
    'c+=vec3(.9,1.,1.25)*5.*smoothstep(.94-g,.985,dot(r,normalize(vec3(-.62,.42,.66))));' +          /* the key strip, upper left */
    'c+=vec3(.25,.85,1.8)*2.2*smoothstep(.62-g,.95,r.x)*smoothstep(-.5,.35,r.z);' +                  /* the cyan rim, right */
    'c+=vec3(.8,.95,1.4)*3.6*smoothstep(.09+g,0.,abs(r.y-.3))*smoothstep(.0,.6,r.z);' +              /* a thin bright band: the streak that runs along the bars */
    'c+=vec3(.6,.8,1.5)*2.6*smoothstep(.07+g,0.,abs(r.x+r.y*.4+.45))*smoothstep(.1,.7,r.z);' +       /* a second, slanted band */
    'c+=vec3(.03,.08,.45)*smoothstep(-.15,-.85,r.y);' +
    'return c;}' +
    'vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}' +
    'void main(){vec3 n=normalize(vN);vec3 v=normalize(vec3(0.,0.,uD)-vP);if(dot(n,v)<0.)n=-n;' +
    'vec3 r=reflect(-v,n);float nv=clamp(dot(n,v),0.,1.),fr=pow(1.-nv,5.);' +
    'vec3 F=uBase+(1.-uBase)*fr;' +                                  /* metal: the reflection takes the base colour */
    'vec3 e=env(r,.1);vec3 c=e*F+uBase*.035;' +
    'c+=max(e-vec3(1.1),vec3(0.))*vec3(.32,.5,.62);' +                /* the hot cores of the lights burn through to cyan-white, as on real chrome */                                /* a little blue body so the shadows stay sapphire */
    'c+=env(r,.02)*(.05+.95*fr);' +                                 /* the clear coat: sharp white-cyan highlights */
    'c=aces(c*1.05);gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}';
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
  var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return;
  var prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  function buf(data, target, type) { var b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, new type(data), gl.STATIC_DRAW); return b; }
  var big = pos.length / 3 > 65535, ext = big ? gl.getExtension('OES_element_index_uint') : null;
  if (big && !ext) return;
  buf(pos, gl.ARRAY_BUFFER, Float32Array);
  var aP = gl.getAttribLocation(prog, 'aP'); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
  buf(nrm, gl.ARRAY_BUFFER, Float32Array);
  var aN = gl.getAttribLocation(prog, 'aN'); gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
  buf(cen, gl.ARRAY_BUFFER, Float32Array);
  var aC = gl.getAttribLocation(prog, 'aC'); gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, 0, 0);
  buf(pid, gl.ARRAY_BUFFER, Float32Array);
  var aI = gl.getAttribLocation(prog, 'aI'); gl.enableVertexAttribArray(aI); gl.vertexAttribPointer(aI, 1, gl.FLOAT, false, 0, 0);
  buf(idx, gl.ELEMENT_ARRAY_BUFFER, big ? Uint32Array : Uint16Array);
  var uQ = gl.getUniformLocation(prog, 'uQ'), uO = gl.getUniformLocation(prog, 'uO'), QA = new Float32Array(NP * 4), OA = new Float32Array(NP * 3);
  for (var qi = 0; qi < NP; qi++) QA[qi * 4 + 3] = 1;
  gl.uniform4fv(uQ, QA); gl.uniform3fv(uO, OA);
  var uM = gl.getUniformLocation(prog, 'uM'), uD = gl.getUniformLocation(prog, 'uD'), uF = gl.getUniformLocation(prog, 'uF'), uA = gl.getUniformLocation(prog, 'uA');
  /* #0033DD in linear light */
  gl.uniform3f(gl.getUniformLocation(prog, 'uBase'), 0.0, Math.pow(0x33 / 255, 2.2), Math.pow(0xdd / 255, 2.2));
  var DIST = 6.6;
  gl.uniform1f(uD, DIST); gl.uniform1f(uF, 1 / Math.tan(15 * Math.PI / 180));
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  /* ---- orientation ---- */
  function mul(a, b) {
    return [a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
            a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
            a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]];
  }
  function axisAngle(x, y, z, t) {
    var l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
    var c = Math.cos(t), s = Math.sin(t), C = 1 - c;
    return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
  }
  /* start in the reference view: looking down the (1,1,1) diagonal */
  var M0 = mul(axisAngle(1, 0, 0, 0.6155), axisAngle(0, 1, 0, -Math.PI / 4));
  var axT = [1, 0, 0], flip = 0, nextFlip = 9;
  var U = [1, 0, 0, 0, 1, 0, 0, 0, 1], spin = [0, 0, 0], drag = null, PX = 0.009;
  /* scatter: each piece has its own spring (s, v), tumble axis, tumble angle, flight distance and direction */
  var cur = null, lastMove = -9, pull = 0, FF = 1 / Math.tan(15 * Math.PI / 180);
  pieces.forEach(function (pc) {
    var u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pc.ax = [r * Math.cos(a), r * Math.sin(a), u]; pc.th = (1.4 + Math.random() * 1.8) * (Math.random() < 0.5 ? -1 : 1);
    pc.m = 0.5 + Math.random() * 0.45; pc.k = 0.85 + Math.random() * 0.3; pc.s = 0; pc.v = 0; pc.d = null;
  });
  function scatter(M, dt, D) {
    var act = !still && cur && (now() - lastMove < 0.45) ? 1 : 0, A = W / H, sum = 0;
    for (var i = 0; i < NP; i++) {
      var pc = pieces[i], c = pc.c;
      var w = [M[0] * c[0] + M[1] * c[1] + M[2] * c[2], M[3] * c[0] + M[4] * c[1] + M[5] * c[2], M[6] * c[0] + M[7] * c[1] + M[8] * c[2]];
      var T = 0, dir = norm([w[0], w[1], w[2] * 0.6 + 0.25]);
      if (act) {
        var dd = D - w[2], sx = w[0] * FF / A / dd, sy = w[1] * FF / dd, ax = sx - cur[0], ay = sy - cur[1], r2 = ax * ax + ay * ay;
        T = 0.3 + 0.7 * Math.exp(-r2 / (2 * 0.42 * 0.42));   /* the pieces near the cursor fly furthest */
        dir = norm(add(mulv(dir, 0.8), mulv(norm([ax, ay, 0.0001]), 0.9)));
      }
      pc.d = pc.d ? norm(add(mulv(pc.d, 1 - Math.min(1, dt * 5)), mulv(dir, Math.min(1, dt * 5)))) : dir;
      /* a quick burst out; a softer spring with a little bounce back in */
      var out = T > pc.s, k = (out ? 95 : 26) * pc.k, cd = 2 * (out ? 0.9 : 0.5) * Math.sqrt(k);
      pc.v += (k * (T - pc.s) - cd * pc.v) * dt; pc.s += pc.v * dt;
      if (pc.s < -0.06) { pc.s = -0.06; pc.v = 0; }
      if (!act && Math.abs(pc.s) < 0.0005 && Math.abs(pc.v) < 0.001) { pc.s = 0; pc.v = 0; }
      var h = pc.th * pc.s / 2, sn = Math.sin(h);
      QA[i * 4] = pc.ax[0] * sn; QA[i * 4 + 1] = pc.ax[1] * sn; QA[i * 4 + 2] = pc.ax[2] * sn; QA[i * 4 + 3] = Math.cos(h);
      var o = mulv(pc.d, pc.m * pc.s);
      OA[i * 3] = o[0]; OA[i * 3 + 1] = o[1]; OA[i * 3 + 2] = o[2];
      sum += Math.max(0, pc.s);
    }
    gl.uniform4fv(uQ, QA); gl.uniform3fv(uO, OA);
    return sum / NP;
  }

  var W = 0, H = 0, last = 0;
  function size_() {
    var r = box.getBoundingClientRect();
    if (!r.width) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(uA, W / H);
    return true;
  }
  function draw(t) {
    if (!W && !size_()) return;
    var dt = Math.min(0.05, Math.max(0, t - last)); last = t;
    var M = M0;
    if (!still) {
      if (t > nextFlip) { var fa = Math.random() * Math.PI * 2; axT = [Math.cos(fa), Math.sin(fa), 0]; flip = t; nextFlip = t + 10 + Math.random() * 4; }
      var fp = flip ? Math.min(1, (t - flip) / 2.2) : 1, fe = fp < 1 ? fp * fp * (3 - 2 * fp) : 0;
      M = mul(axisAngle(axT[0], axT[1], axT[2], fe * Math.PI * 2),
            mul(axisAngle(1, 0, 0, 0.16 * Math.sin(t * 0.43)), mul(axisAngle(0, 1, 0, 0.2 * Math.cos(t * 0.31)), mul(axisAngle(0, 0, 1, -t * 0.2), M0))));
    }
    if (!drag) {
      var sp = len(spin);
      if (sp > 0.02) { U = mul(axisAngle(spin[0], spin[1], spin[2], sp * dt), U); spin = mulv(spin, Math.exp(-dt * 1.3)); }
      else spin = [0, 0, 0];
    }
    M = mul(U, M);
    var D = DIST + pull * 2.4;   /* the camera eases back while the pieces are out */
    pull += (scatter(M, dt, D) - pull) * Math.min(1, dt * 4);
    gl.uniform1f(uD, D);
    /* GLSL mat3 is column-major: pass the transpose */
    gl.uniformMatrix3fv(uM, false, new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, idx.length, big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  }

  var raf = 0, t0 = 0, visible = true, shown = false;
  function loop(ms) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (!t0) t0 = ms;
    draw((ms - t0) / 1000);
    if (!shown) { shown = true; box.classList.add('is-3d', 'is-on'); }
    if (!still || drag || len(spin) || pull > 0.001) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function redo() { W = 0; kick(); }

  function now() { return (window.performance ? performance.now() : Date.now()) / 1000; }
  box.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    drag = { x: e.clientX, y: e.clientY, t: now() };
    spin = [0, 0, 0];
    box.classList.add('is-drag');
    if (box.setPointerCapture) try { box.setPointerCapture(e.pointerId); } catch (err) {}
    kick();
  });
  function track(e) {   /* the cursor in the canvas' clip space; any movement over the cube scatters it */
    var r = box.getBoundingClientRect();
    if (!r.width) return;
    cur = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2];
    lastMove = now();
    kick();
  }
  box.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || drag) track(e); });
  box.addEventListener('pointerleave', function () { if (!drag) cur = null; });
  box.addEventListener('pointerdown', track);
  box.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y, tt = now(), dd = Math.max(0.008, tt - drag.t);
    drag.x = e.clientX; drag.y = e.clientY; drag.t = tt;
    var a = Math.sqrt(dx * dx + dy * dy) * PX;
    if (!a) return;
    U = mul(axisAngle(dy, dx, 0, a), U);   /* pulling right turns the front right, pulling down tips it down */
    spin = add(mulv(spin, 0.5), mulv([dy * PX / dd * 1.4, dx * PX / dd * 1.4, 0], 0.5));
    kick();
  });
  function release() {
    if (!drag) return;
    if (now() - drag.t > 0.08) spin = [0, 0, 0];   /* held still before letting go: no throw */
    var sp = len(spin); if (sp > 14) spin = mulv(spin, 14 / sp);
    if (still) spin = [0, 0, 0];
    drag = null;
    box.classList.remove('is-drag');
    kick();
  }
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  box.addEventListener('lostpointercapture', release);
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); box.classList.remove('is-3d'); });

  box.insertBefore(canvas, box.firstChild);
  box.setAttribute('data-gl', '');   /* the picture below stands down */
  window.addEventListener('resize', redo);
  document.addEventListener('visibilitychange', kick);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(box);
  kick();
})();

/* "holo" style: the fallback for the object above when WebGL is missing: a rendered cube of six glossy triangular frames in cobalt chrome
   (the owner's image, holo-cube.jpg, cut out of its white ground; holo-cube-mask.png carries the transparency,
   so one picture sits on both the black and the light page).
   It floats and sways gently in 3D. Drag it with the mouse or a finger: pulling round the centre spins it
   that way, pulling across tips it toward the pull; let go mid-pull and it keeps spinning with the speed
   of the throw, slows down by itself, and the tilt eases back.
   Stops off-screen and in hidden tabs; reduced motion keeps it still (dragging still turns it, without the throw). */
(function () {
  'use strict';
  var box = document.querySelector('.holo');
  var obj = box && box.querySelector('.holo-obj'), img = obj && obj.querySelector('img');
  if (!img || !window.requestAnimationFrame || box.hasAttribute('data-gl')) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var rz = 0, vz = 0, gx = 0, gy = 0, drag = null, last = 0, t0 = 0;
  function now() { return (window.performance ? performance.now() : Date.now()) / 1000; }
  function clamp(v, a) { return Math.max(-a, Math.min(a, v)); }
  function place(t) {
    var dt = Math.min(0.05, Math.max(0, t - last)); last = t;
    if (!drag) {
      if (Math.abs(vz) > 2) { rz += vz * dt; vz *= Math.exp(-dt * 1.3); } else vz = 0;
      var k = Math.exp(-dt * 3); gx *= k; gy *= k;   /* the tilt eases back */
    }
    var ax = 0, ay = 0, az = 0, fy = 0;
    if (!still) { ax = 7 * Math.sin(t * 0.5); ay = 10 * Math.sin(t * 0.37 + 1); az = 4 * Math.sin(t * 0.23); fy = 8 * Math.sin(t * 0.8); }
    obj.style.transform = 'perspective(1100px) translateY(' + fy.toFixed(2) + 'px) rotateX(' + (ax + gx).toFixed(2) + 'deg) rotateY(' + (ay + gy).toFixed(2) + 'deg) rotateZ(' + (az + rz).toFixed(2) + 'deg)';
  }

  var raf = 0, visible = true;
  function busy() { return !still || drag || vz || Math.abs(gx) > 0.05 || Math.abs(gy) > 0.05; }
  function loop(ms) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (!t0) { t0 = ms; last = 0; }
    place((ms - t0) / 1000);
    if (busy()) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }

  box.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    drag = { x: e.clientX, y: e.clientY, t: now() };
    vz = 0;
    box.classList.add('is-drag');
    if (box.setPointerCapture) try { box.setPointerCapture(e.pointerId); } catch (err) {}
    kick();
  });
  box.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var r = box.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y, tt = now(), dd = Math.max(0.008, tt - drag.t);
    /* the part of the pull that goes round the centre turns it; near the centre it is damped so it cannot jump */
    var rx = drag.x - cx, ry = drag.y - cy, rr = Math.max(rx * rx + ry * ry, 90 * 90);
    var da = (rx * dy - ry * dx) / rr * 180 / Math.PI;
    rz += da;
    gy = clamp(gy + dx * 0.22, 32); gx = clamp(gx - dy * 0.22, 32);
    vz = vz * 0.5 + (da / dd * 1.4) * 0.5;   /* a throw carries a little further than the hand */
    drag.x = e.clientX; drag.y = e.clientY; drag.t = tt;
    kick();
  });
  function release() {
    if (!drag) return;
    if (now() - drag.t > 0.08) vz = 0;   /* held still before letting go: no throw */
    vz = clamp(vz, 720);
    if (still) vz = 0;
    drag = null;
    box.classList.remove('is-drag');
    kick();
  }
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  box.addEventListener('lostpointercapture', release);

  function show() { box.classList.add('is-on'); kick(); }
  if (img.complete && img.naturalWidth) show(); else { img.addEventListener('load', show); img.addEventListener('error', show); }
  document.addEventListener('visibilitychange', kick);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(box);
})();

/* "holo" style: the first screen's backdrop, a sparse field of round dots.
   Dots fade in and out with a slowly drifting noise; the field is densest at the top and thins
   out towards the bottom, and keeps clear of the object. Stops off-screen and in hidden tabs;
   reduced motion draws one still frame. */
(function () {
  'use strict';
  var hero = document.querySelector('.hero');
  if (!hero || !document.querySelector('.holo') || !window.requestAnimationFrame) return;
  var canvas = document.createElement('canvas');
  canvas.className = 'holo-bg'; canvas.setAttribute('aria-hidden', 'true');
  hero.insertBefore(canvas, hero.firstChild);
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function hash(x, y, z) { var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
  function fade(t) { return t * t * (3 - 2 * t); }
  function noise(x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
    var u = fade(xf), v = fade(yf), w = fade(zf);
    function L(a, b, t) { return a + (b - a) * t; }
    return L(L(L(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), L(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
             L(L(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), L(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
  }

  var W = 0, H = 0, dpr = 1, cw = 12, ch = 16, cols = 0, rows = 0, ink = '#eef1f0', acc = '#4fcb9d', hx = 0, hy = 0, hr = 0;
  function size() {
    var r = hero.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    var cs = getComputedStyle(hero);
    ink = cs.getPropertyValue('--ink').trim() || ink;
    acc = cs.getPropertyValue('--sc-node').trim() || acc;
    var hb = document.querySelector('.holo').getBoundingClientRect();
    if (hb.width) { hx = hb.left - r.left + hb.width / 2; hy = hb.top - r.top + hb.height / 2; hr = Math.min(hb.width, hb.height) * 0.48; } else hr = 0;
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var tt = t * 0.12, G = [[], [], []];
    for (var j = 0; j < rows; j++) {
      var y = j * ch + ch / 2, top = Math.max(0, 1 - y / (H * 0.85));
      var dens = 0.03 + 0.22 * top * top;               /* dense at the top, sparse lower down */
      for (var i = 0; i < cols; i++) {
        var x = i * cw + cw / 2;
        if (hr) { var ex = (x - hx) / hr, ey = (y - hy) / hr, e = ex * ex + ey * ey; if (e < 1 && hash(i, j, 9.1) > e * e * 0.6) continue; }
        var n = noise(i * 0.07, j * 0.09, tt);
        var v = n * 1.25 - 0.25 + (hash(i, j, 1.7) - 0.5) * 0.35;
        if (v > dens * 2.4) continue;
        var lvl = 1 - v / (dens * 2.4);
        var g = hash(i, j, 3.1) > 0.88 ? 2 : lvl > 0.6 ? 1 : 0;
        G[g].push(x, y, (i + j * 3) % 5);
      }
    }
    var LOOK = [[ink, 0.09, 1], [ink, 0.18, 1.2], [acc, 0.3, 1.3]];   /* colour, strength, dot radius */
    for (var q = 0; q < 3; q++) {
      var L = G[q]; if (!L.length) continue;
      ctx.fillStyle = LOOK[q][0]; ctx.globalAlpha = LOOK[q][1];
      var rad = LOOK[q][2];
      ctx.beginPath();
      for (var k = 0; k < L.length; k += 3) { ctx.moveTo(L[k] + rad, L[k + 1]); ctx.arc(L[k], L[k + 1], rad, 0, Math.PI * 2); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  var raf = 0, t0 = 0, last = 0, visible = true;
  function loop(ms) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (!t0) t0 = ms;
    if (ms - last > 60) { draw(still ? 3 : (ms - t0) / 1000); last = ms; }
    if (!still) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function redo() { size(); last = 0; kick(); }
  size();
  canvas.classList.add('is-on');
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(redo, 120); });
  document.addEventListener('visibilitychange', kick);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(hero);
  new MutationObserver(redo).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener('change', redo) : mq.addListener(redo)); }
  kick();
})();

/* "holo" style: the security cards (and the income source and rate cards) share one green glow that follows the cursor. Each card gets
   the cursor position in its own coordinates, so the light runs across the gaps from card to card. */
(function () {
  'use strict';
  if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;
  [['.trust', '.trust-card'], ['.sources-grid', '.src-tile'], ['.hero .rate-list', 'li'], ['.steps', '.step']].forEach(function (pair) { [].forEach.call(document.querySelectorAll(pair[0]), function (grid) {
    var cards = grid.querySelectorAll(pair[1]), x = 0, y = 0, raf = 0;
    function paint() {
      raf = 0;
      for (var i = 0; i < cards.length; i++) {
        var r = cards[i].getBoundingClientRect(), lx = x - r.left, ly = y - r.top;
        cards[i].style.setProperty('--mx', lx + 'px'); cards[i].style.setProperty('--my', ly + 'px');
        cards[i].classList.toggle('is-hot', lx >= 0 && ly >= 0 && lx <= r.width && ly <= r.height);
      }
    }
    grid.addEventListener('pointermove', function (e) { x = e.clientX; y = e.clientY; grid.classList.add('is-lit'); if (!raf) raf = requestAnimationFrame(paint); });
    grid.addEventListener('pointerleave', function () { grid.classList.remove('is-lit'); for (var i = 0; i < cards.length; i++) cards[i].classList.remove('is-hot'); });
  }); });
})();
