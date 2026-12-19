(() => {
  'use strict';

  const MIN_SPEED = 0.1;
  const MAX_SPEED = 16.0;
  const DEFAULT_SPEED = 1.0;
  const STEP = 0.1;
  const SPEED_KEY = 'playbackSpeed';
  const LAST_SPEED_KEY = 'lastSpeed';
  const ENABLED_KEY = 'enabled';

  const card = document.querySelector('.card');
  const toggleBtn = document.getElementById('toggleBtn');
  const speedInput = document.getElementById('speedInput');
  const speedPill = document.getElementById('speedPill');
  const upBtn = document.getElementById('upBtn');
  const downBtn = document.getElementById('downBtn');
  const resetBtn = document.getElementById('resetBtn');

  let currentSpeed = DEFAULT_SPEED;
  let isEnabled = true;
  let isInputDirty = false;
  let holdDelayTimer = 0;
  let holdRepeatTimer = 0;

  function clampSpeed(value) {
    return globalThis.LiteSpeedBadge.clampSpeed(value);
  }

  function syncToolbarBadge(speed, enabled) {
    globalThis.LiteSpeedBadge.update(speed, enabled);
  }

  function formatInputValue(speed) {
    const rounded = Math.round(speed * 1000) / 1000;
    return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
  }

  function render(speed, enabled, updateInput = true) {
    const formatted = formatInputValue(speed);
    speedPill.textContent = `${formatted}x`;
    resetBtn.disabled = enabled && Math.abs(speed - DEFAULT_SPEED) < 0.0005;
    toggleBtn.textContent = enabled ? 'ON' : 'OFF';
    toggleBtn.classList.toggle('off', !enabled);
    if (card) card.classList.toggle('is-off', !enabled);
    if (updateInput) {
      speedInput.value = formatted;
      isInputDirty = false;
    }
  }

  function sendToActiveTab(message) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') return;
      chrome.tabs.sendMessage(tab.id, message, () => {
        // Ignore errors on restricted browser pages without content scripts.
        void chrome.runtime.lastError;
      });
    });
  }

  function applySpeed(nextSpeed, updateInput = true, extraStorage = null) {
    currentSpeed = clampSpeed(nextSpeed);
    isEnabled = true;
    isInputDirty = false;
    render(currentSpeed, isEnabled, updateInput);
    syncToolbarBadge(currentSpeed, isEnabled);
    chrome.storage.local.set({
      ...(extraStorage || {}),
      [SPEED_KEY]: currentSpeed,
      [ENABLED_KEY]: true,
    });
    sendToActiveTab({
      type: 'SET_SPEED',
      speed: currentSpeed,
      enabled: true,
      showBadge: true,
    });
  }

  function toggleEnabled() {
    isEnabled = !isEnabled;
    render(currentSpeed, isEnabled, false);
    syncToolbarBadge(currentSpeed, isEnabled);
    chrome.storage.local.set({ [ENABLED_KEY]: isEnabled });
    sendToActiveTab({
      type: 'SET_ENABLED',
      enabled: isEnabled,
      showBadge: true,
    });
  }

  function commitRawInput() {
    isInputDirty = false;
    const raw = speedInput.value.trim().replace(',', '.');
    if (!raw) {
      render(currentSpeed, isEnabled, true);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      render(currentSpeed, isEnabled, true);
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

    btn.addEventListener('click', (e) => {
      if (e.detail === 0) stepSpeed(delta);
    });
  }

  toggleBtn.addEventListener('click', toggleEnabled);

  speedInput.addEventListener('input', () => {
    isInputDirty = true;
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

  speedInput.addEventListener('blur', () => {
    if (isInputDirty) commitRawInput();
  });

  bindArrowButton(upBtn, STEP);
  bindArrowButton(downBtn, -STEP);

  resetBtn.addEventListener('click', () => {
    const extra =
      Math.abs(currentSpeed - DEFAULT_SPEED) >= 0.0005
        ? { [LAST_SPEED_KEY]: currentSpeed }
        : null;
    applySpeed(DEFAULT_SPEED, true, extra);
    speedInput.focus();
    speedInput.select();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[SPEED_KEY]) {
      currentSpeed = clampSpeed(changes[SPEED_KEY].newValue);
    }
    if (changes[ENABLED_KEY]) {
      isEnabled = changes[ENABLED_KEY].newValue !== false;
    }
    render(currentSpeed, isEnabled, document.activeElement !== speedInput);
  });

  chrome.storage.local.get(
    { [SPEED_KEY]: DEFAULT_SPEED, [ENABLED_KEY]: true },
    (result) => {
      currentSpeed = clampSpeed(result[SPEED_KEY]);
      isEnabled = result[ENABLED_KEY] !== false;
      render(currentSpeed, isEnabled, true);
      syncToolbarBadge(currentSpeed, isEnabled);
      speedInput.focus();
      speedInput.select();
    }
  );
})();
