'use strict';

importScripts('badge.js');

const DEFAULT_SPEED = 1.0;
const SPEED_KEY = 'playbackSpeed';
const ENABLED_KEY = 'enabled';

function syncFromStorage() {
  chrome.storage.local.get(
    { [SPEED_KEY]: DEFAULT_SPEED, [ENABLED_KEY]: true },
    (result) => {
      globalThis.LiteSpeedBadge.update(
        result[SPEED_KEY],
        result[ENABLED_KEY] !== false
      );
    }
  );
}

chrome.runtime.onInstalled.addListener(syncFromStorage);
chrome.runtime.onStartup.addListener(syncFromStorage);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (!changes[SPEED_KEY] && !changes[ENABLED_KEY]) return;
  syncFromStorage();
});

chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== 'SYNC_BADGE') return;
  globalThis.LiteSpeedBadge.update(message.speed, message.enabled !== false);
});

syncFromStorage();
