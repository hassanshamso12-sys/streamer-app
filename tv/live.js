/* Streamer TV: Live TV from the account's playlists (same channel ids as
 * the app, so favourites match). Plain JavaScript for old TV browsers. */
(function () {
  'use strict';
  var S = window.STV, el = S.el;
  var ADULT = /xxx|adult|porn|\+ ?18|18 ?\+|for adults|erotic|للكبار|\bsexy?\b/i;
  var VOD = /\.(mp4|mkv|avi|mov|wmv|flv|webm)(\?|$)/i;
  var cache = null; // { channels, problems }

  function parseM3u(text, sourceId) {
    var out = [], lines = String(text || '').split(/\r?\n/), attrs = {}, title = null, grp = null, index = 0;
    var attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
    lines.forEach(function (raw) {
      var line = raw.trim(), m;
      if (!line) return;
      if (line.indexOf('#EXTINF') === 0) {
        attrs = {};
        attrRe.lastIndex = 0;
        while ((m = attrRe.exec(line))) attrs[m[1]] = m[2];
        var comma = line.lastIndexOf(',');
        title = comma >= 0 ? line.slice(comma + 1).trim() : '';
        grp = null;
      } else if (line.indexOf('#EXTGRP:') === 0) {
        grp = line.slice(8).trim();
      } else if (line.charAt(0) !== '#' && title !== null) {
        var ch = { id: sourceId + ':' + (index++), name: title || attrs['tvg-name'] || 'Channel',
          url: line, logo: attrs['tvg-logo'] || null, group: attrs['group-title'] || grp || 'Other',
          epg: attrs['tvg-id'] || '', src: sourceId };
        if (!VOD.test(line)) out.push(ch); // live only (films are elsewhere)
        title = null; attrs = {};
      }
    });
    return out;
  }

  // A page served over https can't load http playlists (the browser blocks it).
  function blocked(url) { return location.protocol === 'https:' && /^http:/i.test(url); }

  // The built-in free lists: "Lebanon · News" groups, tidy names (as the app).
  var FREE = {
    'https://iptv-org.github.io/iptv/countries/lb.m3u': 'Lebanon',
    'https://iptv-org.github.io/iptv/languages/ara.m3u': 'Arabic'
  };
  function regroup(c, prefix) {
    var g = c.group.trim();
    var name = c.name.replace(/\s*\(\d{3,4}p\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim();
    c.full = c.name;
    c.name = name || c.name;
    c.group = !g || g === 'Undefined' || g === 'Other' ? prefix : prefix + ' · ' + g;
    return c;
  }

  function loadSource(src) {
    var type = src.type;
    if (type === 'm3uFile' || type === 'm3uText') {
      if (src.playlistText) return Promise.resolve(parseM3u(src.playlistText, src.id));
      return Promise.reject(new Error('too big to sync from the app'));
    }
    if (type === 'stream') {
      return Promise.resolve([{ id: src.id + ':0', name: src.name, url: src.url, logo: src.logo,
        group: src.group || 'My streams', epg: '', src: src.id }]);
    }
    if (blocked(src.url)) return Promise.reject(new Error('uses http, which TV browsers block on secure pages'));
    if (type === 'm3u') {
      return fetch(src.url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (t) {
        var list = parseM3u(t, src.id), prefix = src.group || FREE[src.url];
        return prefix ? list.map(function (c) { return regroup(c, prefix); }) : list;
      });
    }
    if (type === 'xtream') {
      var base = src.url.replace(/\/+$/, '');
      var auth = 'username=' + encodeURIComponent(src.username || '') + '&password=' + encodeURIComponent(src.password || '');
      return Promise.all([
        S.getJson(base + '/player_api.php?' + auth + '&action=get_live_categories'),
        S.getJson(base + '/player_api.php?' + auth + '&action=get_live_streams')
      ]).then(function (r) {
        var cats = {};
        (r[0] || []).forEach(function (c) { cats[c.category_id] = c.category_name; });
        var u = encodeURIComponent(src.username || ''), p = encodeURIComponent(src.password || '');
        return (r[1] || []).map(function (s) {
          return { id: src.id + ':' + s.stream_id, name: s.name || 'Channel',
            url: base + '/live/' + u + '/' + p + '/' + s.stream_id + '.m3u8',
            logo: s.stream_icon || null, group: cats[s.category_id] || 'Other',
            epg: s.epg_channel_id || '', src: src.id };
        });
      });
    }
    return Promise.resolve([]);
  }

  function loadAll() {
    if (cache) return Promise.resolve(cache);
    var sources = (S.data().setup.sources || []);
    var problems = [], lists = [], channels = [], seen = {};
    return Promise.all(sources.map(function (src, i) {
      return loadSource(src).then(function (list) { lists[i] = list; }).catch(function (e) { problems.push(src.name + ': ' + e.message); });
    })).then(function () {
      // In source order; the same link in two lists counts once (as the app).
      lists.forEach(function (list) {
        (list || []).forEach(function (c) {
          if (seen[c.url]) return;
          seen[c.url] = true;
          channels.push(c);
        });
      });
      // Everyone's favourites that aren't in your own lists.
      (defaults().channels || []).forEach(function (c) {
        if (seen[c.url] || blocked(c.url) || !/^https?:/.test(c.url) || !/^shared-/.test(c.src)) return;
        seen[c.url] = true;
        channels.push({ id: c.id, src: c.src, name: c.name, full: c.full, url: c.url, logo: c.logo,
          group: c.group || 'Live', epg: c.epg || '' });
      });
      cache = { channels: channels, problems: problems };
      return cache;
    });
  }

  function favorites() {
    var p = S.activeProfile(), lib = S.data().library;
    var d = p.id === 'main' ? lib : ((lib.profileData || {})[p.id] || {});
    return { marks: d.favMarks, ids: d.favorites || [] };
  }

  // ---------- What everyone starts with (same rules as the app) ----------
  function defaults() { return S.store('live_defaults') || {}; }
  // The same channel on every account: free lists by their usual name.
  function commonKey(key) {
    var i = key.indexOf('|'), id = key.slice(0, i), g;
    (S.data().setup.sources || []).forEach(function (s) { if (s.id === id) g = FREE[s.url]; });
    return g ? 'free-' + g.toLowerCase() + key.slice(i) : key;
  }
  var defKeys = {}, defFavs = {}, favsNow = {}; // worked out with the lineup
  function findDefaults(merged) {
    var d = defaults(), o = d.order || {}, common = {}, byUrl = {};
    defKeys = {}; defFavs = {};
    merged.forEach(function (e) {
      common[commonKey(e.key)] = e.key;
      e.copies.forEach(function (c) { byUrl[c.url] = e.key; });
    });
    (d.favs || []).concat(o.placed || [], d.startKey ? [d.startKey] : []).forEach(function (k) {
      var src = k.split('|')[0], here = common[k];
      if (!here) (d.channels || []).forEach(function (c) { if (!here && c.src === src) here = byUrl[c.url]; });
      if (here) defKeys[k] = here;
    });
    (d.favs || []).forEach(function (k) { defFavs[localKey(k)] = 1; });
    favsNow = favorites();
  }
  function localKey(k) { return defKeys[k] || k; }

  // ---------- Channel numbers (same rules as the app: live_lineup.dart) ----------
  var QWORDS = /(\b(uhd|4k|fhd|full\s*hd|hd|sd|hevc|h\.?265|h\.?264|low|lq|hq|backup|bk)\b|\b\d{3,4}p\b|ᴴᴰ|ʜᴅ|ꜰʜᴅ|\(\s*\)|\[\s*\])/gi;
  function baseName(n) {
    return n.replace(QWORDS, ' ').replace(/[\[\]\(\)|:\-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function plainName(n) { return n.replace(QWORDS, ' ').replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').trim() || n; }
  // 1 = low … 5 = 4K; unknown counts as HD.
  function rankOf(c) {
    var n = (c.full || c.name).toLowerCase();
    if (/\b(uhd|4k|2160p)\b/.test(n)) return 5;
    if (/\b(fhd|full\s*hd|1080p)\b|ꜰʜᴅ/.test(n)) return 4;
    if (/\b(hd|720p)\b|ᴴᴰ|ʜᴅ/.test(n)) return 3;
    if (/\b(sd|4[0-9]{2}p|5[0-9]{2}p)\b/.test(n)) return 2;
    if (/\b(low|lq|[123][0-9]{2}p)\b/.test(n)) return 1;
    return 3;
  }
  var RANK = { 1: 'Low', 2: 'SD', 3: 'HD', 4: 'Full HD', 5: '4K' };

  function merge(channels) {
    var map = {}, order = [], first = {};
    channels.forEach(function (c) {
      var epg = c.epg && c.epg.indexOf('@') >= 0 ? c.epg.split('@')[0] : '';
      var key = c.src + '|' + (baseName(c.name) || c.name.trim().toLowerCase()) + '|' + epg;
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(c);
    });
    function entry(key, copies) {
      return { key: key, copies: copies, name: copies.length === 1 ? copies[0].name : plainName(copies[0].name),
        group: copies[0].group, logo: copies.map(function (c) { return c.logo; }).filter(Boolean)[0] || null, number: 0 };
    }
    order.forEach(function (key) {
      var list = map[key], ranks = {};
      list.forEach(function (c) { ranks[rankOf(c)] = 1; });
      if (Object.keys(ranks).length > 1) first[list[0].id] = entry(key, list);
      else list.forEach(function (c, i) { first[c.id] = entry(i ? key + '#' + (i + 1) : key, [c]); });
    });
    return channels.map(function (c) { return first[c.id]; }).filter(Boolean);
  }

  function build(merged, order) {
    var rest = merged.slice(), at = {}, rank = {}, n = 0, r = 0, byKey = {}, out = [];
    rest.forEach(function (e, i) { at[e.key] = i; byKey[e.key] = e; });
    if (order.sort === 'name') {
      rest.sort(function (a, b) {
        var x = a.name.toLowerCase(), y = b.name.toLowerCase();
        return x < y ? -1 : x > y ? 1 : at[a.key] - at[b.key];
      });
    } else if (order.sort === 'category') {
      rest.forEach(function (e) { if (!(e.group in rank)) rank[e.group] = r++; });
      rest.sort(function (a, b) { return rank[a.group] - rank[b.group] || at[a.key] - at[b.key]; });
    }
    (order.placed || []).forEach(function (k) {
      n++; // a missing channel leaves its number free
      var e = byKey[k];
      if (e) { delete byKey[k]; e.number = n; out.push(e); }
    });
    rest.forEach(function (e) { if (byKey[e.key]) { e.number = ++n; out.push(e); } });
    return out;
  }

  // Puts a channel at a number; the ones after it move down.
  function moved(entries, order, key, number, sources) {
    var had = (order.placed || []).filter(function (k) { return sources.indexOf(k.split('|')[0]) >= 0; });
    var placed = {}, all = had.slice();
    had.forEach(function (k) { placed[k] = 1; });
    entries.forEach(function (e) { if (!placed[e.key]) all.push(e.key); });
    all.splice(all.indexOf(key), 1);
    var to = Math.max(0, Math.min(all.length, number - 1));
    all.splice(to, 0, key);
    var keep = had.length + (placed[key] ? 0 : 1);
    return { sort: order.sort || 'playlist', placed: all.slice(0, Math.max(to + 1, keep)), t: Date.now() };
  }

  // The newer of this TV's arrangement and the account's.
  function ownOrder() {
    var uid = S.auth() ? S.auth().uid : '', mine = S.store('live_order:' + uid);
    var acc = S.data().library.liveOrder;
    if (acc && mine && acc.t >= mine.t) mine = null;
    return mine || acc || null;
  }
  // The numbers in use: yours, or else everyone's.
  function order() {
    var own = ownOrder(), d = defaults().order;
    if (own && own.t) return own;
    if (!d || !d.t) return { sort: 'playlist', placed: [], t: 0 };
    return { sort: d.sort, placed: (d.placed || []).map(localKey), t: 'd' + d.t };
  }
  var saveTimer = 0;
  function setOrder(o) {
    var uid = S.auth() ? S.auth().uid : '';
    S.store('live_order:' + uid, o);
    S.data().library.liveOrder = o;
    S.store('data', S.data());
    lineup = null;
    if (!uid) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      S.saveLibraryPart('liveOrder', ownOrder()).catch(function () {}); // kept here; sent again later
    }, 2500);
  }
  // Numbers set on this TV that didn't reach the account (it was offline).
  function resend() {
    var uid = S.auth() ? S.auth().uid : '', mine = uid && S.store('live_order:' + uid);
    var acc = S.data().library.liveOrder;
    if (mine && (!acc || mine.t > acc.t)) S.saveLibraryPart('liveOrder', mine).catch(function () {});
  }

  var lineup = null, lineupFor = '', merged = null, mergedFor = null;
  function entries() {
    if (!cache) return [];
    var kids = !!S.activeProfile().kids, o = order();
    var tag = kids + '|' + S.activeProfile().id + '|' + o.t + '|' + cache.channels.length + '|' + JSON.stringify(defaults().favs || []);
    if (lineup && lineupFor === tag) return lineup;
    if (mergedFor !== kids || !merged) {
      mergedFor = kids;
      merged = merge(kids ? cache.channels.filter(function (c) { return !ADULT.test(c.group); }) : cache.channels);
    }
    lineupFor = tag;
    findDefaults(merged);
    lineup = build(merged, order());
    return lineup;
  }
  function isFav(e) {
    var f = favsNow, m = f.marks && f.marks[commonKey(e.key)];
    if (m) return m > 0;
    // Older favourites, of lists not taken over yet.
    if (f.ids && e.copies.some(function (c) {
      return f.ids.indexOf(c.id) >= 0 && (!f.marks || f.marks['old:' + c.src] > 0);
    })) return true;
    return !!defFavs[e.key];
  }
  var FAV = '★ Favorites';
  function groups() {
    var seen = {}, list = [null];
    if (entries().some(isFav)) list.push(FAV);
    // Playlist order, whatever the sorting is.
    (merged || []).forEach(function (e) {
      if (!seen[e.group]) { seen[e.group] = 1; list.push(e.group); }
    });
    return list;
  }
  function inGroup(g) {
    if (!g) return entries();
    if (g === FAV) return entries().filter(isFav);
    return entries().filter(function (e) { return e.copies.some(function (c) { return c.group === g; }); });
  }
  function find(test) { return entries().filter(test)[0] || null; }
  function byKey(k) { return k ? find(function (e) { return e.key === k; }) : null; }

  // ---------- What Live TV opens with (this TV only) ----------
  function startHow() {
    var d = defaults();
    return S.store('live_start') || (d.start ? { how: d.start, key: d.startKey && localKey(d.startKey) } : { how: 'first' });
  }
  function startEntry() {
    var s = startHow();
    if (s.how === 'list') return null;
    var e = s.how === 'last' ? byKey(S.store('live_last')) : s.how === 'chosen' ? byKey(s.key) : null;
    return e || entries()[0] || null;
  }

  // ---------- Page: every channel with its number ----------
  var fresh = false, redraw = null;
  S.livePage = function (root) {
    var autoOpen = fresh, group = null, shown = 0, list = [];
    fresh = false;
    var sc = el('div', 'scroll pad live');
    sc.appendChild(el('h1', '', 'Live TV'));
    var note = el('div', 'muted', 'Loading your channels…');
    sc.appendChild(note);
    var tools = el('div', 'live-tools');
    sc.appendChild(tools);
    var wrap = el('div', 'live-wrap');
    var left = el('div', 'live-groups'), right = el('div', 'live-channels');
    wrap.appendChild(left); wrap.appendChild(right);
    sc.appendChild(wrap);
    root.appendChild(sc);
    function more() {
      var end = Math.min(list.length, shown + 80);
      for (; shown < end; shown++) addRow(list[shown]);
      if (shown < list.length) {
        var m = el('div', 'btn f', 'More channels');
        m.onclick = function () {
          right.removeChild(m);
          var at = right.children.length;
          more();
          S.focus(right.children[at]);
        };
        right.appendChild(m);
      }
    }
    function addRow(e) {
      var t = rowEl(e);
      t.classList.add('f');
      t.entry = e;
      t.onclick = function () { open(e, group); };
      right.appendChild(t);
    }
    function show(g, btn) {
      group = g;
      [].forEach.call(left.children, function (b) { b.classList.remove('gold'); });
      if (btn) btn.classList.add('gold');
      right.innerHTML = '';
      shown = 0;
      list = inGroup(g);
      more();
    }
    function draw(focusKey) {
      left.innerHTML = ''; tools.innerHTML = '';
      groups().forEach(function (g) {
        var b = el('div', 'btn f grp', g || 'All channels');
        b.onclick = function () { show(g, b); S.focusFirst(right); };
        b.onfocusitem = function () { if (group !== g) show(g, b); };
        left.appendChild(b);
        if (g === group) show(g, b);
      });
      var s = startHow(), ch = s.how === 'chosen' && byKey(s.key);
      var kids = !!S.activeProfile().kids;
      if (!kids) tool('Sort', sortMenu);
      tool('Opens with: ' + (ch ? ch.name : { last: 'last channel', list: 'this list' }[s.how] || 'channel 1'), startMenu);
      var back = focusKey && [].filter.call(right.children, function (r) { return r.entry && r.entry.key === focusKey; })[0];
      S.focus(back || right.querySelector('.f') || tools.firstChild);
    }
    function tool(text, fn) {
      var b = el('div', 'btn f', text);
      b.onclick = fn;
      tools.appendChild(b);
    }
    loadAll().then(function (c) {
      if (!document.body.contains(sc)) return;
      if (!c.channels.length) {
        note.textContent = (S.data().setup.sources || []).length
          ? 'None of your playlists could load in this browser.'
          : 'No channels yet. Sign in (Profile), or add playlists in the Streamer app.';
      } else {
        note.textContent = entries().length + ' channels · OK watch · hold OK to edit';
      }
      if (c.problems.length) {
        sc.insertBefore(el('div', 'muted small', 'Not available on this TV page: ' + c.problems.join(' · ') +
          '. These still work in the Streamer app.'), wrap);
      }
      if (!c.channels.length) return;
      redraw = function (key) { if (document.body.contains(sc)) draw(key); };
      draw();
      resend();
      var e = autoOpen && startEntry();
      if (e && !S.player.current()) open(e, null);
    });
  };
  function sortMenu() {
    var o = order(), items = [
      { text: 'As in the playlist', sort: 'playlist' }, { text: 'A to Z', sort: 'name' }, { text: 'By category', sort: 'category' }];
    items.forEach(function (i) { i.on = !o.placed.length && (o.sort || 'playlist') === i.sort; });
    if (entries().some(isFav)) items.push({ text: 'Favorites first', sort: 'playlist', fav: true });
    menu(o.placed.length ? 'Sort (replaces the numbers you set)' : 'Sort channels', items, function (i) {
      setOrder({ sort: i.sort, t: Date.now(),
        placed: i.fav ? entries().filter(isFav).map(function (e) { return e.key; }) : [] });
      if (redraw) redraw();
    });
  }
  function startMenu() {
    var s = startHow(), ch = s.how === 'chosen' && byKey(s.key);
    var items = [{ text: 'Channel 1', how: 'first' }, { text: 'The last channel you watched', how: 'last' }];
    if (ch) items.push({ text: ch.number + ' · ' + ch.name, how: 'chosen', key: ch.key });
    items.push({ text: 'This list', how: 'list' });
    items.forEach(function (i) { i.on = i.how === s.how; });
    menu('Live TV opens with', items, function (i) {
      S.store('live_start', { how: i.how, key: i.key });
      if (redraw) redraw();
    });
  }

  function rowEl(e, moving) {
    var t = el('div', 'chrow');
    t.appendChild(el('b', '', e.number));
    var lg = el('div', 'lg');
    if (e.logo) lg.style.backgroundImage = 'url("' + String(e.logo).replace(/["\\\n]/g, encodeURIComponent) + '")';
    t.appendChild(lg);
    t.appendChild(el('div', 'nm', (moving ? '↕ ' : '') + e.name));
    if (isFav(e)) t.appendChild(el('div', 'tg', '★'));
    if (e.copies.length > 1) t.appendChild(el('div', 'tg', e.copies.length + ' qualities'));
    return t;
  }

  // ---------- Watching ----------
  var group = null, prev = null, hls = null, lists = false, ci = 0, gi = 0, moving = false;
  var digits = '', digitTimer = 0, tuneTimer = 0, lastZap = 0, startTimer = 0, stallTimer = 0, bad = {};
  var chlist = S.$('chlist'), chnum = S.$('chnum'), sheet = S.$('chsheet'), playerBox = S.$('player');
  function now() { var c = S.player.current(); return c && c.live ? c : null; }
  function entryNow() { var c = now(); return c ? byKey(c.entry.key) || c.entry : null; }

  // Copies, lightest first (only those that tell their quality apart).
  function ladder(e) { return e.copies.slice().sort(function (a, b) { return rankOf(a) - rankOf(b); }); }
  function mode() { return S.store('live_mode') || 'auto'; }
  var CAP = { medium: 3, low: 2, saver: 1 }, CAPH = { medium: 720, low: 480, saver: 0 };
  function startCopy(list) {
    var m = mode(), want = m === 'high' ? 5 : CAP[m] || Math.max(2, S.store('live_rank') || 2), best = list[0];
    list.forEach(function (c) { if (rankOf(c) <= want && !bad[c.url]) best = c; });
    return best;
  }
  function item(e, copy) {
    return { url: copy.url, title: e.number + '   ' + e.name, type: 'tv', videoId: 'live:' + copy.id,
      live: true, entry: e, copy: copy, subs: [] };
  }
  function open(e, g) {
    group = g;
    bad = {};
    S.store('live_last', e.key);
    S.player.play(item(e, startCopy(ladder(e))));
  }
  S.playChannel = open;
  function tune(e) {
    var c = entryNow(), t = Date.now(), quick = t - lastZap < 700;
    lastZap = t;
    if (c && c.key !== e.key) prev = c.key;
    bad = {};
    S.store('live_last', e.key);
    var it = item(e, startCopy(ladder(e)));
    clearTimeout(tuneTimer);
    clearTimeout(startTimer);
    clearTimeout(stallTimer);
    pending = e;
    S.$('osd-title').textContent = it.title;
    S.player.showOsd();
    tuneTimer = setTimeout(function () {
      pending = null;
      if (now()) S.player.tune(it);
    }, quick ? 450 : 0); // channels you only pass aren't loaded
  }
  var pending = null;
  function zap(d) {
    S.player.clearBtn();
    var l = inGroup(group), c = pending || entryNow(), i = -1;
    if (!l.length) { group = null; l = entries(); }
    if (!c || !l.length) return;
    l.forEach(function (e, n) { if (e.key === c.key) i = n; });
    tune(l[i < 0 ? 0 : (i + d + l.length) % l.length]);
  }
  function useCopy(c) {
    var n = now();
    if (n) S.player.tune(item(n.entry, c));
  }
  function digit(d) {
    if (digits.length >= 5) return;
    digits += d;
    chnum.textContent = digits;
    chnum.classList.remove('hidden');
    clearTimeout(digitTimer);
    digitTimer = setTimeout(goTo, 1800);
  }
  function goTo() {
    clearTimeout(digitTimer);
    chnum.classList.add('hidden');
    var n = parseInt(digits, 10);
    digits = '';
    if (!now() || isNaN(n)) return;
    var e = n ? find(function (x) { return x.number === n; }) : byKey(prev);
    if (!e) { if (n) S.toast('No channel ' + n, 2500); return; }
    if (group && !inGroup(group).some(function (x) { return x.key === e.key; })) group = null;
    if (e.key !== entryNow().key) tune(e);
  }

  // Lighter first, up only when the internet is clearly fast enough.
  function hlsConfig() {
    return { maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 10, startLevel: -1, testBandwidth: false,
      abrEwmaDefaultEstimate: S.store('live_bps') || 1200000,
      abrBandWidthFactor: 0.75, abrBandWidthUpFactor: 0.55 };
  }
  function useHls(h) {
    hls = h;
    if (!h) return;
    h.on(Hls.Events.MANIFEST_PARSED, function () { applyMode(); label(); });
    h.on(Hls.Events.LEVEL_SWITCHED, label);
  }
  function applyMode() {
    if (!hls || !hls.levels || hls.levels.length < 2) return;
    var m = mode(), cap = -1;
    if (m in CAPH) {
      cap = 0;
      hls.levels.forEach(function (l, i) {
        if (CAPH[m] && (l.height ? l.height <= CAPH[m] : l.bitrate <= (m === 'medium' ? 3e6 : 1.3e6))) cap = i;
      });
    }
    hls.autoLevelCapping = cap;
    hls.nextLevel = m === 'high' ? hls.levels.length - 1 : -1;
  }
  function label() {
    var n = now(), t = 'Quality';
    if (!n) return;
    if (hls && hls.levels && hls.levels.length > 1) {
      var l = hls.levels[Math.max(0, hls.currentLevel)];
      t = (mode() === 'auto' ? 'Auto · ' : '') + (l && l.height ? l.height + 'p' : 'Quality');
    } else if (n.entry.copies.length > 1) t = (mode() === 'auto' ? 'Auto · ' : '') + RANK[rankOf(n.copy)];
    S.$('quality-btn').textContent = t;
  }
  function started(it) {
    var v = S.player.video;
    S.store('live_last', it.entry.key);
    label();
    clearTimeout(startTimer);
    // No picture after a while: another copy, if there is one.
    startTimer = setTimeout(function () {
      if (now() === it && v.readyState < 3) failed(it);
    }, 15000);
    it.since = 0;
    renderList();
  }
  // True = another copy is being tried.
  function failed(it) {
    if (now() !== it) return true;
    bad[it.copy.url] = 1;
    var list = ladder(it.entry), i = list.indexOf(it.copy);
    var next = list.slice(0, i).reverse().concat(list.slice(i + 1)).filter(function (c) { return !bad[c.url]; })[0];
    if (!next) return false;
    S.toast('Trying another link for this channel', 3000);
    useCopy(next);
    return true;
  }
  var video = S.$('video');
  video.addEventListener('waiting', function () {
    var it = now();
    clearTimeout(stallTimer);
    if (!it || !it.since) return;
    stallTimer = setTimeout(function () {
      if (now() !== it || mode() !== 'auto' || (hls && hls.levels && hls.levels.length > 1)) return;
      var list = ladder(it.entry), i = list.indexOf(it.copy);
      if (i <= 0 || rankOf(list[i - 1]) === rankOf(it.copy)) return;
      S.toast('Weak connection: lower quality (' + RANK[rankOf(list[i - 1])] + ')', 3500);
      S.store('live_rank', rankOf(list[i - 1]));
      noUp = Date.now() + 180000;
      useCopy(list[i - 1]);
    }, 2500);
  });
  var noUp = 0;
  video.addEventListener('playing', function () {
    var it = now();
    clearTimeout(stallTimer);
    if (it) { it.since = Date.now(); clearTimeout(startTimer); }
  });
  setInterval(function () {
    var it = now();
    if (!it || !it.since) return;
    if (hls && hls.levels && hls.levels.length > 1) {
      if (hls.bandwidthEstimate) S.store('live_bps', Math.round(Math.min(hls.bandwidthEstimate, 2e7)));
      return;
    }
    // SD / HD copies: one step up after 45 smooth seconds.
    if (mode() !== 'auto' || lists || Date.now() < noUp || Date.now() - it.since < 45000) return;
    S.store('live_rank', rankOf(it.copy));
    var list = ladder(it.entry), i = list.indexOf(it.copy);
    var up = list.slice(i + 1).filter(function (c) { return !bad[c.url] && rankOf(c) > rankOf(it.copy); })[0];
    if (up) { S.toast('Better connection: ' + RANK[rankOf(up)], 3000); noUp = Date.now() + 60000; useCopy(up); }
  }, 5000);
  function stopped() {
    closeList();
    closeMenu();
    hls = null;
    pending = null;
    digits = '';
    chnum.classList.add('hidden');
    clearTimeout(tuneTimer); clearTimeout(startTimer); clearTimeout(stallTimer); clearTimeout(digitTimer);
    if (redraw) { var k = S.store('live_last'), r = redraw; setTimeout(function () { r(k); }, 0); }
  }
  function openQuality() {
    var m = mode();
    menu('Quality', [['auto', 'Auto (saves internet)'], ['high', 'High'], ['medium', 'Medium (up to 720p)'],
      ['low', 'Low (up to 480p)'], ['saver', 'Data saver (lowest)']].map(function (x) {
      return { id: x[0], text: x[1], on: x[0] === m };
    }), function (i) {
      S.store('live_mode', i.id);
      var n = now();
      if (!n) return;
      if (hls && hls.levels && hls.levels.length > 1) applyMode();
      else {
        var c = startCopy(ladder(n.entry));
        if (c !== n.copy) useCopy(c);
      }
      label();
    });
  }

  // ---------- The list over the picture ----------
  var ROWS = 12, head = false; // head: the remote is on ✕
  function openList() {
    if (!now()) return;
    S.player.clearBtn();
    lists = true;
    moving = false;
    var g = groups(), e = pending || entryNow();
    gi = Math.max(0, g.indexOf(group));
    highlight(e.key);
    chlist.classList.remove('hidden');
    playerBox.classList.add('listing');
    renderList();
  }
  function closeList() {
    if (!lists) return;
    lists = moving = head = false;
    chlist.classList.add('hidden');
    playerBox.classList.remove('listing');
  }
  function listNow() { return inGroup(groups()[gi]); }
  function highlight(key) {
    ci = 0;
    listNow().forEach(function (e, i) { if (e.key === key) ci = i; });
  }
  function renderList() {
    if (!lists) return;
    var l = listNow(), g = groups(), cur = pending || entryNow();
    if (!cur) return;
    ci = Math.max(0, Math.min(l.length - 1, ci));
    chlist.innerHTML = '';
    var hd = el('div', 'hd');
    hd.appendChild(el('span', '', moving && l[ci] ? 'Moving ' + l[ci].name : 'Channels'));
    hd.appendChild(el('small', '', l.length));
    var x = el('div', 'x' + (head ? ' focus' : ''), '✕');
    x.onclick = closeList;
    hd.appendChild(x);
    chlist.appendChild(hd);
    var cats = el('div', 'cats');
    g.forEach(function (name, i) {
      var p = el('div', 'cat' + (i === gi ? ' on' : ''), name || 'All');
      p.onclick = function () { gi = i; moving = false; highlight(cur.key); renderList(); };
      cats.appendChild(p);
    });
    chlist.appendChild(cats);
    var rows = el('div', 'rows2');
    chlist.appendChild(rows);
    ROWS = Math.max(4, Math.floor(rows.clientHeight / (window.innerWidth * 0.034)) || 12);
    var st = Math.max(0, Math.min(ci - Math.floor(ROWS / 2), l.length - ROWS));
    l.slice(st, st + ROWS).forEach(function (e, n) {
      var i = st + n, t = rowEl(e, moving && i === ci);
      if (i === ci && !head) t.classList.add('focus');
      if (e.key === cur.key) t.appendChild(el('div', 'tg', '▶'));
      t.onclick = function () { ci = i; pick(); };
      t.oncontextmenu = function (ev) { ev.preventDefault(); ci = i; edit(e); };
      rows.appendChild(t);
    });
    if (!l.length) rows.appendChild(el('div', 'ht', 'No channels here'));
    chlist.appendChild(el('div', 'ht', moving ? '▲▼ move · OK place it here'
      : '◀▶ category · OK watch · hold OK edit · Back close'));
    var on = cats.children[gi];
    if (on) cats.scrollLeft = on.offsetLeft - cats.offsetLeft - cats.clientWidth / 2 + on.offsetWidth / 2;
  }
  chlist.addEventListener('wheel', function (e) {
    e.preventDefault();
    e.stopPropagation();
    ci += e.deltaY > 0 ? 1 : -1;
    renderList();
  });
  // Clicking the picture closes the list.
  video.addEventListener('click', function () { if (lists) closeList(); });
  function pick() {
    var e = listNow()[ci];
    if (moving) { moving = false; return renderList(); }
    if (!e) return;
    group = groups()[gi];
    closeList();
    if (e.key !== (pending || entryNow()).key) tune(e);
  }
  function setNumber(e, n) {
    var ids = (S.data().setup.sources || []).map(function (s) { return s.id; })
      .concat((defaults().channels || []).map(function (c) { return c.src; }));
    setOrder(moved(entries(), order(), e.key, n, ids));
  }
  function edit(e) {
    if (S.activeProfile().kids) return;
    var items = [{ text: 'Set number', id: 'n' }];
    if (lists) items.push({ text: 'Move in the list', id: 'm' });
    items.push({ text: 'Open Live TV with this channel', id: 's' });
    menu(e.number + ' · ' + e.name, items, function (i) {
      if (i.id === 'n') return askNumber(e);
      if (i.id === 'm') { highlight(e.key); moving = true; return renderList(); }
      S.store('live_start', { how: 'chosen', key: e.key });
      S.toast('Live TV now opens with ' + e.name, 3000);
      if (!lists && redraw) redraw(e.key);
    });
  }
  function askNumber(e) {
    var d = '', max = entries().length ? entries()[entries().length - 1].number : 1;
    function draw(err) {
      sheet.innerHTML = '';
      sheet.appendChild(el('h2', '', 'New number for ' + e.name));
      sheet.appendChild(el('div', 'big', d || '–'));
      sheet.appendChild(el('div', 'ht', err || 'Number keys, or ▲▼ one by one and ◀▶ by ten. OK saves.'));
      var ok = el('div', 'o sel', 'Save');
      ok.style.textAlign = 'center';
      ok.onclick = save;
      sheet.appendChild(ok);
    }
    function save() {
      var n = parseInt(d, 10);
      if (!(n >= 1 && n <= max)) { d = ''; return draw('Enter a number from 1 to ' + max); }
      closeMenu();
      setNumber(e, n);
      if (lists) { gi = 0; highlight(e.key); renderList(); } else if (redraw) redraw(e.key);
      S.toast(e.name + ' is now channel ' + n, 2500);
    }
    modal = { key: function (k) {
      var n = digitOf(k), step = { 38: 1, 40: -1, 39: 10, 37: -10 }[k];
      if (n !== null) { if (d.length < 5 && (d || n)) d += n; draw(); }
      else if (step) { d = String(Math.max(1, Math.min(max, (parseInt(d, 10) || e.number) + step))); draw(); }
      else if (k === 13) save();
    } };
    sheet.classList.remove('hidden');
    draw();
  }

  // ---------- A small menu ----------
  var modal = null;
  function menu(title, items, done) {
    var sel = 0;
    items.forEach(function (i, n) { if (i.on) sel = n; });
    function draw() {
      sheet.innerHTML = '';
      sheet.appendChild(el('h2', '', title));
      items.forEach(function (i, n) {
        var o = el('div', 'o' + (i.on ? ' on' : '') + (n === sel ? ' sel' : ''), i.text);
        o.onclick = function () { sel = n; choose(); };
        sheet.appendChild(o);
      });
    }
    function choose() { closeMenu(); done(items[sel]); }
    modal = { key: function (k) {
      if (k === 38) sel = Math.max(0, sel - 1);
      else if (k === 40) sel = Math.min(items.length - 1, sel + 1);
      else if (k === 13) return choose();
      draw();
    } };
    sheet.classList.remove('hidden');
    draw();
  }
  function closeMenu() { modal = null; sheet.classList.add('hidden'); }

  // ---------- Remote ----------
  function digitOf(k) { return k >= 48 && k <= 57 ? k - 48 : k >= 96 && k <= 105 ? k - 96 : null; }
  var okDown = 0, okHeld = false, okTimer = 0;
  // OK: short press or hold (some TVs don't report the release: then a
  // press counts after a moment).
  function okKey(e, press, hold) {
    var t = Date.now();
    if (e.repeat || (okDown && t - okDown < 1000)) {
      if (!okHeld && okDown) { okHeld = true; clearTimeout(okTimer); hold(); }
      if (okDown) okDown = t;
      return;
    }
    okDown = t;
    okHeld = false;
    okPress = press;
    clearTimeout(okTimer);
    okTimer = setTimeout(okUp, 900);
  }
  var okPress = null;
  function okUp() {
    clearTimeout(okTimer);
    var f = okPress;
    okPress = null;
    if (okDown && !okHeld && f) f();
    okDown = 0;
  }
  document.addEventListener('keyup', function (e) { if (e.keyCode === 13) okUp(); }, true);
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, n = digitOf(k), it = now();
    if (k === 461 || k === 10009 || k === 27 || k === 8) return; // Back: app.js
    function took() { e.preventDefault(); e.stopImmediatePropagation(); }
    if (modal) {
      took();
      if (k === 13 && (e.repeat || okDown)) return; // still held from before
      return modal.key(k);
    }
    if (it && lists) {
      took();
      var l = listNow();
      if (head) {
        if (k === 13) { if (!e.repeat) { okDown = Date.now(); okPress = null; okHeld = true; okTimer = setTimeout(okUp, 900); closeList(); } return; }
        head = false;
        if (k >= 37 && k <= 40) return renderList();
      } else if (k === 38 && !moving && !e.repeat && ci === 0) { head = true; return renderList(); }
      if (k === 38 || k === 40) {
        var to = ci + (k === 38 ? -1 : 1);
        if (to < 0 || to >= l.length) return;
        if (moving) setNumber(l[ci], l[to].number);
        ci = to;
        return renderList();
      }
      if (k === 33 || k === 427 || k === 34 || k === 428) { ci += (k === 33 || k === 427 ? -1 : 1) * (ROWS - 1); return renderList(); }
      if ((k === 37 || k === 39) && !moving) {
        var g = groups();
        gi = (gi + (k === 37 ? -1 : 1) + g.length) % g.length;
        highlight(entryNow().key);
        return renderList();
      }
      if (k === 13) return okKey(e, pick, function () { if (!moving && l[ci]) edit(l[ci]); });
      if (k === 406 || k === 69) { if (l[ci]) edit(l[ci]); return; } // blue, E
      if (k === 458 || k === 67) return closeList(); // Guide, C
      if (n !== null) { closeList(); digit(n); }
      return;
    }
    if (it) {
      // A control button chosen with the pointer: player.js presses it.
      if (document.querySelector('#osd .pbtn.focus') && k === 13 && !digits) {
        okDown = Date.now(); okPress = null; okHeld = true; // not again for what opens
        okTimer = setTimeout(okUp, 900);
        return;
      }
      took();
      if (k === 38 || k === 33 || k === 427) return zap(1);
      if (k === 40 || k === 34 || k === 428) return zap(-1);
      if (k === 13) {
        if (e.repeat || okDown) return;
        okDown = Date.now(); okPress = null; okHeld = true; // this press is used up
        okTimer = setTimeout(okUp, 900);
        return digits ? goTo() : openList();
      }
      if (n !== null) return digit(n);
      if (k === 458 || k === 67) return openList();
      if (k === 37 || k === 39) return S.player.liveBtn(k === 37 ? -1 : 1); // the buttons
      return S.player.showOsd(); // live TV never pauses
    }
    // On the page: hold OK on a channel to edit it.
    var f = S.focused();
    if (k === 13 && f && f.entry) {
      took();
      okKey(e, function () { f.onclick(); }, function () { edit(f.entry); });
    }
  }, true);
  // Guide and number keys on Samsung TVs.
  try {
    if (window.tizen && tizen.tvinputdevice) {
      ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'ChannelUp', 'ChannelDown', 'Guide', 'ColorF3Blue'].forEach(function (x) {
        tizen.tvinputdevice.registerKey(x);
      });
    }
  } catch (err) {}

  S.live = {
    fresh: function () { fresh = true; },
    started: started, failed: failed, stopped: stopped, hlsConfig: hlsConfig, useHls: useHls,
    openList: openList, openQuality: openQuality,
    // Back: closes a menu, ends a move, or closes the list. True = done.
    back: function () {
      if (modal) { closeMenu(); return true; }
      if (lists && moving) { moving = false; renderList(); return true; }
      if (lists) { closeList(); return true; }
      return false;
    },
    test: { parse: parseM3u, findDefaults: findDefaults, isFav: isFav, order: order, merge: merge, build: build, moved: moved }
  };
})();
