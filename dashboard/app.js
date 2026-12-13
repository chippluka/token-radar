// Token Launch Radar: the board, a detail view per protocol, and filters.
// Everything it shows comes from window.RADAR, written beside this folder by
// main.ts from the same board the gate reads. No network, no framework.
// The view state lives in the location hash, so the board, any protocol's
// detail and any filtered board are each an address: #/ , #/?cat=Dexs ,
// #/p/<slug> .
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('app');
  app.setAttribute('aria-busy', 'false');

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function money(x) {
    if (x === null || x === undefined) return '—';
    if (x >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B';
    if (x >= 1e6) return '$' + (x / 1e6).toFixed(1) + 'M';
    if (x >= 1e3) return '$' + (x / 1e3).toFixed(1) + 'K';
    return '$' + x;
  }
  function moneyFull(x) {
    return '$' + Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(x) {
    if (x === null || x === undefined) return '—';
    return (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  }
  function pctClass(x) {
    if (x === null || x === undefined || x === 0) return 'flat';
    return x > 0 ? 'up' : 'down';
  }

  if (!DATA || !DATA.rows) {
    app.appendChild(el('p', 'loading', 'The radar data (data.js) is missing: run main.ts first.'));
    return;
  }
  var bySlug = {};
  DATA.rows.forEach(function (r) { bySlug[r.slug] = r; });

  // ----- state from the hash -----
  function parseHash() {
    var hash = window.location.hash.replace(/^#/, '');
    var state = { view: 'board', slug: null, q: '', cat: '', chain: '', wl: false, sort: 'rank', dir: 1 };
    if (hash.indexOf('/p/') === 0) {
      state.view = 'detail';
      state.slug = decodeURIComponent(hash.slice(3));
      return state;
    }
    var qAt = hash.indexOf('?');
    if (qAt >= 0) {
      var params = new URLSearchParams(hash.slice(qAt + 1));
      state.q = params.get('q') || '';
      state.cat = params.get('cat') || '';
      state.chain = params.get('chain') || '';
      state.wl = params.get('wl') === '1';
      state.sort = params.get('sort') || 'rank';
      state.dir = params.get('dir') === '-1' ? -1 : 1;
    }
    return state;
  }
  function boardHash(state) {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.cat) params.set('cat', state.cat);
    if (state.chain) params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.sort !== 'rank') params.set('sort', state.sort);
    if (state.dir === -1) params.set('dir', '-1');
    var s = params.toString();
    return '#/' + (s ? '?' + s : '');
  }

  // ----- board -----
  function filteredRows(state) {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.wl && !r.on_watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var key = {
      rank: function (r) { return r.rank; },
      value: function (r) { return r.implied_value_usd; },
      tvl: function (r) { return r.tvl_usd; },
      change: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
      age: function (r) { return r.age_years === null ? -1 : r.age_years; }
    }[state.sort] || function (r) { return r.rank; };
    rows.sort(function (a, b) {
      var d = key(a) - key(b);
      if (d !== 0) return d * state.dir;
      return a.rank - b.rank;
    });
    return rows;
  }

  function sortHeader(state, label, keyName, numeric) {
    var th = el('th', 'sortable' + (numeric ? ' num' : ''), label + (state.sort === keyName ? (state.dir === 1 ? ' ↑' : ' ↓') : ''));
    th.addEventListener('click', function () {
      var next = {
        q: state.q, cat: state.cat, chain: state.chain, wl: state.wl,
        sort: keyName, dir: state.sort === keyName ? -state.dir : (keyName === 'rank' ? 1 : -1)
      };
      window.history.replaceState(null, '', boardHash(next));
      render();
    });
    return th;
  }

  function renderBoard(state) {
    var head = el('header', 'top');
    var h1 = el('h1', null, 'Token Launch Radar');
    h1.appendChild(el('span', 'dot', ' ●'));
    head.appendChild(h1);
    head.appendChild(el('p', 'tagline',
      'Protocols that record no token yet, ranked by what a launch would be worth on the snapshot\'s own figures, ' +
      'each with the steps to farm it. A board\'s implied value is its own claim about a launch that may never come, not a prediction.'));
    var stats = el('div', 'stats');
    [
      [DATA.rows.length, 'pre-token protocols ranked'],
      [DATA.watchlist_size, 'on the house watchlist'],
      [DATA.early_size, 'found below the $50M floor'],
      [DATA.live_size, 'already trading, set aside']
    ].forEach(function (pair) {
      var s = el('div', 'stat');
      s.appendChild(el('b', null, pair[0]));
      s.appendChild(el('span', null, pair[1]));
      stats.appendChild(s);
    });
    head.appendChild(stats);
    app.appendChild(head);

    var model = el('section', 'model');
    model.appendChild(el('h2', null, 'How the value is derived'));
    var mp = el('p', null, '');
    mp.appendChild(document.createTextNode('implied value = TVL × '));
    mp.appendChild(el('b', null, 'category multiple'));
    mp.appendChild(document.createTextNode(' × '));
    mp.appendChild(el('b', null, 'growth factor'));
    mp.appendChild(document.createTextNode(' × '));
    mp.appendChild(el('b', null, 'seasoning factor'));
    model.appendChild(mp);
    model.appendChild(el('p', null,
      'The category multiple is the median market-cap / TVL of traded protocols in the same DefiLlama category ' +
      '(fallback: the all-protocol median, ' + DATA.model.global_multiple.toFixed(3) + '×, when a category has fewer than ' +
      DATA.model.min_comparables + ' traded comparables). The growth factor reads the protocol\'s own 7-day TVL change ' +
      '(0.90 at −25%, 1.20 at +50%). The seasoning factor adds 3% per year tracked with no token, capped at six years.'));
    var mult = el('div', 'mult');
    DATA.model.categories.forEach(function (c) {
      var span = el('span', null, c.category + ' ');
      span.appendChild(el('b', null, c.multiple.toFixed(3) + '×'));
      span.appendChild(document.createTextNode(' (' + c.comparables + ')'));
      mult.appendChild(span);
    });
    model.appendChild(mult);
    app.appendChild(model);

    // controls
    var controls = el('div', 'controls');
    function field(labelText, input) {
      var lab = el('label', null, labelText);
      lab.appendChild(input);
      return lab;
    }
    var search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Name or slug';
    search.value = state.q;
    search.addEventListener('input', function () {
      state.q = search.value;
      window.history.replaceState(null, '', boardHash(state));
      renderRows(state);
    });
    controls.appendChild(field('Search', search));

    var catSel = document.createElement('select');
    var cats = [];
    DATA.rows.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    cats.sort();
    catSel.appendChild(new Option('All categories', ''));
    cats.forEach(function (c) { catSel.appendChild(new Option(c, c)); });
    catSel.value = state.cat;
    catSel.addEventListener('change', function () {
      state.cat = catSel.value;
      window.history.replaceState(null, '', boardHash(state));
      render();
    });
    controls.appendChild(field('Category', catSel));

    var chainSel = document.createElement('select');
    var chains = [];
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); }); });
    chains.sort();
    chainSel.appendChild(new Option('All chains', ''));
    chains.forEach(function (c) { chainSel.appendChild(new Option(c, c)); });
    chainSel.value = state.chain;
    chainSel.addEventListener('change', function () {
      state.chain = chainSel.value;
      window.history.replaceState(null, '', boardHash(state));
      render();
    });
    controls.appendChild(field('Chain', chainSel));

    var wlLab = el('label', 'check');
    var wlBox = document.createElement('input');
    wlBox.type = 'checkbox';
    wlBox.checked = state.wl;
    wlBox.addEventListener('change', function () {
      state.wl = wlBox.checked;
      window.history.replaceState(null, '', boardHash(state));
      render();
    });
    wlLab.appendChild(wlBox);
    wlLab.appendChild(document.createTextNode('Watchlist only'));
    controls.appendChild(wlLab);

    var clear = el('button', null, 'Clear filters');
    clear.addEventListener('click', function () {
      window.history.replaceState(null, '', '#/');
      render();
    });
    controls.appendChild(clear);
    app.appendChild(controls);

    app.appendChild(el('p', 'count', ''));
    var tableHolder = el('div', 'table-holder');
    app.appendChild(tableHolder);
    app.appendChild(el('footer', null,
      'Snapshot: DefiLlama protocols as of ' + DATA.as_of + ' (' + DATA.protocol_count + ' protocols). ' +
      '"Records no token" is what the data says, not proof a token does not exist. Implied values are this board\'s model, stated so a reader can disagree with it.'));
    renderRows(state, tableHolder);
  }

  function renderRows(state, holder) {
    holder = holder || app.querySelector('.table-holder');
    var count = app.querySelector('.count');
    var rows = filteredRows(state);
    if (count) count.textContent = 'Showing ' + rows.length + ' of ' + DATA.rows.length + ' protocols';
    holder.textContent = '';
    var table = el('table', 'board');
    var thead = el('thead');
    var tr = el('tr');
    tr.appendChild(sortHeader(state, 'Rank', 'rank', true));
    tr.appendChild(el('th', null, 'Protocol'));
    tr.appendChild(el('th', null, 'Category'));
    tr.appendChild(sortHeader(state, 'TVL', 'tvl', true));
    tr.appendChild(sortHeader(state, '7d', 'change', true));
    tr.appendChild(sortHeader(state, 'Age', 'age', true));
    tr.appendChild(sortHeader(state, 'Implied value', 'value', true));
    thead.appendChild(tr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var row = el('tr');
      row.appendChild(el('td', 'num', r.rank));
      var nameCell = el('td');
      var nameSpan = el('span', 'name', r.name);
      if (r.on_watchlist) nameSpan.appendChild(el('span', 'badge', 'watchlist'));
      nameCell.appendChild(nameSpan);
      nameCell.appendChild(el('span', 'slug', r.slug + ' · ' + r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '')));
      row.appendChild(nameCell);
      row.appendChild(el('td', null, r.category || '—'));
      row.appendChild(el('td', 'num', money(r.tvl_usd)));
      var ch = el('td', 'num ' + pctClass(r.change_7d), pct(r.change_7d));
      row.appendChild(ch);
      row.appendChild(el('td', 'num', r.age_years === null ? '—' : r.age_years.toFixed(1) + 'y'));
      row.appendChild(el('td', 'num', money(r.implied_value_usd)));
      row.addEventListener('click', function () { window.location.hash = '#/p/' + encodeURIComponent(r.slug); });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    holder.appendChild(table);
  }

  // ----- detail -----
  function renderDetail(state) {
    var r = bySlug[state.slug];
    var back = el('a', 'back', '← Back to the board');
    back.href = '#/';
    app.appendChild(back);
    if (!r) {
      app.appendChild(el('p', 'loading', 'No protocol with that slug is on the board.'));
      return;
    }
    var head = el('div', 'detail-head');
    var h1 = el('h1', null, r.name);
    if (r.on_watchlist) h1.appendChild(el('span', 'badge', 'on the house watchlist'));
    head.appendChild(h1);
    head.appendChild(el('p', 'tagline', r.slug + ' · rank #' + r.rank + ' of ' + DATA.rows.length + ' pre-token protocols'));
    app.appendChild(head);

    var grid = el('div', 'grid');
    [
      ['Implied value', moneyFull(r.implied_value_usd)],
      ['TVL', moneyFull(r.tvl_usd)],
      ['7-day TVL change', pct(r.change_7d)],
      ['Category', r.category || '—'],
      ['Chains', r.chains.join(', ')],
      ['Tracked since', r.listed_at || 'not reported'],
      ['Age with no token', r.age_years === null ? '—' : r.age_years.toFixed(1) + ' years']
    ].forEach(function (pair) {
      var cell = el('div', 'cell');
      cell.appendChild(el('span', null, pair[0]));
      cell.appendChild(el('b', null, pair[1]));
      grid.appendChild(cell);
    });
    app.appendChild(grid);

    var calc = el('section', 'calc');
    calc.appendChild(el('h2', null, 'How this value is derived'));
    var line = el('p', 'line', '');
    line.appendChild(document.createTextNode('TVL '));
    line.appendChild(el('b', null, moneyFull(r.tvl_usd)));
    line.appendChild(document.createTextNode(' × category multiple '));
    line.appendChild(el('b', null, r.multiple.toFixed(3) + '×'));
    line.appendChild(document.createTextNode(' (' + (r.category || 'uncategorised') + ') × growth '));
    line.appendChild(el('b', null, r.growth_factor.toFixed(3) + '×'));
    line.appendChild(document.createTextNode(' (7-day change ' + pct(r.change_7d) + ') × seasoning '));
    line.appendChild(el('b', null, r.seasoning_factor.toFixed(3) + '×'));
    line.appendChild(document.createTextNode(' = implied value '));
    line.appendChild(el('b', null, moneyFull(r.implied_value_usd)));
    calc.appendChild(line);
    calc.appendChild(el('p', 'line', 'The multiple is the median market-cap / TVL of traded protocols in the same category in this snapshot, so the claim can be checked against the data on this page.'));
    app.appendChild(calc);

    var farm = el('section', 'farm');
    farm.appendChild(el('h2', null, 'Farm plan'));
    var ol = el('ol');
    r.farm_steps.forEach(function (step) { ol.appendChild(el('li', null, step)); });
    farm.appendChild(ol);
    app.appendChild(farm);
    app.appendChild(el('footer', null, 'Implied value is this board\'s model of a launch on today\'s figures. It is not a prediction that a token will be issued, or when.'));
  }

  function render() {
    var state = parseHash();
    app.textContent = '';
    if (state.view === 'detail') renderDetail(state);
    else renderBoard(state);
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', render);
  render();
})();
