(() => {
  'use strict';

  const MIN_SPEED = 0.1;
  const MAX_SPEED = 16.0;
  const DEFAULT_SPEED = 1.0;
  const STEP = 0.1;
  const STORAGE_KEY = 'playbackSpeed';

  const speedInput = document.getElementById('speedInput');
  const speedPill = document.getElementById('speedPill');
  const upBtn = document.getElementById('upBtn');
  const downBtn = document.getElementById('downBtn');
  const resetBtn = document.getElementById('resetBtn');

  let currentSpeed = DEFAULT_SPEED;
  let holdDelayTimer = 0;
  let holdRepeatTimer = 0;

  function clampSpeed(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULT_SPEED;
    const clamped = Math.min(MAX_SPEED, Math.max(MIN_SPEED, num));
    return Math.round(clamped * 1000) / 1000;
  }

  function formatInputValue(speed) {
    const rounded = Math.round(speed * 1000) / 1000;
    return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
  }

  function render(speed, updateInput = true) {
    const formatted = formatInputValue(speed);
    speedPill.textContent = `${formatted}x`;
    resetBtn.disabled = Math.abs(speed - DEFAULT_SPEED) < 0.0005;
    if (updateInput) {
      speedInput.value = formatted;
    }
  }

  function broadcastToActiveTab(speed) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') return;
      chrome.tabs.sendMessage(
        tab.id,
        { type: 'SET_SPEED', speed, showBadge: true },
        () => {
          // Ignore errors on restricted browser pages without content scripts.
          void chrome.runtime.lastError;
        }
      );
    });
  }

  function applySpeed(nextSpeed, updateInput = true) {
    currentSpeed = clampSpeed(nextSpeed);
    render(currentSpeed, updateInput);
    chrome.storage.local.set({ [STORAGE_KEY]: currentSpeed });
    broadcastToActiveTab(currentSpeed);
  }

  function commitRawInput() {
    const raw = speedInput.value.trim().replace(',', '.');
    if (!raw) {
      render(currentSpeed, true);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      render(currentSpeed, true);
      return;
    }
    applySpeed(parsed, true);
  }

  function stepSpeed(delta) {
    applySpeed(currentSpeed + delta, true);
  }

  function stopHold() {
    clearTimeout(holdDelayTimer);
    clearInterval(holdRepeatTimer);
    holdDelayTimer = 0;
    holdRepeatTimer = 0;
  }

  function bindArrowButton(btn, delta) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      stepSpeed(delta);
      stopHold();
      holdDelayTimer = setTimeout(() => {
        holdRepeatTimer = setInterval(() => stepSpeed(delta), 75);
      }, 340);
    });

    btn.addEventListener('pointerup', stopHold);
    btn.addEventListener('pointerleave', stopHold);
    btn.addEventListener('pointercancel', stopHold);

    // Support keyboard activation (Enter / Space) without double-firing on mouse click.
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) stepSpeed(delta);
    });
  }

  speedInput.addEventListener('input', () => {
    const raw = speedInput.value.trim().replace(',', '.');
    if (!raw || raw.endsWith('.')) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    if (parsed >= MIN_SPEED && parsed <= MAX_SPEED) {
      applySpeed(parsed, false);
    }
  });

  speedInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepSpeed(STEP);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepSpeed(-STEP);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commitRawInput();
      speedInput.select();
    }
  });

  speedInput.addEventListener('blur', commitRawInput);

  bindArrowButton(upBtn, STEP);
  bindArrowButton(downBtn, -STEP);

  resetBtn.addEventListener('click', () => {
    applySpeed(DEFAULT_SPEED, true);
    speedInput.focus();
    speedInput.select();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
    const next = clampSpeed(changes[STORAGE_KEY].newValue);
    if (Math.abs(next - currentSpeed) < 0.0005) return;
    currentSpeed = next;
    render(currentSpeed, document.activeElement !== speedInput);
  });

  chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_SPEED }, (result) => {
    currentSpeed = clampSpeed(result[STORAGE_KEY]);
    render(currentSpeed, true);
    speedInput.focus();
    speedInput.select();
  });
})();
