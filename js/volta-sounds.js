 






























window.VoltaSounds = (function () {
  'use strict';

  var PREF_KEY = 'volta_sounds_enabled';

  var SOUND_SRC =
    (typeof window.VOLTA_INLINE_SOUNDS === 'object' && window.VOLTA_INLINE_SOUNDS &&
      window.VOLTA_INLINE_SOUNDS['sounds/ui-click.mp3']) ||
    'sounds/ui-click.mp3';

  var VOLUME = 1.0;
  var POOL_MAX = 8;

  var pool = [];
  var primed = false;
  var ctx = null;
  var decodedBuffer = null;
  var loadingBuffer = false;
  var _lastPlayAt = 0;

  function enabled() {
    try { return localStorage.getItem(PREF_KEY) !== '0'; } catch (e) { return true; }
  }
  function setEnabled(on) {
    try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch (e) {}
    return enabled();
  }

  function ensureContext(forceNew) {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      if (forceNew && ctx && ctx.state !== 'closed') {
        try { ctx.close().catch(function () {}); } catch (e) {}
        ctx = null;
        decodedBuffer = null;
        loadingBuffer = false;
      }
      if (!ctx || ctx.state === 'closed') {
        ctx = new C();
        decodedBuffer = null;
        loadingBuffer = false;
      }
      if (ctx.state !== 'running') {
        var r = ctx.resume();
        if (r && r.catch) r.catch(function () {});
      }
      return ctx;
    } catch (e) { return null; }
  }

  function loadBuffer() {
    if (decodedBuffer || loadingBuffer) return;
    var c = ensureContext();
    if (!c || typeof fetch !== 'function') return;
    loadingBuffer = true;
    fetch(SOUND_SRC)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then(function (ab) {
        return new Promise(function (resolve, reject) {
          var p = c.decodeAudioData(ab, resolve, reject);
          if (p && typeof p.then === 'function') p.then(resolve, reject);
        });
      })
      .then(function (buf) {
        decodedBuffer = buf;
        loadingBuffer = false;
      })
      .catch(function () {
        loadingBuffer = false;
      });
  }

  function makeAudio() {
    try {
      var a = document.createElement('audio');
      a.src = SOUND_SRC;
      a.preload = 'auto';
      a.volume = VOLUME;
      return a;
    } catch (e) { return null; }
  }

  function wakeAudio() {
    var c = ensureContext();
    if (c && c.state !== 'running') {
      try {
        var r = c.resume();
        if (r && r.catch) {
          r.catch(function () {
            if (c.state === 'interrupted' || c.state === 'closed') {
              ensureContext(true);
              loadBuffer();
            }
          });
        }
      } catch (e) {}
    }
    loadBuffer();
  }

  function prime() {
    wakeAudio();
    if (primed) return;
    primed = true;
    for (var i = 0; i < 3; i++) {
      var a = makeAudio();
      if (a) { try { a.load(); } catch (e) {} pool.push(a); }
    }
  }
  try {
    document.addEventListener('pointerdown', prime, { passive: true, capture: true });
    document.addEventListener('touchstart', prime, { passive: true, capture: true });
    document.addEventListener('keydown', prime, { passive: true, capture: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        wakeAudio();
        pool.forEach(function (a) { try { if (a.error) a.load(); } catch (e) {} });
      }
    });
    window.addEventListener('pageshow', wakeAudio);
    window.addEventListener('focus', wakeAudio);
  } catch (e) {}
  try { loadBuffer(); } catch (e) {}

  function playHtmlAudio() {
    try {
      var a = null;
      for (var i = 0; i < pool.length; i++) {
        if ((pool[i].paused || pool[i].ended) && !pool[i].error) { a = pool[i]; break; }
      }
      if (!a) {
        if (pool.length < POOL_MAX) { a = makeAudio(); if (a) pool.push(a); }
        else {
          a = makeAudio();
          if (a) pool[0] = a;
          else a = pool[0];
        }
      }
      if (!a) return;
      a.muted = false;
      a.volume = VOLUME;
      try { a.currentTime = 0; } catch (e) {}
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function playBufferNow(c) {
    var src = c.createBufferSource();
    src.buffer = decodedBuffer;
    var gain = c.createGain();
    gain.gain.value = VOLUME;
    src.connect(gain);
    gain.connect(c.destination);
    src.start(0);
  }

  function play(name) {
    try {
      if (!enabled()) return;
      var now = Date.now();
      if (now - _lastPlayAt < 35) return;
      _lastPlayAt = now;

      prime();
      var c = ensureContext();
      if (c && decodedBuffer) {
        if (c.state === 'running') {
          try {
            playBufferNow(c);
            return;
          } catch (e) {}
        } else {
          try {
            var r = c.resume();
            if (r && typeof r.then === 'function') {
              r.then(function () {
                if (c.state === 'running' && decodedBuffer) {
                  try { playBufferNow(c); return; } catch (e) {}
                }
                playHtmlAudio();
              }).catch(function () {
                ensureContext(true);
                loadBuffer();
                playHtmlAudio();
              });
              return;
            }
          } catch (e) {}
        }
      }
      playHtmlAudio();
    } catch (e) {}
  }

  var BUTTON_SEL = 'button, [role="button"], .btn, .bottom-nav-item, .bottom-nav-more-item, .side-btn, .toggle-btn, .auth-tab, .plan-ex-chip, .plan-food-chip-btn, .history-see-more, .vcoach-chip, .sport-card, .mood-card, input[type="submit"], input[type="button"]';

  function isButtonish(el) {
    if (!el || !el.closest) return false;
    return !!el.closest(BUTTON_SEL);
  }

  document.addEventListener('click', function (e) {
    try {
      if (!enabled()) return;
      var t = e.target;
      if (!isButtonish(t)) return;
      var btn = t.closest(BUTTON_SEL);
      if (!btn || btn.disabled) return;

      var cs = window.getComputedStyle ? getComputedStyle(btn) : null;
      if (cs && cs.pointerEvents === 'none') return;

      if (btn.classList.contains('toggle-btn')) { play('toggle'); return; }
      if (btn.closest('#vcoach-chips')) { play('pop'); return; }
      if (btn.closest('.builder-lib-item') || btn.classList.contains('plan-ex-chip')) { play('pop'); return; }
      play('tap');
    } catch (err) {}
  }, true);

  return {
    play: play,
    enabled: enabled,
    isEnabled: enabled,
    setEnabled: setEnabled,
    tap: function () { play('tap'); },
    pop: function () { play('pop'); },
    toggle: function () { play('toggle'); },
    success: function () { play('success'); },
    win: function () { play('win'); },
    error: function () { play('error'); },
    whoosh: function () { play('whoosh'); }
  };
})();

 
 
function setSounds(on) {
  var onNow = (typeof VoltaSounds !== 'undefined') ? VoltaSounds.setEnabled(!!on) : !!on;
  var onBtn = document.getElementById('sound-on-btn');
  var offBtn = document.getElementById('sound-off-btn');
  if (onBtn) onBtn.classList.toggle('active', onNow);
  if (offBtn) offBtn.classList.toggle('active', !onNow);
  if (onNow && typeof VoltaSounds !== 'undefined') VoltaSounds.play('toggle');
  if (typeof positionToggleThumbs === 'function') {
    requestAnimationFrame(positionToggleThumbs);
  }
}
function initSoundsToggle() {
  var onNow = (typeof VoltaSounds !== 'undefined') ? VoltaSounds.enabled() : true;
  var onBtn = document.getElementById('sound-on-btn');
  var offBtn = document.getElementById('sound-off-btn');
  if (onBtn) onBtn.classList.toggle('active', onNow);
  if (offBtn) offBtn.classList.toggle('active', !onNow);
  if (typeof positionToggleThumbs === 'function') {
    requestAnimationFrame(positionToggleThumbs);
  }
}
