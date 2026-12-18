/* Mobile-portrait rotate warning for games. Shows only on touch devices in portrait.
   Usage: window.initRotateGate({ onBlock, onUnblock, onChange }) */
(function () {
  'use strict';

  function isTouchDevice() {
    try {
      if (window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches)) return true;
    } catch (e) {}
    return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  }

  window.initRotateGate = function (opts) {
    opts = opts || {};
    var gate = document.getElementById('rotateGate');
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'rotateGate';
      gate.className = 'rotate-gate';
      gate.setAttribute('role', 'dialog');
      gate.setAttribute('aria-modal', 'true');
      gate.setAttribute('aria-label', 'Поверни телефон горизонтально');
      gate.setAttribute('aria-hidden', 'true');
      gate.innerHTML =
        '<div class="rotate-gate__card">' +
          '<div class="rotate-gate__icon" aria-hidden="true"><span class="rotate-gate__phone"></span></div>' +
          '<h2 class="rotate-gate__title">Поверни телефон горизонтально</h2>' +
          '<p class="rotate-gate__text">Игра создана для широкого экрана. Переверни устройство, чтобы продолжить.</p>' +
          '<button type="button" class="rotate-gate__btn" id="rotateGateBtn">Повернуть экран</button>' +
          '<p class="rotate-gate__hint">или включи автоповорот и переверни телефон вручную</p>' +
        '</div>';
      document.body.appendChild(gate);
    }
    var btn = gate.querySelector('.rotate-gate__btn');
    var hint = gate.querySelector('.rotate-gate__hint');
    var blocked = false;

    function evaluate() {
      var need = isTouchDevice() && window.innerHeight > window.innerWidth * 0.98;
      gate.classList.toggle('is-on', need);
      gate.setAttribute('aria-hidden', need ? 'false' : 'true');
      document.documentElement.classList.toggle('needs-rotate', need);
      if (need !== blocked) {
        blocked = need;
        if (opts.onChange) { try { opts.onChange(blocked); } catch (e) {} }
        if (need && opts.onBlock) { try { opts.onBlock(); } catch (e) {} }
        if (!need && opts.onUnblock) { try { opts.onUnblock(); } catch (e) {} }
      }
      return need;
    }

    if (btn) {
      btn.addEventListener('click', function () {
        var p = null;
        try {
          if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            p = document.documentElement.requestFullscreen();
          }
        } catch (e) {}
        Promise.resolve(p).catch(function () {}).then(function () {
          try {
            if (screen.orientation && screen.orientation.lock) {
              return screen.orientation.lock('landscape');
            }
          } catch (e) {}
        }).catch(function () {}).then(function () {
          if (hint) hint.textContent = 'Переверни телефон вручную — экран подстроится сам';
          setTimeout(evaluate, 250);
          setTimeout(evaluate, 700);
          setTimeout(evaluate, 1400);
        });
      });
    }

    window.addEventListener('resize', evaluate);
    window.addEventListener('orientationchange', function () {
      setTimeout(evaluate, 80);
      setTimeout(evaluate, 350);
      setTimeout(evaluate, 900);
    });
    evaluate();
    return {
      evaluate: evaluate,
      isBlocked: function () { return blocked; },
    };
  };
})();
