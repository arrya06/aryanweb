/* ARYAN JETHURI · CAREER QUEST — Three.js planet, drone, labels, radar */
(function () {
  'use strict';

  var D = window.AQ_DATA;
  if (!D) return;

  var TAU = Math.PI * 2;
  var DEG = Math.PI / 180;
  var WALK_R = 14.2;
  var SPEED = 5.4;
  var SPAWN = { x: 0, z: 1.5 };
  var BLOCKERS = ['modal-open', 'dialog-open', 'menu-open', 'quest-open', 'finale-open'];

  var els = {};
  var opts = {};
  var state = {
    active: false,
    mode: 'none',
    time: 0,
    last: 0,
    frame: 0,
    activeSince: 0,
    snapCam: false,
    player: { x: SPAWN.x, z: SPAWN.z },
    vel: { x: 0, z: 0 },
    facing: 0,
    speed: 0,
    keys: Object.create(null),
    joy: { x: 0, y: 0 },
    near: null,
    nearKey: '',
    stationDone: {},
    shardCollected: {},
    labelNodes: [],
    labelTargets: [],
    stationObjs: {},
    shardObjs: [],
    floaters: [],
    core: null,
    guideObj: null,
    droneObj: null,
    orbitAngle: 0.6
  };

  D.stations.forEach(function (st) { state.stationDone[st.id] = false; });
  D.shards.forEach(function (s) { state.shardCollected[s.id] = false; });

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); }
  function angleLerp(a, b, t) {
    var d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    return a + d * t;
  }
  function stationPos(st) {
    var a = st.angle * DEG;
    return { x: Math.cos(a) * st.radius, z: Math.sin(a) * st.radius };
  }
  function hexA(hex, a) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function blockedByClass() {
    for (var i = 0; i < BLOCKERS.length; i++) {
      if (document.body.classList.contains(BLOCKERS[i])) return true;
    }
    return false;
  }
  function isBlocked() {
    return !state.active || blockedByClass();
  }
  function canControl() {
    return state.active && !document.hidden && !blockedByClass();
  }

  /* ───────────── Simulation ───────────── */

  var COLLIDERS = [{ x: 0, z: 0, r: 1.95 }];
  D.stations.forEach(function (st) {
    var p = stationPos(st);
    COLLIDERS.push({ x: p.x, z: p.z, r: 1.68 });
  });
  COLLIDERS.push({ x: D.guide.x, z: D.guide.z, r: 0.92 });

  function resolveCollisions(nx, nz) {
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < COLLIDERS.length; i++) {
        var c = COLLIDERS[i];
        var dx = nx - c.x;
        var dz = nz - c.z;
        var d = Math.hypot(dx, dz);
        if (d < c.r) {
          if (d < 0.0001) { nx = c.x + c.r; nz = c.z; }
          else { nx = c.x + (dx / d) * c.r; nz = c.z + (dz / d) * c.r; }
        }
      }
    }
    return { x: nx, z: nz };
  }

  function updateSim(dt, t) {
    var control = canControl();
    var ix = 0;
    var iz = 0;
    if (control) {
      var k = state.keys;
      if (k.w || k.ArrowUp) iz -= 1;
      if (k.s || k.ArrowDown) iz += 1;
      if (k.a || k.ArrowLeft) ix -= 1;
      if (k.d || k.ArrowRight) ix += 1;
      ix += state.joy.x;
      iz += state.joy.y;
      var len = Math.hypot(ix, iz);
      if (len > 1) { ix /= len; iz /= len; }
    }
    state.vel.x = damp(state.vel.x, ix * SPEED, 11, dt);
    state.vel.z = damp(state.vel.z, iz * SPEED, 11, dt);
    if (Math.abs(state.vel.x) < 0.01) state.vel.x = 0;
    if (Math.abs(state.vel.z) < 0.01) state.vel.z = 0;

    var nx = state.player.x + state.vel.x * dt;
    var nz = state.player.z + state.vel.z * dt;
    var rr = Math.hypot(nx, nz);
    if (rr > WALK_R) { nx = (nx / rr) * WALK_R; nz = (nz / rr) * WALK_R; }
    var solved = resolveCollisions(nx, nz);
    state.player.x = solved.x;
    state.player.z = solved.z;

    state.speed = Math.hypot(state.vel.x, state.vel.z);
    var targetFacing = state.speed > 0.45 ? Math.atan2(-state.vel.x, -state.vel.z) : 0;
    state.facing = angleLerp(state.facing, targetFacing, 1 - Math.exp(-dt * 7));

    if (control) {
      for (var i = 0; i < D.shards.length; i++) {
        var s = D.shards[i];
        if (state.shardCollected[s.id]) continue;
        if (Math.hypot(state.player.x - s.x, state.player.z - s.z) < 1.22) {
          state.shardCollected[s.id] = true;
          if (typeof opts.onShard === 'function') opts.onShard(s.id);
        }
      }
    }
    computeNear();
  }

  function computeNear() {
    var best = null;
    var bestD = 2.5;
    if (state.active) {
      for (var i = 0; i < D.stations.length; i++) {
        var st = D.stations[i];
        var p = stationPos(st);
        var d = Math.hypot(state.player.x - p.x, state.player.z - p.z);
        if (d < bestD) {
          bestD = d;
          best = { type: 'station', id: st.id, label: st.label, short: st.short, place: st.place, accent: st.accent };
        }
      }
      var gd = Math.hypot(state.player.x - D.guide.x, state.player.z - D.guide.z);
      if (gd < 2.45 && gd < bestD) {
        best = { type: 'guide', id: 'guide', label: 'Talk to BYTE', short: 'BYTE', place: 'Guide Bot', accent: '#5ce1e6' };
      }
    }
    var key = best ? best.type + ':' + best.id : '';
    if (key !== state.nearKey) {
      state.nearKey = key;
      state.near = best;
      if (typeof opts.onNear === 'function') opts.onNear(best);
    }
  }

  function clearInput() {
    state.keys = Object.create(null);
    state.joy.x = 0;
    state.joy.y = 0;
    var knob = document.getElementById('joystickKnob');
    var joy = document.getElementById('joystick');
    if (knob) knob.style.transform = '';
    if (joy) joy.classList.remove('is-active');
  }

  function isTyping(e) {
    var t = e.target;
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
  }

  function bindInput() {
    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'w' || k === 'a' || k === 's' || k === 'd' ||
          k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
        if (!canControl()) return;
        state.keys[k] = true;
        if (k.indexOf('Arrow') === 0) e.preventDefault();
      } else if (k === 'e') {
        if (e.repeat || !canControl()) return;
        if (typeof opts.onInteract === 'function') opts.onInteract(state.near);
      }
    });
    window.addEventListener('keyup', function (e) {
      var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      delete state.keys[k];
    });
    window.addEventListener('blur', clearInput);

    var joyEl = document.getElementById('joystick');
    var knob = document.getElementById('joystickKnob');
    if (joyEl && knob) {
      var pid = null;
      var cx = 0;
      var cy = 0;
      var MAX_R = 34;
      var moveJoy = function (e) {
        var dx = e.clientX - cx;
        var dy = e.clientY - cy;
        var len = Math.hypot(dx, dy) || 1;
        var cl = Math.min(len, MAX_R);
        var nx = (dx / len) * cl;
        var ny = (dy / len) * cl;
        knob.style.transform = 'translate(' + nx.toFixed(1) + 'px,' + ny.toFixed(1) + 'px)';
        var jx = nx / MAX_R;
        var jy = ny / MAX_R;
        state.joy.x = Math.abs(jx) < 0.14 ? 0 : jx;
        state.joy.y = Math.abs(jy) < 0.14 ? 0 : jy;
      };
      joyEl.addEventListener('pointerdown', function (e) {
        if (!canControl()) return;
        pid = e.pointerId;
        try { joyEl.setPointerCapture(pid); } catch (err) {}
        var r = joyEl.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        joyEl.classList.add('is-active');
        moveJoy(e);
        e.preventDefault();
      });
      joyEl.addEventListener('pointermove', function (e) {
        if (pid === null || e.pointerId !== pid) return;
        moveJoy(e);
        e.preventDefault();
      });
      var endJoy = function (e) {
        if (pid === null || (e && e.pointerId !== pid)) return;
        pid = null;
        state.joy.x = 0;
        state.joy.y = 0;
        joyEl.classList.remove('is-active');
        knob.style.transform = '';
      };
      joyEl.addEventListener('pointerup', endJoy);
      joyEl.addEventListener('pointercancel', endJoy);
      joyEl.addEventListener('lostpointercapture', endJoy);
    }

    if (window.MutationObserver) {
      new MutationObserver(function () { if (blockedByClass()) clearInput(); })
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  /* ───────────── Labels (DOM) ───────────── */

  function buildLabelTargets() {
    state.labelTargets = D.stations.map(function (st) {
      var p = stationPos(st);
      return {
        type: 'station', id: st.id, num: st.num, accent: st.accent,
        name: st.short, place: st.place,
        pos: { x: p.x, y: st.labelY, z: p.z }
      };
    });
    state.labelTargets.push({
      type: 'guide', id: 'guide', accent: '#5ce1e6',
      name: 'BYTE', place: 'Guide Bot',
      pos: { x: D.guide.x, y: 3.05, z: D.guide.z }
    });
  }

  function buildLabels() {
    if (!els.labels) return;
    els.labels.innerHTML = '';
    state.labelNodes = state.labelTargets.map(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'station-label is-hidden';
      b.style.setProperty('--accent', t.accent);
      if (t.type === 'guide') {
        b.setAttribute('aria-label', 'Talk to BYTE, the guide bot');
        b.innerHTML = '<span class="sl-badge"><span class="sl-num" style="font-size:13px"><svg class="icon" aria-hidden="true"><use href="#i-bot"></use></svg></span></span>' +
          '<span class="sl-text"><span class="sl-name">' + t.name + '</span><span class="sl-place">' + t.place + '</span></span>' +
          '<span class="sl-dot"></span>';
      } else {
        b.setAttribute('aria-label', 'Open ' + t.place + ' station');
        b.innerHTML = '<span class="sl-badge"><span class="sl-num">' + t.num + '</span><svg class="icon sl-tick" aria-hidden="true"><use href="#i-check"></use></svg></span>' +
          '<span class="sl-text"><span class="sl-name">' + t.name + '</span><span class="sl-place">' + t.place + '</span></span>' +
          '<span class="sl-dot"></span>';
      }
      b.addEventListener('click', function () {
        if (!state.active) return;
        if (typeof opts.onLabelClick === 'function') opts.onLabelClick(t.type, t.id);
      });
      els.labels.appendChild(b);
      return { el: b, target: t, tf: '', cls: '' };
    });
  }

  function updateLabels(projectFn) {
    if (!state.labelNodes.length) return;
    var w = window.innerWidth;
    var compact = w < 760;
    for (var i = 0; i < state.labelNodes.length; i++) {
      var node = state.labelNodes[i];
      var t = node.target;
      var hidden = !state.active;
      var far = false;
      if (!hidden) {
        var pr = projectFn(t.pos.x, t.pos.y, t.pos.z);
        if (!pr.visible) hidden = true;
        else {
          var tf = 'translate3d(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px,0) translate(-50%,-100%)';
          if (tf !== node.tf) { node.el.style.transform = tf; node.tf = tf; }
        }
        var d = Math.hypot(state.player.x - t.pos.x, state.player.z - t.pos.z);
        if (compact && d > 10.6 && !(state.near && state.near.id === t.id)) far = true;
        if (t.type === 'guide' && d > 11.5) far = true;
      }
      var cls = 'station-label' +
        (t.type === 'station' && state.stationDone[t.id] ? ' is-done' : '') +
        (state.near && state.near.id === t.id ? ' is-near' : '') +
        ((hidden || far) ? ' is-hidden' : '');
      if (cls !== node.cls) {
        node.el.className = cls;
        node.cls = cls;
      }
    }
  }

  /* ───────────── Radar ───────────── */

  function drawRadar(t) {
    var c = els.radar;
    if (!c || !c.getContext) return;
    var g = c.getContext('2d');
    var S = 320;
    var C = 160;
    var R = 148;
    var K = R / 15.8;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.clip();

    var bg = g.createRadialGradient(C, C, 8, C, C, R);
    bg.addColorStop(0, 'rgba(18, 36, 72, 0.95)');
    bg.addColorStop(1, 'rgba(4, 8, 20, 0.98)');
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);

    g.strokeStyle = 'rgba(120, 180, 255, 0.13)';
    g.lineWidth = 1;
    [R * 0.34, R * 0.67, R].forEach(function (r) {
      g.beginPath(); g.arc(C, C, r, 0, TAU); g.stroke();
    });
    g.beginPath();
    g.moveTo(C - R, C); g.lineTo(C + R, C);
    g.moveTo(C, C - R); g.lineTo(C, C + R);
    g.stroke();

    var a = (t * 0.85) % TAU;
    g.save();
    g.translate(C, C);
    g.rotate(a);
    var sw = g.createLinearGradient(0, 0, R, 0);
    sw.addColorStop(0, 'rgba(92, 225, 230, 0.26)');
    sw.addColorStop(1, 'rgba(92, 225, 230, 0)');
    g.fillStyle = sw;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, R, -0.55, 0);
    g.closePath();
    g.fill();
    g.restore();

    for (var i = 0; i < D.stations.length; i++) {
      var st = D.stations[i];
      var p = stationPos(st);
      var sx = C + p.x * K;
      var sy = C + p.z * K;
      var done = !!state.stationDone[st.id];
      if (!done) {
        g.beginPath();
        g.arc(sx, sy, 8 + Math.sin(t * 2.6 + i * 1.3) * 2.6, 0, TAU);
        g.strokeStyle = hexA(st.accent, 0.42);
        g.lineWidth = 1.4;
        g.stroke();
      }
      g.beginPath();
      g.arc(sx, sy, 5.4, 0, TAU);
      g.fillStyle = done ? '#c9f85a' : st.accent;
      g.shadowColor = done ? '#c9f85a' : st.accent;
      g.shadowBlur = 10;
      g.fill();
      g.shadowBlur = 0;
      if (done) {
        g.strokeStyle = '#061008';
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(sx - 2.6, sy);
        g.lineTo(sx - 0.5, sy + 2);
        g.lineTo(sx + 2.8, sy - 2.2);
        g.stroke();
      }
    }

    for (var j = 0; j < D.shards.length; j++) {
      var s = D.shards[j];
      var x = C + s.x * K;
      var y = C + s.z * K;
      var got = !!state.shardCollected[s.id];
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI / 4);
      if (got) {
        g.strokeStyle = 'rgba(255, 191, 90, 0.32)';
        g.lineWidth = 1.4;
        g.strokeRect(-3.2, -3.2, 6.4, 6.4);
      } else {
        g.fillStyle = '#ffbf5a';
        g.shadowColor = '#ffbf5a';
        g.shadowBlur = 10;
        g.fillRect(-4, -4, 8, 8);
      }
      g.restore();
      if (!got) {
        g.beginPath();
        g.arc(x, y, 8 + Math.sin(t * 3 + j) * 2.2, 0, TAU);
        g.strokeStyle = 'rgba(255, 191, 90, 0.35)';
        g.lineWidth = 1.2;
        g.stroke();
      }
    }

    var gx = C + D.guide.x * K;
    var gy = C + D.guide.z * K;
    g.beginPath();
    g.arc(gx, gy, 6 + Math.sin(t * 2.2) * 1.4, 0, TAU);
    g.strokeStyle = 'rgba(92, 225, 230, 0.55)';
    g.lineWidth = 1.4;
    g.stroke();
    g.beginPath();
    g.arc(gx, gy, 3.2, 0, TAU);
    g.fillStyle = '#5ce1e6';
    g.shadowColor = '#5ce1e6';
    g.shadowBlur = 9;
    g.fill();
    g.shadowBlur = 0;

    var px = C + state.player.x * K;
    var py = C + state.player.z * K;
    g.save();
    g.translate(px, py);
    g.rotate(-state.facing);
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6.2, 6);
    g.lineTo(0, 3);
    g.lineTo(-6.2, 6);
    g.closePath();
    g.fillStyle = '#e8ffb0';
    g.shadowColor = '#c9f85a';
    g.shadowBlur = 12;
    g.fill();
    g.restore();

    g.restore();
  }

  /* ───────────── Three.js scene ───────────── */

  var THREE = window.THREE;
  var three = {
    renderer: null,
    scene: null,
    camera: null,
    look: null,
    lowPower: false,
    supportsShadow: false,
    stars: null,
    skyGroup: null,
    planet: null,
    planetMesh: null,
    moon: null,
    fov: 46,
    core: null,
    islets: []
  };

  function stdMat(color, rough, metal, emissive, emInt, flat) {
    var m = new THREE.MeshStandardMaterial({
      color: color == null ? 0xffffff : color,
      roughness: rough == null ? 0.6 : rough,
      metalness: metal == null ? 0.25 : metal
    });
    if (emissive != null) {
      m.emissive = new THREE.Color(emissive);
      m.emissiveIntensity = emInt == null ? 1 : emInt;
    }
    if (flat) m.flatShading = true;
    return m;
  }
  function basicMat(color, opacity, additive, side) {
    return new THREE.MeshBasicMaterial({
      color: color,
      transparent: opacity != null,
      opacity: opacity == null ? 1 : opacity,
      depthWrite: opacity == null,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: side ? THREE.DoubleSide : THREE.FrontSide,
      fog: false
    });
  }
  function beamMat(color, opacity) {
    return new THREE.MeshBasicMaterial({
      color: color, transparent: true, opacity: opacity == null ? 0.24 : opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
  }
  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var glowTexture = null;
  function getGlowTexture() {
    if (glowTexture) return glowTexture;
    var cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    var g = cv.getContext('2d');
    var grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.72)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    glowTexture = new THREE.CanvasTexture(cv);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    return glowTexture;
  }
  function glowSprite(color, scale, opacity) {
    var m = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: new THREE.Color(color),
      transparent: true,
      opacity: opacity == null ? 0.8 : opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    var sp = new THREE.Sprite(m);
    sp.scale.set(scale, scale, 1);
    return sp;
  }
  function iconSprite(icon, color, scale) {
    var cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    var g = cv.getContext('2d');
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    var sym = document.getElementById('i-' + icon);
    var inner = sym ? sym.innerHTML.replace(/currentColor/g, color) : '';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + color +
      '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
    var img = new Image();
    img.onload = function () {
      g.clearRect(0, 0, 256, 256);
      g.shadowColor = color;
      g.shadowBlur = 18;
      g.drawImage(img, 34, 34, 188, 188);
      g.shadowBlur = 0;
      tex.needsUpdate = true;
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    var m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.98 });
    var sp = new THREE.Sprite(m);
    sp.scale.set(scale || 1.1, scale || 1.1, 1);
    return sp;
  }
  function edgeLines(geometry, color, opacity) {
    var edges = new THREE.EdgesGeometry(geometry);
    return new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
      color: color, transparent: true, opacity: opacity == null ? 0.65 : opacity, fog: false
    }));
  }

  function makePlanetTexture() {
    var cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    var g = cv.getContext('2d');
    var base = g.createLinearGradient(0, 0, 0, 256);
    base.addColorStop(0, '#27367f');
    base.addColorStop(0.45, '#4a4bb4');
    base.addColorStop(0.7, '#3a6fc4');
    base.addColorStop(1, '#1c2660');
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 256);
    var rnd = seededRandom(442);
    var cols = ['rgba(160, 190, 255, 0.2)', 'rgba(110, 90, 220, 0.24)', 'rgba(92, 225, 230, 0.16)', 'rgba(20, 26, 80, 0.32)', 'rgba(201, 248, 160, 0.1)'];
    for (var i = 0; i < 22; i++) {
      var y = rnd() * 256;
      var h = 5 + rnd() * 18;
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.beginPath();
      g.ellipse(256, y, 330, h, 0, 0, TAU);
      g.fill();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildSky(scene) {
    // stars
    var rnd = seededRandom(7101);
    var count = 1250;
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var palette = [
      new THREE.Color(0xffffff), new THREE.Color(0xbfd8ff), new THREE.Color(0x8fe9ff),
      new THREE.Color(0xd9ffb0), new THREE.Color(0xd3bdff), new THREE.Color(0xfff0c2)
    ];
    for (var i = 0; i < count; i++) {
      var u = rnd() * 2 - 1;
      var th = rnd() * TAU;
      var rad = 52 + rnd() * 92;
      var sr = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * sr * rad;
      pos[i * 3 + 1] = u * rad * 0.72 + 9;
      pos[i * 3 + 2] = Math.sin(th) * sr * rad;
      var c = palette[Math.floor(rnd() * palette.length)];
      var dim = 0.45 + rnd() * 0.55;
      col[i * 3] = c.r * dim;
      col[i * 3 + 1] = c.g * dim;
      col[i * 3 + 2] = c.b * dim;
    }
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var sm = new THREE.PointsMaterial({
      size: 0.62, vertexColors: true, transparent: true, opacity: 0.95,
      sizeAttenuation: true, depthWrite: false, fog: false
    });
    three.stars = new THREE.Points(sg, sm);
    scene.add(three.stars);

    // soft nebula clouds
    var clouds = [
      { x: -42, y: 26, z: -86, sx: 78, sy: 48, c: 0x6a4cff, o: 0.3, r: 0.4 },
      { x: 46, y: 10, z: -92, sx: 66, sy: 44, c: 0x2ea8d8, o: 0.24, r: -0.5 },
      { x: 4, y: 38, z: -118, sx: 52, sy: 32, c: 0xff6bc8, o: 0.14, r: 0.9 },
      { x: -66, y: -8, z: -60, sx: 48, sy: 36, c: 0xc9f85a, o: 0.1, r: 1.2 }
    ];
    clouds.forEach(function (d) {
      var m = new THREE.SpriteMaterial({
        map: getGlowTexture(), color: new THREE.Color(d.c), transparent: true, opacity: d.o,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false, rotation: d.r
      });
      var sp = new THREE.Sprite(m);
      sp.position.set(d.x, d.y, d.z);
      sp.scale.set(d.sx, d.sy, 1);
      scene.add(sp);
    });

    // ringed gas giant
    var pg = new THREE.Group();
    pg.position.set(-31, 22, -64);
    three.planet = pg;
    var pMat = new THREE.MeshStandardMaterial({
      map: makePlanetTexture(), roughness: 0.92, metalness: 0.02,
      emissive: 0x1b2466, emissiveIntensity: 0.55, fog: false
    });
    var pm = new THREE.Mesh(new THREE.SphereGeometry(6.4, 40, 28), pMat);
    pm.rotation.z = 0.32;
    pg.add(pm);
    three.planetMesh = pm;
    var ring1 = new THREE.Mesh(new THREE.RingGeometry(8.4, 12.2, 84, 1), basicMat(0x9db8ff, 0.3, true, true));
    ring1.rotation.x = Math.PI / 2.45;
    ring1.rotation.y = 0.18;
    pg.add(ring1);
    var ring2 = new THREE.Mesh(new THREE.RingGeometry(12.9, 13.7, 84, 1), basicMat(0x5ce1e6, 0.2, true, true));
    ring2.rotation.x = Math.PI / 2.45;
    ring2.rotation.y = 0.18;
    pg.add(ring2);
    var ring3 = new THREE.Mesh(new THREE.RingGeometry(7.2, 7.9, 64, 1), basicMat(0xffbf5a, 0.14, true, true));
    ring3.rotation.x = Math.PI / 2.45;
    ring3.rotation.y = 0.18;
    pg.add(ring3);
    pg.rotation.z = -0.3;
    scene.add(pg);

    // moon
    var moon = new THREE.Mesh(
      new THREE.SphereGeometry(1.9, 24, 18),
      new THREE.MeshStandardMaterial({ color: 0xc3d2ee, roughness: 0.92, metalness: 0.02, emissive: 0x24365e, emissiveIntensity: 0.4, fog: false })
    );
    moon.position.set(25, 15.5, -47);
    scene.add(moon);
    three.moon = moon;

    three.skyGroup = new THREE.Group();
    scene.add(three.skyGroup);
  }

  function buildIsland(root) {
    var island = new THREE.Group();
    root.add(island);
    three.island = island;

    var capMats = [
      stdMat(0x0d1a34, 0.8, 0.28),
      stdMat(0x13293f, 0.86, 0.16),
      stdMat(0x070e1c, 0.9, 0.1)
    ];
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(15.4, 14.35, 1.3, 84, 1), capMats);
    cap.position.y = -0.65;
    cap.receiveShadow = true;
    island.add(cap);

    var body = new THREE.Mesh(
      new THREE.CylinderGeometry(14.35, 6.0, 4.7, 64, 1, true),
      stdMat(0x0b162c, 0.95, 0.08, null, null, true)
    );
    body.position.y = -3.65;
    island.add(body);

    var midBand = new THREE.Mesh(new THREE.TorusGeometry(11.2, 0.14, 6, 72), stdMat(0x16284a, 0.85, 0.2));
    midBand.rotation.x = Math.PI / 2;
    midBand.position.y = -3.9;
    island.add(midBand);

    var tip = new THREE.Mesh(
      new THREE.CylinderGeometry(6.0, 0.7, 7.4, 28, 2),
      stdMat(0x091224, 0.95, 0.06, null, null, true)
    );
    tip.position.y = -9.7;
    island.add(tip);

    // floating chunks hovering under the rim
    var rnd = seededRandom(9001);
    var chunkGeo = new THREE.DodecahedronGeometry(1, 0);
    for (var i = 0; i < 9; i++) {
      var ang = (i / 9) * TAU + rnd() * 0.5;
      var rr = 15.6 + rnd() * 3.4;
      var sc = 0.7 + rnd() * 1.2;
      var chunk = new THREE.Mesh(chunkGeo, stdMat(0x0c1830, 0.95, 0.06, null, null, true));
      chunk.scale.set(sc, sc * (0.75 + rnd() * 0.5), sc);
      chunk.position.set(Math.cos(ang) * rr, -3.2 - rnd() * 3.6, Math.sin(ang) * rr);
      chunk.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      island.add(chunk);
      state.floaters.push({ obj: chunk, baseY: chunk.position.y, amp: 0.25 + rnd() * 0.35, speed: 0.4 + rnd() * 0.5, phase: rnd() * 6, spin: (rnd() - 0.5) * 0.25 });
    }

    // glowing rims
    var rim = new THREE.Mesh(new THREE.TorusGeometry(15.4, 0.095, 8, 128), basicMat(0x5ce1e6, 0.5, true));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.05;
    island.add(rim);
    var underRim = new THREE.Mesh(new THREE.TorusGeometry(14.35, 0.06, 6, 96), basicMat(0xc9f85a, 0.2, true));
    underRim.rotation.x = Math.PI / 2;
    underRim.position.y = -1.32;
    island.add(underRim);

    function groundRing(rIn, rOut, color, opacity) {
      var m = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 104), basicMat(color, opacity, true, true));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.022;
      island.add(m);
      return m;
    }
    groundRing(2.55, 2.72, 0x5ce1e6, 0.46);
    groundRing(3.62, 3.72, 0x5ce1e6, 0.24);
    groundRing(7.08, 7.16, 0xffffff, 0.1);
    groundRing(10.54, 10.68, 0xb39bff, 0.17);
    groundRing(13.34, 13.46, 0xffffff, 0.09);

    // radial floor grid
    var gridMat = new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.09, depthWrite: false, fog: false });
    for (var g = 0; g < 12; g++) {
      var a = (g / 12) * TAU;
      var pts = [
        new THREE.Vector3(Math.cos(a) * 3.75, 0.025, Math.sin(a) * 3.75),
        new THREE.Vector3(Math.cos(a) * 13.25, 0.025, Math.sin(a) * 13.25)
      ];
      var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat);
      island.add(line);
    }

    // accent paths from core to stations
    D.stations.forEach(function (st) {
      var a = st.angle * DEG;
      var pts = [
        new THREE.Vector3(Math.cos(a) * 3.8, 0.028, Math.sin(a) * 3.8),
        new THREE.Vector3(Math.cos(a) * 6.05, 0.028, Math.sin(a) * 6.05)
      ];
      var lm = new THREE.LineBasicMaterial({ color: new THREE.Color(st.accent), transparent: true, opacity: 0.42, depthWrite: false, fog: false });
      island.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm));
    });

    // central plaza
    var plaza = new THREE.Mesh(new THREE.CircleGeometry(2.55, 56), basicMat(0x5ce1e6, 0.08, true, true));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    island.add(plaza);
    var plaza2 = new THREE.Mesh(new THREE.CircleGeometry(1.75, 48), basicMat(0x0a1430, 0.55, false, true));
    plaza2.rotation.x = -Math.PI / 2;
    plaza2.position.y = 0.018;
    island.add(plaza2);
  }

  function buildCore(root) {
    var g = new THREE.Group();
    root.add(g);

    var ped = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.82, 0.5, 40), stdMat(0x16233f, 0.4, 0.62));
    ped.position.y = 0.25;
    ped.castShadow = true;
    ped.receiveShadow = true;
    g.add(ped);
    var pedTop = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.24, 0.16, 32), stdMat(0x1d2f52, 0.32, 0.7, 0x0d3b44, 0.7));
    pedTop.position.y = 0.58;
    g.add(pedTop);
    var pedRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.05, 8, 56), basicMat(0x5ce1e6, 0.7, true));
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = 0.5;
    g.add(pedRing);

    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.16, 2.45, 10, 1, true), beamMat(0x5ce1e6, 0.32));
    beam.position.y = 1.8;
    g.add(beam);

    var crystal = new THREE.Group();
    crystal.position.y = 3.55;
    g.add(crystal);
    var oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), stdMat(0xdafff8, 0.16, 0.2, 0x5ce1e6, 2.3, true));
    oct.scale.set(0.85, 1.28, 0.85);
    crystal.add(oct);
    var inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    inner.scale.set(0.8, 1.25, 0.8);
    crystal.add(inner);
    var cglow = glowSprite(0x5ce1e6, 3.8, 0.62);
    crystal.add(cglow);

    var ringGroup = new THREE.Group();
    ringGroup.position.y = 3.55;
    g.add(ringGroup);
    var rings = [];
    var ringDefs = [
      { r: 1.02, c: 0x5ce1e6, rx: 1.2, rz: 0.2, spd: 0.55 },
      { r: 1.28, c: 0xc9f85a, rx: 0.4, rz: 1.1, spd: -0.42 },
      { r: 1.56, c: 0xb39bff, rx: 1.0, rz: -0.7, spd: 0.3 }
    ];
    ringDefs.forEach(function (d) {
      var rm = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.028, 6, 72), basicMat(d.c, 0.6, true));
      rm.rotation.set(d.rx, 0, d.rz);
      rm.userData.spd = d.spd;
      ringGroup.add(rm);
      rings.push(rm);
    });

    var light = new THREE.PointLight(0x5ce1e6, 22, 15, 2);
    light.position.set(0, 3.35, 0);
    g.add(light);

    three.core = { group: g, crystal: crystal, oct: oct, ringGroup: ringGroup, rings: rings, light: light, beam: beam, cglow: cglow };
  }

  function buildProps(root) {
    var rnd = seededRandom(3301);

    // rim crystals
    var crystalDefs = [
      { a: -60, r: 15.7, c: 0x5ce1e6, s: 1.08 },
      { a: -132, r: 15.8, c: 0xc9f85a, s: 0.9 },
      { a: -168, r: 16.0, c: 0xb39bff, s: 1.16 },
      { a: 22, r: 15.9, c: 0xffbf5a, s: 0.86 },
      { a: 74, r: 15.6, c: 0x5ce1e6, s: 1.0 },
      { a: 162, r: 15.9, c: 0xff7bd5, s: 0.94 },
      { a: 232, r: 15.8, c: 0xc9f85a, s: 1.1 },
      { a: 286, r: 16.0, c: 0x5ce1e6, s: 0.82 },
      { a: 320, r: 15.7, c: 0xb39bff, s: 1.0 }
    ];
    crystalDefs.forEach(function (d) {
      var g = new THREE.Group();
      var ang = d.a * DEG;
      g.position.set(Math.cos(ang) * d.r, 0, Math.sin(ang) * d.r);
      g.rotation.y = rnd() * TAU;
      var cMat = stdMat(d.c, 0.25, 0.25, d.c, 0.7, true);
      var main = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), cMat);
      main.scale.set(0.62 * d.s, 1.95 * d.s, 0.62 * d.s);
      main.position.y = 0.96 * d.s;
      main.rotation.z = (rnd() - 0.5) * 0.35;
      g.add(main);
      var s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), cMat);
      s1.scale.set(0.6 * d.s, 1.7 * d.s, 0.6 * d.s);
      s1.position.set(0.62 * d.s, 0.55 * d.s, 0.12);
      s1.rotation.z = -0.42;
      g.add(s1);
      var s2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), cMat);
      s2.scale.set(0.6 * d.s, 1.6 * d.s, 0.6 * d.s);
      s2.position.set(-0.5 * d.s, 0.42 * d.s, 0.2);
      s2.rotation.z = 0.4;
      g.add(s2);
      var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 * d.s, 0), stdMat(0x182a48, 0.9, 0.1, null, null, true));
      rock.position.y = 0.1;
      rock.scale.y = 0.55;
      g.add(rock);
      var gl = glowSprite(d.c, 1.9 * d.s, 0.4);
      gl.position.y = 0.95 * d.s;
      g.add(gl);
      root.add(g);
    });

    // alien rim trees
    var treeDefs = [
      { a: 10, r: 15.2, c: 0x2fb8c9, h: 1.05 },
      { a: 104, r: 15.25, c: 0x8a6cff, h: 0.9 },
      { a: 150, r: 15.15, c: 0x2fb8c9, h: 1.15 },
      { a: 214, r: 15.25, c: 0xb06cff, h: 0.95 },
      { a: 262, r: 15.2, c: 0x2fb8c9, h: 1.1 },
      { a: 338, r: 15.2, c: 0x8a6cff, h: 1.0 }
    ];
    treeDefs.forEach(function (d) {
      var g = new THREE.Group();
      var ang = d.a * DEG;
      g.position.set(Math.cos(ang) * d.r, 0, Math.sin(ang) * d.r);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.17, d.h, 6), stdMat(0x1a2b49, 0.85, 0.15, null, null, true));
      trunk.position.y = d.h / 2;
      g.add(trunk);
      var leafMat = stdMat(0x173a55, 0.55, 0.15, d.c, 0.55, true);
      var f1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), leafMat);
      f1.position.y = d.h + 0.35;
      f1.scale.set(1, 0.9, 1);
      f1.rotation.y = rnd() * 3;
      g.add(f1);
      var f2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.44, 0), leafMat);
      f2.position.set(0.18, d.h + 0.85, -0.06);
      f2.rotation.y = rnd() * 3;
      g.add(f2);
      var gl = glowSprite(d.c, 1.3, 0.28);
      gl.position.y = d.h + 0.45;
      g.add(gl);
      root.add(g);
    });

    // floating islets
    var isletDefs = [
      { x: 20.5, y: 1.8, z: -5.5, r: 2.3, c: 0xffbf5a, tree: true },
      { x: -21.2, y: 2.9, z: 3.5, r: 1.9, c: 0xb39bff, tree: false },
      { x: 7.6, y: 1.2, z: 20.5, r: 2.1, c: 0xc9f85a, tree: true },
      { x: -7.2, y: 3.6, z: -20.5, r: 1.6, c: 0x5ce1e6, tree: false }
    ];
    isletDefs.forEach(function (d, idx) {
      var g = new THREE.Group();
      g.position.set(d.x, d.y, d.z);
      var rock = new THREE.Mesh(new THREE.CylinderGeometry(d.r, 0.35, d.r * 1.35, 7, 1), stdMat(0x0e1a33, 0.95, 0.08, null, null, true));
      rock.position.y = -d.r * 0.62;
      g.add(rock);
      var top = new THREE.Mesh(new THREE.CylinderGeometry(d.r * 1.03, d.r * 0.99, 0.24, 7), stdMat(0x183856, 0.8, 0.2));
      top.position.y = 0.02;
      g.add(top);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(d.r * 0.94, 0.035, 6, 40), basicMat(d.c, 0.5, true));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.14;
      g.add(rim);
      var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), stdMat(d.c, 0.25, 0.25, d.c, 1.1, true));
      gem.scale.set(0.7, 1.65, 0.7);
      gem.position.y = 0.85;
      gem.rotation.z = 0.15;
      g.add(gem);
      if (d.tree) {
        var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.62, 6), stdMat(0x1a2b49, 0.85, 0.15, null, null, true));
        tr.position.set(-d.r * 0.38, 0.52, -0.2);
        g.add(tr);
        var lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), stdMat(0x173a55, 0.55, 0.15, d.c, 0.5, true));
        lf.position.set(-d.r * 0.38, 1.02, -0.2);
        g.add(lf);
      }
      var gl = glowSprite(d.c, 2.2, 0.32);
      gl.position.y = 0.7;
      g.add(gl);
      root.add(g);
      three.islets.push({ obj: g, baseY: d.y, amp: 0.32 + idx * 0.06, speed: 0.55 + idx * 0.08, phase: idx * 1.7, spin: (idx % 2 ? -1 : 1) * 0.06 });
    });

    // drifting stones
    for (var i = 0; i < 8; i++) {
      var ang = rnd() * TAU;
      var rr = 17.5 + rnd() * 4.2;
      var sc = 0.35 + rnd() * 0.55;
      var stone = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), stdMat(0x14233e, 0.9, 0.12, null, null, true));
      var baseY = 1.2 + rnd() * 4.6;
      stone.position.set(Math.cos(ang) * rr, baseY, Math.sin(ang) * rr);
      stone.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      root.add(stone);
      state.floaters.push({ obj: stone, baseY: baseY, amp: 0.3 + rnd() * 0.5, speed: 0.35 + rnd() * 0.5, phase: rnd() * 6, spin: (rnd() - 0.5) * 0.4 });
    }
  }

  function addPart(parent, geo, mat, x, y, z, rx, ry, rz) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m);
    return m;
  }

  function makeSwirlTexture() {
    var cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    var g = cv.getContext('2d');
    var grad = g.createRadialGradient(128, 128, 4, 128, 128, 128);
    grad.addColorStop(0, '#f6edff');
    grad.addColorStop(0.26, '#b39bff');
    grad.addColorStop(0.58, '#5b3fd6');
    grad.addColorStop(1, 'rgba(10,8,40,0.92)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    g.globalCompositeOperation = 'lighter';
    for (var arm = 0; arm < 4; arm++) {
      g.save();
      g.rotate((arm * TAU) / 4);
      for (var k = 0; k < 26; k++) {
        var r = 8 + k * 4.5;
        var size = 2 + k * 0.42;
        g.beginPath();
        g.fillStyle = k % 2 ? 'rgba(92,225,230,0.32)' : 'rgba(255,255,255,0.24)';
        g.arc(r, k * 0.3, size, 0, TAU);
        g.fill();
      }
      g.restore();
    }
    var cg = g.createRadialGradient(0, 0, 0, 0, 0, 44);
    cg.addColorStop(0, 'rgba(255,255,255,0.95)');
    cg.addColorStop(1, 'rgba(179,155,255,0)');
    g.fillStyle = cg;
    g.beginPath();
    g.arc(0, 0, 44, 0, TAU);
    g.fill();
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildStations(root) {
    D.stations.forEach(function (st, idx) {
      var pos = stationPos(st);
      var g = new THREE.Group();
      g.position.set(pos.x, 0, pos.z);
      root.add(g);

      var accent = st.accent;
      var anim = {};

      // shared pad
      var groundRing = addPart(g, new THREE.RingGeometry(1.92, 2.04, 56), basicMat(accent, 0.4, true, true), 0, 0.024, 0, -Math.PI / 2);
      var pad = addPart(g, new THREE.CylinderGeometry(1.5, 1.78, 0.34, 36), stdMat(0x1a2744, 0.42, 0.6), 0, 0.17);
      pad.castShadow = true;
      pad.receiveShadow = true;
      addPart(g, new THREE.CylinderGeometry(1.28, 1.4, 0.1, 36), stdMat(0x0f1b33, 0.35, 0.55, accent, 0.16), 0, 0.38);
      var padRing = addPart(g, new THREE.TorusGeometry(1.48, 0.065, 8, 60), basicMat(accent, 0.85, true), 0, 0.37, 0, Math.PI / 2);
      var padGlow = glowSprite(accent, 4.2, 0.24);
      padGlow.position.y = 0.52;
      g.add(padGlow);

      var beamTop = 2.5;

      if (st.id === 'about') {
        var darkBlue = stdMat(0x1d2d4e, 0.45, 0.5);
        addPart(g, new THREE.CylinderGeometry(0.95, 1.02, 0.5, 24), darkBlue, 0, 0.68);
        var dome = addPart(g, new THREE.SphereGeometry(0.92, 28, 16, 0, TAU, 0, Math.PI / 2), stdMat(0xdce9ff, 0.42, 0.32, 0x22384a, 0.25), 0, 0.93);
        dome.castShadow = true;
        addPart(g, new THREE.TorusGeometry(0.92, 0.05, 8, 48), stdMat(0x2a3b60, 0.35, 0.6, 0xc9f85a, 0.8), 0, 0.94, 0, Math.PI / 2);
        addPart(g, new THREE.BoxGeometry(0.36, 0.44, 0.1), stdMat(0x0a101c, 0.4, 0.3, 0xc9f85a, 2.0), 0, 0.82, 0.855);
        addPart(g, new THREE.BoxGeometry(0.5, 0.06, 0.3), stdMat(0x243758, 0.6, 0.4), 0, 0.52, 1.05);
        // solar panels
        var panelMat = stdMat(0x15365e, 0.32, 0.55, 0x1c6ea8, 0.55);
        addPart(g, new THREE.BoxGeometry(0.66, 0.045, 0.44), panelMat, -1.1, 0.56, 0.05, 0, 0, 0.22);
        addPart(g, new THREE.BoxGeometry(0.66, 0.045, 0.44), panelMat, 1.1, 0.56, 0.05, 0, 0, -0.22);
        addPart(g, new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), stdMat(0x8698bd, 0.4, 0.6), -0.82, 0.47, 0.05, 0, 0, 0.22);
        addPart(g, new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), stdMat(0x8698bd, 0.4, 0.6), 0.82, 0.47, 0.05, 0, 0, -0.22);
        // window lights
        addPart(g, new THREE.BoxGeometry(0.1, 0.12, 0.05), stdMat(0xc9f85a, 0.4, 0.2, 0xc9f85a, 1.6), -0.42, 1.02, 0.78, 0.32, -0.42, 0);
        addPart(g, new THREE.BoxGeometry(0.1, 0.12, 0.05), stdMat(0xc9f85a, 0.4, 0.2, 0xc9f85a, 1.6), 0.42, 1.02, 0.78, 0.32, 0.42, 0);
        // antenna
        addPart(g, new THREE.CylinderGeometry(0.025, 0.035, 1.0, 6), stdMat(0x8fa3c8, 0.4, 0.6), 0.36, 2.22, -0.22);
        addPart(g, new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12), stdMat(0x8fa3c8, 0.4, 0.6), 0.36, 2.3, -0.22, 0, 0, 0.6);
        addPart(g, new THREE.SphereGeometry(0.085, 12, 10), basicMat(accent), 0.36, 2.76, -0.22);
        var ag = glowSprite(accent, 0.7, 0.8);
        ag.position.set(0.36, 2.76, -0.22);
        g.add(ag);
        beamTop = 2.86;

      } else if (st.id === 'projects') {
        addPart(g, new THREE.BoxGeometry(1.48, 0.42, 1.16), stdMat(0x232f52, 0.4, 0.6), 0, 0.64);
        addPart(g, new THREE.BoxGeometry(1.02, 0.3, 0.82), stdMat(0x1a2545, 0.38, 0.62), 0, 1.0);
        var cubeGeo = [
          new THREE.BoxGeometry(0.74, 0.5, 0.74),
          new THREE.BoxGeometry(0.58, 0.44, 0.58),
          new THREE.BoxGeometry(0.42, 0.38, 0.42)
        ];
        var cubeMat = stdMat(0x27335c, 0.32, 0.64, 0xffbf5a, 0.14);
        anim.spinners = [];
        [1.42, 1.91, 2.34].forEach(function (y, i) {
          var cube = new THREE.Mesh(cubeGeo[i], cubeMat);
          cube.position.y = y;
          cube.castShadow = true;
          cube.add(edgeLines(cubeGeo[i], accent, 0.75));
          g.add(cube);
          anim.spinners.push({ mesh: cube, speed: (i % 2 ? -1 : 1) * (0.35 + i * 0.18) });
        });
        addPart(g, new THREE.BoxGeometry(0.86, 0.04, 0.86), basicMat(accent, 0.55, true), 0, 1.19).rotation.y = 0.4;
        addPart(g, new THREE.BoxGeometry(0.66, 0.04, 0.66), basicMat(0x5ce1e6, 0.45, true), 0, 1.66).rotation.y = -0.3;
        anim.orbit = new THREE.Group();
        anim.orbit.position.y = 1.68;
        var ocMat = stdMat(0x3b2c1a, 0.35, 0.55, 0xffbf5a, 1.4);
        var oc1 = addPart(anim.orbit, new THREE.BoxGeometry(0.2, 0.2, 0.2), ocMat, 1.28, 0, 0);
        oc1.rotation.set(0.5, 0.4, 0.2);
        var oc2 = addPart(anim.orbit, new THREE.BoxGeometry(0.16, 0.16, 0.16), ocMat, -1.2, 0.16, 0.35);
        oc2.rotation.set(0.2, 0.7, 0.4);
        g.add(anim.orbit);
        beamTop = 2.64;

      } else if (st.id === 'contact') {
        addPart(g, new THREE.BoxGeometry(2.9, 0.12, 1.0), stdMat(0x202c50, 0.4, 0.58), 0, 0.49);
        var portalMat = stdMat(0x5d4bc4, 0.3, 0.55, 0x7c6cff, 0.85);
        var ring = addPart(g, new THREE.TorusGeometry(1.02, 0.15, 14, 56), portalMat, 0, 1.76);
        ring.castShadow = true;
        addPart(g, new THREE.TorusGeometry(1.19, 0.028, 6, 56), basicMat(accent, 0.6, true), 0, 1.76);
        addPart(g, new THREE.TorusGeometry(0.84, 0.022, 6, 56), basicMat(0x5ce1e6, 0.5, true), 0, 1.76);
        // dark backing + swirling disc
        var back = addPart(g, new THREE.CircleGeometry(0.93, 48), new THREE.MeshBasicMaterial({ color: 0x0d0826, transparent: true, opacity: 0.94, side: THREE.DoubleSide, fog: false }), 0, 1.76, -0.03);
        var swirlMat = new THREE.MeshBasicMaterial({
          map: makeSwirlTexture(), transparent: true, opacity: 0.95, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false
        });
        anim.disc = addPart(g, new THREE.CircleGeometry(0.9, 48), swirlMat, 0, 1.76, 0.03);
        var swirlGlow = glowSprite(accent, 4.0, 0.42);
        swirlGlow.position.set(0, 1.76, 0.1);
        g.add(swirlGlow);
        // pylons
        addPart(g, new THREE.BoxGeometry(0.17, 1.22, 0.24), stdMat(0x202c50, 0.4, 0.6, 0x7c6cff, 0.25), -1.36, 1.13, 0, 0, 0, 0.1);
        addPart(g, new THREE.BoxGeometry(0.17, 1.22, 0.24), stdMat(0x202c50, 0.4, 0.6, 0x7c6cff, 0.25), 1.36, 1.13, 0, 0, 0, -0.1);
        addPart(g, new THREE.SphereGeometry(0.1, 12, 10), basicMat(0x5ce1e6), -1.42, 1.8, 0);
        addPart(g, new THREE.SphereGeometry(0.1, 12, 10), basicMat(accent), 1.42, 1.8, 0);
        var pg1 = glowSprite(accent, 0.8, 0.75);
        pg1.position.set(1.42, 1.8, 0);
        g.add(pg1);
        var pg2 = glowSprite(0x5ce1e6, 0.8, 0.7);
        pg2.position.set(-1.42, 1.8, 0);
        g.add(pg2);
        beamTop = 2.98;

      } else if (st.id === 'experience') {
        var towerMat = stdMat(0x28204a, 0.4, 0.55, 0xff7bd5, 0.14, true);
        addPart(g, new THREE.CylinderGeometry(0.95, 0.86, 0.5, 6), towerMat, 0, 0.68);
        addPart(g, new THREE.CylinderGeometry(0.74, 0.64, 1.0, 6), towerMat, 0, 1.43);
        addPart(g, new THREE.CylinderGeometry(0.5, 0.44, 0.92, 6), towerMat, 0, 2.39);
        addPart(g, new THREE.CylinderGeometry(0.05, 0.42, 0.56, 6), stdMat(0x1e1838, 0.4, 0.55, 0xff7bd5, 0.18, true), 0, 3.13);
        var bandMat = stdMat(0x3a2a58, 0.3, 0.5, accent, 1.9);
        addPart(g, new THREE.TorusGeometry(0.9, 0.045, 6, 6), bandMat, 0, 0.86, 0, Math.PI / 2, 0.52);
        addPart(g, new THREE.TorusGeometry(0.7, 0.042, 6, 6), bandMat, 0, 1.52, 0, Math.PI / 2, 0.52);
        addPart(g, new THREE.TorusGeometry(0.47, 0.038, 6, 6), bandMat, 0, 2.3, 0, Math.PI / 2, 0.52);
        addPart(g, new THREE.SphereGeometry(0.09, 12, 10), basicMat(accent), 0, 3.44, 0);
        var tg = glowSprite(accent, 1.1, 0.8);
        tg.position.set(0, 3.44, 0);
        g.add(tg);
        // pennant flag
        var flagShape = new THREE.Shape();
        flagShape.moveTo(0, 0);
        flagShape.lineTo(0.78, 0.17);
        flagShape.lineTo(0, 0.36);
        flagShape.closePath();
        var flagMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.95, side: THREE.DoubleSide, fog: false });
        anim.flag = addPart(g, new THREE.ShapeGeometry(flagShape), flagMat, 0.3, 2.74, 0.06);
        // floating gems
        anim.orbit = new THREE.Group();
        anim.orbit.position.y = 1.7;
        var gemMat = stdMat(0x4a2a58, 0.3, 0.4, accent, 1.7, true);
        for (var gi = 0; gi < 3; gi++) {
          var ga = (gi / 3) * TAU;
          var gem = addPart(anim.orbit, new THREE.OctahedronGeometry(0.17, 0), gemMat, Math.cos(ga) * 1.28, Math.sin(gi * 2.1) * 0.25, Math.sin(ga) * 1.28);
          gem.scale.y = 1.5;
        }
        g.add(anim.orbit);
        beamTop = 3.5;

      } else if (st.id === 'skills') {
        var steel = stdMat(0x1e2c4c, 0.36, 0.68);
        addPart(g, new THREE.CylinderGeometry(0.95, 0.92, 0.46, 32), steel, 0, 0.66);
        addPart(g, new THREE.CylinderGeometry(0.54, 0.76, 0.56, 8), stdMat(0x24365a, 0.4, 0.62, null, null, true), 0, 1.16);
        addPart(g, new THREE.BoxGeometry(1.06, 0.22, 0.6), steel, 0, 1.55);
        addPart(g, new THREE.TorusGeometry(1.08, 0.034, 6, 56), basicMat(accent, 0.55, true), 0, 0.52, 0, Math.PI / 2);
        anim.core = new THREE.Group();
        anim.core.position.y = 1.98;
        var coreMat = stdMat(0x0b2a38, 0.25, 0.45, accent, 1.7);
        var coreBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), coreMat);
        coreBox.add(edgeLines(new THREE.BoxGeometry(0.56, 0.56, 0.56), 0xffffff, 0.8));
        anim.core.add(coreBox);
        var cage = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.86, 0.86), new THREE.MeshBasicMaterial({
          color: accent, wireframe: true, transparent: true, opacity: 0.3, fog: false
        }));
        anim.core.add(cage);
        g.add(anim.core);
        var sg = glowSprite(accent, 2.7, 0.55);
        sg.position.y = 1.98;
        g.add(sg);
        anim.orbit = new THREE.Group();
        anim.orbit.position.y = 1.72;
        var sgMat = stdMat(0x123648, 0.25, 0.35, accent, 1.9, true);
        for (var si = 0; si < 3; si++) {
          var sa = (si / 3) * TAU;
          var sgem = addPart(anim.orbit, new THREE.OctahedronGeometry(0.16 + si * 0.025, 0), sgMat, Math.cos(sa) * 1.08, Math.sin(si * 1.9) * 0.22, Math.sin(sa) * 1.08);
          sgem.scale.y = 1.6;
        }
        g.add(anim.orbit);
        beamTop = 2.42;
      }

      // floating holo marker + beam + light
      var marker = new THREE.Group();
      marker.position.y = st.markerY;
      g.add(marker);
      var glow = glowSprite(accent, 2.95, 0.55);
      marker.add(glow);
      var markerCage = new THREE.Mesh(new THREE.IcosahedronGeometry(0.66, 1), new THREE.MeshBasicMaterial({
        color: accent, wireframe: true, transparent: true, opacity: 0.3, fog: false
      }));
      marker.add(markerCage);
      var markerRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.024, 6, 52), basicMat(accent, 0.75, true));
      markerRing.rotation.x = Math.PI / 2;
      marker.add(markerRing);
      var icon = iconSprite(st.icon, accent, 1.2);
      marker.add(icon);

      var beamH = Math.max(0, st.markerY - 0.6 - beamTop);
      var beam = null;
      if (beamH > 0.08) {
        beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.11, beamH, 8, 1, true), beamMat(accent, 0.2));
        beam.position.y = beamTop + beamH / 2;
        g.add(beam);
      }

      var light = new THREE.PointLight(new THREE.Color(accent), 15, 10, 2);
      light.position.set(0, 2.9, 0);
      g.add(light);

      state.stationObjs[st.id] = {
        id: st.id, group: g, marker: marker, glow: glow, cage: markerCage, ring: markerRing,
        light: light, beam: beam, accent: accent, accentColor: new THREE.Color(accent),
        baseY: st.markerY, phase: idx * 1.37, anim: anim, nearT: 0, padRing: padRing, padGlow: padGlow, groundRing: groundRing
      };
    });
  }

  function buildShards(root) {
    D.shards.forEach(function (s, i) {
      var g = new THREE.Group();
      g.position.set(s.x, 1.2, s.z);
      var gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.4, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffe2a0, roughness: 0.2, metalness: 0.35,
          emissive: new THREE.Color(0xffbf5a), emissiveIntensity: 1.7, flatShading: true
        })
      );
      gem.scale.set(0.9, 1.3, 0.9);
      gem.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), basicMat(0xfff8e0)));
      g.add(gem);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.03, 6, 36), basicMat(0xffbf5a, 0.65, true));
      ring.rotation.set(Math.PI / 2.5, 0.3, 0);
      g.add(ring);
      var glow = glowSprite(0xffbf5a, 2.15, 0.6);
      g.add(glow);
      var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.13, 3.9, 6, 1, true), beamMat(0xffbf5a, 0.16));
      beam.position.y = 0.75;
      g.add(beam);
      root.add(g);
      state.shardObjs.push({ id: s.id, group: g, gem: gem, ring: ring, glow: glow, beam: beam, baseY: 1.2, phase: i * 1.3 });
    });
  }

  function buildGuide(root) {
    var g = new THREE.Group();
    g.position.set(D.guide.x, 0, D.guide.z);
    root.add(g);

    var bodyMat = stdMat(0xe8f1ff, 0.34, 0.36, 0x1a3c4c, 0.35);
    var darkMat = stdMat(0x101a2e, 0.28, 0.62);
    var cyanGlow = stdMat(0x0d2b38, 0.25, 0.3, 0x5ce1e6, 2.2);
    var limeGlow = stdMat(0x2a3812, 0.3, 0.3, 0xc9f85a, 1.8);

    var groundRing = addPart(g, new THREE.CircleGeometry(1.08, 36), basicMat(0x5ce1e6, 0.16, true, true), 0, 0.035, 0, -Math.PI / 2);
    var groundRing2 = addPart(g, new THREE.RingGeometry(0.95, 1.03, 48), basicMat(0x5ce1e6, 0.55, true, true), 0, 0.04, 0, -Math.PI / 2);

    var bob = new THREE.Group();
    g.add(bob);

    var body = addPart(bob, new THREE.SphereGeometry(0.55, 28, 20), bodyMat, 0, 0, 0);
    body.scale.set(1, 0.86, 0.92);
    body.castShadow = true;
    addPart(bob, new THREE.TorusGeometry(0.5, 0.055, 8, 32), cyanGlow, 0, -0.14, 0, Math.PI / 2);
    addPart(bob, new THREE.CylinderGeometry(0.22, 0.28, 0.16, 16), darkMat, 0, -0.5, 0);
    addPart(bob, new THREE.ConeGeometry(0.24, 0.34, 16, 1, true), stdMat(0x1d3350, 0.4, 0.5, 0x5ce1e6, 0.5), 0, -0.68, 0, Math.PI);

    var head = new THREE.Group();
    head.position.y = 0.62;
    bob.add(head);
    addPart(head, new THREE.SphereGeometry(0.4, 24, 18), bodyMat, 0, 0, 0).scale.set(1.08, 0.94, 1);
    var visor = addPart(head, new THREE.SphereGeometry(0.35, 24, 16), new THREE.MeshStandardMaterial({
      color: 0x06111f, roughness: 0.14, metalness: 0.65, emissive: 0x062a3a, emissiveIntensity: 0.7
    }), 0, 0.02, 0.15);
    visor.scale.set(1.0, 0.68, 0.72);
    var eyeL = addPart(head, new THREE.SphereGeometry(0.072, 14, 10), basicMat(0x9ff8ff), -0.15, 0.05, 0.445);
    var eyeR = addPart(head, new THREE.SphereGeometry(0.072, 14, 10), basicMat(0x9ff8ff), 0.15, 0.05, 0.445);
    addPart(head, new THREE.BoxGeometry(0.13, 0.035, 0.03), basicMat(0x5ce1e6, 0.85), 0, -0.16, 0.42);
    // ears
    addPart(head, new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), darkMat, -0.43, 0.02, 0, 0, 0, Math.PI / 2);
    addPart(head, new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), darkMat, 0.43, 0.02, 0, 0, 0, Math.PI / 2);
    addPart(head, new THREE.SphereGeometry(0.055, 10, 8), cyanGlow, -0.49, 0.02, 0);
    addPart(head, new THREE.SphereGeometry(0.055, 10, 8), cyanGlow, 0.49, 0.02, 0);
    // antenna
    addPart(head, new THREE.CylinderGeometry(0.024, 0.03, 0.3, 8), stdMat(0x9db0d4, 0.4, 0.6), 0, 0.54, 0);
    addPart(head, new THREE.SphereGeometry(0.075, 12, 10), limeGlow, 0, 0.72, 0);
    var antennaGlow = glowSprite(0xc9f85a, 0.75, 0.8);
    antennaGlow.position.set(0, 0.72, 0);
    head.add(antennaGlow);
    // little arms
    addPart(bob, new THREE.BoxGeometry(0.12, 0.3, 0.16), bodyMat, -0.62, -0.02, 0, 0, 0, -0.5);
    addPart(bob, new THREE.BoxGeometry(0.12, 0.3, 0.16), bodyMat, 0.62, -0.02, 0, 0, 0, 0.5);
    addPart(bob, new THREE.SphereGeometry(0.085, 12, 10), cyanGlow, -0.71, -0.16, 0);
    addPart(bob, new THREE.SphereGeometry(0.085, 12, 10), cyanGlow, 0.71, -0.16, 0);

    var thrusterGlow = glowSprite(0x5ce1e6, 1.35, 0.7);
    thrusterGlow.position.set(0, -0.82, 0);
    bob.add(thrusterGlow);
    var light = new THREE.PointLight(0x5ce1e6, 8, 6, 2);
    light.position.set(0, -0.4, 0);
    bob.add(light);

    state.guideObj = {
      group: g, bob: bob, head: head, eyeL: eyeL, eyeR: eyeR,
      groundRing: groundRing, groundRing2: groundRing2, thrusterGlow: thrusterGlow, light: light
    };
  }

  function buildDrone(root) {
    var g = new THREE.Group();
    g.position.set(SPAWN.x, 0.95, SPAWN.z);
    root.add(g);
    var tilt = new THREE.Group();
    g.add(tilt);

    var hullMat = stdMat(0xe4ecff, 0.28, 0.64);
    var trimMat = stdMat(0x8ea4cc, 0.34, 0.6);
    var accentMat = stdMat(0x2a3812, 0.3, 0.3, 0xc9f85a, 1.8);
    var glassMat = new THREE.MeshStandardMaterial({
      color: 0x0b1a33, roughness: 0.12, metalness: 0.85, emissive: 0x154b66, emissiveIntensity: 0.9
    });

    var hull = addPart(tilt, new THREE.SphereGeometry(0.5, 26, 18), hullMat, 0, 0, 0.05);
    hull.scale.set(0.88, 0.42, 1.46);
    hull.castShadow = true;
    var nose = addPart(tilt, new THREE.ConeGeometry(0.33, 0.86, 8), hullMat, 0, 0, -0.76, -Math.PI / 2);
    nose.castShadow = true;
    addPart(tilt, new THREE.SphereGeometry(0.27, 20, 14), glassMat, 0, 0.17, 0.08).scale.set(0.8, 0.58, 1.25);
    // wings
    addPart(tilt, new THREE.BoxGeometry(0.72, 0.065, 0.36), trimMat, -0.52, -0.02, 0.3, 0, 0.22, 0.2);
    addPart(tilt, new THREE.BoxGeometry(0.72, 0.065, 0.36), trimMat, 0.52, -0.02, 0.3, 0, -0.22, -0.2);
    addPart(tilt, new THREE.BoxGeometry(0.2, 0.075, 0.3), accentMat, -0.82, 0.02, 0.34, 0, 0.22, 0.2);
    addPart(tilt, new THREE.BoxGeometry(0.2, 0.075, 0.3), accentMat, 0.82, 0.02, 0.34, 0, -0.22, -0.2);
    // tail fins
    addPart(tilt, new THREE.BoxGeometry(0.055, 0.28, 0.42), trimMat, -0.3, 0.16, 0.6, 0, 0, -0.3);
    addPart(tilt, new THREE.BoxGeometry(0.055, 0.28, 0.42), trimMat, 0.3, 0.16, 0.6, 0, 0, 0.3);
    addPart(tilt, new THREE.BoxGeometry(0.03, 0.14, 0.3), accentMat, 0, 0.27, 0.68);

    // thrusters
    addPart(tilt, new THREE.CylinderGeometry(0.14, 0.17, 0.32, 16), stdMat(0x1a2745, 0.35, 0.65), -0.28, -0.02, 0.66, Math.PI / 2);
    addPart(tilt, new THREE.CylinderGeometry(0.14, 0.17, 0.32, 16), stdMat(0x1a2745, 0.35, 0.65), 0.28, -0.02, 0.66, Math.PI / 2);
    addPart(tilt, new THREE.SphereGeometry(0.12, 14, 10), basicMat(0x9ff8ff), -0.28, -0.02, 0.84).scale.set(1, 1, 0.45);
    addPart(tilt, new THREE.SphereGeometry(0.12, 14, 10), basicMat(0x9ff8ff), 0.28, -0.02, 0.84).scale.set(1, 1, 0.45);
    var thrL = glowSprite(0x5ce1e6, 0.95, 0.85);
    thrL.position.set(-0.28, -0.02, 0.93);
    tilt.add(thrL);
    var thrR = glowSprite(0x5ce1e6, 0.95, 0.85);
    thrR.position.set(0.28, -0.02, 0.93);
    tilt.add(thrR);

    // hover rings + underglow
    var hoverRing = addPart(g, new THREE.TorusGeometry(0.95, 0.035, 8, 48), basicMat(0xc9f85a, 0.55, true), 0, -0.32, 0, Math.PI / 2);
    var hoverRing2 = addPart(g, new THREE.TorusGeometry(0.62, 0.028, 8, 40), basicMat(0x5ce1e6, 0.42, true), 0, -0.44, 0, Math.PI / 2);
    var underGlow = glowSprite(0x5ce1e6, 2.1, 0.3);
    underGlow.position.y = -0.4;
    g.add(underGlow);

    // fake ground shadow
    var shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 32), new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false, fog: false
    }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.036;
    root.add(shadow);

    state.droneObj = {
      group: g, tilt: tilt, hoverRing: hoverRing, hoverRing2: hoverRing2,
      underGlow: underGlow, shadow: shadow, thrL: thrL, thrR: thrR, roll: 0, pitch: 0
    };
  }

  function updateScene(dt, t) {
    var d = state.droneObj;
    if (!d) return;

    // player hover-drone
    var bobY = 0.95 + Math.sin(t * 2.6) * 0.055;
    d.group.position.set(state.player.x, bobY, state.player.z);
    d.group.rotation.y = state.facing;
    var tvx = clamp(state.vel.x / SPEED, -1, 1);
    var tvz = clamp(state.vel.z / SPEED, -1, 1);
    d.pitch = damp(d.pitch, tvz * 0.17, 8, dt);
    d.roll = damp(d.roll, -tvx * 0.32, 8, dt);
    d.tilt.rotation.x = d.pitch;
    d.tilt.rotation.z = d.roll;
    var burn = 1 + Math.sin(t * 18) * 0.08 + (state.speed / SPEED) * 0.25;
    d.thrL.scale.setScalar(0.95 * burn);
    d.thrR.scale.setScalar(0.95 * burn);
    var hr = 1 + Math.sin(t * 2.4) * 0.05;
    d.hoverRing.scale.set(hr, hr, 1);
    d.hoverRing2.scale.set(hr, hr, 1);
    d.underGlow.material.opacity = 0.26 + Math.sin(t * 3.1) * 0.05;
    d.shadow.position.set(state.player.x, 0.036, state.player.z);
    var shs = 1 - Math.sin(t * 2.6) * 0.04;
    d.shadow.scale.set(shs, shs, 1);

    // core
    var core = three.core;
    if (core) {
      var cb = Math.sin(t * 1.6) * 0.14;
      core.crystal.position.y = 3.55 + cb;
      core.crystal.rotation.y = t * 0.55;
      core.ringGroup.position.y = 3.55 + cb;
      for (var ri = 0; ri < core.rings.length; ri++) {
        var rr = core.rings[ri];
        rr.rotation.x += dt * rr.userData.spd * 0.7;
        rr.rotation.z += dt * rr.userData.spd * (ri % 2 ? -0.9 : 0.6);
      }
      core.light.intensity = 20 + Math.sin(t * 2.2) * 5;
      core.cglow.material.opacity = 0.54 + Math.sin(t * 2.2) * 0.08;
    }

    // stations
    for (var i = 0; i < D.stations.length; i++) {
      var st = D.stations[i];
      var o = state.stationObjs[st.id];
      if (!o) continue;
      var near = !!(state.near && state.near.id === st.id);
      o.nearT = damp(o.nearT, near ? 1 : 0, 7, dt);
      var done = !!state.stationDone[st.id];
      o.marker.position.y = o.baseY + Math.sin(t * 1.5 + o.phase) * 0.16;
      var sc = (done ? 1.0 : 1.04 + Math.sin(t * 2.1 + o.phase) * 0.035) + o.nearT * 0.2;
      o.marker.scale.setScalar(sc);
      o.cage.rotation.y = t * (done ? 0.25 : 0.5) + o.phase;
      o.cage.rotation.x = Math.sin(t * 0.7 + o.phase) * 0.2;
      var rsc = 1 + Math.sin(t * 2.4 + o.phase) * 0.06;
      o.ring.scale.setScalar(rsc);
      o.glow.material.opacity = (done ? 0.42 : 0.5) + Math.sin(t * 2.2 + o.phase) * 0.08 + o.nearT * 0.25;
      o.light.intensity = (done ? 9 : 13 + Math.sin(t * 2 + o.phase) * 3) + o.nearT * 10;
      if (o.beam) o.beam.material.opacity = 0.15 + Math.sin(t * 2 + o.phase) * 0.05 + o.nearT * 0.15;
      var prs = 1 + o.nearT * 0.05 + Math.sin(t * 2 + o.phase) * 0.015;
      o.padRing.scale.set(prs, prs, 1);
      o.padGlow.material.opacity = 0.2 + Math.sin(t * 2 + o.phase) * 0.04 + o.nearT * 0.16;

      var a = o.anim;
      if (a.spinners) {
        for (var si = 0; si < a.spinners.length; si++) {
          a.spinners[si].mesh.rotation.y += dt * a.spinners[si].speed * (done ? 0.4 : 1);
        }
      }
      if (a.orbit) a.orbit.rotation.y += dt * (done ? 0.35 : 0.85);
      if (a.disc) a.disc.rotation.z = -t * (done ? 0.25 : 0.6);
      if (a.flag) {
        a.flag.rotation.y = Math.sin(t * 3.2) * 0.25;
        a.flag.position.y = 2.74 + Math.sin(t * 3.2) * 0.02;
      }
      if (a.core) {
        a.core.rotation.y = t * (done ? 0.4 : 0.9);
        a.core.rotation.x = Math.sin(t * 0.9) * 0.25;
        a.core.position.y = 1.98 + Math.sin(t * 2 + o.phase) * 0.07;
      }
    }

    // shards
    for (var j = 0; j < state.shardObjs.length; j++) {
      var so = state.shardObjs[j];
      var got = !!state.shardCollected[so.id];
      so.group.visible = !got;
      if (got) continue;
      so.group.position.y = so.baseY + Math.sin(t * 2.2 + so.phase) * 0.16;
      so.gem.rotation.y = t * 1.6 + so.phase;
      so.gem.rotation.x = Math.sin(t * 0.8 + so.phase) * 0.25;
      so.ring.rotation.z = t * 0.9 + so.phase;
      var gps = 2.15 * (1 + Math.sin(t * 3 + so.phase) * 0.12);
      so.glow.scale.set(gps, gps, 1);
      so.beam.material.opacity = 0.12 + Math.sin(t * 2.4 + so.phase) * 0.04;
    }

    // guide BYTE
    var gd = state.guideObj;
    if (gd) {
      gd.bob.position.y = 1.55 + Math.sin(t * 2.1) * 0.11;
      gd.bob.rotation.z = Math.sin(t * 1.3) * 0.035;
      var dx = state.player.x - D.guide.x;
      var dz = state.player.z - D.guide.z;
      var gdist = Math.hypot(dx, dz);
      var wantYaw = gdist < 12 ? Math.atan2(dx, dz) : Math.sin(t * 0.5) * 0.35;
      gd.group.rotation.y = angleLerp(gd.group.rotation.y, wantYaw, 1 - Math.exp(-dt * 3.5));
      var grs = 1 + Math.sin(t * 2) * 0.05;
      gd.groundRing2.scale.set(grs, grs, 1);
      gd.groundRing.material.opacity = 0.13 + Math.sin(t * 2) * 0.04;
      gd.thrusterGlow.material.opacity = 0.62 + Math.sin(t * 9) * 0.08;
      gd.light.intensity = 7 + Math.sin(t * 4) * 1.5;
      var blink = (t % 3.7) > 3.58 ? 0.12 : 1;
      gd.eyeL.scale.y = damp(gd.eyeL.scale.y, blink, 28, dt);
      gd.eyeR.scale.y = gd.eyeL.scale.y;
      var nearG = !!(state.near && state.near.type === 'guide');
      gd.head.rotation.x = damp(gd.head.rotation.x, nearG ? -0.07 : 0, 4, dt);
    }

    // floaters + sky
    for (var fi = 0; fi < state.floaters.length; fi++) {
      var f = state.floaters[fi];
      f.obj.position.y = f.baseY + Math.sin(t * f.speed + f.phase) * f.amp;
      f.obj.rotation.y += dt * f.spin;
    }
    for (var ii = 0; ii < three.islets.length; ii++) {
      var it = three.islets[ii];
      it.obj.position.y = it.baseY + Math.sin(t * it.speed + it.phase) * it.amp;
      it.obj.rotation.y += dt * it.spin;
    }
    if (three.stars) three.stars.rotation.y = t * 0.006;
    if (three.planetMesh) three.planetMesh.rotation.y = t * 0.025;
    if (three.moon) {
      three.moon.position.x = 25 + Math.sin(t * 0.12) * 2;
      three.moon.position.y = 15.5 + Math.cos(t * 0.16) * 1;
    }
  }

  function updateCamera(dt, t) {
    var cam = three.camera;
    if (!cam) return;
    var w = window.innerWidth;
    var h = Math.max(1, window.innerHeight);
    var aspect = w / h;

    if (!state.active) {
      state.orbitAngle = 0.6 + t * 0.075;
      var rad = 22.5 + Math.sin(t * 0.17) * 1.2;
      var desired = new THREE.Vector3(
        Math.cos(state.orbitAngle) * rad,
        8.8 + Math.sin(t * 0.21) * 0.9,
        Math.sin(state.orbitAngle) * rad
      );
      cam.position.lerp(desired, 1 - Math.exp(-dt * 1.6));
      three.look.lerp(new THREE.Vector3(0, 1.6, 0), 1 - Math.exp(-dt * 2));
      three.fov = damp(three.fov, aspect < 0.8 ? 55 : 45, 2.5, dt);
      if (Math.abs(three.fov - cam.fov) > 0.01) {
        cam.fov = three.fov;
        cam.updateProjectionMatrix();
      }
      cam.lookAt(three.look);
      return;
    }

    three.fov = damp(three.fov, aspect < 0.8 ? 56 : 45, 3, dt);
    if (Math.abs(three.fov - cam.fov) > 0.01) {
      cam.fov = three.fov;
      cam.updateProjectionMatrix();
    }
    var zf = clamp(1.02 / aspect, 1, 1.72);
    var leadX = state.vel.x * 0.16;
    var leadZ = state.vel.z * 0.16;
    var desPos = new THREE.Vector3(
      state.player.x + leadX,
      7.4 * (1 + (zf - 1) * 0.45) + Math.sin(t * 0.8) * 0.12,
      state.player.z + leadZ + 11.8 * zf
    );
    var desLook = new THREE.Vector3(
      state.player.x + leadX * 0.5,
      1.15,
      state.player.z - 1.1 + leadZ * 0.3
    );
    if (state.snapCam) {
      state.snapCam = false;
      cam.position.copy(desPos);
      three.look.copy(desLook);
    } else {
      var since = t - state.activeSince;
      var rate = since < 1.9 ? 2.8 : 5;
      cam.position.lerp(desPos, 1 - Math.exp(-dt * rate));
      three.look.lerp(desLook, 1 - Math.exp(-dt * (rate + 1.5)));
    }
    cam.lookAt(three.look);
  }

  var projVec = null;
  function project3D(x, y, z) {
    if (!three.camera) return { x: 0, y: 0, visible: false };
    if (!projVec) projVec = new THREE.Vector3();
    projVec.set(x, y, z).project(three.camera);
    var w = window.innerWidth;
    var h = window.innerHeight;
    return {
      x: (projVec.x * 0.5 + 0.5) * w,
      y: (-projVec.y * 0.5 + 0.5) * h,
      visible: projVec.z < 1 && projVec.z > -1 && Math.abs(projVec.x) < 1.15 && Math.abs(projVec.y) < 1.2
    };
  }

  function initThree() {
    if (!THREE || !THREE.WebGLRenderer) return false;
    try {
      var test = document.createElement('canvas');
      var gl = test.getContext('webgl2') || test.getContext('webgl') || test.getContext('experimental-webgl');
      if (!gl) return false;
      three.lowPower = window.innerWidth < 820 ||
        (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
        /Mobi|Android/i.test(navigator.userAgent || '');

      var renderer = new THREE.WebGLRenderer({
        antialias: !three.lowPower, alpha: true, powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, three.lowPower ? 1.6 : 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setClearColor(0x000000, 0);
      if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.enabled = !three.lowPower;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      els.stage.appendChild(renderer.domElement);

      var scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x050817, 0.0085);
      var camera = new THREE.PerspectiveCamera(46, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 240);
      three.look = new THREE.Vector3(0, 1.6, 0);
      camera.position.set(Math.cos(0.6) * 22.5, 8.8, Math.sin(0.6) * 22.5);
      camera.lookAt(three.look);

      three.renderer = renderer;
      three.scene = scene;
      three.camera = camera;
      state.mode = 'three';

      scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x1a1035, 1.25));
      var sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
      sun.position.set(11, 19, 9);
      if (!three.lowPower) {
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.camera.left = -18;
        sun.shadow.camera.right = 18;
        sun.shadow.camera.top = 18;
        sun.shadow.camera.bottom = -18;
        sun.shadow.camera.near = 1;
        sun.shadow.camera.far = 55;
        sun.shadow.bias = -0.0006;
        sun.shadow.normalBias = 0.04;
      }
      scene.add(sun);
      var rimLight = new THREE.DirectionalLight(0x5ce1e6, 0.9);
      rimLight.position.set(-14, 7, -13);
      scene.add(rimLight);
      var warmLight = new THREE.DirectionalLight(0xff7bd5, 0.35);
      warmLight.position.set(-6, 4, 14);
      scene.add(warmLight);

      var root = new THREE.Group();
      scene.add(root);
      buildSky(scene);
      buildIsland(root);
      buildCore(root);
      buildStations(root);
      buildShards(root);
      buildGuide(root);
      buildDrone(root);
      buildProps(root);

      updateScene(0, 0);
      updateCamera(0, 0);
      renderer.render(scene, camera);
      return true;
    } catch (err) {
      try {
        if (three.renderer && three.renderer.domElement && three.renderer.domElement.parentNode) {
          three.renderer.domElement.parentNode.removeChild(three.renderer.domElement);
        }
      } catch (e2) {}
      three.renderer = null;
      three.scene = null;
      three.camera = null;
      state.mode = 'none';
      return false;
    }
  }

  /* ───────────── Canvas 2D fallback ───────────── */

  var fb = { canvas: null, ctx: null, dpr: 1 };

  function initFallback() {
    state.mode = 'fallback';
    try {
      els.stage.innerHTML = '';
      var wrap = document.createElement('div');
      wrap.className = 'stage-fallback';
      var cv = document.createElement('canvas');
      wrap.appendChild(cv);
      els.stage.appendChild(wrap);
      fb.canvas = cv;
      fb.ctx = cv.getContext('2d');
      resizeFallback();
    } catch (err) {
      state.mode = 'none';
    }
  }

  function resizeFallback() {
    if (!fb.canvas) return;
    var w = window.innerWidth;
    var h = window.innerHeight;
    fb.dpr = Math.min(2, window.devicePixelRatio || 1);
    fb.canvas.width = Math.max(1, Math.round(w * fb.dpr));
    fb.canvas.height = Math.max(1, Math.round(h * fb.dpr));
  }

  function fbMetrics() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var rpx = Math.min(w * 0.44, h * 0.3);
    return { w: w, h: h, cx: w / 2, cy: h * 0.5, s: rpx / 15.4 };
  }

  function project2D(x, y, z) {
    var m = fbMetrics();
    return {
      x: m.cx + x * m.s,
      y: m.cy + z * m.s - (y || 0) * m.s * 0.55,
      visible: true
    };
  }

  function renderFallback(t) {
    var g = fb.ctx;
    if (!g) return;
    var m = fbMetrics();
    var cx = m.cx;
    var cy = m.cy;
    var s = m.s;
    var X = function (x) { return cx + x * s; };
    var Y = function (z) { return cy + z * s; };

    g.setTransform(fb.dpr, 0, 0, fb.dpr, 0, 0);
    g.clearRect(0, 0, m.w, m.h);

    // planet disc
    var bg = g.createRadialGradient(cx - 22, cy - 38, 6, cx, cy, 15.4 * s);
    bg.addColorStop(0, '#22416b');
    bg.addColorStop(0.62, '#142645');
    bg.addColorStop(1, '#0a1428');
    g.beginPath();
    g.arc(cx, cy, 15.4 * s, 0, TAU);
    g.fillStyle = bg;
    g.shadowColor = 'rgba(92, 225, 230, 0.5)';
    g.shadowBlur = 26;
    g.fill();
    g.shadowBlur = 0;
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(92, 225, 230, 0.55)';
    g.stroke();

    // rings
    [3.65, 7.1, 10.6, 13.4].forEach(function (r) {
      g.beginPath();
      g.arc(cx, cy, r * s, 0, TAU);
      g.strokeStyle = 'rgba(160, 200, 255, 0.14)';
      g.lineWidth = 1;
      g.stroke();
    });
    g.strokeStyle = 'rgba(143, 184, 255, 0.12)';
    for (var li = 0; li < 12; li++) {
      var la = (li / 12) * TAU;
      g.beginPath();
      g.moveTo(cx + Math.cos(la) * 3.75 * s, cy + Math.sin(la) * 3.75 * s);
      g.lineTo(cx + Math.cos(la) * 13.25 * s, cy + Math.sin(la) * 13.25 * s);
      g.stroke();
    }

    // station paths
    D.stations.forEach(function (st) {
      var a = st.angle * DEG;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 3.8 * s, cy + Math.sin(a) * 3.8 * s);
      g.lineTo(cx + Math.cos(a) * 7.6 * s, cy + Math.sin(a) * 7.6 * s);
      g.strokeStyle = hexA(st.accent, 0.5);
      g.lineWidth = 2;
      g.stroke();
    });

    // plaza / core
    g.beginPath();
    g.arc(cx, cy, 2.55 * s, 0, TAU);
    g.fillStyle = 'rgba(92, 225, 230, 0.09)';
    g.fill();
    g.strokeStyle = 'rgba(92, 225, 230, 0.5)';
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 1.5 * s, 0, TAU);
    g.fillStyle = '#132440';
    g.fill();
    var cp = 0.5 * s * (1 + Math.sin(t * 2.2) * 0.12);
    g.save();
    g.translate(cx, cy - 1.55 * s);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#b9fff4';
    g.shadowColor = '#5ce1e6';
    g.shadowBlur = 18;
    g.fillRect(-cp / 1.4, -cp / 1.4, cp * 1.4, cp * 1.4);
    g.restore();
    g.beginPath();
    g.arc(cx, cy, 1.02 * s, 0, TAU);
    g.strokeStyle = 'rgba(201, 248, 90, 0.35)';
    g.lineWidth = 1.2;
    g.stroke();

    // stations
    D.stations.forEach(function (st, i) {
      var p = stationPos(st);
      var sx = X(p.x);
      var sy = Y(p.z);
      var done = !!state.stationDone[st.id];
      var near = !!(state.near && state.near.id === st.id);
      var rad = 1.62 * s;
      if (!done || near) {
        g.beginPath();
        g.arc(sx, sy, rad + 4 + Math.sin(t * 2.4 + i) * 3 + (near ? 5 : 0), 0, TAU);
        g.strokeStyle = hexA(st.accent, near ? 0.8 : 0.32);
        g.lineWidth = near ? 2 : 1.2;
        g.stroke();
      }
      g.beginPath();
      g.arc(sx, sy, rad, 0, TAU);
      g.fillStyle = 'rgba(10, 17, 34, 0.9)';
      g.fill();
      g.strokeStyle = st.accent;
      g.lineWidth = 2;
      g.stroke();
      var drad = 0.4 * s * (done ? 1.05 : 1 + Math.sin(t * 2.2 + i) * 0.07);
      g.beginPath();
      g.arc(sx, sy, drad, 0, TAU);
      g.fillStyle = done ? '#c9f85a' : st.accent;
      g.shadowColor = done ? '#c9f85a' : st.accent;
      g.shadowBlur = 14;
      g.fill();
      g.shadowBlur = 0;
      if (done) {
        g.strokeStyle = '#061008';
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(sx - drad * 0.42, sy);
        g.lineTo(sx - drad * 0.08, sy + drad * 0.32);
        g.lineTo(sx + drad * 0.46, sy - drad * 0.34);
        g.stroke();
      }
    });

    // shards
    D.shards.forEach(function (sh, i) {
      var sx = X(sh.x);
      var sy = Y(sh.z);
      var got = !!state.shardCollected[sh.id];
      g.save();
      g.translate(sx, sy + Math.sin(t * 2.2 + i) * 2);
      g.rotate(Math.PI / 4);
      if (got) {
        g.strokeStyle = 'rgba(255, 191, 90, 0.3)';
        g.lineWidth = 1.4;
        g.strokeRect(-4, -4, 8, 8);
      } else {
        g.fillStyle = '#ffbf5a';
        g.shadowColor = '#ffbf5a';
        g.shadowBlur = 16;
        g.fillRect(-5, -5, 10, 10);
        g.shadowBlur = 0;
      }
      g.restore();
      if (!got) {
        g.beginPath();
        g.arc(sx, sy, 9 + Math.sin(t * 3 + i) * 3, 0, TAU);
        g.strokeStyle = 'rgba(255, 191, 90, 0.38)';
        g.lineWidth = 1.2;
        g.stroke();
      }
    });

    // guide
    var gx = X(D.guide.x);
    var gy = Y(D.guide.z);
    g.beginPath();
    g.arc(gx, gy, 0.65 * s, 0, TAU);
    g.fillStyle = 'rgba(92, 225, 230, 0.22)';
    g.fill();
    g.strokeStyle = '#5ce1e6';
    g.lineWidth = 1.6;
    g.stroke();
    g.beginPath();
    g.arc(gx, gy, (0.92 + Math.sin(t * 2.1) * 0.08) * s, 0, TAU);
    g.strokeStyle = 'rgba(92, 225, 230, 0.4)';
    g.lineWidth = 1.2;
    g.stroke();
    g.beginPath();
    g.arc(gx, gy, 0.16 * s, 0, TAU);
    g.fillStyle = '#9ff8ff';
    g.shadowColor = '#5ce1e6';
    g.shadowBlur = 10;
    g.fill();
    g.shadowBlur = 0;

    // player
    var px = X(state.player.x);
    var py = Y(state.player.z);
    g.beginPath();
    g.arc(px, py, 14 + Math.sin(t * 2.6) * 2, 0, TAU);
    g.fillStyle = 'rgba(201, 248, 90, 0.12)';
    g.fill();
    g.save();
    g.translate(px, py);
    g.rotate(-state.facing);
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(7.5, 8);
    g.lineTo(0, 4);
    g.lineTo(-7.5, 8);
    g.closePath();
    g.fillStyle = '#e8ffb0';
    g.shadowColor = '#c9f85a';
    g.shadowBlur = 14;
    g.fill();
    g.restore();
  }

  /* ───────────── Loop + resize ───────────── */

  function onResize() {
    var w = window.innerWidth;
    var h = Math.max(1, window.innerHeight);
    if (state.mode === 'three' && three.renderer && three.camera) {
      three.camera.aspect = w / h;
      three.camera.updateProjectionMatrix();
      three.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, three.lowPower ? 1.6 : 2));
      three.renderer.setSize(w, h);
    } else if (state.mode === 'fallback') {
      resizeFallback();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var t = now / 1000;
    if (!state.last) state.last = t;
    var dt = Math.min(0.05, Math.max(0.001, t - state.last));
    state.last = t;
    state.time = t;
    state.frame++;

    if (state.mode === 'three') {
      updateSim(dt, t);
      updateScene(dt, t);
      updateCamera(dt, t);
      if (three.renderer && three.scene && three.camera) three.renderer.render(three.scene, three.camera);
      updateLabels(project3D);
      if (state.frame % 2 === 0) drawRadar(t);
    } else if (state.mode === 'fallback') {
      updateSim(dt, t);
      renderFallback(t);
      updateLabels(project2D);
      if (state.frame % 2 === 0) drawRadar(t);
    }
  }

  /* ───────────── Public API ───────────── */

  var AQWorld = {
    init: function (options) {
      opts = options || {};
      els.stage = document.getElementById('stage');
      els.labels = document.getElementById('stationLabels');
      els.radar = document.getElementById('radar');
      if (!els.stage) return null;
      buildLabelTargets();
      buildLabels();
      bindInput();
      if (!initThree()) initFallback();
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', function () { setTimeout(onResize, 150); });
      requestAnimationFrame(frame);
      return AQWorld;
    },

    setActive: function (value) {
      var next = !!value;
      if (next && !state.active) {
        state.active = true;
        state.activeSince = state.time;
        state.snapCam = false;
      } else if (!next) {
        state.active = false;
        clearInput();
        computeNear();
      }
    },

    isActive: function () { return state.active; },
    is3D: function () { return state.mode === 'three'; },
    getMode: function () { return state.mode; },
    getNear: function () { return state.near; },
    getPlayer: function () { return { x: state.player.x, z: state.player.z, facing: state.facing }; },

    refreshNear: function () {
      state.nearKey = '__force__';
      computeNear();
    },

    warpTo: function (x, z) {
      var rr = Math.hypot(x, z);
      if (rr > WALK_R) { x = (x / rr) * WALK_R; z = (z / rr) * WALK_R; }
      var solved = resolveCollisions(x, z);
      state.player.x = solved.x;
      state.player.z = solved.z;
      state.vel.x = 0;
      state.vel.z = 0;
      state.snapCam = true;
      computeNear();
    },

    warpToStation: function (id) {
      var st = null;
      for (var i = 0; i < D.stations.length; i++) if (D.stations[i].id === id) st = D.stations[i];
      if (!st) return;
      var a = st.angle * DEG;
      var p = stationPos(st);
      var landR = st.radius - 2.35;
      var lx = Math.cos(a) * landR;
      var lz = Math.sin(a) * landR;
      state.facing = Math.atan2(-(p.x - lx), -(p.z - lz));
      this.warpTo(lx, lz);
    },

    warpToGuide: function () {
      var gx = D.guide.x;
      var gz = D.guide.z;
      var gl = Math.hypot(gx, gz) || 1;
      var lx = gx - (gx / gl) * 2.32;
      var lz = gz - (gz / gl) * 2.32;
      state.facing = Math.atan2(-(gx - lx), -(gz - lz));
      this.warpTo(lx, lz);
    },

    setStationDone: function (id, done) {
      if (!(id in state.stationDone)) return;
      state.stationDone[id] = !!done;
    },

    setShards: function (map) {
      var isArr = Array.isArray(map);
      for (var i = 0; i < D.shards.length; i++) {
        var id = D.shards[i].id;
        state.shardCollected[id] = isArr ? map.indexOf(id) !== -1 : !!(map && map[id]);
      }
      for (var j = 0; j < state.shardObjs.length; j++) {
        var o = state.shardObjs[j];
        o.group.visible = !state.shardCollected[o.id];
      }
    }
  };

  window.AQWorld = AQWorld;
})();
