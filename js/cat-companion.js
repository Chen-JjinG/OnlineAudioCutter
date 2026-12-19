/* Shared website mascot. Sprite frames and timings are from VVcat_Web_Assets. */
(() => {
  'use strict';

  const cell = 240;
  const columns = 3;
  const motions = {
    idle: { start: 0, times: [1390, 220, 90, 140, 90, 220, 60], repeatFrom: 0 },
    lift: { start: 7, times: [90, 100, 120, 120, 120, 150], repeatFrom: 2 },
    edge: { start: 13, times: [90, 100, 90, 100, 130, 110, 110, 100] },
    peek: { start: 21, times: [1330, 80, 120, 80, 560, 100, 180], repeatFrom: 0 },
  };
  const rows = Math.ceil((motions.peek.start + motions.peek.times.length) / columns);

  function mount(cat, { header, footer, storageKey }) {
    const panel = cat.querySelector('.vvcat-panel');
    const figure = cat.querySelector('.vvcat-figure');
    const dockButton = cat.querySelector('.vvcat-dock');
    const peekButton = cat.querySelector('.vvcat-peek');
    const canvas = cat.querySelector('.vvcat-sprite');
    const context = canvas.getContext('2d');
    const sheet = new Image();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const viewportWidth = () => document.documentElement.clientWidth;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    let ready = false;
    let timer = 0;
    let drag = null;
    let moved = false;

    function play(name, { reverse = false, complete } = {}) {
      window.clearTimeout(timer);
      if (!ready) return;
      const { start, times, repeatFrom } = motions[name];
      const last = times.length - 1;
      let index = reverse ? last : 0;
      function draw() {
        // Reuse the identical tile on both sides of a seam, even after lossy WebP encoding.
        let tile = start + index;
        if (index === last && repeatFrom === 0) tile = start;
        if (name === 'edge') {
          if (index === 0) tile = motions.idle.start;
          if (index === last) tile = motions.peek.start;
          // Travel only during the two airborne frames, in either direction.
          if (index === (reverse ? 3 : 2)) cat.toggleAttribute('data-at-wall', !reverse);
        }
        canvas.dataset.frame = String(index + 1);
        context.clearRect(0, 0, cell, cell);
        context.drawImage(sheet, tile % columns * cell, Math.floor(tile / columns) * cell, cell, cell, 0, 0, cell, cell);
        if (reducedMotion.matches) return;
        timer = window.setTimeout(() => {
          index += reverse ? -1 : 1;
          if (index < 0 || index > last) {
            if (repeatFrom === undefined) { complete?.(); return; }
            index = repeatFrom;
          }
          draw();
        }, times[index]);
      }
      canvas.dataset.motion = name;
      draw();
    }

    function position(left, top) {
      const minTop = header.getBoundingClientRect().height + 6;
      const maxTop = window.innerHeight - footer.getBoundingClientRect().height - cat.offsetHeight - 4;
      const maxLeft = Math.max(4, viewportWidth() - cat.offsetWidth - 4);
      cat.style.left = `${clamp(left, 4, maxLeft)}px`;
      cat.style.top = `${clamp(top, minTop, Math.max(minTop, maxTop))}px`;
      cat.style.right = cat.style.bottom = 'auto';
    }

    function fitDock() {
      const edge = cat.dataset.dock;
      if (!edge) {
        cat.style.removeProperty('--vvcat-offset');
        return;
      }
      const left = edge === 'left' ? 0 : viewportWidth() - cat.offsetWidth;
      cat.style.setProperty('--vvcat-offset', `${left - parseFloat(cat.style.left)}px`);
    }

    function park() {
      cat.dataset.phase = 'parked';
      cat.setAttribute('data-at-wall', '');
      play('peek');
    }

    function dock(edge, animate = false, moveFocus = false) {
      if (!ready || cat.dataset.dock) return;
      if (!cat.style.left) {
        const { left, top } = cat.getBoundingClientRect();
        position(left, top);
      }
      cat.dataset.dock = edge;
      fitDock();
      panel.inert = true;
      peekButton.hidden = false;
      if (moveFocus) peekButton.focus({ preventScroll: true });
      if (animate && !reducedMotion.matches) {
        cat.dataset.phase = 'entering';
        play('edge', { complete: park });
      } else park();
      savePosition();
    }

    function restore() {
      delete cat.dataset.phase;
      delete cat.dataset.dock;
      cat.removeAttribute('data-at-wall');
      fitDock();
      panel.inert = false;
      peekButton.hidden = true;
      play('idle');
      savePosition();
    }

    function leave() {
      if (cat.dataset.phase !== 'parked') return;
      const returnFocus = document.activeElement === peekButton;
      function finish() {
        const focused = returnFocus && document.activeElement === peekButton;
        restore();
        if (focused) dockButton.focus({ preventScroll: true });
      }
      cat.dataset.phase = 'leaving';
      if (reducedMotion.matches) finish();
      else play('edge', { reverse: true, complete: finish });
    }

    function savePosition() {
      const left = parseFloat(cat.style.left);
      const top = parseFloat(cat.style.top);
      try { localStorage.setItem(storageKey, JSON.stringify({ left, top, edge: cat.dataset.dock })); } catch (_) { /* Storage is optional. */ }
    }

    let savedEdge;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Number.isFinite(saved?.left) && Number.isFinite(saved?.top)) {
        position(saved.left, saved.top);
        if (saved.edge === 'left' || saved.edge === 'right') savedEdge = saved.edge;
      }
    } catch (_) { /* Invalid or unavailable storage. */ }

    dockButton.addEventListener('click', () => {
      const rect = cat.getBoundingClientRect();
      dock(rect.left + rect.width / 2 < viewportWidth() / 2 ? 'left' : 'right', true, true);
    });
    peekButton.addEventListener('click', leave);

    figure.addEventListener('pointerdown', event => {
      if (cat.dataset.dock || !event.isPrimary || event.button !== 0) return;
      const { left, top } = cat.getBoundingClientRect();
      moved = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top };
      figure.setPointerCapture(event.pointerId);
    });
    figure.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved) {
        if (Math.hypot(dx, dy) < 6) return;
        moved = true;
        savedEdge = undefined;
        cat.classList.add('is-dragging');
        play('lift');
      }
      position(drag.left + dx, drag.top + dy);
    });
    function finishDrag(event) {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      cat.classList.remove('is-dragging');
      if (!moved) return;
      let edge = null;
      if (event.type === 'pointerup') {
        if (event.clientX <= 42) edge = 'left';
        else if (event.clientX >= viewportWidth() - 42) edge = 'right';
      }
      if (edge && ready) dock(edge, true, panel.contains(document.activeElement));
      else { play('idle'); savePosition(); }
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) figure.addEventListener(type, finishDrag);
    figure.addEventListener('click', event => {
      if (moved && event.detail) event.preventDefault();
      moved = false;
    });
    figure.addEventListener('dragstart', event => event.preventDefault());

    function fitToViewport() {
      if (!cat.style.left || !cat.offsetWidth) return;
      position(parseFloat(cat.style.left), parseFloat(cat.style.top));
      fitDock();
    }
    window.addEventListener('resize', fitToViewport);
    const observer = new ResizeObserver(fitToViewport);
    for (const element of [cat, header, footer]) observer.observe(element);
    reducedMotion.addEventListener('change', () => {
      if (cat.dataset.phase === 'leaving') restore();
      else if (cat.dataset.dock) park();
      else play(drag && moved ? 'lift' : 'idle');
    });
    sheet.addEventListener('load', () => {
      if (!context || sheet.naturalWidth !== cell * columns || sheet.naturalHeight !== cell * rows) return;
      ready = true;
      cat.classList.add('vvcat-ready');
      dockButton.disabled = false;
      if (savedEdge && !drag) dock(savedEdge);
      else play(drag && moved ? 'lift' : 'idle');
    }, { once: true });
    sheet.src = canvas.dataset.sprite;
  }

  window.VvcatCompanion = { mount };
})();
