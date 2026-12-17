/* ARYAN JETHURI · CAREER QUEST — app controller: loader, HUD, dialogs, chapters, finale */
(function () {
  'use strict';

  var D = window.AQ_DATA;
  if (!D) return;

  var SAVE_KEY = 'aryan-quest-save-v2';
  var body = document.body;

  /* ───────────── Helpers ───────────── */

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function icon(name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return '201, 248, 90';
    return ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255);
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isTyping(e) {
    var t = e.target;
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
  }

  function cancelTimer(id) {
    if (id) clearTimeout(id);
    return null;
  }

  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /* ───────────── Static lookups ───────────── */

  var stationById = {};
  D.stations.forEach(function (st) { stationById[st.id] = st; });

  var projectById = {};
  D.projects.forEach(function (p) { projectById[p.id] = p; });

  var STATION_TITLES = {
    about: 'About Aryan',
    skills: 'Skills & Loadout',
    projects: 'Project Vault',
    experience: 'Experience Log',
    contact: 'Open a Channel'
  };

  var AMBIENT_LINES = [
    'Need a hint? Hover to a glowing station and press E — or just tap its label to fast-travel.',
    'Five hidden data shards are scattered around the edge of the island. Your radar pulses amber when one is close.',
    'Every chapter you clear adds XP. Clear all five and something special happens at the end.',
    'You can replay any chapter from the quest log, or press M for the mission menu, sound and save options.',
    'Fun fact: this whole planet is procedural — one HTML file, one stylesheet, a little Three.js and zero 3D downloads.',
    'Stuck on a station? BYTE is always around. Fly back to me and press E.'
  ];

  var LOADER_STATUS = [
    'Waking up the universe',
    'Calibrating starlight',
    'Charting five stations',
    'Hiding data shards',
    'Briefing BYTE',
    'Spinning up Orbit-7',
    'Polishing pixel edges',
    'Warming up the synth',
    'Ready, Player One'
  ];

  var LOADER_ACCENTS = ['#c9f85a', '#5ce1e6', '#ffbf5a', '#ff7bd5', '#b39bff'];

  var LOADER_SYSTEMS = [
    { name: 'Planet mesh', at: 0.16 },
    { name: 'Starfield', at: 0.4 },
    { name: 'Synth audio', at: 0.64 },
    { name: 'Portfolio data', at: 0.88 }
  ];

  /* ───────────── Save state ───────────── */

  function emptyState() {
    return { done: {}, shards: {}, sound: true, guideSeen: false, finaleSeen: false };
  }

  function loadState() {
    var s = emptyState();
    var raw = null;
    try { raw = window.localStorage.getItem(SAVE_KEY); } catch (err) { raw = null; }
    if (!raw) return s;
    var parsed;
    try { parsed = JSON.parse(raw); } catch (err) { return s; }
    if (!parsed || typeof parsed !== 'object') return s;

    D.stations.forEach(function (st) { s.done[st.id] = !!(parsed.done && parsed.done[st.id]); });
    D.shards.forEach(function (sh) { s.shards[sh.id] = !!(parsed.shards && parsed.shards[sh.id]); });
    s.sound = parsed.sound !== false;
    s.guideSeen = !!parsed.guideSeen;
    s.finaleSeen = !!parsed.finaleSeen;
    return s;
  }

  function saveState() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 2, done: state.done, shards: state.shards,
        sound: state.sound, guideSeen: state.guideSeen, finaleSeen: state.finaleSeen
      }));
    } catch (err) { /* storage unavailable — progress stays in memory */ }
  }

  var state = loadState();

  function clearSave() {
    try { window.localStorage.removeItem(SAVE_KEY); } catch (err) {}
  }

  /* ───────────── Progression ───────────── */

  var MAX_XP = (function () {
    var total = 0;
    D.stations.forEach(function (st) { total += st.xp; });
    total += D.shards.length * D.shardXp;
    return total;
  })();

  function totalXp() {
    var xp = 0;
    D.stations.forEach(function (st) { if (state.done[st.id]) xp += st.xp; });
    D.shards.forEach(function (sh) { if (state.shards[sh.id]) xp += D.shardXp; });
    return xp;
  }

  function shardCount() {
    var n = 0;
    D.shards.forEach(function (sh) { if (state.shards[sh.id]) n++; });
    return n;
  }

  function doneCount() {
    var n = 0;
    D.stations.forEach(function (st) { if (state.done[st.id]) n++; });
    return n;
  }

  function allChaptersDone() { return doneCount() === D.stations.length; }

  function levelInfo(xp) {
    var levels = D.levels;
    var cur = levels[0];
    var next = null;
    var i;
    for (i = 0; i < levels.length; i++) if (xp >= levels[i].xp) cur = levels[i];
    for (i = 0; i < levels.length; i++) if (levels[i].xp > cur.xp) { next = levels[i]; break; }
    var goal = next ? next.xp : Math.max(MAX_XP, cur.xp);
    var into = clamp(xp - cur.xp, 0, Math.max(0, goal - cur.xp));
    return {
      level: cur.level, title: cur.title, xp: xp, floor: cur.xp, goal: goal,
      into: into, span: Math.max(1, goal - cur.xp)
    };
  }

  function hasAnyProgress() {
    return doneCount() > 0 || shardCount() > 0 || state.guideSeen || state.finaleSeen;
  }

  /* ───────────── Runtime state ───────────── */

  var els = {};
  var world = null;

  var ui = {
    started: false,
    dialogOpen: false,
    modalOpen: false,
    menuOpen: false,
    finaleOpen: false,
    modalStation: null,
    modalView: null,
    modalOpenRef: null,
    modalFirstTime: false,
    travelTimer: null,
    introTimer: null,
    finaleTimer: null,
    levelTimer: null,
    resetTimer: null,
    resetArmed: false,
    switchTimer: null,
    dialog: { lines: [], index: 0, typing: false, timer: null, opts: {}, openedAt: 0 },
    loader: { done: false, timers: [], lastStatus: -1 }
  };

  /* ───────────── Pixel-art pilot avatar ───────────── */

  var PIXEL_COLS = 22;
  var PIXEL_ROWS = [
    '......................',
    '........PPPPPP........',
    '......PPPPPPPPPP......',
    '....PPHHHHHHHHHHPP....',
    '...PPHHHHHHHHHHHHPP...',
    '..PPHHHHHHHHHHHHHHPP..',
    '..PPHHHHSSSSSSHHHHPP..',
    '..LLHHSSSSSSSSSSHHLL..',
    '..CCHHSGGGSSGGGSHHCC..',
    '..CCHHSgEgGGgEgSHHCC..',
    '..LLHHSGGGSSGGGSHHLL..',
    '..HHHHSSSSSSSSSSHHHH..',
    '..HHHHSSSSSSSSSSHHHH..',
    '....HHSSSSSSSSSSHH....',
    '....HHSSSMMMMSSSHH....',
    '......SSSssssSSS......',
    '.......BBssssBB.......',
    '....BLLLLCCCCLLLLB....',
    '..BLLLLLLCCCCLLLLLLB..',
    '..BLLLLLLCCCCLLLLLLB..',
    '..LLlLLLLCCCCLLLLlLL..',
    '..LLlLLLLCCCCLLLLlLL..',
    '..LLlLLLLLCCLLLLLlLL..',
    '..LLlLLLLLCCLLLLLlLL..',
    '..llllllllllllllllll..',
    '......................'
  ];

  var PIXEL_COLORS = {
    P: '#c9f85a', // headphone band
    L: '#c9f85a', // hoodie
    l: '#8fc23a', // hoodie shadow
    C: '#5ce1e6', // cyan trim / cushions
    H: '#1c2740', // hair
    S: '#f1c7a1', // skin
    s: '#d6a077', // skin shadow
    M: '#8f4a48', // mouth
    G: '#0d1424', // glasses frame
    g: '#9fd6e2', // lens tint
    E: '#101a2e', // eyes
    B: '#1b2a4a'  // collar / hoodie outline
  };

  function drawPilotAvatar(canvas) {
    if (!canvas || !canvas.getContext) return;
    var g = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    var rows = PIXEL_ROWS.length;
    var cell = Math.min(W / PIXEL_COLS, H / rows);
    var offX = (W - cell * PIXEL_COLS) / 2;
    var offY = (H - cell * rows) / 2;
    var r, c;

    var bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a2b4d');
    bg.addColorStop(0.55, '#0d1730');
    bg.addColorStop(1, '#070b18');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    var glow = g.createRadialGradient(W * 0.5, H * 0.42, 8, W * 0.5, H * 0.42, W * 0.64);
    glow.addColorStop(0, 'rgba(92, 225, 230, 0.28)');
    glow.addColorStop(0.5, 'rgba(124, 108, 255, 0.13)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    var sparkles = [
      [1, 4, '#5ce1e6'], [19, 6, '#ffbf5a'], [1, 17, '#ff7bd5'],
      [19, 21, '#c9f85a'], [3, 1, '#b39bff'], [17, 1, '#5ce1e6']
    ];
    for (var s = 0; s < sparkles.length; s++) {
      g.fillStyle = sparkles[s][2];
      g.globalAlpha = 0.85;
      g.fillRect(offX + sparkles[s][0] * cell, offY + sparkles[s][1] * cell, cell, cell);
    }
    g.globalAlpha = 1;

    for (r = 0; r < rows; r++) {
      var row = PIXEL_ROWS[r];
      for (c = 0; c < PIXEL_COLS; c++) {
        var col = PIXEL_COLORS[row.charAt(c)];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(Math.floor(offX + c * cell), Math.floor(offY + r * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }

    var fade = g.createLinearGradient(0, H * 0.82, 0, H);
    fade.addColorStop(0, 'rgba(5, 8, 18, 0)');
    fade.addColorStop(1, 'rgba(5, 8, 18, 0.55)');
    g.fillStyle = fade;
    g.fillRect(0, H * 0.82, W, H * 0.18);
  }

  /* ───────────── Toasts + small UI utilities ───────────── */

  function sfx(name) {
    if (window.AQAudio && typeof window.AQAudio.sfx === 'function') window.AQAudio.sfx(name);
  }

  function toast(title, sub, iconName, accent, duration) {
    if (!els.toasts) return;
    while (els.toasts.children.length >= 3) els.toasts.removeChild(els.toasts.firstChild);
    var el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--toast-accent', accent || '#c9f85a');
    el.innerHTML =
      '<span class="toast-icon">' + icon(iconName || 'check') + '</span>' +
      '<span class="toast-copy"><strong>' + esc(title) + '</strong>' +
      (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span>';
    els.toasts.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 360);
    }, duration || 3800);
  }

  function replayAnim(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function notifyLevelUp(delay) {
    ui.levelTimer = cancelTimer(ui.levelTimer);
    ui.levelTimer = setTimeout(function () {
      var info = levelInfo(totalXp());
      replayAnim(els.xpLevel, 'is-up');
      sfx('levelup');
      toast('LEVEL UP!', 'LV ' + info.level + ' · ' + info.title + ' — new rank unlocked', 'star', '#c9f85a', 4600);
    }, delay == null ? 720 : delay);
  }

  /* ───────────── HUD / quest / start / sound UI ───────────── */

  function updateHud() {
    var info = levelInfo(totalXp());
    if (els.xpLevel) els.xpLevel.textContent = 'LV ' + info.level;
    if (els.xpTitle) els.xpTitle.textContent = info.title;
    if (els.xpNow) els.xpNow.textContent = String(info.into);
    if (els.xpGoal) els.xpGoal.textContent = String(info.span);
    var pct = clamp((info.into / info.span) * 100, 0, 100);
    if (els.xpFill) els.xpFill.style.width = pct.toFixed(1) + '%';
    if (els.xpTrack) {
      els.xpTrack.setAttribute('aria-valuemin', '0');
      els.xpTrack.setAttribute('aria-valuemax', String(info.span));
      els.xpTrack.setAttribute('aria-valuenow', String(info.into));
      els.xpTrack.setAttribute('aria-valuetext', info.level >= D.levels.length
        ? info.into + ' of ' + info.span + ' XP at max rank'
        : info.into + ' of ' + info.span + ' XP toward level ' + (info.level + 1));
    }
    var sc = shardCount();
    if (els.shardCount) els.shardCount.textContent = String(sc);
    if (els.shardChip) els.shardChip.setAttribute('aria-label', sc + ' of ' + D.shards.length + ' data shards found');
  }

  function questItemHTML(st) {
    var done = !!state.done[st.id];
    return '<button class="quest-item' + (done ? ' is-done' : '') + '" type="button" data-quest="' + esc(st.id) + '" style="--accent:' + esc(st.accent) + '" aria-label="' + (done ? 'Replay ' : 'Open ') + esc(st.label) + ' chapter">' +
      '<span class="q-icon">' + icon(st.icon) + '<span class="q-check">' + icon('check') + '</span></span>' +
      '<span class="q-text"><span class="q-name">' + esc(st.label) + '</span><span class="q-sub">' + esc(st.place) + ' · CH ' + esc(st.num) + '</span></span>' +
      '<span class="q-xp">+' + st.xp + ' XP</span>' +
      '</button>';
  }

  function menuQuestHTML(st) {
    var done = !!state.done[st.id];
    return '<div class="menu-quest' + (done ? ' is-done' : '') + '" style="--accent:' + esc(st.accent) + '">' +
      '<span class="mq-icon">' + icon(st.icon) + '</span>' +
      '<span class="mq-text"><b>' + esc(st.label) + '</b><small>' + esc(st.place) + ' · CH ' + esc(st.num) + ' · +' + st.xp + ' XP</small></span>' +
      '<button class="mq-btn" type="button" data-quest="' + esc(st.id) + '">' + (done ? 'REPLAY' : 'VISIT') + '</button>' +
      '</div>';
  }

  function updateQuests() {
    var total = D.stations.length;
    var done = doneCount();
    var pct = Math.round((done / total) * 100);
    var countText = done + ' / ' + total;
    if (els.questCount) els.questCount.textContent = countText + ' chapters';
    if (els.questPct) els.questPct.textContent = pct + '%';
    if (els.questFill) els.questFill.style.width = pct + '%';
    if (els.questToggleCount) els.questToggleCount.textContent = done + '/' + total;
    if (els.menuQuestCount) els.menuQuestCount.textContent = done + '/' + total;
    if (els.questList) {
      els.questList.innerHTML = D.stationOrder.map(function (id) { return questItemHTML(stationById[id]); }).join('');
    }
    if (els.menuQuestList) {
      els.menuQuestList.innerHTML = D.stationOrder.map(function (id) { return menuQuestHTML(stationById[id]); }).join('');
    }
  }

  function updateStartUI() {
    var done = doneCount();
    var save = hasAnyProgress();
    if (els.pcSave) els.pcSave.textContent = save ? ('SAVE FOUND · ' + done + '/' + D.stations.length) : 'NO SAVE DATA';
    if (els.startBtnLabel) els.startBtnLabel.textContent = save ? 'CONTINUE QUEST' : 'PRESS START';
    if (els.startBtnSub) {
      var left = save ? done + '/' + D.stations.length + ' chapters cleared' : 'New game';
      els.startBtnSub.textContent = left + ' · Sound ' + (state.sound ? 'on' : 'off');
    }
  }

  function syncSoundUI() {
    body.classList.toggle('sound-off', !state.sound);
    if (els.soundBtn) {
      els.soundBtn.setAttribute('aria-label', state.sound ? 'Mute sound' : 'Unmute sound');
      els.soundBtn.title = state.sound ? 'Sound on — click to mute' : 'Sound off — click to unmute';
    }
    if (els.soundToggle) els.soundToggle.setAttribute('aria-checked', state.sound ? 'true' : 'false');
    updateStartUI();
  }

  function updateAllUI() {
    updateHud();
    updateQuests();
    syncSoundUI();
    refreshPrompt();
  }

  /* ───────────── Boot loader · ORBIT-7 // BOOT SEQUENCE ───────────── */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function setLoaderProgress(pct) {
    var p = clamp(pct, 0, 100);
    if (els.loaderBar) els.loaderBar.style.width = p + '%';
    if (els.loaderPct) els.loaderPct.textContent = Math.round(p) + '%';
  }

  function loaderSchedule(fn, ms) {
    var id = setTimeout(function () {
      if (ui.loader.done) return;
      fn();
    }, ms);
    ui.loader.timers.push(id);
    return id;
  }

  function buildLoaderScaffold() {
    if (els.loaderDots && !els.loaderDots.children.length) {
      var dots = '';
      for (var i = 0; i < D.greetings.length; i++) dots += '<i class="ld"></i>';
      els.loaderDots.innerHTML = dots;
    }
    if (els.loaderSystems && !els.loaderSystems.children.length) {
      var rows = '';
      for (var j = 0; j < LOADER_SYSTEMS.length; j++) {
        rows += '<div class="lc-sys"><span class="lc-sys-top"><i></i><em>QUEUED</em></span><b>' + LOADER_SYSTEMS[j].name + '</b></div>';
      }
      els.loaderSystems.innerHTML = rows;
    }
  }

  function setLoaderAccent(hex) {
    if (els.loader) els.loader.style.setProperty('--loader-accent', hex || LOADER_ACCENTS[0]);
  }

  function updateLoaderSystems(frac, forceDone) {
    if (!els.loaderSystems) return;
    var rows = els.loaderSystems.children;
    for (var i = 0; i < rows.length; i++) {
      var sys = LOADER_SYSTEMS[i];
      var done = forceDone || frac >= 1 || frac >= sys.at + 0.09;
      var active = !done && frac >= sys.at;
      rows[i].classList.toggle('is-done', !!done);
      rows[i].classList.toggle('is-active', active);
      var em = rows[i].querySelector('em');
      if (em) {
        var label = done ? 'ONLINE' : (active ? 'LINKING' : 'QUEUED');
        if (em.textContent !== label) em.textContent = label;
      }
    }
  }

  function setLoaderStep(idx) {
    var total = D.greetings.length;
    if (els.loaderIndex) els.loaderIndex.textContent = pad2(idx + 1) + ' / ' + pad2(total);
    if (els.loaderDots) {
      var dots = els.loaderDots.children;
      for (var i = 0; i < dots.length; i++) {
        dots[i].classList.toggle('is-done', i < idx);
        dots[i].classList.toggle('is-current', i === idx);
      }
    }
    var frac = (idx + 0.6) / (total + 1);
    updateLoaderSystems(frac, false);
    setLoaderProgress(frac * 100);
    setLoaderAccent(LOADER_ACCENTS[idx % LOADER_ACCENTS.length]);
  }

  function lockLoaderUI() {
    setLoaderAccent(LOADER_ACCENTS[0]);
    if (els.loaderSignal) els.loaderSignal.textContent = 'UPLINK ESTABLISHED';
    if (els.loaderIndex) els.loaderIndex.textContent = 'LOCKED';
    if (els.loaderDots) {
      var dots = els.loaderDots.children;
      for (var i = 0; i < dots.length; i++) {
        dots[i].classList.add('is-done');
        dots[i].classList.remove('is-current');
      }
    }
    updateLoaderSystems(1, true);
    if (els.loaderBar) els.loaderBar.style.width = '100%';
    if (els.loaderPct) els.loaderPct.textContent = '100%';
    if (els.loaderStatus) els.loaderStatus.textContent = LOADER_STATUS[LOADER_STATUS.length - 1];
    if (els.loader) els.loader.classList.add('is-final');
  }

  function fitHelloWord() {
    var word = els.helloWord;
    if (!word || word.classList.contains('is-final')) return;
    word.style.fontSize = '';
    var stage = word.parentElement;
    var avail = stage ? stage.clientWidth : 0;
    if (!avail) return;
    var size = parseFloat(window.getComputedStyle(word).fontSize) || 48;
    var guard = 0;
    while (word.scrollWidth > avail && size > 18 && guard < 24) {
      size *= 0.92;
      word.style.fontSize = size + 'px';
      guard++;
    }
  }

  function finishBoot() {
    if (ui.loader.done) return;
    ui.loader.done = true;
    for (var i = 0; i < ui.loader.timers.length; i++) clearTimeout(ui.loader.timers[i]);
    ui.loader.timers = [];
    lockLoaderUI();
    if (els.loader) {
      els.loader.classList.add('is-done');
      els.loader.setAttribute('aria-hidden', 'true');
      if (prefersReducedMotion()) {
        els.loader.classList.add('is-gone');
      } else {
        setTimeout(function () {
          if (els.loader) els.loader.classList.add('is-gone');
        }, 1000);
      }
    }
    body.classList.remove('is-booting');
    body.classList.add('booted');
    if (!ui.started && els.startBtn) {
      setTimeout(function () {
        if (ui.started || !els.startBtn) return;
        try { els.startBtn.focus({ preventScroll: true }); } catch (err) { els.startBtn.focus(); }
      }, 720);
    }
  }

  function startLoader() {
    var word = els.helloWord;
    var lang = els.helloLang;
    buildLoaderScaffold();
    setLoaderProgress(0);
    if (!word) { finishBoot(); return; }

    if (prefersReducedMotion()) {
      word.dir = 'ltr';
      word.classList.add('is-final');
      word.innerHTML = 'Hello, I&rsquo;m <span class="final-accent">Aryan.</span>';
      word.classList.add('is-in');
      if (lang) { lang.textContent = 'Welcome, explorer'; }
      lockLoaderUI();
      loaderSchedule(finishBoot, 1200);
      return;
    }

    var list = D.greetings;
    var i = 0;

    function showFinal() {
      word.style.fontSize = '';
      word.style.transitionDuration = '';
      word.classList.remove('is-in', 'is-out', 'is-final');
      word.dir = 'ltr';
      word.textContent = 'Hello';
      requestAnimationFrame(function () {
        if (ui.loader.done) return;
        word.style.transitionDuration = '0.3s, 0.4s, 0.42s';
        word.classList.add('is-final');
        word.innerHTML = 'Hello, I&rsquo;m <span class="final-accent">Aryan.</span>';
        word.classList.add('is-in');
        if (lang) {
          lang.classList.remove('is-fading');
          lang.textContent = 'Welcome, explorer';
        }
        lockLoaderUI();
        loaderSchedule(finishBoot, 1300);
      });
    }

    function next() {
      if (i >= list.length) { showFinal(); return; }
      var g = list[i];
      var idx = i;
      i++;

      word.style.transitionDuration = '0.07s, 0.08s, 0.08s';
      word.classList.remove('is-in');
      if (idx > 0) word.classList.add('is-out');
      if (lang) lang.classList.add('is-fading');

      var swapDelay = idx === 0 ? 60 : 70;

      loaderSchedule(function () {
        word.textContent = g.word;
        word.dir = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(g.word) ? 'rtl' : 'ltr';
        if (lang) {
          lang.textContent = g.lang;
          lang.classList.remove('is-fading');
        }
        var si = Math.min(LOADER_STATUS.length - 2, Math.floor((idx / list.length) * (LOADER_STATUS.length - 1)));
        if (si !== ui.loader.lastStatus) {
          ui.loader.lastStatus = si;
          if (els.loaderStatus) els.loaderStatus.textContent = LOADER_STATUS[si];
        }
        setLoaderStep(idx);
        word.style.transitionDuration = '0.08s, 0.1s, 0.12s';
        word.classList.remove('is-out');
        fitHelloWord();
        requestAnimationFrame(function () {
          if (ui.loader.done || word.classList.contains('is-out')) return;
          word.classList.add('is-in');
        });
      }, swapDelay);

      var hold = idx === 0 ? 260 : 140 + idx * 10;
      loaderSchedule(next, swapDelay + hold);
    }

    next();
  }

  /* ───────────── World hooks, prompt, travel ───────────── */

  function syncWorldState() {
    if (!world) return;
    D.stations.forEach(function (st) { world.setStationDone(st.id, !!state.done[st.id]); });
    world.setShards(state.shards);
  }

  function anyOverlayOpen() {
    return ui.dialogOpen || ui.modalOpen || ui.menuOpen || ui.finaleOpen || body.classList.contains('quest-open');
  }

  function refreshPrompt() {
    var near = world && world.isActive() ? world.getNear() : null;
    var show = !!near && !anyOverlayOpen();
    if (els.prompt) els.prompt.classList.toggle('is-visible', show);
    if (near && els.promptText) {
      els.promptText.textContent = near.type === 'guide'
        ? 'Talk to BYTE'
        : ((state.done[near.id] ? 'Revisit ' : 'Unlock ') + near.label);
    }
    if (els.actionLabel) {
      els.actionLabel.textContent = near ? (near.type === 'guide' ? 'TALK' : 'OPEN') : 'INTERACT';
    }
    if (els.actionBtn) els.actionBtn.classList.toggle('is-idle', !near);
  }

  function flashWarp() {
    if (!els.warpFlash) return;
    els.warpFlash.classList.remove('go');
    void els.warpFlash.offsetWidth;
    els.warpFlash.classList.add('go');
  }

  function cancelTravel() { ui.travelTimer = cancelTimer(ui.travelTimer); }
  function cancelFinaleTimer() { ui.finaleTimer = cancelTimer(ui.finaleTimer); }

  function openQuest() {
    if (!ui.started || ui.modalOpen || ui.menuOpen || ui.dialogOpen || ui.finaleOpen) return;
    if (!window.matchMedia || !window.matchMedia('(max-width: 1000px)').matches) return;
    body.classList.add('quest-open');
    if (els.questToggle) els.questToggle.setAttribute('aria-expanded', 'true');
    sfx('open');
    refreshPrompt();
    if (els.questClose) { try { els.questClose.focus({ preventScroll: true }); } catch (err) {} }
  }

  function closeQuest(restoreFocus) {
    if (!body.classList.contains('quest-open')) return;
    var wasInside = !!(els.questPanel && document.activeElement && els.questPanel.contains(document.activeElement));
    body.classList.remove('quest-open');
    if (els.questToggle) els.questToggle.setAttribute('aria-expanded', 'false');
    refreshPrompt();
    if (restoreFocus !== false && wasInside && els.questToggle) {
      try { els.questToggle.focus({ preventScroll: true }); } catch (err) {}
    }
  }

  function travelAndOpen(id) {
    var st = stationById[id];
    if (!st || !ui.started) return;
    cancelTravel();
    cancelFinaleTimer();
    if (ui.dialogOpen) closeDialog(true);
    if (ui.modalOpen) closeModal({ suppressFinale: true, silent: true });
    if (ui.menuOpen) closeMenu(true);
    if (body.classList.contains('quest-open')) closeQuest(false);
    sfx('warp');
    flashWarp();
    if (world) {
      if (!world.isActive()) world.setActive(true);
      world.warpToStation(id);
      world.refreshNear();
    }
    ui.travelTimer = setTimeout(function () {
      ui.travelTimer = null;
      if (!ui.started || anyOverlayOpen()) return;
      openStation(id);
    }, 480);
  }

  function travelToGuide() {
    if (!ui.started) return;
    cancelTravel();
    cancelFinaleTimer();
    if (ui.dialogOpen) closeDialog(true);
    if (ui.modalOpen) closeModal({ suppressFinale: true, silent: true });
    if (ui.menuOpen) closeMenu(true);
    if (body.classList.contains('quest-open')) closeQuest(false);
    sfx('warp');
    flashWarp();
    if (world) {
      if (!world.isActive()) world.setActive(true);
      world.warpToGuide();
      world.refreshNear();
    }
    ui.travelTimer = setTimeout(function () {
      ui.travelTimer = null;
      if (!ui.started || anyOverlayOpen()) return;
      openGuideDialog(false);
    }, 480);
  }

  function handleLabelClick(type, id) {
    if (!ui.started || anyOverlayOpen()) return;
    sfx('click');
    if (type === 'guide') { travelToGuide(); return; }
    var near = world ? world.getNear() : null;
    if (near && near.type === 'station' && near.id === id) {
      cancelTravel();
      openStation(id);
      return;
    }
    travelAndOpen(id);
  }

  function handleInteract(target) {
    if (!ui.started || anyOverlayOpen()) return;
    if (!target) { sfx('deny'); return; }
    if (target.type === 'station') {
      sfx('interact');
      openStation(target.id);
    } else if (target.type === 'guide') {
      sfx('interact');
      openGuideDialog(false);
    }
  }

  function handleShard(id) {
    if (state.shards[id]) return;
    var shard = null;
    for (var i = 0; i < D.shards.length; i++) if (D.shards[i].id === id) shard = D.shards[i];
    if (!shard) return;
    var oldLevel = levelInfo(totalXp()).level;
    state.shards[id] = true;
    saveState();
    updateHud();
    replayAnim(els.shardChip, 'bump');
    sfx('shard');
    toast('DATA SHARD FOUND', shard.name + ' · +' + D.shardXp + ' XP', 'shard', '#ffbf5a');
    if (levelInfo(totalXp()).level > oldLevel) notifyLevelUp(760);
    if (shardCount() === D.shards.length) {
      setTimeout(function () {
        toast('SHARD HUNTER', 'All ' + D.shards.length + ' data shards recovered', 'trophy', '#ffbf5a', 4600);
      }, 900);
    }
  }

  function initWorld() {
    if (!window.AQWorld) { world = null; return; }
    try {
      world = window.AQWorld.init({
        onNear: function () { refreshPrompt(); },
        onInteract: handleInteract,
        onShard: handleShard,
        onLabelClick: handleLabelClick
      });
    } catch (err) {
      if (window.console && console.error) console.error('World failed to initialise:', err);
      world = null;
    }
    syncWorldState();
    refreshPrompt();
  }

  /* ───────────── Audio control ───────────── */

  function startAudio() {
    if (!window.AQAudio) return;
    window.AQAudio.init();
    window.AQAudio.setEnabled(!!state.sound);
    if (state.sound) window.AQAudio.startMusic();
  }

  function setSound(on) {
    var next = !!on;
    if (!window.AQAudio) {
      state.sound = next;
      saveState();
      syncSoundUI();
      return;
    }
    if (!next) window.AQAudio.sfx('click');
    state.sound = next;
    window.AQAudio.init();
    window.AQAudio.setEnabled(next);
    if (next) {
      window.AQAudio.sfx('click');
      if (ui.started) window.AQAudio.startMusic();
    } else {
      window.AQAudio.stopMusic();
    }
    saveState();
    syncSoundUI();
  }

  function toggleSound() { setSound(!state.sound); }

  /* ───────────── Guide dialog (typewriter) ───────────── */

  function showDialogLine() {
    var d = ui.dialog;
    var line = String(d.lines[d.index] || '');
    if (els.dialogCount) els.dialogCount.textContent = (d.index + 1) + ' / ' + d.lines.length;
    if (!els.dialogText) return;
    if (d.timer) { clearInterval(d.timer); d.timer = null; }
    d.typing = true;
    if (els.dialog) els.dialog.classList.add('is-typing');

    var chars = line.split('');
    var pos = 0;
    var textNode = document.createTextNode('');
    var caret = document.createElement('span');
    caret.className = 'caret';
    els.dialogText.innerHTML = '';
    els.dialogText.appendChild(textNode);
    els.dialogText.appendChild(caret);
    els.dialogText.setAttribute('aria-label', line);

    if (!chars.length) { finishDialogTyping(); return; }

    d.timer = setInterval(function () {
      if (!ui.dialogOpen) {
        clearInterval(d.timer);
        d.timer = null;
        return;
      }
      pos += 1;
      textNode.nodeValue = chars.slice(0, pos).join('');
      if (pos % 4 === 0) sfx('dialog');
      if (pos >= chars.length) finishDialogTyping();
    }, 14);
  }

  function finishDialogTyping() {
    var d = ui.dialog;
    if (d.timer) { clearInterval(d.timer); d.timer = null; }
    d.typing = false;
    if (els.dialog) els.dialog.classList.remove('is-typing');
    if (els.dialogText) els.dialogText.textContent = String(d.lines[d.index] || '');
  }

  function openDialog(lines, opts) {
    if (ui.dialogOpen || !ui.started) return;
    if (!lines || !lines.length) return;
    if (ui.modalOpen || ui.menuOpen || ui.finaleOpen || body.classList.contains('quest-open')) return;
    opts = opts || {};
    ui.dialog.lines = lines.slice();
    ui.dialog.index = 0;
    ui.dialog.opts = opts;
    ui.dialogOpen = true;
    ui.dialog.openedAt = Date.now();
    body.classList.add('dialog-open');
    if (els.dialog) {
      els.dialog.classList.add('is-open');
      els.dialog.setAttribute('aria-hidden', 'false');
    }
    refreshPrompt();
    showDialogLine();
  }

  function advanceDialog() {
    if (!ui.dialogOpen) return;
    var d = ui.dialog;
    if (d.typing) { finishDialogTyping(); return; }
    if (d.index < d.lines.length - 1) {
      d.index += 1;
      sfx('dialog');
      showDialogLine();
    } else {
      closeDialog();
    }
  }

  function closeDialog(silent) {
    if (!ui.dialogOpen) return;
    var d = ui.dialog;
    if (d.timer) { clearInterval(d.timer); d.timer = null; }
    d.typing = false;
    var wasIntro = !!(d.opts && d.opts.intro);
    d.opts = {};
    ui.dialogOpen = false;
    body.classList.remove('dialog-open');
    if (els.dialog) {
      els.dialog.classList.remove('is-open', 'is-typing');
      els.dialog.setAttribute('aria-hidden', 'true');
    }
    if (!silent) sfx('close');
    if (wasIntro && !state.guideSeen) {
      state.guideSeen = true;
      saveState();
      if (!silent) toast('GUIDE ONLINE', 'BYTE is around whenever you need a hint', 'bot', '#5ce1e6');
    }
    refreshPrompt();
  }

  function openGuideDialog(forceIntro) {
    if (anyOverlayOpen() || !ui.started) return;
    var isIntro = !!forceIntro || !state.guideSeen;
    var lines;
    if (isIntro) {
      lines = D.guide.intro.slice();
    } else {
      var a = ui.ambientIndex % AMBIENT_LINES.length;
      ui.ambientIndex += 2;
      lines = [AMBIENT_LINES[a], AMBIENT_LINES[(a + 1) % AMBIENT_LINES.length]];
    }
    openDialog(lines, { intro: isIntro });
  }

  function scheduleIntro(delay) {
    cancelTimer(ui.introTimer);
    ui.introTimer = setTimeout(function tryIntro() {
      ui.introTimer = null;
      if (!ui.started || state.guideSeen || ui.dialogOpen) return;
      if (anyOverlayOpen()) { ui.introTimer = setTimeout(tryIntro, 1100); return; }
      openGuideDialog(true);
    }, delay == null ? 1500 : delay);
  }

  /* ───────────── Start flow ───────────── */

  function startGame() {
    if (ui.started) return;
    finishBoot();
    ui.started = true;
    startAudio();
    sfx('interact');
    body.classList.remove('is-booting');
    body.classList.add('booted', 'state-started');
    if (els.startScreen) els.startScreen.setAttribute('aria-hidden', 'true');
    if (els.startBtn) { try { els.startBtn.blur(); } catch (err) {} }
    if (world) {
      world.setActive(true);
      world.refreshNear();
    }
    refreshPrompt();
    setTimeout(function () { flashWarp(); sfx('warp'); }, 140);
    setTimeout(function () {
      var sub = world && world.getMode && world.getMode() === 'three'
        ? 'WASD / arrows to fly · E to interact · M for menu'
        : 'Lite mode active — use the quest log to open chapters';
      toast('WELCOME TO ORBIT-7', sub, 'compass', '#c9f85a', 5200);
    }, 720);
    if (!prefersReducedMotion()) scheduleIntro(1700);
  }

  /* ───────────── Station content renderers ───────────── */

  function renderAbout() {
    var a = D.about;
    var traits = (a.traits || []).map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('');
    var stats = (a.stats || []).map(function (s) {
      var v = clamp(Number(s.value) || 0, 0, 100);
      return '<div class="stat-row">' +
        '<div class="stat-head"><span>' + esc(s.label) + '</span><b>' + v + '</b></div>' +
        '<div class="stat-bar"><span style="width:' + v + '%"></span></div>' +
        '</div>';
    }).join('');
    var now = (a.now || []).map(function (line) {
      var cut = line.indexOf(' — ');
      var label = cut > -1 ? line.slice(0, cut) : 'Right now';
      var text = cut > -1 ? line.slice(cut + 3) : line;
      return '<div class="now-item"><small>' + esc(label) + '</small><p>' + esc(text) + '</p></div>';
    }).join('');

    return '<div class="about-grid">' +
      '<aside class="profile-card">' +
        '<canvas class="about-avatar" width="440" height="520" role="img" aria-label="Pixel-art portrait of Aryan"></canvas>' +
        '<div class="profile-meta">' +
          '<p class="m-label">PLAYER PROFILE</p>' +
          '<h3>' + esc(a.heading) + '</h3>' +
          '<p>' + esc(a.role) + '</p>' +
          '<p>' + esc(a.location) + '</p>' +
          '<span class="status-pill"><i class="live-dot"></i>' + esc(a.status) + '</span>' +
        '</div>' +
      '</aside>' +
      '<div class="profile-main">' +
        '<p class="m-lead">' + esc((a.bio || [])[0] || '') + '</p>' +
        (a.bio || []).slice(1).map(function (p) { return '<p class="m-copy">' + esc(p) + '</p>'; }).join('') +
        '<p class="m-label" style="margin:18px 0 10px">TRAITS</p>' +
        '<div class="chip-row" style="margin-bottom:22px">' + traits + '</div>' +
        '<p class="m-label" style="margin-bottom:11px">PLAYER STATS</p>' +
        '<div class="stat-grid">' + stats + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="now-strip">' + now + '</div>';
  }

  function skillPanelHTML(group) {
    var skills = (group.skills || []).map(function (sk) {
      var lvl = clamp(Number(sk.level) || 0, 0, 5);
      var pips = '';
      for (var i = 1; i <= 5; i++) pips += '<i' + (i <= lvl ? ' class="on"' : '') + '></i>';
      return '<article class="skill-card" aria-label="' + esc(sk.name) + ', level ' + lvl + ' of 5">' +
        '<div class="skill-card-top"><b>' + esc(sk.name) + '</b><em>LV ' + lvl + ' / 5</em></div>' +
        '<div class="skill-pips" aria-hidden="true">' + pips + '</div>' +
        '<p>' + esc(sk.note) + '</p>' +
        '</article>';
    }).join('');
    return '<div class="skill-panel-head">' +
        '<div><h3>' + esc(group.name) + '</h3><p>' + esc(group.blurb) + '</p></div>' +
        '<span class="skill-count">' + (group.skills || []).length + ' skills</span>' +
      '</div>' +
      '<div class="skill-grid">' + skills + '</div>';
  }

  function renderSkills() {
    var s = D.skills;
    var groups = s.groups || [];
    var first = groups[0];
    var tabs = groups.map(function (g, i) {
      return '<button class="skill-tab' + (i === 0 ? ' is-active' : '') + '" type="button" role="tab"' +
        ' id="skillTab-' + esc(g.id) + '" data-skill-group="' + esc(g.id) + '"' +
        ' aria-selected="' + (i === 0 ? 'true' : 'false') + '" aria-controls="skillPanel"' +
        ' style="--tab-color:' + esc(g.color) + '">' + icon(g.icon) + '<span>' + esc(g.name) + '</span></button>';
    }).join('');
    var leveling = (s.leveling || []).map(function (l) { return '<span class="chip">' + esc(l) + '</span>'; }).join('');
    return '<p class="m-copy m-intro">' + esc(s.intro) + '</p>' +
      '<div class="skill-tabs" role="tablist" aria-label="Skill groups">' + tabs + '</div>' +
      '<div class="skill-panel" id="skillPanel" role="tabpanel" data-skill-panel' +
        ' aria-labelledby="skillTab-' + esc(first ? first.id : '') + '" style="--accent:' + esc(first ? first.color : '#5ce1e6') + '">' +
        (first ? skillPanelHTML(first) : '') +
      '</div>' +
      '<div class="leveling-row"><span class="m-label">LEVELING UP</span>' + leveling + '</div>';
  }

  function projectCardHTML(p, idx) {
    var num = (idx + 1 < 10 ? '0' : '') + (idx + 1);
    var tags = (p.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
    return '<button class="project-card" type="button" data-project="' + esc(p.id) + '"' +
      ' style="--c1:' + esc(p.accent) + ';--c2:' + esc(p.accent2) + '" aria-label="Open case study: ' + esc(p.title) + '">' +
      '<span class="proj-cover">' +
        '<span class="cover-chip">' + esc(p.coverTag) + '</span>' +
        '<span class="cover-num" aria-hidden="true">' + num + '</span>' +
        '<span class="cover-window" aria-hidden="true">' +
          '<span class="cover-bar"><i></i><i></i><i></i></span>' +
          '<span class="cover-screen">' +
            '<span class="cover-icon">' + icon(p.icon) + '</span>' +
            '<span class="cover-lines"><span></span><span></span><span></span></span>' +
          '</span>' +
        '</span>' +
      '</span>' +
      '<span class="proj-body">' +
        '<span class="proj-meta"><span>' + esc(p.status) + '</span><span class="year">' + esc(p.year) + '</span></span>' +
        '<h3>' + esc(p.title) + '</h3>' +
        '<span class="proj-tagline">' + esc(p.tagline) + '</span>' +
        '<span class="proj-tags">' + tags + '</span>' +
        '<span class="proj-more">View case study ' + icon('arrow-right') + '</span>' +
      '</span>' +
      '</button>';
  }

  function renderProjects() {
    var st = stationById.projects;
    var accent = st ? st.accent : '#ffbf5a';
    var total = D.projects.length;
    var cards = D.projects.map(projectCardHTML).join('');
    return '<div class="projects-head">' +
        '<div><p class="m-lead" style="margin-bottom:0">Every build started as a question worth answering. Pick a project to open its case study.</p></div>' +
        '<span class="count-badge" style="--accent:' + esc(accent) + '">' + (total < 10 ? '0' : '') + total + ' BUILDS</span>' +
      '</div>' +
      '<div class="project-grid">' + cards + '</div>';
  }

  function caseStudyHTML(projectId) {
    var p = projectById[projectId];
    if (!p) return '';
    var idx = -1;
    D.projects.forEach(function (x, i) { if (x.id === p.id) idx = i; });
    var total = D.projects.length;
    var prev = D.projects[(idx - 1 + total) % total];
    var next = D.projects[(idx + 1) % total];
    var vars = '--c1:' + esc(p.accent) + ';--c2:' + esc(p.accent2) + ';--accent:' + esc(p.accent);
    var approach = (p.approach || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    var impact = (p.impact || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    var stats = (p.stats || []).map(function (s) {
      return '<div class="case-stat"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
    }).join('');
    var tech = (p.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
    var num = (idx + 1 < 10 ? '0' : '') + (idx + 1);

    return '<div class="case-study" style="' + vars + '">' +
      '<button class="case-back" type="button" data-case-back>' + icon('arrow-left') + 'Back to all projects</button>' +
      '<div class="case-hero">' +
        '<div class="case-hero-top">' +
          '<span class="case-hero-icon">' + icon(p.icon) + '</span>' +
          '<span class="count-badge" style="--accent:' + esc(p.accent) + '">CASE ' + num + ' / ' + ((total < 10 ? '0' : '') + total) + '</span>' +
        '</div>' +
        '<div class="case-hero-copy">' +
          '<small>' + esc(p.status) + ' · ' + esc(p.year) + '</small>' +
          '<h3>' + esc(p.title) + '</h3>' +
          '<p>' + esc(p.tagline) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="case-meta">' +
        '<div><span>Role</span><b>' + esc(p.role) + '</b></div>' +
        '<div><span>Year</span><b>' + esc(p.year) + '</b></div>' +
        '<div><span>Status</span><b>' + esc(p.status) + '</b></div>' +
      '</div>' +
      '<div class="case-grid">' +
        '<div class="case-main">' +
          '<section class="case-section"><h4 class="case-section-title">Overview</h4><p>' + esc(p.overview) + '</p></section>' +
          '<section class="case-section"><h4 class="case-section-title">The Mission</h4><p>' + esc(p.mission) + '</p></section>' +
          '<section class="case-section"><h4 class="case-section-title">The Build</h4><ul class="check-list">' + approach + '</ul></section>' +
          '<section class="case-section"><h4 class="case-section-title">The Impact</h4><ul class="check-list">' + impact + '</ul></section>' +
        '</div>' +
        '<aside class="case-side">' +
          '<div class="case-stats">' + stats + '</div>' +
          '<div class="case-tech"><p class="m-label">STACK</p><div class="chip-row">' + tech + '</div></div>' +
        '</aside>' +
      '</div>' +
      '<div class="case-foot-nav">' +
        '<button class="case-nav-btn" type="button" data-project-nav="prev" aria-label="Previous project: ' + esc(prev.title) + '">' +
          icon('arrow-left') + esc(prev.title) +
        '</button>' +
        '<button class="case-nav-btn next" type="button" data-project-nav="next" aria-label="Next project: ' + esc(next.title) + '">' +
          esc(next.title) + icon('arrow-right') +
        '</button>' +
      '</div>' +
    '</div>';
  }

  function renderExperience() {
    var e = D.experience;
    var entries = (e.entries || []).map(function (it) {
      var bullets = (it.bullets || []).map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('');
      var tags = (it.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
      return '<article class="timeline-item' + (it.current ? ' is-current' : '') + '">' +
        '<span class="timeline-marker" aria-hidden="true">' + icon(it.icon || 'flag') + '</span>' +
        '<div class="timeline-card">' +
          '<div class="timeline-top">' +
            '<span class="timeline-period">' + esc(it.period) + '</span>' +
            (it.current ? '<span class="current-pill"><i class="live-dot"></i>CURRENT</span>' : '') +
          '</div>' +
          '<h3>' + esc(it.title) + '</h3>' +
          '<p class="timeline-org">' + esc(it.org) + '</p>' +
          '<p class="timeline-summary">' + esc(it.summary) + '</p>' +
          '<ul class="check-list">' + bullets + '</ul>' +
          '<div class="proj-tags" style="margin-top:0">' + tags + '</div>' +
        '</div>' +
      '</article>';
    }).join('');
    var extras = (e.extras || []).map(function (x) {
      return '<div class="extra">' +
        '<div class="extra-icon">' + icon(x.icon || 'star') + '</div>' +
        '<div><b>' + esc(x.title) + '</b><span>' + esc(x.note) + '</span></div>' +
      '</div>';
    }).join('');
    return '<p class="m-copy m-intro">' + esc(e.intro) + '</p>' +
      '<div class="xp-layout">' +
        '<div class="timeline">' + entries + '</div>' +
        '<aside class="xp-side">' +
          '<div class="xp-side-card"><p class="m-label">SIDE QUESTS</p>' + extras + '</div>' +
          '<div class="xp-side-note">' +
            '<p>Want the full story, a r&eacute;sum&eacute; or just to say hi? The portal is always open.</p>' +
            '<button class="btn btn-primary btn-sm" type="button" data-goto-station="contact">Open the portal ' + icon('arrow-right') + '</button>' +
          '</div>' +
        '</aside>' +
      '</div>';
  }

  function contactFormHTML() {
    return '<form class="contact-form" data-contact-form novalidate>' +
      '<div class="form-head">' + icon('terminal') + '<span>NEW TRANSMISSION</span></div>' +
      '<div class="field" data-field="name">' +
        '<label for="cfName">Your name</label>' +
        '<input id="cfName" name="name" type="text" placeholder="Ada Lovelace" autocomplete="name" maxlength="80">' +
        '<span class="field-error" id="cfNameErr">Please tell me your name.</span>' +
      '</div>' +
      '<div class="field" data-field="email">' +
        '<label for="cfEmail">Email address</label>' +
        '<input id="cfEmail" name="email" type="email" placeholder="ada@example.com" autocomplete="email" maxlength="120" inputmode="email">' +
        '<span class="field-error" id="cfEmailErr">That email address doesn\u2019t look right.</span>' +
      '</div>' +
      '<div class="field" data-field="message">' +
        '<label for="cfMessage">Message</label>' +
        '<textarea id="cfMessage" name="message" rows="4" placeholder="Tell me about the role, project or wild idea&hellip;" maxlength="2000"></textarea>' +
        '<span class="field-error" id="cfMessageErr">A few more words would help &mdash; at least 10 characters.</span>' +
      '</div>' +
      '<button class="btn btn-primary form-submit" type="submit">' + icon('send') + '<span>Send transmission</span></button>' +
      '<p class="form-note">Opens your email app with everything pre-filled. Nothing leaves this page.</p>' +
    '</form>';
  }

  function renderContact() {
    var c = D.contact;
    var email = (D.contacts && D.contacts.email) || '';
    var socials = (c.socials || []).map(function (s) {
      return '<a class="contact-method" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="cm-icon">' + icon(s.icon || 'arrow-right') + '</span>' +
        '<span class="cm-text"><small>' + esc(s.label) + '</small><b>' + esc(s.handle) + '</b></span>' +
        '<span class="cm-action"><em>OPEN</em>' + icon('arrow-right') + '</span>' +
      '</a>';
    }).join('');
    return '<div class="contact-grid">' +
      '<div class="contact-info">' +
        '<p class="m-label">DIRECT CHANNEL</p>' +
        '<h3 class="contact-heading">' + esc(c.heading) + '</h3>' +
        '<p class="m-copy">' + esc(c.copy) + '</p>' +
        '<div class="contact-availability">' +
          '<span><i class="live-dot"></i> ' + esc(c.availability) + '</span>' +
          '<span class="dot-sep">&bull;</span>' +
          '<span class="muted-part">' + esc(c.responseTime) + '</span>' +
        '</div>' +
        '<div class="contact-methods">' +
          '<button class="contact-method" type="button" data-copy-email>' +
            '<span class="cm-icon">' + icon('mail') + '</span>' +
            '<span class="cm-text"><small>Email</small><b>' + esc(email) + '</b></span>' +
            '<span class="cm-action"><em data-copy-label>COPY</em>' + icon('copy') + '</span>' +
          '</button>' +
          socials +
        '</div>' +
      '</div>' +
      contactFormHTML() +
    '</div>';
  }

  function contactSuccessHTML(name, email) {
    var target = (D.contacts && D.contacts.email) || '';
    return '<div class="form-success">' +
      '<span class="form-success-icon">' + icon('check') + '</span>' +
      '<h3>Transmission ready!</h3>' +
      '<p>Thanks, ' + esc(name) + '. Your email app should open with the message pre-filled. If it didn\u2019t, write to <b>' + esc(target) + '</b> directly.</p>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-form-reset>Write another</button>' +
    '</div>';
  }

  /* ───────────── Content modal ───────────── */

  function renderModalHeader(st) {
    if (els.contentModal) {
      els.contentModal.style.setProperty('--accent', st.accent);
      els.contentModal.style.setProperty('--accent-rgb', hexToRgb(st.accent));
    }
    if (els.modalCode) {
      els.modalCode.textContent = 'STATION_' + st.num + ' // ' + String(st.place).toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    }
    if (els.modalKicker) els.modalKicker.textContent = 'Chapter ' + st.num + ' \u00B7 ' + st.place;
    if (els.modalTitle) els.modalTitle.textContent = STATION_TITLES[st.id] || st.label;
    if (els.modalIcon) els.modalIcon.innerHTML = icon(st.icon);
  }

  function setEarnedBadge(st, firstTime) {
    if (!els.modalEarned) return;
    els.modalEarned.innerHTML = firstTime
      ? icon('star') + ' +' + st.xp + ' XP earned'
      : icon('check') + ' Completed';
  }

  function renderModalBody(id) {
    if (!els.modalBody) return;
    var html = '';
    if (id === 'about') html = renderAbout();
    else if (id === 'skills') html = renderSkills();
    else if (id === 'projects') html = renderProjects();
    else if (id === 'experience') html = renderExperience();
    else if (id === 'contact') html = renderContact();
    els.modalBody.innerHTML = html;
    els.modalBody.scrollTop = 0;
    if (id === 'about') {
      var cv = els.modalBody.querySelector('.about-avatar');
      if (cv) drawPilotAvatar(cv);
    }
  }

  function updateModalNextLabel() {
    if (!els.modalNextLabel) return;
    els.modalNextLabel.textContent = allChaptersDone() ? 'Finish the quest' : 'Next chapter';
  }

  function openStation(id, opts) {
    var st = stationById[id];
    if (!st) return;
    opts = opts || {};
    cancelFinaleTimer();
    cancelTravel();
    if (ui.dialogOpen) closeDialog(true);
    if (ui.menuOpen) closeMenu(true);
    if (body.classList.contains('quest-open')) closeQuest(false);

    var firstTime = !state.done[id];
    var oldLevel = levelInfo(totalXp()).level;
    if (firstTime) {
      state.done[id] = true;
      if (world) world.setStationDone(id, true);
      saveState();
    }

    var wasOpen = ui.modalOpen;
    if (!wasOpen) {
      var active = document.activeElement;
      ui.modalOpenRef = active && active !== body && active !== document.documentElement ? active : null;
    }

    ui.modalStation = id;
    ui.modalView = { view: 'list' };
    renderModalHeader(st);
    setEarnedBadge(st, firstTime);
    renderModalBody(id);
    updateModalNextLabel();

    if (!wasOpen) {
      ui.modalOpen = true;
      body.classList.add('modal-open');
      if (els.contentModal) {
        els.contentModal.classList.add('is-open');
        els.contentModal.setAttribute('aria-hidden', 'false');
      }
    }
    if (els.modalBody) {
      try { els.modalBody.focus({ preventScroll: true }); } catch (err) { try { els.modalBody.focus(); } catch (e2) {} }
    }
    refreshPrompt();

    if (firstTime) {
      updateAllUI();
      sfx('success');
      toast('CHAPTER ' + st.num + ' CLEARED', st.label + ' \u00B7 +' + st.xp + ' XP', 'check', st.accent);
      var newLevel = levelInfo(totalXp()).level;
      if (newLevel > oldLevel) notifyLevelUp(850);
    } else if (!opts.silentOpen) {
      sfx('open');
    }
  }

  function closeModal(opts) {
    opts = opts || {};
    if (!ui.modalOpen) return;
    ui.modalOpen = false;
    ui.modalStation = null;
    ui.modalView = null;
    body.classList.remove('modal-open');
    if (els.contentModal) {
      els.contentModal.classList.remove('is-open');
      els.contentModal.setAttribute('aria-hidden', 'true');
    }
    if (!opts.silent) sfx('close');

    var ref = ui.modalOpenRef;
    ui.modalOpenRef = null;
    if (ref && document.contains(ref) && ref.getClientRects().length) {
      try { ref.focus({ preventScroll: true }); } catch (err) {}
    }
    refreshPrompt();
    if (world) world.refreshNear();

    if (!opts.suppressFinale) {
      cancelFinaleTimer();
      ui.finaleTimer = setTimeout(function () {
        ui.finaleTimer = null;
        if (!ui.started || anyOverlayOpen()) return;
        if (allChaptersDone() && !state.finaleSeen) showFinale();
      }, 340);
    }
  }

  function onModalNext() {
    if (!ui.modalOpen || !ui.modalStation) return;
    if (allChaptersDone()) {
      sfx('click');
      closeModal();
      return;
    }
    var order = D.stationOrder;
    var idx = order.indexOf(ui.modalStation);
    var nextId = order[(idx + 1) % order.length];
    sfx('click');
    openStation(nextId);
  }

  function activateSkillGroup(groupId, focusTab) {
    var s = D.skills || {};
    var group = null;
    (s.groups || []).forEach(function (g) { if (g.id === groupId) group = g; });
    if (!group || !els.modalBody) return;
    var tabs = els.modalBody.querySelectorAll('.skill-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-skill-group') === groupId;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && focusTab) { try { tabs[i].focus(); } catch (err) {} }
    }
    var panel = els.modalBody.querySelector('[data-skill-panel]');
    if (panel) {
      panel.style.setProperty('--accent', group.color);
      panel.setAttribute('aria-labelledby', 'skillTab-' + group.id);
      panel.innerHTML = skillPanelHTML(group);
    }
    sfx('click');
  }

  function openCaseStudy(projectId, quiet) {
    if (!projectById[projectId] || !els.modalBody) return;
    ui.modalView = { view: 'case', projectId: projectId };
    els.modalBody.innerHTML = caseStudyHTML(projectId);
    els.modalBody.scrollTop = 0;
    if (!quiet) sfx('open');
    var back = els.modalBody.querySelector('.case-back');
    if (back) { try { back.focus({ preventScroll: true }); } catch (err) {} }
  }

  function openProjectsList() {
    if (!els.modalBody) return;
    ui.modalView = { view: 'list' };
    els.modalBody.innerHTML = renderProjects();
    els.modalBody.scrollTop = 0;
    try { els.modalBody.focus({ preventScroll: true }); } catch (err) {}
  }

  function cycleProject(step) {
    if (!ui.modalView || ui.modalView.view !== 'case') return;
    var idx = -1;
    D.projects.forEach(function (p, i) { if (p.id === ui.modalView.projectId) idx = i; });
    if (idx < 0) return;
    var total = D.projects.length;
    var next = D.projects[(idx + step + total) % total];
    sfx('click');
    openCaseStudy(next.id, true);
  }

  /* ───────────── Contact: validation, mailto, copy ───────────── */

  function setFieldError(field, message) {
    if (!field) return;
    field.classList.add('has-error');
    var err = field.querySelector('.field-error');
    if (err && message) err.textContent = message;
  }

  function clearFieldError(field) {
    if (field) field.classList.remove('has-error');
  }

  function handleContactSubmit(form, e) {
    if (e) e.preventDefault();
    if (!form) return;
    var nameInput = form.querySelector('[name="name"]');
    var emailInput = form.querySelector('[name="email"]');
    var msgInput = form.querySelector('[name="message"]');
    var name = nameInput ? nameInput.value.trim() : '';
    var email = emailInput ? emailInput.value.trim() : '';
    var message = msgInput ? msgInput.value.trim() : '';

    var nameField = form.querySelector('[data-field="name"]');
    var emailField = form.querySelector('[data-field="email"]');
    var msgField = form.querySelector('[data-field="message"]');
    var bad = [];

    if (name.length < 2) {
      setFieldError(nameField, 'Please tell me your name (2+ characters).');
      bad.push(nameInput);
    } else clearFieldError(nameField);

    var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    if (!emailOk) {
      setFieldError(emailField, email ? 'That email address doesn\u2019t look right.' : 'An email address is needed so Aryan can reply.');
      bad.push(emailInput);
    } else clearFieldError(emailField);

    if (message.length < 10) {
      setFieldError(msgField, message ? 'A few more words would help \u2014 at least 10 characters.' : 'Please add a short message.');
      bad.push(msgInput);
    } else clearFieldError(msgField);

    if (bad.length) {
      sfx('error');
      if (bad[0]) { try { bad[0].focus(); } catch (err) {} }
      return;
    }

    var to = (D.contacts && D.contacts.email) || '';
    var subject = 'Career Quest transmission from ' + name;
    var body = message + '\n\n\u2014 ' + name + '\n' + email;
    var mailto = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);

    var holder = document.createElement('div');
    holder.innerHTML = contactSuccessHTML(name, email);
    var node = holder.firstElementChild;
    form.innerHTML = '';
    if (node) form.appendChild(node);

    sfx('transmit');
    toast('SIGNAL READY', 'Opening your email app with the transmission pre-filled', 'send', '#b39bff');
    try { window.location.href = mailto; } catch (err) {}
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = !!(document.execCommand && document.execCommand('copy'));
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function copyEmail() {
    var email = (D.contacts && D.contacts.email) || '';
    if (!email) return;
    var finish = function (ok) {
      if (ok) {
        sfx('click');
        toast('EMAIL COPIED', email + ' is on your clipboard', 'copy', '#b39bff');
        var label = els.modalBody && els.modalBody.querySelector('[data-copy-label]');
        if (label) {
          label.textContent = 'COPIED';
          setTimeout(function () {
            if (label && document.contains(label)) label.textContent = 'COPY';
          }, 1700);
        }
      } else {
        sfx('error');
        toast('COPY FAILED', 'Select the address and copy it manually: ' + email, 'info', '#ffbf5a', 4600);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(email).then(function () { finish(true); }, function () { finish(legacyCopy(email)); });
    } else {
      finish(legacyCopy(email));
    }
  }

  /* ───────────── Mission menu + reset ───────────── */

  function resetResetButton() {
    ui.resetArmed = false;
    ui.resetTimer = cancelTimer(ui.resetTimer);
    if (els.resetBtn) {
      els.resetBtn.textContent = 'Reset save';
      els.resetBtn.style.color = '';
      els.resetBtn.style.borderColor = '';
    }
  }

  function openMenu() {
    if (!ui.started || ui.menuOpen || ui.modalOpen || ui.dialogOpen || ui.finaleOpen) return;
    if (body.classList.contains('quest-open')) closeQuest(false);
    cancelFinaleTimer();
    cancelTravel();
    ui.menuOpen = true;
    var active = document.activeElement;
    ui.menuReturnFocus = active && active !== body && active !== document.documentElement ? active : null;
    body.classList.add('menu-open');
    if (els.menuLayer) {
      els.menuLayer.classList.add('is-open');
      els.menuLayer.setAttribute('aria-hidden', 'false');
    }
    resetResetButton();
    updateQuests();
    syncSoundUI();
    sfx('open');
    refreshPrompt();
    if (els.menuClose) { try { els.menuClose.focus({ preventScroll: true }); } catch (err) {} }
  }

  function closeMenu(silent) {
    if (!ui.menuOpen) return;
    ui.menuOpen = false;
    body.classList.remove('menu-open');
    if (els.menuLayer) {
      els.menuLayer.classList.remove('is-open');
      els.menuLayer.setAttribute('aria-hidden', 'true');
    }
    resetResetButton();
    if (!silent) sfx('close');
    var ref = ui.menuReturnFocus;
    ui.menuReturnFocus = null;
    if (!silent && ref && document.contains(ref) && ref.getClientRects().length) {
      try { ref.focus({ preventScroll: true }); } catch (err) {}
    }
    refreshPrompt();
    if (world) world.refreshNear();
  }

  function armReset() {
    ui.resetArmed = true;
    if (els.resetBtn) {
      els.resetBtn.textContent = 'Click again to confirm';
      els.resetBtn.style.color = '#ff8b9b';
      els.resetBtn.style.borderColor = 'rgba(255, 93, 115, 0.45)';
    }
    sfx('click');
    toast('RESET PROGRESS?', 'Click the button again within 4 seconds to wipe chapters, shards and XP', 'reset', '#ffbf5a');
    ui.resetTimer = cancelTimer(ui.resetTimer);
    ui.resetTimer = setTimeout(resetResetButton, 4200);
  }

  function doReset() {
    var keepSound = state.sound;
    state = emptyState();
    state.sound = keepSound;
    clearSave();
    cancelTravel();
    cancelFinaleTimer();
    ui.ambientIndex = 0;
    if (world) {
      syncWorldState();
      world.warpTo(0, 1.95);
      world.refreshNear();
    }
    resetResetButton();
    updateAllUI();
    sfx('click');
    toast('PROGRESS RESET', 'Chapters, shards and XP are back to zero', 'reset', '#ffbf5a');
  }

  function handleResetClick() {
    if (!ui.resetArmed) { armReset(); return; }
    doReset();
  }

  /* ───────────── Finale ───────────── */

  function buildFinale() {
    var xp = totalXp();
    var info = levelInfo(xp);
    var sc = shardCount();
    if (els.finaleStats) {
      els.finaleStats.innerHTML =
        '<div><b>' + doneCount() + '/' + D.stations.length + '</b><span>Chapters cleared</span></div>' +
        '<div><b>' + sc + '/' + D.shards.length + '</b><span>Data shards found</span></div>' +
        '<div><b>' + xp + '</b><span>Total XP earned</span></div>';
    }
    if (els.finaleBadges) {
      var shardEarned = sc === D.shards.length;
      var legendEarned = info.level >= D.levels.length;
      var top = D.levels[D.levels.length - 1];
      els.finaleBadges.innerHTML =
        '<div class="f-badge is-earned">' + icon('trophy') + '<div><b>Portfolio Unlocked</b><span>All ' + D.stations.length + ' chapters cleared</span></div></div>' +
        '<div class="f-badge ' + (shardEarned ? 'is-earned' : 'is-locked') + '">' + icon('shard') + '<div><b>Shard Hunter</b><span>' +
          (shardEarned ? 'All ' + D.shards.length + ' data shards found' : sc + ' of ' + D.shards.length + ' data shards found') + '</span></div></div>' +
        '<div class="f-badge ' + (legendEarned ? 'is-earned' : 'is-locked') + '">' + icon('star') + '<div><b>Legend Rank</b><span>' +
          (legendEarned ? 'Reached LV ' + top.level + ' \u00B7 ' + top.title : 'Clear more chapters to reach LV ' + top.level) + '</span></div></div>';
    }
  }

  function launchConfetti() {
    if (!els.confetti) return;
    els.confetti.innerHTML = '';
    if (prefersReducedMotion()) return;
    var colors = ['#c9f85a', '#5ce1e6', '#ffbf5a', '#ff7bd5', '#b39bff', '#ffffff'];
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 92; i++) {
      var piece = document.createElement('i');
      piece.className = 'confetti-piece';
      piece.style.left = (Math.random() * 100).toFixed(2) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.width = (6 + Math.random() * 5).toFixed(1) + 'px';
      piece.style.height = (10 + Math.random() * 7).toFixed(1) + 'px';
      if (i % 3 === 0) piece.style.borderRadius = '50%';
      piece.style.setProperty('--dur', (2.8 + Math.random() * 2.2).toFixed(2) + 's');
      piece.style.setProperty('--delay', (Math.random() * 0.9).toFixed(2) + 's');
      piece.style.setProperty('--drift', Math.round((Math.random() * 2 - 1) * 140) + 'px');
      piece.style.setProperty('--spin', Math.round(420 + Math.random() * 900) + 'deg');
      frag.appendChild(piece);
    }
    els.confetti.appendChild(frag);
    setTimeout(function () {
      if (els.confetti && ui.finaleOpen && els.confetti.children.length) els.confetti.innerHTML = '';
    }, 6500);
  }

  function showFinale() {
    if (!ui.started || ui.finaleOpen) return;
    if (!allChaptersDone()) return;
    cancelTravel();
    cancelFinaleTimer();
    if (ui.modalOpen) closeModal({ suppressFinale: true, silent: true });
    if (ui.menuOpen) closeMenu(true);
    if (ui.dialogOpen) closeDialog(true);
    if (body.classList.contains('quest-open')) closeQuest(false);
    ui.finaleOpen = true;
    state.finaleSeen = true;
    saveState();
    buildFinale();
    body.classList.add('finale-open');
    if (els.finale) {
      els.finale.classList.add('is-open');
      els.finale.setAttribute('aria-hidden', 'false');
    }
    launchConfetti();
    sfx('success');
    refreshPrompt();
    if (els.finaleHello) { try { els.finaleHello.focus({ preventScroll: true }); } catch (err) {} }
  }

  function closeFinale(opts) {
    opts = opts || {};
    if (!ui.finaleOpen) return;
    ui.finaleOpen = false;
    body.classList.remove('finale-open');
    if (els.finale) {
      els.finale.classList.remove('is-open');
      els.finale.setAttribute('aria-hidden', 'true');
    }
    if (els.confetti) els.confetti.innerHTML = '';
    if (!opts.silent) sfx('close');
    refreshPrompt();
    if (world) world.refreshNear();
  }

  function finaleSayHello() {
    closeFinale({ silent: true });
    sfx('click');
    travelAndOpen('contact');
  }

  /* ───────────── Element cache ───────────── */

  function cacheEls() {
    var ids = ['stage', 'worldUI', 'stationLabels', 'prompt', 'promptKey', 'promptText', 'toasts',
      'hudTop', 'xpLevel', 'xpTitle', 'xpNow', 'xpGoal', 'xpTrack', 'xpFill', 'shardChip', 'shardCount',
      'soundBtn', 'menuBtn', 'questToggle', 'questToggleCount', 'questBackdrop', 'questPanel', 'questClose',
      'questCount', 'questPct', 'questFill', 'questList', 'radarPanel', 'controlsHint', 'touchUI', 'joystick',
      'joystickKnob', 'actionBtn', 'actionLabel', 'warpFlash', 'dialog', 'dialogBox', 'dialogCount', 'dialogText',
      'dialogNextKey', 'contentModal', 'modalCard', 'modalCode', 'modalEarned', 'modalIcon', 'modalKicker',
      'modalTitle', 'modalClose', 'modalBody', 'modalNext', 'modalNextLabel', 'menuLayer', 'menuBackdrop',
      'menuClose', 'menuQuestCount', 'menuQuestList', 'soundToggle', 'resetBtn', 'finale', 'confetti',
      'finaleStats', 'finaleBadges', 'finaleHello', 'finaleClose', 'startScreen', 'startBtn', 'startBtnLabel',
      'startBtnSub', 'pcSave', 'startAvatar', 'loader', 'helloWord', 'helloLang', 'loaderBar', 'loaderStatus',
      'loaderPct', 'skipBoot', 'loaderSignal', 'loaderIndex', 'loaderDots', 'loaderSystems'];
    for (var i = 0; i < ids.length; i++) els[ids[i]] = $(ids[i]);
  }

  /* ───────────── Focus trap ───────────── */

  function trapFocus(e, container) {
    if (!container) return;
    var nodes = container.querySelectorAll(FOCUSABLE);
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.disabled) continue;
      if (n.getAttribute('aria-hidden') === 'true') continue;
      if (!n.getClientRects().length) continue;
      list.push(n);
    }
    if (!list.length) { e.preventDefault(); return; }
    var first = list[0];
    var last = list[list.length - 1];
    var active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        try { last.focus(); } catch (err) {}
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      try { first.focus(); } catch (err) {}
    }
  }

  /* ───────────── Keyboard ───────────── */

  function handleKeydown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var key = e.key;
    var typing = isTyping(e);

    if (key === 'Tab') {
      if (ui.menuOpen) { trapFocus(e, document.querySelector('.menu-drawer')); return; }
      if (ui.modalOpen) { trapFocus(e, els.modalCard); return; }
      if (ui.finaleOpen) { trapFocus(e, document.querySelector('.finale-card')); return; }
      if (body.classList.contains('quest-open')) { trapFocus(e, els.questPanel); return; }
      return;
    }

    if (key === 'Escape' || key === 'Esc') {
      if (ui.dialogOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeDialog(); return; }
      if (ui.menuOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); return; }
      if (ui.modalOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeModal(); return; }
      if (ui.finaleOpen) { e.preventDefault(); e.stopImmediatePropagation(); closeFinale(); return; }
      if (body.classList.contains('quest-open')) { e.preventDefault(); e.stopImmediatePropagation(); closeQuest(); return; }
      if (!ui.loader.done) { e.preventDefault(); finishBoot(); return; }
      return;
    }

    if (typing) return;

    if (ui.dialogOpen) {
      if (key === 'e' || key === 'E' || key === ' ' || key === 'Spacebar' || key === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (Date.now() - ui.dialog.openedAt < 90 && ui.dialog.index === 0) return;
        advanceDialog();
      }
      return;
    }

    if (ui.finaleOpen) return;

    if (ui.menuOpen) {
      if (key === 'm' || key === 'M') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeMenu();
      }
      return;
    }

    if (ui.modalOpen) {
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
        var dir = key === 'ArrowRight' ? 1 : -1;
        if (ui.modalStation === 'projects' && ui.modalView && ui.modalView.view === 'case') {
          e.preventDefault();
          e.stopImmediatePropagation();
          cycleProject(dir);
          return;
        }
        var active = document.activeElement;
        if (ui.modalStation === 'skills' && active && active.classList && active.classList.contains('skill-tab')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          var groups = (D.skills && D.skills.groups) || [];
          var ids = [];
          for (var i = 0; i < groups.length; i++) ids.push(groups[i].id);
          var ci = ids.indexOf(active.getAttribute('data-skill-group'));
          if (ci > -1) activateSkillGroup(ids[(ci + dir + ids.length) % ids.length], true);
          return;
        }
      }
      return;
    }

    if (!ui.started) return;

    if ((key === 'm' || key === 'M') && !body.classList.contains('quest-open')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openMenu();
    }
  }

  /* ───────────── Event handlers ───────────── */

  function handleModalBodyClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el;

    el = t.closest('[data-skill-group]');
    if (el) { activateSkillGroup(el.getAttribute('data-skill-group'), false); return; }

    el = t.closest('[data-project]');
    if (el) { sfx('click'); openCaseStudy(el.getAttribute('data-project')); return; }

    el = t.closest('[data-case-back]');
    if (el) { sfx('click'); openProjectsList(); return; }

    el = t.closest('[data-project-nav]');
    if (el) { cycleProject(el.getAttribute('data-project-nav') === 'prev' ? -1 : 1); return; }

    el = t.closest('[data-goto-station]');
    if (el) { sfx('click'); travelAndOpen(el.getAttribute('data-goto-station')); return; }

    el = t.closest('[data-copy-email]');
    if (el) { copyEmail(); return; }

    el = t.closest('[data-form-reset]');
    if (el) {
      sfx('click');
      if (els.modalBody) {
        renderModalBody('contact');
        try { els.modalBody.focus({ preventScroll: true }); } catch (err) {}
      }
      return;
    }

    el = t.closest('a.contact-method');
    if (el) { sfx('click'); return; }
  }

  function handleResize() {
    if (body.classList.contains('quest-open') && window.matchMedia && !window.matchMedia('(max-width: 1000px)').matches) {
      closeQuest(false);
    }
    refreshPrompt();
  }

  function handleHoverSound(e) {
    if (!ui.started || e.pointerType === 'touch') return;
    if (!(e.target && e.target.closest)) return;
    var t = e.target.closest('button, .project-card');
    if (!t || t.disabled) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    sfx('hover');
  }

  function on(target, type, handler, opts) {
    if (!target) return;
    target.addEventListener(type, handler, opts || false);
  }

  function bindEvents() {
    window.addEventListener('keydown', handleKeydown);

    on(els.skipBoot, 'click', finishBoot);
    on(els.startBtn, 'click', startGame);

    on(els.soundBtn, 'click', toggleSound);
    on(els.soundToggle, 'click', toggleSound);

    on(els.menuBtn, 'click', openMenu);
    on(els.menuClose, 'click', function () { closeMenu(); });
    on(els.menuBackdrop, 'click', function () { closeMenu(); });
    on(els.resetBtn, 'click', handleResetClick);

    on(els.questToggle, 'click', openQuest);
    on(els.questClose, 'click', function () { sfx('close'); closeQuest(); });
    on(els.questBackdrop, 'click', function () { sfx('close'); closeQuest(); });

    on(els.questList, 'click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-quest]') : null;
      if (!btn) return;
      sfx('click');
      if (body.classList.contains('quest-open')) closeQuest(false);
      travelAndOpen(btn.getAttribute('data-quest'));
    });

    on(els.menuQuestList, 'click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-quest]') : null;
      if (!btn) return;
      sfx('click');
      closeMenu(true);
      travelAndOpen(btn.getAttribute('data-quest'));
    });

    on(els.modalClose, 'click', function () { closeModal(); });
    on(els.modalNext, 'click', onModalNext);
    on(document.querySelector('#contentModal [data-close-modal]'), 'click', function () { closeModal(); });

    on(els.modalBody, 'click', handleModalBodyClick);
    on(els.modalBody, 'submit', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('form[data-contact-form]') : null;
      if (form) handleContactSubmit(form, e);
    });
    on(els.modalBody, 'input', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var field = t.closest('.field');
      if (field) clearFieldError(field);
    });

    on(els.actionBtn, 'click', function () {
      if (!ui.started || anyOverlayOpen()) return;
      handleInteract(world ? world.getNear() : null);
    });

    on(els.dialogBox, 'click', function () { advanceDialog(); });
    on(els.finaleHello, 'click', finaleSayHello);
    on(els.finaleClose, 'click', function () { closeFinale(); });

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', function () { setTimeout(handleResize, 160); });

    document.addEventListener('pointerover', handleHoverSound);
  }

  /* ───────────── Boot ───────────── */

  function boot() {
    cacheEls();
    if (window.AQAudio) window.AQAudio.setEnabled(!!state.sound);
    drawPilotAvatar(els.startAvatar);
    bindEvents();
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) body.classList.add('touch-mode');
    syncSoundUI();
    updateHud();
    updateQuests();
    refreshPrompt();
    startLoader();
    setTimeout(initWorld, 20);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.AQApp = {
    version: '1.0',
    start: startGame,
    openStation: openStation,
    closeModal: closeModal,
    openMenu: openMenu,
    closeMenu: closeMenu,
    showFinale: showFinale,
    getState: function () { return state; },
    getWorld: function () { return world; },
    getUi: function () { return ui; },
    getTotalXp: totalXp
  };
})();
