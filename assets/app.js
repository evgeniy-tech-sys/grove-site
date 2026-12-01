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

/* "holo" style: the first screen's object, a glyph sculpture (after the reference screen recording).
   A solid object is ray-marched into a grid of round dots: lit faces get large dots in the ink colour,
   half-lit faces large green dots, the dark side thins out to small dots. The object
   turns and melts from one form into the next: the Grove logo becomes the turning Earth and back again. Stops off-screen and in hidden tabs; reduced motion draws one still frame. */
(function () {
  'use strict';
  var box = document.querySelector('.holo');
  var canvas = box && box.querySelector('canvas');
  if (!canvas || !window.requestAnimationFrame) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  box.classList.add('is-glyph');
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var sqrt = Math.sqrt, abs = Math.abs, max = Math.max, min = Math.min;

  function len2(x, y) { return sqrt(x * x + y * y); }
  function len3(x, y, z) { return sqrt(x * x + y * y + z * z); }
  function rbox(px, py, pz, b, r) {
    var qx = abs(px) - b + r, qy = abs(py) - b + r, qz = abs(pz) - b + r;
    return len3(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, max(qy, qz)), 0) - r;
  }
  function extrude(d2, z, h) { var wx = d2, wy = abs(z) - h; return min(max(wx, wy), 0) + len2(max(wx, 0), max(wy, 0)); }
  function cylZ(x, y, z, r, h) { return extrude(len2(x, y) - r, z, h); }
  function torus(x, y, z, R, r) { var q = len2(x, z) - R; return len2(q, y) - r; }

  /* the sprout from the logo as a polyline in object units */
  var SP = [];
  (function () {
    function cub(p0, p1, p2, p3, n, out) {
      for (var i = 0; i <= n; i++) {
        var t = i / n, u = 1 - t;
        out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
                  u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
      }
    }
    var arch = [];
    cub([8, 19], [8, 14], [11, 10], [14, 8], 6, arch);
    var right = []; cub([14, 8], [17, 10], [20, 14], [20, 19], 6, right); right.shift();
    arch = arch.concat(right);
    function m(p) { return [(p[0] - 14) / 5.2, -(p[1] - 14.5) / 5.2]; }
    for (var i = 0; i < arch.length - 1; i++) SP.push(m(arch[i]).concat(m(arch[i + 1])));
    SP.push(m([14, 9]).concat(m([14, 21])));
  })();
  function sprout2(x, y) {   /* distance to the sprout strokes in the x-y plane */
    var d = 1e9;
    for (var i = 0; i < SP.length; i++) {
      var s = SP[i], bx = s[2] - s[0], by = s[3] - s[1], ax = x - s[0], ay = y - s[1];
      var h = max(0, min(1, (ax * bx + ay * by) / (bx * bx + by * by)));
      var dx = ax - bx * h, dy = ay - by * h, q = dx * dx + dy * dy;
      if (q < d) d = q;
    }
    return sqrt(d);
  }

  var GT = 0;   /* the globe's own spin, set every frame */
  /* a coarse land map: 72 x 36 cells of 5 degrees, rows from the north, each row a list of [from, to] columns */
  var LANDROWS = [
    [], [[16, 22], [24, 32]], [[12, 21], [22, 32], [39, 39], [55, 58]],
    [[4, 8], [10, 21], [25, 31], [40, 42], [48, 71]],
    [[3, 8], [8, 24], [26, 30], [32, 32], [38, 44], [44, 71]],
    [[3, 8], [9, 16], [20, 24], [37, 42], [42, 70]],
    [[10, 17], [21, 24], [35, 35], [38, 40], [41, 67], [68, 68]],
    [[10, 24], [35, 36], [36, 63], [64, 64]],
    [[11, 23], [35, 44], [44, 62], [64, 64]],
    [[11, 22], [34, 36], [38, 41], [41, 61], [64, 64]],
    [[11, 20], [34, 38], [41, 44], [44, 60], [61, 61], [63, 63]],
    [[12, 19], [34, 42], [43, 47], [48, 60]],
    [[13, 16], [19, 19], [33, 42], [43, 47], [48, 59]],
    [[15, 16], [20, 20], [32, 43], [44, 47], [50, 53], [54, 58]],
    [[17, 18], [32, 43], [44, 46], [50, 52], [55, 57], [60, 60]],
    [[18, 19], [32, 45], [51, 51], [55, 57], [60, 60]],
    [[20, 24], [33, 45], [52, 52], [56, 56]],
    [[20, 26], [37, 44], [56, 59]],
    [[20, 27], [38, 43], [56, 57], [59, 60], [63, 65]],
    [[20, 28], [38, 43], [57, 58], [64, 65]],
    [[20, 28], [38, 43], [45, 45], [62, 64]],
    [[22, 27], [38, 43], [45, 45], [60, 65]],
    [[22, 27], [38, 43], [45, 45], [58, 66]],
    [[22, 26], [39, 42], [58, 66]],
    [[21, 25], [39, 41], [59, 65]],
    [[21, 24], [64, 65], [71, 71]],
    [[21, 23], [65, 65], [70, 70]],
    [[21, 22]], [[21, 21]], [], [], [], [],
    [[0, 71]], [[0, 71]], [[0, 71]]
  ];
  var LAND = new Uint8Array(72 * 36);
  LANDROWS.forEach(function (row, j) { row.forEach(function (r) { for (var i = r[0]; i <= r[1]; i++) LAND[j * 72 + i] = 1; }); });
  function landCell(i, j) { j = j < 0 ? 0 : j > 35 ? 35 : j; i = ((i % 72) + 72) % 72; return LAND[j * 72 + i]; }
  function landAt(x, y, z) {   /* 0 sea .. 1 land, smoothed between cells; the globe turns by GT */
    var cg = Math.cos(GT), sg = Math.sin(GT), gx = x * cg - z * sg, gz = x * sg + z * cg;
    var r = len3(x, y, z) || 1;
    var lat = Math.asin(max(-1, min(1, y / r))) * 180 / Math.PI, lon = Math.atan2(gz, gx) * 180 / Math.PI;
    var fx = (lon + 180) / 5 - 0.5, fy = (90 - lat) / 5 - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    var a = landCell(i, j) + (landCell(i + 1, j) - landCell(i, j)) * u;
    var b = landCell(i, j + 1) + (landCell(i + 1, j + 1) - landCell(i, j + 1)) * u;
    var l = a + (b - a) * v;
    return l < 0.35 ? 0 : l > 0.65 ? 1 : (l - 0.35) / 0.3;
  }
  var SHAPES = [
    function (x, y, z) {   /* the logo: the sprout on its own, large, with depth */
      return extrude(sprout2(x / 0.92, y / 0.92) * 0.92 - 0.155, z, 0.2) - 0.03;   /* 2.6 units tall, as tall as the globe */
    },
    function (x, y, z) {   /* the Earth: land raised a little above the sea, turning */
      var r = len3(x, y, z);
      return r - 1.27 - 0.035 * landAt(x, y, z);
    }
  ];
  function sdf(x, y, z, A, B, m) {
    var a = SHAPES[A](x, y, z);
    return m > 0 ? a + (SHAPES[B](x, y, z) - a) * m : a;
  }

  var cw = 8, ch = 10, cols = 0, rows = 0, dpr = 1, W = 0, H = 0, ink = '#eef1f0', acc = '#4fcb9d';
  function size() {
    var r = box.getBoundingClientRect();
    if (!r.width) return false;
    W = r.width; H = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cw = W < 400 ? 5.5 : 6; ch = cw * 1.3;
    cols = Math.floor(W / cw); rows = Math.floor(H / ch);
    var cs = getComputedStyle(box);
    ink = cs.getPropertyValue('--ink').trim() || ink;
    acc = cs.getPropertyValue('--sc-node').trim() || acc;
    return true;
  }
  var LX = -0.5, LY = 0.55, LZ = -0.67;   /* key light from the upper left, from the viewer's side */
  var WORD = 'grove', wl = WORD.length;

  function draw(t) {
    if (!cols && !size()) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    /* one turn for both forms: the object spins the way the globe turns, and the morph is tied to the
       angle. Over two turns: the logo shows its face, turns edge-on and swells into the globe; the globe
       spins a turn, then folds back into the logo so it arrives face-on. */
    var SPIN = 2 * Math.PI / 12, th = t * SPIN, ay = -th, ax = 0.18 + Math.sin(t * 0.3) * 0.1;
    var p = ((th / (4 * Math.PI)) % 1 + 1) % 1, A = 0, B = 1, m;
    /* long, eased morphs: logo to globe over p 0.22-0.5, globe back to logo over p 0.72-1 */
    if (p < 0.22) m = 0; else if (p < 0.5) m = (p - 0.22) / 0.28; else if (p < 0.72) m = 1; else m = 1 - (p - 0.72) / 0.28;
    m = m * m * m * (m * (m * 6 - 15) + 10);   /* smootherstep: no jolt at either end */
    var wEarth = m;                            /* how much of the surface already wears the Earth's colours */
    if (m >= 1) { A = 1; B = 0; m = 0; }
    GT = 0;
    var cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    var k = 3.15 / Math.min(W, H);
    var ly1 = LY * cx - LZ * sx, lz1 = LY * sx + LZ * cx;
    var lx = LX * cy + lz1 * sy, ly = ly1, lz = -LX * sy + lz1 * cy;
    var R = 1.6;
    var G = [[], [], [], [], []];
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var u = ((i + 0.5) * cw - W / 2) * k, v = (H / 2 - (j + 0.5) * ch) * k, r2 = u * u + v * v;
        if (r2 > R * R) continue;
        var z = -sqrt(R * R - r2), zEnd = -z, hit = false, d, px = 0, py = 0, pz = 0;
        for (var s = 0; s < 36; s++) {
          var y1 = v * cx - z * sx, z1 = v * sx + z * cx;
          px = u * cy + z1 * sy; py = y1; pz = -u * sy + z1 * cy;
          d = sdf(px, py, pz, A, B, m);
          if (d < 0.006) { hit = true; break; }
          z += d * 0.9; if (z > zEnd) break;
        }
        if (!hit) continue;
        var e = 0.012;
        var nx = sdf(px + e, py, pz, A, B, m) - sdf(px - e, py, pz, A, B, m);
        var ny = sdf(px, py + e, pz, A, B, m) - sdf(px, py - e, pz, A, B, m);
        var nz = sdf(px, py, pz + e, A, B, m) - sdf(px, py, pz - e, A, B, m);
        var nl = len3(nx, ny, nz) || 1;
        var b = 0.12 + 0.88 * Math.max(0, (nx * lx + ny * ly + nz * lz) / nl);
        var grp = b < 0.18 ? 0 : b < 0.3 ? 1 : b < 0.45 ? 2 : b < 0.66 ? 3 : 4;
        /* the colours dissolve cell by cell from the logo's to the Earth's as the shape morphs */
        var cell = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; cell -= Math.floor(cell);
        if (cell < wEarth) {   /* the Earth: land in large dots, the sea in small green dots */
          if (landAt(px, py, pz) < 0.5) grp = b < 0.25 ? 0 : 1;
          else if (grp < 2) grp = 2;
        } else grp = b < 0.18 ? 1 : abs(pz) > 0.19 ? 4 : 3;   /* the sprout's faces in the ink colour, its sides in green */
        G[grp].push(i * cw + cw / 2, j * ch + ch / 2, (i + j * 3) % wl);
      }
    }
    /* round dots: small ones for the dark side, large ones where the surface catches the light */
    var dmax = cw * 0.36;
    var LOOK = [[ink, 0.3, 0.12], [acc, 0.55, 0.14], [acc, 0.8, 0.26], [acc, 1, 0.32], [ink, 1, 0.36]];   /* colour, strength, radius per cell */
    for (var q = 0; q < 5; q++) {
      var L = G[q]; if (!L.length) continue;
      ctx.fillStyle = LOOK[q][0]; ctx.globalAlpha = LOOK[q][1];
      var rad = Math.min(dmax, cw * LOOK[q][2]);
      ctx.beginPath();
      for (var n = 0; n < L.length; n += 3) { ctx.moveTo(L[n] + rad, L[n + 1]); ctx.arc(L[n], L[n + 1], rad, 0, Math.PI * 2); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  var raf = 0, t0 = 0, last = 0, visible = true;
  function loop(ms) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (!t0) t0 = ms;
    if (ms - last > 45) { draw(still ? 1.2 : (ms - t0) / 1000); last = ms; }
    if (!still) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop); }
  function redo() { cols = 0; last = 0; kick(); }
  box.classList.add('is-on');
  window.addEventListener('resize', redo);
  document.addEventListener('visibilitychange', kick);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; kick(); }).observe(box);
  new MutationObserver(redo).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener('change', redo) : mq.addListener(redo)); }
  kick();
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
