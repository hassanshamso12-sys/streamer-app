/* Streamer TV: the screens. */
(function () {
  'use strict';
  var S = window.STV, $ = S.$, el = S.el;

  // ---------- Side menu ----------
  // Icons drawn as SVG: TV fonts often lack symbols like ⌕.
  var ICONS = {
    back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    search: '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    list: '<path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    live: '<rect x="3" y="6" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 3l4 3 4-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 10v5l4-2.5z" fill="currentColor"/>',
    genres: '<g fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></g>',
    account: '<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3.2"/><path d="M6.5 18.5c1.4-2.3 3.3-3.3 5.5-3.3s4.1 1 5.5 3.3"/></g>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24">' + ICONS[name] + '</svg>';
  }
  var MENU = [
    { id: 'search', label: 'Search' },
    { id: 'home', label: 'Home' },
    { id: 'genres', label: 'Categories' },
    { id: 'list', label: 'My List' },
    { id: 'live', label: 'Live TV' },
    { id: 'account', label: 'Profile' }
  ];
  var pages = {};
  function menu(active) {
    var m = $('menu');
    m.innerHTML = '';
    var logo = el('div', 'logo');
    logo.innerHTML = '<svg viewBox="0 0 136 136"><g transform="translate(68 68)"><path d="M30.7 -49.2A58 58 0 1 0 53.8 21.7" fill="none" stroke="#D9A21B" stroke-width="16" stroke-linecap="round"/><circle cx="55.2" cy="-17.9" r="12" fill="#F5C518"/><path d="M-14 -25L25 0L-14 25Z" fill="#F5F1E6" stroke="#F5F1E6" stroke-width="12" stroke-linejoin="round"/></g></svg>';
    m.appendChild(logo);
    // On-screen Back (shown when there's somewhere to go back to).
    var b = el('div', 'item f back');
    b.innerHTML = icon('back');
    b.id = 'backbtn';
    b.title = 'Back';
    b.onclick = function () { S.back(); };
    m.appendChild(b);
    MENU.forEach(function (it) {
      var b = el('div', 'item f' + (it.id === active ? ' on' : ''));
      b.innerHTML = icon(it.id);
      b.title = it.label;
      b.onclick = function () { open(it.id); };
      m.appendChild(b);
    });
  }
  function open(id) {
    // Not activated (or signed out): only the account page.
    if (id !== 'account' && !S.allowed()) id = 'account';
    menu(id);
    if (id === 'live') S.live.fresh(); // opens on a channel
    S.show(pages[id]);
  }

  // ---------- Posters ----------
  function card(m, onOpen) {
    var c = el('div', 'card f');
    c.setAttribute('data-id', m.id);
    if (S.dubListed(m.id)) c.appendChild(el('div', 'dub', 'مدبلج'));
    if (m.poster) {
      c.style.backgroundImage = 'url("' + m.poster + '")';
      // Name shown on the card the remote is on.
      var n = el('div', 'cname', m.name || '');
      if (m.releaseInfo) n.appendChild(el('small', '', m.releaseInfo));
      c.appendChild(n);
    } else c.appendChild(el('div', 'name', m.name || ''));
    c.onclick = function () { onOpen(m); };
    return c;
  }
  function openTitle(m, from) {
    if (/^tmdb:/.test(m.id) && m.tmdbId) {
      // From a genre page: find the IMDb id first, so every addon knows it.
      S.resolveTmdb(m).then(function (r) { S.show(function (root) { detail(root, r, null); }); });
      return;
    }
    S.show(function (root) { detail(root, m, from); });
  }
  function genreTile(g) {
    var t = el('div', 'card genre f');
    t.appendChild(el('div', 'gname', g.name));
    t.onclick = function () { S.show(function (root) { genrePage(root, g); }); };
    return t;
  }

  // ---------- Categories: one section at a time (as the app) ----------
  var NATIVE = { Arabic: 'عربي', Egyptian: 'مصر', Syrian: 'سوريا', Lebanese: 'لبنان', Gulf: 'الخليج',
    Turkish: 'Türk', Korean: '한국', Anime: 'アニメ', Indian: 'हिंदी', Spanish: 'Español' };
  var TINTS = ['#3a1408', '#3a2f08', '#3a0f1e', '#0e1d2e', '#1e1408', '#142616', '#26122e'];
  var catSection = 'genres';
  function thousands(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function openGenre(g) { S.show(function (root) { genrePage(root, g); }); }
  pages.genres = function (root) {
    var sc = el('div', 'scroll pad cats');
    var head = el('div', 'cat-head');
    head.appendChild(el('h1', '', 'Categories'));
    var pills = el('div', 'pills');
    head.appendChild(pills);
    var body = el('div', 'cat-body');
    sc.appendChild(head); sc.appendChild(body);
    root.appendChild(sc);
    var groups = [];
    S.addons().forEach(function (a) {
      var cats = ((a.m || {}).catalogs || []).filter(S.browsable);
      if (cats.length) groups.push({ a: a, cats: cats });
    });
    var sections = [['genres', 'Genres'], ['countries', 'Countries'], ['networks', 'Networks']];
    if (groups.length) sections.push(['sources', 'Your sources']);
    var pillOf = {};
    sections.forEach(function (x) {
      var p = el('div', 'pill f', x[1]);
      pillOf[x[0]] = p;
      // With the remote: landing on a pill shows its section.
      p.onfocusitem = function () { if (catSection !== x[0]) draw(x[0]); };
      p.onclick = function () { draw(x[0]); S.focusFirst(body); };
      pills.appendChild(p);
    });
    // ▲ from the top row: back to this section's pill (not to whichever
    // pill happens to be above, which would switch the section).
    function upToPill(item) {
      item.onmove = function (dir) {
        var all = [].slice.call(body.querySelectorAll('.f')), top = Infinity;
        all.forEach(function (e) { top = Math.min(top, e.offsetTop); });
        if (dir === 'up' && item.offsetTop <= top + 8) {
          S.focus(pillOf[catSection]);
          return true;
        }
        // ◀ ▶ ▼ stay among the tiles (the pills above aren't nearer).
        if (dir === 'up') return false;
        var to = nearestIn(item, dir, all);
        if (to) S.focus(to);
        return !!to || dir !== 'left';
      };
      return item;
    }
    function nearestIn(from, dir, list) {
      var a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      var best = null, bestD = Infinity;
      list.forEach(function (e) {
        if (e === from) return;
        var r = e.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
        if (dir === 'left' && dx >= -2) return;
        if (dir === 'right' && dx <= 2) return;
        if (dir === 'down' && dy <= 2) return;
        var d = dir === 'down' ? dy + Math.abs(dx) * 0.6 : Math.abs(dx) + Math.abs(dy) * 3;
        if (d < bestD) { bestD = d; best = e; }
      });
      return best;
    }
    function draw(sec) {
      catSection = sec;
      Object.keys(pillOf).forEach(function (k) { pillOf[k].classList.toggle('on', k === sec); });
      body.innerHTML = '';
      if (sec === 'genres') tiles(S.genres());
      else if (sec === 'countries') badges(S.regions());
      else if (sec === 'networks') logos(S.networks());
      else sources();
    }
    function tiles(list) {
      var box = el('div', 'arts');
      body.appendChild(box);
      var made = list.map(function (g, i) {
        var t = upToPill(el('div', 'art f' + (i === 0 ? ' big' : '')));
        t.style.backgroundColor = TINTS[i % TINTS.length];
        var pic = el('div', 'pic'); t.appendChild(pic);
        t.appendChild(el('div', 'shade'));
        var txt = el('div', 'txt');
        txt.appendChild(el('div', 'an', g.name));
        var cnt = el('div', 'ac', '');
        txt.appendChild(cnt);
        t.appendChild(txt);
        t.onclick = function () { openGenre(g); };
        box.appendChild(t);
        return { pic: pic, cnt: cnt, big: i === 0 };
      });
      box.appendChild(el('div', 'clear'));
      S.covers(list).then(function (cv) {
        cv.forEach(function (c, i) {
          var m = made[i];
          if (!m || !document.body.contains(m.pic)) return;
          if (c.image) m.pic.style.backgroundImage = 'url("' + S.IMG + (m.big ? 'w780' : 'w300') + c.image + '")';
          if (c.count) m.cnt.textContent = thousands(c.count) + (m.big ? ' movies and series' : ' titles');
        });
      });
    }
    function badges(list) {
      list.forEach(function (g) {
        var b = upToPill(el('div', 'badge f'));
        b.appendChild(el('div', 'circle', NATIVE[g.name] || g.name));
        b.appendChild(el('div', 'bl', g.name));
        b.onclick = function () { openGenre(g); };
        body.appendChild(b);
      });
    }
    function logos(list) {
      list.forEach(function (g) {
        var t = upToPill(el('div', 'ltile f'));
        var name = el('div', 'ln', g.name);
        t.appendChild(name);
        t.onclick = function () { openGenre(g); };
        body.appendChild(t);
        S.brandLogo(g).then(function (url) {
          if (!url || !document.body.contains(t)) return;
          var img = el('div', 'limg');
          img.style.backgroundImage = 'url("' + url + '")';
          t.innerHTML = '';
          t.appendChild(img);
        });
      });
    }
    function sources() {
      groups.forEach(function (gr) {
        body.appendChild(el('div', 'row-title', gr.a.m.name || ''));
        gr.cats.forEach(function (c) {
          var t = upToPill(el('div', 'stile f'));
          t.appendChild(el('div', 'sn', c.name || c.id));
          t.appendChild(el('div', 'st', S.typeLabel(c.type)));
          t.onclick = function () { S.show(function (r) { grid(r, gr.a, c, c.name || c.id); }); };
          body.appendChild(t);
        });
      });
    }
    if (!pillOf[catSection]) catSection = 'genres';
    draw(catSection);
    S.focusFirst(body);
  };

  // ---------- An actor: photo and every movie and series ----------
  function personPage(root, p) {
    var sc = el('div', 'scroll pad');
    var top = el('div', 'person-head');
    var ph = el('div', 'pphoto');
    if (p.photo) ph.style.backgroundImage = 'url("' + p.photo + '")';
    top.appendChild(ph);
    var info = el('div', 'pinfo');
    info.appendChild(el('h1', '', p.name));
    var line = el('div', 'muted', p.character ? 'As ' + p.character : '');
    info.appendChild(line);
    top.appendChild(info);
    sc.appendChild(top);
    var g = el('div', 'grid');
    sc.appendChild(g);
    sc.appendChild(el('div', 'muted', ''));
    root.appendChild(sc);
    g.appendChild(el('div', 'muted', 'Loading…'));
    S.person(p.id).then(function (d) {
      if (d.photo && !p.photo) ph.style.backgroundImage = 'url("' + d.photo + '")';
      var bits = [];
      if (d.known === 'Acting') bits.push('Actor'); else if (d.known) bits.push(d.known);
      if (d.born) bits.push('Born ' + d.born.slice(0, 4) + (d.place ? ' · ' + d.place : ''));
      bits.push(d.titles.length + ' movies and series');
      line.textContent = bits.join(' · ');
      return S.forProfile(d.titles);
    }).then(function (items) {
      g.innerHTML = '';
      if (!items.length) g.appendChild(el('div', 'muted', 'Nothing found.'));
      items.forEach(function (m) { g.appendChild(card(m, function (x) { openTitle(x, null); })); });
      if (!S.focused() || !sc.contains(S.focused())) S.focusFirst(g);
    }).catch(function () {
      g.innerHTML = '';
      g.appendChild(el('div', 'muted', 'Could not load. Check the internet and try again.'));
    });
  }
  function castRow(box, m) {
    S.credits(m).then(function (cast) {
      if (!cast.length || !document.body.contains(box)) return;
      box.appendChild(el('div', 'row-title', 'Cast'));
      var strip = el('div', 'strip');
      cast.forEach(function (p) {
        var c = el('div', 'person f');
        var ph = el('div', 'pp');
        if (p.photo) ph.style.backgroundImage = 'url("' + p.photo + '")';
        else ph.textContent = (p.name || '?').charAt(0);
        c.appendChild(ph);
        c.appendChild(el('div', 'pn', p.name));
        if (p.character) c.appendChild(el('div', 'pc', p.character));
        c.onclick = function () { S.show(function (root) { personPage(root, p); }); };
        strip.appendChild(c);
      });
      box.appendChild(strip);
      // Nothing else to choose on the page (e.g. no streams): the cast.
      var f = S.focused();
      if (!f || !document.body.contains(f) || /\bitem\b/.test(f.className)) S.focus(strip.firstChild);
    });
  }

  function genrePage(root, g) {
    var sc = el('div', 'scroll pad');
    sc.appendChild(el('h1', '', g.name));
    var tabs = el('div');
    var grid = el('div', 'grid');
    sc.appendChild(tabs); sc.appendChild(grid);
    root.appendChild(sc);
    var series = !g.movie || !!g.seriesFirst, page = 0, busy = false, done = false, run = 0;
    function drawTabs() {
      tabs.innerHTML = '';
      if (!g.movie || !g.series) return;
      (g.seriesFirst ? [true, false] : [false, true]).forEach(function (sr) {
        var b = el('div', 'btn f' + (sr === series ? ' gold' : ''), sr ? 'Series' : 'Movies');
        b.onclick = function () {
          if (sr === series) return;
          series = sr; page = 0; done = false; busy = false; run++;
          grid.innerHTML = '';
          drawTabs();
          S.focus(tabs.children[(sr === !!g.seriesFirst) ? 0 : 1]);
          more();
        };
        tabs.appendChild(b);
      });
    }
    function more() {
      if (busy || done) return;
      busy = true;
      var mine = run;
      S.discoverGenre(g, series, page + 1).then(function (raw) {
        if (mine !== run) return null;
        page++;
        if (!raw.length || page >= 20) done = true;
        return S.forProfile(raw);
      }).then(function (items) {
        if (!items || mine !== run) return;
        items.forEach(function (m) {
          if (grid.querySelector('[data-id="' + m.id + '"]')) return;
          var cd = card(m, function (x) { openTitle(x, null); });
          cd.onfocusitem = function () {
            if (grid.lastChild && cd.offsetTop > grid.lastChild.offsetTop - 500) more();
          };
          grid.appendChild(cd);
        });
        if (!S.focused() || !sc.contains(S.focused())) S.focusFirst(grid);
        busy = false;
      }).catch(function () { busy = false; done = true; });
    }
    drawTabs();
    more();
  }

  // ---------- Home: preview on top, rows below ----------
  pages.home = function (root) {
    var hero = el('div'); hero.id = 'hero';
    var bg = el('div'); bg.id = 'hero-bg';
    var inf = el('div'); inf.id = 'hero-info';
    hero.appendChild(bg); hero.appendChild(inf);
    var rows = el('div', 'rows');
    root.appendChild(hero); root.appendChild(rows);
    var timer = 0;
    var saved = {};
    S.myList().forEach(function (e) { saved[e.id] = true; });
    function preview(m) {
      clearTimeout(timer);
      timer = setTimeout(function () {
        // The new picture fades in over the old one.
        var url = m.background || m.poster;
        var layer = el('div', 'hbg');
        if (url) layer.style.backgroundImage = 'url("' + url + '")';
        bg.appendChild(layer);
        void layer.offsetWidth;
        layer.className = 'hbg in';
        var old = [].slice.call(bg.children, 0, -1);
        setTimeout(function () { old.forEach(function (o) { if (o.parentNode) o.parentNode.removeChild(o); }); }, 700);
        // The text glides in.
        inf.className = 'fade';
        inf.innerHTML = '';
        // The name shows right away; the logo replaces it once it has loaded.
        var t = el('div', '', m.name); t.id = 'hero-title'; inf.appendChild(t);
        if (m.logo) {
          var img = new Image();
          img.onload = function () {
            if (!t.parentNode) return;
            img.id = 'hero-logo';
            t.parentNode.replaceChild(img, t);
          };
          img.src = m.logo;
        }
        var line = el('div', 'meta-line');
        line.appendChild(el('span', '', m.type === 'series' ? 'SERIES' : 'MOVIE'));
        if (m.releaseInfo) line.appendChild(el('span', '', m.releaseInfo));
        if (m.genres && m.genres[0]) line.appendChild(el('span', '', m.genres[0]));
        if (m.imdbRating) { var i = el('span'); i.appendChild(el('span', 'imdb', 'IMDb')); i.appendChild(document.createTextNode(' ' + m.imdbRating)); line.appendChild(i); }
        inf.appendChild(line);
        if (m.description) inf.appendChild(el('div', 'desc', m.description));
        var btns = el('div', 'hbtns');
        btns.appendChild(el('span', 'hbtn light', '▶  OK  Open'));
        if (saved[m.id]) btns.appendChild(el('span', 'hbtn', '✓  In My List'));
        inf.appendChild(btns);
        setTimeout(function () { inf.className = ''; }, 30);
      }, 150);
    }
    // Continue Watching: wide pictures with how far you got.
    function addContinue() {
      var list = S.recent();
      if (!list.length) return;
      var r = el('div', 'row');
      r.appendChild(el('div', 'row-title', 'Continue Watching'));
      var strip = el('div', 'strip');
      list.slice(0, 20).forEach(function (e) {
        var m = e.item, c = el('div', 'card wide f');
        c.setAttribute('data-id', m.id);
        var url = m.background || m.poster;
        if (url) c.style.backgroundImage = 'url("' + url + '")';
        var n = el('div', 'cname', m.name || '');
        if (e.label) n.appendChild(el('small', '', e.label));
        c.appendChild(n);
        var frac = S.progressOf(e.videoId);
        if (frac > 0) {
          var bar = el('div', 'bar'), fill = el('i');
          fill.style.width = Math.round(Math.min(frac, 1) * 100) + '%';
          bar.appendChild(fill); c.appendChild(bar);
        }
        c.onclick = function () { openTitle(m, m.addonUrl); };
        c.onfocusitem = function () { preview(m); };
        strip.appendChild(c);
      });
      r.appendChild(strip);
      rows.insertBefore(r, genreRow);
      if (first) { first = false; S.focusFirst(rows); }
    }
    var first = true;
    function addRow(title, sub, items, from, onMore) {
      if (!items.length) return;
      var r = el('div', 'row');
      var h = el('div', 'row-title', title);
      if (sub) h.appendChild(el('small', '', sub));
      var strip = el('div', 'strip');
      items.forEach(function (m) {
        var c = card(m, function (x) { openTitle(x, from); });
        c.onfocusitem = function () { preview(m); };
        strip.appendChild(c);
      });
      if (onMore) {
        var more = el('div', 'card more f', 'See all ›');
        more.onclick = onMore;
        strip.appendChild(more);
      }
      r.appendChild(h); r.appendChild(strip);
      rows.insertBefore(r, genreRow);
      if (first) { first = false; S.focusFirst(rows); }
    }
    var genreRow = el('div', 'row');
    genreRow.appendChild(el('div', 'row-title', 'Genres'));
    var gstrip = el('div', 'strip');
    S.genres().forEach(function (g) { gstrip.appendChild(genreTile(g)); });
    genreRow.appendChild(gstrip);
    rows.appendChild(genreRow);
    var regionRow = el('div', 'row');
    regionRow.appendChild(el('div', 'row-title', 'Countries & languages'));
    var rstrip = el('div', 'strip');
    S.regions().forEach(function (g) { rstrip.appendChild(genreTile(g)); });
    regionRow.appendChild(rstrip);
    rows.appendChild(regionRow);
    // My List first (it's yours), then each addon's rows in order.
    var mine = S.myList().map(function (e) { return { id: e.id, type: e.type, name: e.name, poster: e.poster, background: e.background, releaseInfo: e.releaseInfo }; });
    addContinue();
    addRow('My List', '', mine.slice(0, 30), null);
    S.ensureManifests().then(function () {
      S.addons().forEach(function (a) {
        if (!a.m || !a.m.catalogs) return;
        a.m.catalogs.forEach(function (c) {
          if (!S.browsable(c) || !S.onHome(a, c)) return;
          var sub = S.typeLabel(c.type);
          var title = (c.name || '').toLowerCase() === sub.toLowerCase() ? sub : (c.name || c.id);
          S.catalog(a, c).then(S.forProfile).then(function (items) {
            addRow(title, title === sub ? '' : sub, items.slice(0, 30), a.url, function () {
              S.show(function (root) { grid(root, a, c, title); });
            });
          }).catch(function () {});
        });
      });
    });
  };

  // ---------- A whole row as a grid ("See all") ----------
  function grid(root, a, c, title) {
    var sc = el('div', 'scroll pad');
    sc.appendChild(el('h1', '', title));
    var g = el('div', 'grid');
    sc.appendChild(g);
    root.appendChild(sc);
    var skip = 0, busy = false, done = false;
    function more() {
      if (busy || done) return;
      busy = true;
      S.catalog(a, c, { skip: skip }).then(function (raw) {
        if (!raw.length) done = true;
        skip += raw.length;
        return S.forProfile(raw);
      }).then(function (items) {
        items.forEach(function (m) {
          var cd = card(m, function (x) { openTitle(x, a.url); });
          cd.onfocusitem = function () {
            // Near the end: load the next page.
            if (g.lastChild && cd.offsetTop > g.lastChild.offsetTop - 500) more();
          };
          g.appendChild(cd);
        });
        if (!S.focused() || !g.contains(S.focused())) S.focusFirst(g);
        busy = false;
      }).catch(function () { busy = false; done = true; });
    }
    more();
  }

  pages.live = function (root) { S.livePage(root); };

  // ---------- Search ----------
  pages.search = function (root) {
    var sc = el('div', 'scroll pad');
    sc.appendChild(el('h1', '', 'Search'));
    var input = el('input', 'f');
    input.placeholder = 'Movies and series… (press OK to type)';
    var results = el('div');
    sc.appendChild(input); sc.appendChild(results);
    root.appendChild(sc);
    var last = '';
    function run() {
      var q = input.value.trim();
      if (!q || q === last) return;
      last = q;
      results.innerHTML = '';
      S.addons().forEach(function (a) {
        if (!a.m || !a.m.catalogs) return;
        a.m.catalogs.forEach(function (c) {
          if (!S.searchable(c)) return;
          S.catalog(a, c, { search: q }).then(S.forProfile).then(function (items) {
            if (!items.length) return;
            var r = el('div', 'row');
            r.appendChild(el('div', 'row-title', S.typeLabel(c.type) + ' · ' + (a.m.name || '')));
            var strip = el('div', 'strip');
            items.slice(0, 30).forEach(function (m) { strip.appendChild(card(m, function (x) { openTitle(x, a.url); })); });
            r.appendChild(strip);
            results.appendChild(r);
          }).catch(function () {});
        });
      });
    }
    input.addEventListener('change', run);
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13) run(); });
    S.focus(input);
  };

  // ---------- My List and Continue Watching ----------
  pages.list = function (root) {
    var sc = el('div', 'scroll pad');
    root.appendChild(sc);
    function section(title, items) {
      sc.appendChild(el('h2', '', title));
      if (!items.length) { sc.appendChild(el('div', 'muted', 'Nothing here yet.')); return; }
      var g = el('div', 'grid');
      items.forEach(function (m) { g.appendChild(card(m, function (x) { openTitle(x, x.addonUrl); })); });
      sc.appendChild(g);
    }
    sc.appendChild(el('h1', '', 'My List'));
    section('Saved', S.myList());
    section('Continue Watching', S.recent().map(function (e) { return e.item; }));
    S.focusFirst(sc);
  };

  // ---------- Profile: sign in, who's watching ----------
  pages.account = function (root) {
    var sc = el('div', 'scroll pad');
    root.appendChild(sc);
    if (!S.auth()) {
      sc.appendChild(el('h1', '', 'Sign in'));
      var cols = el('div', 'signin');
      var qrCol = el('div', 'qrcol hidden');
      var form = el('div', 'formcol');
      cols.appendChild(qrCol); cols.appendChild(form);
      sc.appendChild(cols);
      qrSignIn(qrCol);
      form.appendChild(el('p', 'muted', 'Use your Streamer account: your addons, TorBox, profiles and lists come with it.'));
      var email = el('input', 'f'); email.type = 'email'; email.placeholder = 'Email';
      var pw = el('input', 'f'); pw.type = 'password'; pw.placeholder = 'Password';
      var go = el('div', 'btn gold f', 'Sign in');
      go.onclick = function () {
        go.textContent = 'Signing in…';
        S.signIn(email.value.trim(), pw.value).then(S.loadAccount).then(S.checkMember).then(function () {
          toast('Signed in');
          open(S.allowed() ? 'home' : 'account');
        }).catch(function (e) {
          go.textContent = 'Sign in';
          toast('Could not sign in: ' + e.message, 5000);
        });
      };
      form.appendChild(email); form.appendChild(pw); form.appendChild(go);
      form.appendChild(el('p', 'muted', 'No account yet? Create one in the Streamer app or Streamer Lite, then sign in here.'));
      settings(sc);
      S.focus(email);
      return;
    }
    if (!S.allowed()) return blocked(sc);
    settings(sc);
    sc.appendChild(el('h1', 'who', 'Who’s watching?'));
    var wrap = el('div', 'who');
    var colors = ['#7c6cff', '#e5484d', '#34d399', '#f5c518', '#60a5fa', '#fb923c', '#ec4899', '#14b8a6'];
    S.profiles().forEach(function (p, i) {
      var t = el('div', 'profile f');
      var av = el('div', 'avatar', p.kids ? '☺' : (p.name || '?').charAt(0).toUpperCase());
      var col = p.color ? '#' + (p.color >>> 0).toString(16).slice(2) : colors[i % colors.length];
      // Flat colour, a little lighter at the bottom.
      av.style.backgroundImage = 'linear-gradient(180deg, rgba(0,0,0,.1), rgba(255,255,255,.18))';
      av.style.backgroundColor = col;
      t.appendChild(av);
      t.appendChild(el('div', '', p.name + (p.id === S.activeProfile().id ? ' ✓' : '')));
      if (p.pin) t.appendChild(el('div', 'muted small', 'Passcode'));
      t.onclick = function () {
        function go() { S.store('profile', p.id); toast('Watching as ' + p.name); open('home'); }
        if (p.pin) askPin(root, p, go); else go();
      };
      wrap.appendChild(t);
    });
    sc.appendChild(wrap);
    sc.appendChild(el('p', 'muted', 'Signed in as ' + S.auth().email));
    var refresh = el('div', 'btn f', 'Refresh from account');
    refresh.onclick = function () { S.loadAccount().then(function () { toast('Updated'); open('account'); }); };
    var out = el('div', 'btn f', 'Sign out');
    out.onclick = function () { S.signOut(); toast('Signed out'); open('account'); };
    sc.appendChild(refresh); sc.appendChild(out);
    devices(sc);
    S.focusFirst(wrap);
  };

  // "Your devices": what's signed in to this account; sign others out.
  function devices(sc) {
    var box = el('div');
    sc.appendChild(box);
    S.myDevices().then(function (list) {
      if (!list || !document.body.contains(box)) return;
      box.appendChild(el('h2', '', 'Your devices'));
      list.forEach(function (d) {
        var me = d.device_id === S.deviceId();
        var row = el('div', 'devrow');
        row.appendChild(el('span', 'dot' + (d.online || me ? ' on' : '')));
        var info = el('div', 'devinfo');
        info.appendChild(el('div', 'devname', d.device + (me ? ' \u00b7 this TV' : '')));
        var sub = d.watching ? 'Watching ' + d.watching : (d.online || me ? 'Online now' : 'Last seen ' + ago(d.last_ping));
        info.appendChild(el('div', 'muted', sub + (d.profile ? ' \u00b7 ' + d.profile : '')));
        row.appendChild(info);
        if (!me) {
          var b = el('div', 'btn f', 'Sign out');
          b.onclick = function () {
            if (b.getAttribute('data-sure') !== '1') {
              b.setAttribute('data-sure', '1');
              b.textContent = 'Press again to sign out';
              return;
            }
            b.textContent = 'Signing out\u2026';
            S.signOutDevice(d.device_id).then(function (ended) {
              toast(ended ? d.device + ' is being signed out.'
                : d.device + ' hasn\u2019t checked in since the update. Open Streamer on it once, then try again.', 6000);
              open('account');
            }).catch(function (e) { b.textContent = 'Sign out'; toast('Could not sign it out: ' + e.message, 5000); });
          };
          row.appendChild(b);
        }
        box.appendChild(row);
      });
    }).catch(function () {});
  }
  function ago(iso) {
    var m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (!(m >= 0)) return 'a while ago';
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 1440) return Math.floor(m / 60) + ' h ago';
    var d = Math.floor(m / 1440);
    return d === 1 ? 'yesterday' : d + ' days ago';
  }

  // Passcode pad for a locked profile (numbers on the remote work too).
  function askPin(root, p, done) {
    root.innerHTML = '';
    var sc = el('div', 'scroll pad pinpage');
    root.appendChild(sc);
    sc.appendChild(el('h1', '', 'Enter the passcode for ' + p.name));
    var dots = el('div', 'pindots');
    var msg = el('div', 'pinmsg', '');
    sc.appendChild(dots); sc.appendChild(msg);
    var digits = '';
    function draw() {
      dots.innerHTML = '';
      for (var i = 0; i < 4; i++) dots.appendChild(el('span', i < digits.length ? 'full' : ''));
    }
    function press(d) {
      if (digits.length >= 4) return;
      digits += d;
      msg.textContent = '';
      draw();
      if (digits.length === 4) {
        if (S.pinHash(p.id, digits) === p.pin) { stop(); done(); return; }
        digits = '';
        msg.textContent = 'Wrong passcode. Try again.';
        setTimeout(draw, 150);
      }
    }
    function onKey(e) {
      if (!document.body.contains(sc)) { stop(); return; }
      var k = e.key;
      if (k && k.length === 1 && k >= '0' && k <= '9') { press(k); e.preventDefault(); }
      else if (e.keyCode >= 48 && e.keyCode <= 57) { press(String(e.keyCode - 48)); e.preventDefault(); }
    }
    function stop() { document.removeEventListener('keydown', onKey, true); }
    document.addEventListener('keydown', onKey, true);
    var pad = el('div', 'pinpad');
    var first = null;
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'x', '0', '<'].forEach(function (k) {
      var b = el('div', 'btn f pinkey', k === 'x' ? 'Cancel' : (k === '<' ? 'Delete' : k));
      b.onclick = function () {
        if (k === 'x') { stop(); open('account'); }
        else if (k === '<') { digits = digits.slice(0, -1); draw(); }
        else press(k);
      };
      if (k === '1') first = b;
      pad.appendChild(b);
    });
    sc.appendChild(pad);
    // Forgot: the account password opens it (remove the passcode in the app).
    var forgot = el('div', 'btn f', 'Forgot passcode?');
    forgot.onclick = function () {
      forgot.classList.add('hidden');
      var pw = el('input', 'f'); pw.type = 'password'; pw.placeholder = 'Account password';
      var ok = el('div', 'btn gold f', 'Open ' + p.name);
      ok.onclick = function () {
        ok.textContent = 'Checking\u2026';
        S.signIn(S.auth().email, pw.value).then(function () { stop(); done(); })
          .catch(function () { ok.textContent = 'Open ' + p.name; toast('Wrong password.', 4000); });
      };
      sc.appendChild(el('p', 'muted', 'Enter the account password. To remove the passcode, edit the profile in the Streamer app.'));
      sc.appendChild(pw); sc.appendChild(ok);
      S.focus(pw);
    };
    sc.appendChild(forgot);
    draw();
    S.focus(first);
  }
  function toast(m, ms) { S.toast(m, ms); }
  S.onSignedOut(function () { open('account'); });

  // Signed in, but not active: why, and how to reach Hassan.
  function blocked(sc) {
    var m = S.member() || {}, c = S.contact() || {};
    var ended = m.until && new Date(m.until) < new Date() && (m.status === 'trial' || m.status === 'active');
    var box = el('div', 'blocked');
    box.appendChild(el('h1', '', m.error ? 'Can’t check your account'
      : ended ? 'Your subscription has ended'
      : m.status === 'off' ? 'Your account is turned off' : 'Waiting for activation'));
    box.appendChild(el('p', 'muted', m.error ? 'Check the internet connection, then try again.'
      : ended ? 'Renew it to keep watching.'
      : m.status === 'off' ? 'Get in touch to turn it back on.'
      : 'Your account is created. It works as soon as it’s activated.'));
    if (!m.error && (c.message || c.whatsapp || c.phone)) {
      var card = el('div', 'contact');
      if (c.message) card.appendChild(el('div', 'cmsg', c.message));
      if (c.whatsapp) card.appendChild(el('div', 'cline', 'WhatsApp  ' + c.whatsapp));
      if (c.phone) card.appendChild(el('div', 'cline', 'Phone  ' + c.phone));
      box.appendChild(card);
    }
    box.appendChild(el('p', 'muted', 'Signed in as ' + S.auth().email));
    var again = el('div', 'btn gold f', 'Check again');
    again.onclick = function () {
      again.textContent = 'Checking…';
      S.checkMember().then(function () { open(S.allowed() ? 'home' : 'account'); });
    };
    var out = el('div', 'btn f', 'Sign out');
    out.onclick = function () { S.signOut(); toast('Signed out'); open('account'); };
    box.appendChild(again); box.appendChild(out);
    sc.appendChild(box);
    S.focus(again);
  }

  // "Scan with your phone": a QR code that someone approves on their
  // phone (site/link). Stays hidden when the server isn't set up for it.
  var LINK_PAGE = 'https://hassanshamso12-sys.github.io/streamer-app/link/';
  function qrSignIn(box) {
    var code = null, made = 0, busy = false, timer = 0;
    function draw() {
      box.innerHTML = '';
      box.appendChild(el('h2', '', 'Sign in with your phone'));
      box.appendChild(el('p', 'muted', 'Point your phone\u2019s camera at the code, then tap \u201cSign in the TV\u201d on your phone.'));
      var frame = el('div', 'qrframe');
      frame.appendChild(window.QR.canvas(LINK_PAGE + '?c=' + code.code, 300));
      box.appendChild(frame);
      box.appendChild(el('p', 'muted', 'Or open ' + LINK_PAGE.replace('https://', '') + ' and enter'));
      box.appendChild(el('div', 'qrcode', code.code.slice(0, 4) + '-' + code.code.slice(4)));
    }
    function fresh() {
      made = Date.now();
      S.newLoginCode().then(function (c) {
        code = c;
        box.classList.remove('hidden');
        draw();
      }).catch(function (e) {
        code = null;
        // qr_login.sql not run yet: no QR, email and password only.
        if (/login_code_new|Could not find/i.test(e.message || '')) clearInterval(timer);
      });
    }
    function tick() {
      if (!document.body.contains(box)) { clearInterval(timer); return; }
      if (busy) return;
      if (!code) { if (Date.now() - made > 20000) fresh(); return; }
      if (Date.now() - made > 280000) { fresh(); return; } // codes last 5 minutes
      busy = true;
      S.loginCodeStatus(code).then(function (st) {
        if (st === 'expired') { busy = false; fresh(); return; }
        if (st !== 'approved') { busy = false; return; }
        box.innerHTML = '';
        box.appendChild(el('h2', '', 'Signing in\u2026'));
        return S.signInWithCode(code).then(S.loadAccount).then(S.checkMember).then(function () {
          clearInterval(timer);
          toast('Signed in');
          open(S.allowed() ? 'home' : 'account');
        }).catch(function (e) {
          busy = false;
          toast('Could not sign in: ' + e.message, 5000);
          fresh();
        });
      }).catch(function () { busy = false; }); // offline: try again
    }
    fresh();
    timer = setInterval(tick, 2500);
  }

  // Audio and subtitle choices (saved on this TV).
  function settings(sc) {
    sc.appendChild(el('h2', '', 'Audio & subtitles'));
    var dub = el('div', 'btn f');
    function drawDub() {
      var on = S.store('dub_tr') !== false;
      dub.textContent = 'Turkish titles: Arabic dub first · ' + (on ? 'ON' : 'OFF');
      dub.classList.toggle('gold', on);
    }
    dub.onclick = function () { S.store('dub_tr', S.store('dub_tr') === false); drawDub(); };
    drawDub();
    var sub = el('div', 'btn f');
    function drawSub() {
      var l = S.subLangs()[0];
      sub.textContent = 'Subtitles: ' + (l === 'eng' ? 'English first' : 'Arabic first');
    }
    sub.onclick = function () {
      S.store('sublangs', S.subLangs()[0] === 'eng' ? ['ara', 'eng'] : ['eng', 'ara']);
      drawSub();
    };
    drawSub();
    sc.appendChild(dub); sc.appendChild(sub);
    sc.appendChild(el('p', 'muted small', 'TV browsers can’t switch the audio inside a file, so the dub comes ' +
      'from picking the right stream: look for “Arabic dub · مدبلج” on streams, or let Best pick choose it.'));
  }

  // ---------- Title page ----------
  function detail(root, m, from) {
    var bg = el('div', 'detail-bg');
    if (m.background) bg.style.backgroundImage = 'url("' + m.background + '")';
    var sc = el('div', 'scroll');
    var d = el('div', 'detail');
    sc.appendChild(d);
    root.appendChild(bg); root.appendChild(sc);
    var head = el('div');
    d.appendChild(head);
    var body = el('div');
    d.appendChild(body);

    function drawHead(mm) {
      head.innerHTML = '';
      head.appendChild(el('h1', '', mm.name || ''));
      var line = el('div', 'meta-line');
      if (mm.imdbRating) { var i = el('span'); i.appendChild(el('span', 'imdb', 'IMDb')); i.appendChild(document.createTextNode(' ' + mm.imdbRating)); line.appendChild(i); }
      if (mm.releaseInfo) line.appendChild(el('span', '', mm.releaseInfo));
      if (mm.runtime) line.appendChild(el('span', '', mm.runtime));
      head.appendChild(line);
      (mm.genres || []).slice(0, 4).forEach(function (g) { head.appendChild(el('span', 'tag', g)); });
      S.streamingNetwork(mm).then(function (net) {
        if (!net || !document.body.contains(head)) return;
        var b = el('span', 'nettag');
        if (net.logo) { var img = el('img'); img.src = net.logo; img.alt = net.label; b.appendChild(img); }
        else b.textContent = net.label;
        line.appendChild(b);
      });
      if (mm.description) head.appendChild(el('p', 'desc', mm.description));
    }
    drawHead(m);
    body.appendChild(el('div', 'muted', 'Loading…'));
    var castBox = el('div', 'cast');
    d.appendChild(castBox);
    castRow(castBox, m);

    S.meta(m.type, m.id, from).then(function (full) {
      full = full || m;
      if (!full.background && m.background) full.background = m.background;
      if (full.background) bg.style.backgroundImage = 'url("' + full.background + '")';
      drawHead(full);
      // Checks the streams for Arabic audio (also series and Torrentio).
      S.dubCheck(full.type, full.id).then(function (yes) {
        if (yes) head.insertBefore(el('span', 'tag gold', '🗣 Arabic dub available · مدبلج'), head.querySelector('.tag') || null);
      });
      body.innerHTML = '';
      var vids = full.videos || [];
      var series = vids.length && !(vids.length === 1 && vids[0].id === full.id);
      var go = function () { if (series) seasons(body, full); else streamList(body, full.type, full.id, full.name); };
      if (!S.activeProfile().kids) return go();
      S.kidsOk(full).then(function (ok) {
        if (ok) return go();
        S.ageOf(full.id, full.type).then(function (age) {
          body.appendChild(el('div', 'stream', age === null
            ? '🔒 Horror isn’t available in Kids profiles.'
            : '🔒 Rated ' + age + '+. Kids profiles can watch titles rated up to ' + S.KIDS_MAX + '.'));
        });
      });
    });
  }

  function seasons(body, m) {
    var vids = m.videos.slice().sort(function (a, b) {
      return (a.season || 0) - (b.season || 0) || (a.episode || 0) - (b.episode || 0);
    });
    var list = [];
    vids.forEach(function (v) { var s = v.season || 1; if (list.indexOf(s) < 0) list.push(s); });
    // Watching order for "Next episode": specials last, nothing unaired.
    var now = Date.now();
    var order = vids.filter(function (v) { return (v.season || 1) !== 0; })
      .concat(vids.filter(function (v) { return v.season === 0; }))
      .filter(function (v) { return !v.released || new Date(v.released).getTime() <= now; });
    if (list.length > 1 && list[0] === 0) list.push(list.shift()); // specials last
    var bar = el('div'), eps = el('div');
    body.appendChild(el('h2', '', 'Episodes'));
    body.appendChild(bar); body.appendChild(eps);
    function pick(season, btn) {
      [].forEach.call(bar.children, function (b) { b.classList.remove('gold'); });
      if (btn) btn.classList.add('gold');
      eps.innerHTML = '';
      vids.filter(function (v) { return (v.season || 1) === season; }).forEach(function (v) {
        var code = v.season != null && v.episode != null ? 'S' + v.season + 'E' + v.episode + ' · ' : '';
        var e = el('div', 'ep f', code + (v.title || v.name || 'Episode'));
        var ep = { series: m, list: order, index: order.indexOf(v) };
        var at = S.resumeAt(v.id);
        if (at) e.appendChild(el('span', 'muted', '   · resume ' + S.fmtTime(at)));
        e.onclick = function () {
          S.show(function (root) {
            var sc = el('div', 'scroll pad');
            root.appendChild(sc);
            sc.appendChild(el('h1', '', m.name));
            sc.appendChild(el('div', 'muted', code + (v.title || '')));
            var b = el('div'); sc.appendChild(b);
            streamList(b, m.type, v.id, m.name + ' · ' + code.replace(' · ', ''), ep);
          });
        };
        eps.appendChild(e);
      });
    }
    list.forEach(function (s, i) {
      var b = el('div', 'btn f', s === 0 ? 'Specials' : 'Season ' + s);
      b.onclick = function () { pick(s, b); };
      bar.appendChild(b);
      if (i === 0) { pick(s, b); S.focus(b); }
    });
  }

  // ---------- Next episode ----------
  // The next episode plays from the same place as this one: the same
  // binge group (the addon's own "same kind of file" tag), else the same
  // addon, debrid service, quality and audio.
  function sameAs(x, p) {
    var s = 0, bx = (x.s.behaviorHints || {}).bingeGroup, bp = (p.s.behaviorHints || {}).bingeGroup;
    if (bx && bx === bp) s += 1000;
    if (x.addon === p.addon) s += 200;
    if (x.debrid === p.debrid && x.service === p.service) s += 80;
    if (x.q && x.q === p.q) s += 60;
    if (x.arabicDub === p.arabicDub) s += 50;
    if (x.arabicAudio === p.arabicAudio) s += 20;
    if (x.arabicSubs === p.arabicSubs) s += 10;
    if (x.debrid && !x.ready) s -= 400;
    if (x.cam) s -= 500;
    if ((x.av1 || x.hevc || x.badAudio) && !(p.av1 || p.hevc || p.badAudio)) s -= 150;
    return s;
  }
  function usable(x) { return !!(x.s && x.s.url && !x.action); }
  function epCode(v) { return v.season != null && v.episode != null ? 'S' + v.season + 'E' + v.episode : ''; }
  function nextEpisode(ep, prev) {
    var i = ep.index + 1;
    if (ep.index < 0 || i >= ep.list.length) return null;
    var v = ep.list[i], m = ep.series, code = epCode(v);
    var nep = { series: m, list: ep.list, index: i };
    return {
      label: (code ? code + ' · ' : '') + (v.title || v.name || 'Episode'),
      // Calls done(item) once, or done(null) when nothing can play.
      find: function (done) {
        var finished = false, last = [];
        function finish(x) {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          done(x ? makeItem(x, last, m.name + (code ? ' · ' + code : ''), m.type, v.id, nep) : null);
        }
        function best() {
          var ok = last.filter(usable);
          if (!ok.length) return null;
          var at = ok.map(function (x, n) { return { x: x, n: n, s: sameAs(x, prev) }; });
          at.sort(function (a, b) { return b.s - a.s || a.n - b.n; });
          return at[0].x;
        }
        var timer = setTimeout(function () { finish(best()); }, 35000);
        S.streams(m.type, v.id, function (all, isDone) {
          last = all;
          if (finished) return;
          var bg = (prev.s.behaviorHints || {}).bingeGroup;
          // The same binge group: no need to wait for the other addons.
          var hit = bg && all.filter(function (x) {
            return usable(x) && (x.s.behaviorHints || {}).bingeGroup === bg && !(x.debrid && !x.ready);
          })[0];
          if (hit) return finish(hit);
          if (isDone) finish(best());
        });
      }
    };
  }
  function makeItem(x, all, title, type, videoId, ep) {
    var l = S.lighterFile(x, all);
    return { url: x.s.url, title: title, type: type, videoId: videoId,
      subs: x.s.subtitles || [], fileName: ((x.s.behaviorHints || {}).filename) || x.label,
      lighter: l && {
        label: (l.q ? l.q + 'p · ' : '') + (l.bytes >= 1e9 ? (l.bytes / 1e9).toFixed(1) + ' GB' : Math.round(l.bytes / 1e6) + ' MB'),
        item: function () { return makeItem(l, all, title, type, videoId, ep); }
      },
      next: ep ? nextEpisode(ep, x) : null };
  }

  function streamList(body, type, videoId, title, ep) {
    var head = el('h2', '', 'Finding streams…');
    var box = el('div');
    body.appendChild(head); body.appendChild(box);
    var focusedOnce = false;
    function tags(x) {
      var t = el('div');
      if (x.q) t.appendChild(el('span', 'tag', x.q === 2160 ? '4K' : x.q + 'p'));
      if (x.debrid) t.appendChild(el('span', 'tag' + (x.ready ? ' gold' : ''),
        x.ready ? '⚡ ' + x.service + ' · Ready' : x.service + ' · not cached'));
      if (x.sizeMb) t.appendChild(el('span', 'tag', x.sizeMb >= 1024 ? (x.sizeMb / 1024).toFixed(1) + ' GB' : Math.round(x.sizeMb) + ' MB'));
      if (x.arabicDub) t.appendChild(el('span', 'tag gold', 'Arabic dub · مدبلج'));
      else if (x.arabicAudio && x.multi) t.appendChild(el('span', 'tag gold', 'Arabic audio'));
      else if (x.arabicSubs) t.appendChild(el('span', 'tag', 'Arabic subs · مترجم'));
      if (x.otherDub) t.appendChild(el('span', 'tag warn', 'Dubbed (other language)'));
      else if (x.multi && !x.arabicAudio) t.appendChild(el('span', 'tag warn', 'Multi-audio: may start in another language'));
      if (x.av1 || x.hevc || x.badAudio) t.appendChild(el('span', 'tag warn', 'May not play on this TV'));
      t.appendChild(el('span', 'tag', x.addon || ''));
      return t;
    }
    var latest = [];
    function itemFor(x) { return makeItem(x, latest, title, type, videoId, ep); }
    function row(x, label, cls) {
      var s = el('div', 'stream f' + (cls ? ' ' + cls : ''));
      s.appendChild(el('div', 't', (label ? label + ' · ' : '') + x.label));
      s.appendChild(tags(x));
      s.onclick = function () {
        S.player.play(itemFor(x));
      };
      return s;
    }
    S.streams(type, videoId, function (all, done) {
      latest = all;
      var keep = S.focused() && box.contains(S.focused()) ? S.focused().textContent : null;
      box.innerHTML = '';
      head.textContent = all.length ? 'Streams · ' + all.length + (done ? '' : ' (searching…)')
        : (done ? 'No streams this TV can play. Sign in (Profile) with TorBox connected.' : 'Finding streams…');
      if (!all.length) return;
      var best = all[0];
      // A second good choice: another quality, or a much smaller file
      // (for weak internet).
      var alt = all.slice(1).filter(function (x) {
        return x.score > 60 && (x.q !== best.q || (best.sizeMb && x.sizeMb && x.sizeMb < best.sizeMb * 0.6));
      })[0];
      box.appendChild(row(best, '★ BEST PICK', 'best'));
      if (alt) {
        var why = alt.q !== best.q ? alt.q + 'p' : 'smaller file';
        box.appendChild(row(alt, 'ALSO GOOD · ' + why, 'alt'));
      }
      box.appendChild(el('h2', '', 'All streams'));
      all.slice(0, 40).forEach(function (x) {
        if (x === best || x === alt) return;
        box.appendChild(row(x));
      });
      if (!focusedOnce) { focusedOnce = true; S.focus(box.querySelector('.f')); }
      else if (keep) {
        var again = [].filter.call(box.querySelectorAll('.f'), function (e) { return e.textContent === keep; })[0];
        if (again) S.focus(again);
      }
    });
  }

  window.STV.open = open;
})();
