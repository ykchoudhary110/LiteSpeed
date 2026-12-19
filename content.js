(() => {
  'use strict';

  const MIN_SPEED = 0.1;
  const MAX_SPEED = 16.0;
  const DEFAULT_SPEED = 1.0;
  const STEP = 0.1;
  const SPEED_KEY = 'playbackSpeed';
  const LAST_SPEED_KEY = 'lastSpeed';
  const ENABLED_KEY = 'enabled';
  const ENFORCE_WINDOW_MS = 2500;
  const BADGE_VISIBLE_MS = 850;
  const BADGE_FADE_MS = 200;

  const NON_TEXT_INPUT_TYPES = new Set([
    'button',
    'checkbox',
    'color',
    'file',
    'hidden',
    'image',
    'radio',
    'range',
    'reset',
    'submit',
  ]);

  let targetSpeed = DEFAULT_SPEED;
  let lastSpeed = DEFAULT_SPEED;
  let isEnabled = true;
  let lastLoadTime = 0;
  let enforceCount = 0;
  let isApplying = false;
  const hookedShadowRoots = new WeakSet();
  const knownShadowRoots = [];

  let badgeHost = null;
  let badgeEl = null;
  let badgeVisible = false;
  let badgeIsOff = false;
  let badgeFadeTimer = 0;
  let badgeHideTimer = 0;
  let badgeRaf = 0;

  const liveVideos = document.getElementsByTagName('video');
  const liveAudios = document.getElementsByTagName('audio');

  let pendingPatch = null;
  let lastSaveTime = 0;
  let saveFlushTimer = 0;
  const SAVE_THROTTLE_MS = 100;

  function clampSpeed(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return DEFAULT_SPEED;
    const clamped = Math.min(MAX_SPEED, Math.max(MIN_SPEED, num));
    return Math.round(clamped * 1000) / 1000;
  }

  function formatSpeed(value) {
    const rounded = Math.round(value * 1000) / 1000;
    return Number.isInteger(rounded) ? `${rounded}.0x` : `${rounded}x`;
  }

  function hookShadowRoot(sr) {
    if (hookedShadowRoots.has(sr)) return;
    hookedShadowRoots.add(sr);
    knownShadowRoots.push(sr);
    sr.addEventListener('emptied', handleMediaLoad, { capture: true, passive: true });
    sr.addEventListener('loadstart', handleMediaLoad, { capture: true, passive: true });
    sr.addEventListener('loadedmetadata', handleMediaLoad, { capture: true, passive: true });
    sr.addEventListener('play', handleMediaPlay, { capture: true, passive: true });
    sr.addEventListener('playing', handleMediaPlay, { capture: true, passive: true });
    sr.addEventListener('ratechange', handleRateChange, { capture: true, passive: true });
  }

  function getMediaElements(scanShadow = false) {
    const hasLight = liveVideos.length > 0 || liveAudios.length > 0;
    if (hasLight && knownShadowRoots.length === 0) {
      if (liveAudios.length === 0) return liveVideos;
      if (liveVideos.length === 0) return liveAudios;
      return [...liveVideos, ...liveAudios];
    }

    const media = [];
    for (let i = 0; i < liveVideos.length; i++) media.push(liveVideos[i]);
    for (let i = 0; i < liveAudios.length; i++) media.push(liveAudios[i]);
    for (let i = 0; i < knownShadowRoots.length; i++) {
      const sr = knownShadowRoots[i];
      if (sr.host && sr.host.isConnected) {
        media.push(...sr.querySelectorAll('video, audio'));
      }
    }
    if (!scanShadow || media.length > 0) return media;

    const stack = [document];
    while (stack.length > 0) {
      const root = stack.pop();
      if (!root || !root.querySelectorAll) continue;
      const all = root.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const sr = all[i].shadowRoot;
        if (sr) {
          hookShadowRoot(sr);
          media.push(...sr.querySelectorAll('video, audio'));
          stack.push(sr);
        }
      }
    }
    return media;
  }

  function applySpeedToElement(el, speed) {
    if (!(el instanceof HTMLMediaElement)) return;
    if (
      Math.abs(el.playbackRate - speed) < 0.0005 &&
      Math.abs(el.defaultPlaybackRate - speed) < 0.0005
    ) {
      return;
    }
    isApplying = true;
    try {
      el.defaultPlaybackRate = speed;
      el.playbackRate = speed;
    } catch {
      // Ignore browser-rejected rates on restricted streams.
    } finally {
      isApplying = false;
    }
  }

  function applyEffectiveSpeed(media) {
    const effective = isEnabled ? targetSpeed : DEFAULT_SPEED;
    for (let i = 0; i < media.length; i++) {
      applySpeedToElement(media[i], effective);
    }
  }

  function flushState() {
    if (!pendingPatch) return;
    const patch = pendingPatch;
    pendingPatch = null;
    clearTimeout(saveFlushTimer);
    saveFlushTimer = 0;
    lastSaveTime = Date.now();
    try {
      chrome.storage.local.set(patch, () => {
        try {
          chrome.runtime.sendMessage(
            { type: 'SYNC_BADGE', speed: targetSpeed, enabled: isEnabled },
            () => {
              void chrome.runtime.lastError;
            }
          );
        } catch {
          // Ignore if extension context was invalidated after reload.
        }
      });
    } catch {
      // Ignore if extension context was invalidated after reload.
    }
  }

  function saveState(patch, immediate = false) {
    pendingPatch = pendingPatch ? Object.assign(pendingPatch, patch) : { ...patch };
    const elapsed = Date.now() - lastSaveTime;
    if (immediate || elapsed >= SAVE_THROTTLE_MS) {
      flushState();
      return;
    }
    if (!saveFlushTimer) {
      saveFlushTimer = setTimeout(flushState, SAVE_THROTTLE_MS - elapsed);
    }
  }

  function isEditableElement(el) {
    if (!(el instanceof Element)) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return !NON_TEXT_INPUT_TYPES.has(type);
    }
    if (el.isContentEditable) return true;
    const role = el.getAttribute('role');
    return role === 'textbox' || role === 'searchbox' || role === 'combobox';
  }

  function isEditableTarget(event) {
    const target = event.target;
    if (isEditableElement(target)) return true;
    if (
      target instanceof Element &&
      typeof target.closest === 'function' &&
      target.closest('[role="textbox"], [role="searchbox"], [role="combobox"]')
    ) {
      return true;
    }
    if (target instanceof Element && target.shadowRoot && event.composedPath) {
      const path = event.composedPath();
      for (let i = 0; i < path.length; i++) {
        if (isEditableElement(path[i])) return true;
      }
    }
    return false;
  }

  function findPrimaryVideo(media) {
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < media.length; i++) {
      const el = media[i];
      if (el.tagName !== 'VIDEO') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) continue;
      if (
        rect.bottom < 0 ||
        rect.right < 0 ||
        rect.top > window.innerHeight ||
        rect.left > window.innerWidth
      ) {
        continue;
      }
      const playingBonus = !el.paused && !el.ended ? 1e9 : 0;
      const score = playingBonus + rect.width * rect.height;
      if (score > bestScore) {
        bestScore = score;
        best = { el, rect };
      }
    }
    return best;
  }

  function ensureBadge() {
    if (badgeHost && badgeHost.isConnected) return;

    badgeHost = document.createElement('div');
    badgeHost.setAttribute('popover', 'manual');
    const shadow = badgeHost.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        inset: 0;
        width: 0;
        height: 0;
        margin: 0;
        padding: 0;
        border: 0;
        overflow: visible;
        background: transparent;
        pointer-events: none;
        z-index: 2147483647;
      }
      .ls-badge {
        position: fixed;
        min-width: 44px;
        text-align: center;
        padding: 5px 10px;
        border-radius: 7px;
        background: rgba(15, 23, 42, 0.86);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
        font: 600 13px/1.1 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        letter-spacing: 0.01em;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        user-select: none;
        contain: layout style paint;
        will-change: opacity, transform;
        opacity: 0;
        transform: translateY(-2px);
        transition: opacity ${BADGE_FADE_MS}ms ease, transform ${BADGE_FADE_MS}ms ease;
      }
      .ls-badge.off {
        border-color: rgba(248, 113, 113, 0.65);
        color: #fecaca;
      }
      .ls-badge.visible {
        opacity: 1;
        transform: translateY(0);
      }
    `;

    badgeEl = document.createElement('div');
    badgeEl.className = 'ls-badge';

    shadow.append(style, badgeEl);
  }

  function mountBadgeHost() {
    const fs = document.fullscreenElement;
    const parent =
      fs && fs.tagName !== 'VIDEO'
        ? fs
        : document.body || document.documentElement;
    if (!parent) return false;
    if (badgeHost.parentNode !== parent) {
      parent.appendChild(badgeHost);
    }
    try {
      if (!badgeHost.matches(':popover-open')) {
        badgeHost.showPopover();
      }
    } catch {
      // Fallback to fixed positioning if Popover API is unavailable.
    }
    return true;
  }

  function showBadge(text, media, isOff = false) {
    ensureBadge();
    if (!badgeVisible || !badgeHost.isConnected) {
      if (!mountBadgeHost()) return;
      const primary = findPrimaryVideo(media);
      let top = 16;
      let left = 16;
      if (primary) {
        left = Math.max(12, Math.min(window.innerWidth - 110, Math.round(primary.rect.left + 14)));
        top = Math.max(12, Math.min(window.innerHeight - 42, Math.round(primary.rect.top + 14)));
      }
      badgeEl.style.left = `${left}px`;
      badgeEl.style.top = `${top}px`;
    }

    badgeEl.textContent = text;
    if (badgeIsOff !== isOff) {
      badgeIsOff = isOff;
      badgeEl.classList.toggle('off', isOff);
    }

    clearTimeout(badgeFadeTimer);
    clearTimeout(badgeHideTimer);

    if (!badgeVisible) {
      badgeVisible = true;
      if (typeof requestAnimationFrame === 'function') {
        if (badgeRaf) cancelAnimationFrame(badgeRaf);
        badgeRaf = requestAnimationFrame(() => {
          badgeRaf = 0;
          if (badgeEl && badgeVisible) badgeEl.classList.add('visible');
        });
      } else {
        badgeEl.classList.add('visible');
      }
    }

    badgeFadeTimer = setTimeout(() => {
      badgeVisible = false;
      if (badgeEl) badgeEl.classList.remove('visible');
      badgeHideTimer = setTimeout(() => {
        try {
          if (badgeHost && badgeHost.matches(':popover-open')) {
            badgeHost.hidePopover();
          }
        } catch {
          // Ignore if already hidden or detached.
        }
      }, BADGE_FADE_MS + 20);
    }, BADGE_VISIBLE_MS);
  }

  function handleMediaLoad(event) {
    if (!isEnabled) return;
    if (!(event.target instanceof HTMLMediaElement)) return;
    lastLoadTime = Date.now();
    enforceCount = 0;
    applySpeedToElement(event.target, targetSpeed);
  }

  function handleMediaPlay(event) {
    if (!isEnabled) return;
    if (!(event.target instanceof HTMLMediaElement)) return;
    applySpeedToElement(event.target, targetSpeed);
  }

  function handleRateChange(event) {
    if (!isEnabled || isApplying) return;
    const el = event.target;
    if (!(el instanceof HTMLMediaElement)) return;
    if (
      targetSpeed !== DEFAULT_SPEED &&
      enforceCount < 4 &&
      Math.abs(el.playbackRate - targetSpeed) > 0.001 &&
      Date.now() - lastLoadTime < ENFORCE_WINDOW_MS
    ) {
      enforceCount += 1;
      applySpeedToElement(el, targetSpeed);
    }
  }

  function handleKeyDown(event) {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

    const rawKey = event.key;
    if (rawKey.length !== 1) return;
    const key = rawKey.toLowerCase();
    if (key !== 'o' && key !== 'a' && key !== 's' && key !== 'd') return;
    if (key !== 'o' && !isEnabled) return;
    if (isEditableTarget(event)) return;

    if (key === 'o') {
      if (event.repeat) return;
      isEnabled = !isEnabled;
      const media = getMediaElements(true);
      if (media.length > 0) applyEffectiveSpeed(media);
      showBadge(isEnabled ? `ON · ${formatSpeed(targetSpeed)}` : 'OFF', media, !isEnabled);
      saveState({ [ENABLED_KEY]: isEnabled }, true);
      return;
    }

    const media = getMediaElements(true);
    if (media.length === 0) return;

    let nextSpeed;
    let immediate = false;
    const patch = {};
    if (key === 'a') {
      nextSpeed = clampSpeed(targetSpeed - STEP);
    } else if (key === 'd') {
      nextSpeed = clampSpeed(targetSpeed + STEP);
    } else {
      if (event.repeat) return;
      immediate = true;
      if (Math.abs(targetSpeed - DEFAULT_SPEED) >= 0.0005) {
        lastSpeed = targetSpeed;
        patch[LAST_SPEED_KEY] = lastSpeed;
        nextSpeed = DEFAULT_SPEED;
      } else if (Math.abs(lastSpeed - DEFAULT_SPEED) >= 0.0005) {
        nextSpeed = lastSpeed;
      } else {
        nextSpeed = DEFAULT_SPEED;
      }
    }

    targetSpeed = nextSpeed;
    patch[SPEED_KEY] = targetSpeed;
    applyEffectiveSpeed(media);
    showBadge(formatSpeed(targetSpeed), media, false);
    saveState(patch, immediate);
  }

  const PASSIVE_CAPTURE = { capture: true, passive: true };
  document.addEventListener('emptied', handleMediaLoad, PASSIVE_CAPTURE);
  document.addEventListener('loadstart', handleMediaLoad, PASSIVE_CAPTURE);
  document.addEventListener('loadedmetadata', handleMediaLoad, PASSIVE_CAPTURE);
  document.addEventListener('play', handleMediaPlay, PASSIVE_CAPTURE);
  document.addEventListener('playing', handleMediaPlay, PASSIVE_CAPTURE);
  document.addEventListener('ratechange', handleRateChange, PASSIVE_CAPTURE);
  document.addEventListener('keydown', handleKeyDown, PASSIVE_CAPTURE);

  window.addEventListener('pagehide', flushState, { passive: true });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') flushState();
    },
    { passive: true }
  );

  document.addEventListener(
    'DOMContentLoaded',
    () => {
      if (!isEnabled || Math.abs(targetSpeed - DEFAULT_SPEED) < 0.0005) return;
      const media = getMediaElements(false);
      if (media.length > 0) applyEffectiveSpeed(media);
    },
    { once: true, passive: true }
  );

  chrome.storage.local.get(
    { [SPEED_KEY]: DEFAULT_SPEED, [LAST_SPEED_KEY]: DEFAULT_SPEED, [ENABLED_KEY]: true },
    (result) => {
      targetSpeed = clampSpeed(result[SPEED_KEY]);
      lastSpeed = clampSpeed(result[LAST_SPEED_KEY]);
      isEnabled = result[ENABLED_KEY] !== false;
      if (!isEnabled || Math.abs(targetSpeed - DEFAULT_SPEED) < 0.0005) return;
      const media = getMediaElements(false);
      if (media.length > 0) applyEffectiveSpeed(media);
    }
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    let changed = false;

    if (changes[LAST_SPEED_KEY]) {
      lastSpeed = clampSpeed(changes[LAST_SPEED_KEY].newValue);
    }

    if (changes[SPEED_KEY]) {
      const nextSpeed = clampSpeed(changes[SPEED_KEY].newValue);
      if (Math.abs(nextSpeed - targetSpeed) >= 0.0005) {
        targetSpeed = nextSpeed;
        changed = true;
      }
    }

    if (changes[ENABLED_KEY]) {
      const nextEnabled = changes[ENABLED_KEY].newValue !== false;
      if (nextEnabled !== isEnabled) {
        isEnabled = nextEnabled;
        changed = true;
      }
    }

    if (!changed) return;
    const media = getMediaElements(false);
    if (media.length > 0) applyEffectiveSpeed(media);
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return;

    if (message.type === 'SET_SPEED') {
      targetSpeed = clampSpeed(message.speed);
      if (typeof message.enabled === 'boolean') {
        isEnabled = message.enabled;
      }
      const media = getMediaElements(true);
      if (media.length > 0) applyEffectiveSpeed(media);
      if (message.showBadge && (media.length > 0 || message.forceBadge)) {
        const text = isEnabled ? formatSpeed(targetSpeed) : 'OFF';
        showBadge(text, media, !isEnabled);
      }
      sendResponse({ speed: targetSpeed, enabled: isEnabled, mediaCount: media.length });
      return;
    }

    if (message.type === 'SET_ENABLED') {
      isEnabled = message.enabled !== false;
      const media = getMediaElements(true);
      if (media.length > 0) applyEffectiveSpeed(media);
      if (message.showBadge) {
        showBadge(
          isEnabled ? `ON · ${formatSpeed(targetSpeed)}` : 'OFF',
          media,
          !isEnabled
        );
      }
      sendResponse({ speed: targetSpeed, enabled: isEnabled, mediaCount: media.length });
    }
  });
})();
