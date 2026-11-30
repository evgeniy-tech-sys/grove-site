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
      byId('stub-coin').textContent = pCoin.ticker + ' · ' + fmtRate(pCoin.rate);
      setCoinIcon(byId('stub-coin-icon'), pCoin);
      byId('stub-amount').textContent = fmt(pAmount, pCoin.decimals) + ' ' + pCoin.ticker;
      byId('stub-term').textContent = pTerm.label;
      byId('stub-income').textContent = '+' + fmt(pAmount * pCoin.rate / 100 * pMonths, pCoin.decimals) + ' ' + pCoin.ticker;
      stubCalc.hidden = false;
    }
  }
})();

/* "ether" style only: a live fluid behind the hero (after Ghost Ether by codeweb-dev on 21st.dev,
   a "liquid ether" simulation). Mist-like trails coloured by how fast the fluid moves, in emerald.
   Plain WebGL (2 when available, 1 with half-float otherwise) instead of three.js.
   An auto-pilot stirs it slowly when nobody touches it; on a computer the mouse takes over and the
   auto-pilot comes back 2 s after the last move. Touch never stirs it, so scrolling stays calm.
   Strength is the canvas opacity (--ether-gain in ether.css); colours are --ether-1..3 (r,g,b).
   Stops off-screen and in hidden tabs; reduced motion shows the page without it (CSS bloom stays). */
(function () {
  'use strict';

  var canvas = document.querySelector('canvas.flute');
  if (!canvas) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var phone = window.innerWidth < 768;
  var OPT = {
    resolution: phone ? 0.3 : 0.45,   /* simulation grid vs CSS pixels; it is all soft mist */
    poisson: phone ? 12 : 18,         /* pressure solver passes */
    dt: 0.0045,             /* fluid time step: about a third of the original, so the mist drifts very slowly */
    mouseForce: 22,                 /* auto-pilot push (times autoIntensity) */
    userForce: 14,                   /* the visitor's cursor: a clear, wide wave that still settles calmly */
    userCursor: 110,                 /* and over a smaller patch, in grid cells */
    cursor: phone ? 40 : 90,          /* auto-pilot stroke width, in grid cells */          /* splat radius, in grid cells */
    dissipation: 0.9975,          /* slower flow fades a little slower too, so trails stay visible */               /* velocity kept per step, so trails fade out calmly */
    autoSpeed: 0.1,                  /* auto-pilot speed, NDC units per second (original 0.5) */
    autoIntensity: 1.5,
    resumeDelay: 2000,
    outScale: phone ? 1 : 1.25        /* display canvas sharpness */
  };

  /* ---------- context and half-float render targets ---------- */
  var gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  var isGL2 = !!gl, HALF, IFMT, FMT;
  if (gl) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) gl = null;
    else { HALF = gl.HALF_FLOAT; IFMT = gl.RGBA16F; FMT = gl.RGBA; }
  }
  if (!gl) {
    isGL2 = false;
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return;
    var hf = gl.getExtension('OES_texture_half_float');
    gl.getExtension('OES_texture_half_float_linear');
    gl.getExtension('EXT_color_buffer_half_float');
    if (!hf) return;
    HALF = hf.HALF_FLOAT_OES; IFMT = gl.RGBA; FMT = gl.RGBA;
  }

  var VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}';
  var HEAD = 'precision highp float;varying vec2 uv;';
  var FS = {
    advect: HEAD + 'uniform sampler2D vel;uniform float dt;uniform vec2 ratio;uniform float keep;' +
      'void main(){vec2 v=texture2D(vel,uv).xy;vec2 v2=texture2D(vel,uv-v*dt*ratio).xy;gl_FragColor=vec4(v2*keep,0.0,1.0);}',
    force: HEAD + 'uniform sampler2D vel;uniform vec2 force;uniform vec2 center;uniform vec2 radius;' +
      'void main(){vec2 d2=(uv-center)/radius;float d=1.0-min(length(d2),1.0);d*=d;' +
      'gl_FragColor=vec4(texture2D(vel,uv).xy+force*d,0.0,1.0);}',
    divergence: HEAD + 'uniform sampler2D vel;uniform vec2 px;uniform float dt;' +
      'void main(){float x0=texture2D(vel,uv-vec2(px.x,0.0)).x;float x1=texture2D(vel,uv+vec2(px.x,0.0)).x;' +
      'float y0=texture2D(vel,uv-vec2(0.0,px.y)).y;float y1=texture2D(vel,uv+vec2(0.0,px.y)).y;' +
      'gl_FragColor=vec4((x1-x0+y1-y0)/2.0/dt);}',
    poisson: HEAD + 'uniform sampler2D pressure;uniform sampler2D div;uniform vec2 px;' +
      'void main(){float p0=texture2D(pressure,uv+vec2(px.x*2.0,0.0)).r;float p1=texture2D(pressure,uv-vec2(px.x*2.0,0.0)).r;' +
      'float p2=texture2D(pressure,uv+vec2(0.0,px.y*2.0)).r;float p3=texture2D(pressure,uv-vec2(0.0,px.y*2.0)).r;' +
      'gl_FragColor=vec4((p0+p1+p2+p3)/4.0-texture2D(div,uv).r);}',
    project: HEAD + 'uniform sampler2D pressure;uniform sampler2D vel;uniform vec2 px;uniform float dt;' +
      'void main(){float p0=texture2D(pressure,uv+vec2(px.x,0.0)).r;float p1=texture2D(pressure,uv-vec2(px.x,0.0)).r;' +
      'float p2=texture2D(pressure,uv+vec2(0.0,px.y)).r;float p3=texture2D(pressure,uv-vec2(0.0,px.y)).r;' +
      'vec2 v=texture2D(vel,uv).xy-vec2(p0-p1,p2-p3)*0.5*dt;gl_FragColor=vec4(v,0.0,1.0);}',
    output: HEAD + 'uniform sampler2D vel;uniform vec3 c0;uniform vec3 c1;uniform vec3 c2;' +
      'void main(){float l=smoothstep(0.06,0.62,length(texture2D(vel,uv).xy));' +
      'vec3 c=l<0.5?mix(c0,c1,l*2.0):mix(c1,c2,(l-0.5)*2.0);gl_FragColor=vec4(c*l,l);}'
  };

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  var vs = compile(gl.VERTEX_SHADER, VS);
  if (!vs) return;
  var P = {};
  for (var name in FS) {
    var fs = compile(gl.FRAGMENT_SHADER, FS[name]);
    if (!fs) return;
    var pr = gl.createProgram();
    gl.attachShader(pr, vs); gl.attachShader(pr, fs);
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    var u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(pr, i); u[info.name] = gl.getUniformLocation(pr, info.name); }
    P[name] = { prog: pr, u: u };
  }

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function target(w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, IFMT, w, h, 0, FMT, HALF, null);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return ok ? { tex: tex, fb: fb } : null;
  }
  function free(t) { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } }

  var host = canvas.parentElement;
  var W = 0, H = 0, SW = 0, SH = 0, T = null, colors = null;

  function triple(v, fb) {
    return ((v || '').trim() || fb).split(',').map(function (x) { return (parseFloat(x) || 0) / 255; });
  }

  function measure() {
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return false;
    var style = getComputedStyle(host);
    colors = [triple(style.getPropertyValue('--ether-1'), '11,122,85'), triple(style.getPropertyValue('--ether-2'), '47,174,126'), triple(style.getPropertyValue('--ether-3'), '134,239,172')];
    if (w === W && h === H && T) return true;
    W = w; H = h;
    var dpr = Math.min(window.devicePixelRatio || 1, OPT.outScale);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    var sw = Math.max(16, Math.round(W * OPT.resolution)), sh = Math.max(16, Math.round(H * OPT.resolution));
    if (sw !== SW || sh !== SH || !T) {
      if (T) for (var k in T) free(T[k]);
      SW = sw; SH = sh;
      T = { v0: target(SW, SH), v1: target(SW, SH), div: target(SW, SH), p0: target(SW, SH), p1: target(SW, SH) };
      for (var k2 in T) if (!T[k2]) { T = null; return false; }
    }
    return true;
  }

  function pass(prog, out, w, h) {
    gl.useProgram(prog.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function bind(prog, uname, unit, t) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.useProgram(prog.prog);
    gl.uniform1i(prog.u[uname], unit);
  }

  /* ---------- pointer and auto-pilot (NDC, -1..1) ---------- */
  var coords = { x: 0, y: 0 }, prev = { x: 0, y: 0 }, userAt = -1e9, autoTarget = { x: 0.4, y: 0.2 }, autoStart = performance.now();
  var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (finePointer) {
    window.addEventListener('pointermove', function (e) {
      var r = canvas.getBoundingClientRect();
      if (!r.width || e.clientY < r.top || e.clientY > r.bottom) return;
      coords.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      coords.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      if (performance.now() - userAt > OPT.resumeDelay) { prev.x = coords.x; prev.y = coords.y; }   /* no jump when the mouse takes over */
      userAt = performance.now();
    }, { passive: true });
  }
  var seed = 3;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function autoStep(dt, now) {
    var dx = autoTarget.x - coords.x, dy = autoTarget.y - coords.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.02) { autoTarget.x = rnd() * 1.6 - 0.8; autoTarget.y = rnd() * 1.4 - 0.7; return; }
    var ramp = Math.min(1, (now - autoStart) / 1000);
    var step = Math.min(d, OPT.autoSpeed * dt * ramp);
    coords.x += dx / d * step; coords.y += dy / d * step;
  }

  /* ---------- one simulation step + draw ---------- */
  function step(now, dtSec) {
    var auto = now - userAt > OPT.resumeDelay;
    if (auto) {
      if (now - userAt < OPT.resumeDelay + 50) autoStart = now;
      autoStep(dtSec, now);
    }
    var push = auto ? OPT.mouseForce * OPT.autoIntensity : OPT.userForce;
    var fx = (coords.x - prev.x) / 2 * push, fy = (coords.y - prev.y) / 2 * push;
    prev.x = coords.x; prev.y = coords.y;

    var px = [1 / SW, 1 / SH], ratio = Math.max(SW, SH);
    gl.disable(gl.BLEND);

    bind(P.advect, 'vel', 0, T.v0);
    gl.uniform1f(P.advect.u.dt, OPT.dt);
    gl.uniform2f(P.advect.u.ratio, ratio / SW, ratio / SH);
    gl.uniform1f(P.advect.u.keep, OPT.dissipation);
    pass(P.advect, T.v1, SW, SH);

    var size = auto ? OPT.cursor : OPT.userCursor;
    var rx = size * px[0], ry = size * px[1];
    var cx = Math.min(Math.max(coords.x, -1 + rx + px[0] * 2), 1 - rx - px[0] * 2);
    var cy = Math.min(Math.max(coords.y, -1 + ry + px[1] * 2), 1 - ry - px[1] * 2);
    bind(P.force, 'vel', 0, T.v1);
    gl.uniform2f(P.force.u.force, fx, fy);
    gl.uniform2f(P.force.u.center, cx * 0.5 + 0.5, cy * 0.5 + 0.5);
    gl.uniform2f(P.force.u.radius, rx * 0.5, ry * 0.5);
    pass(P.force, T.v0, SW, SH);

    bind(P.divergence, 'vel', 0, T.v0);
    gl.uniform2f(P.divergence.u.px, px[0], px[1]);
    gl.uniform1f(P.divergence.u.dt, OPT.dt);
    pass(P.divergence, T.div, SW, SH);

    var a = T.p0, b = T.p1;
    gl.useProgram(P.poisson.prog);
    gl.uniform2f(P.poisson.u.px, px[0], px[1]);
    bind(P.poisson, 'div', 1, T.div);
    for (var i = 0; i < OPT.poisson; i++) {
      bind(P.poisson, 'pressure', 0, a);
      pass(P.poisson, b, SW, SH);
      var t = a; a = b; b = t;
    }

    bind(P.project, 'pressure', 0, a);
    bind(P.project, 'vel', 1, T.v0);
    gl.uniform2f(P.project.u.px, px[0], px[1]);
    gl.uniform1f(P.project.u.dt, OPT.dt);
    pass(P.project, T.v1, SW, SH);
    var sw = T.v0; T.v0 = T.v1; T.v1 = sw;

    bind(P.output, 'vel', 0, T.v0);
    gl.uniform3fv(P.output.u.c0, colors[0]);
    gl.uniform3fv(P.output.u.c1, colors[1]);
    gl.uniform3fv(P.output.u.c2, colors[2]);
    pass(P.output, null, canvas.width, canvas.height);

    if (!canvas.classList.contains('is-on')) { canvas.classList.add('is-on'); host.classList.add('has-flute'); }
  }

  var raf = 0, last = 0, visible = true, ready = false;
  function frame(now) {
    raf = 0;
    if (!ready || !visible || document.hidden) return;
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    step(now, dt);
    raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && ready && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function remeasure() { ready = measure(); wake(); }

  remeasure();
  if (!ready) return;
  window.addEventListener('resize', remeasure, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(host);
  document.addEventListener('visibilitychange', wake);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; wake(); }).observe(host);
  }
  var scheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (scheme && scheme.addEventListener) scheme.addEventListener('change', remeasure);
  if (window.MutationObserver) new MutationObserver(remeasure).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
