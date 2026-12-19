'use strict';

const MIN_SPEED = 0.1;
const MAX_SPEED = 16.0;
const DEFAULT_SPEED = 1.0;
const STORAGE_KEY = 'playbackSpeed';

function clampSpeed(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SPEED;
  const clamped = Math.min(MAX_SPEED, Math.max(MIN_SPEED, num));
  return Math.round(clamped * 1000) / 1000;
}

function formatBadgeText(speed) {
  const clamped = clampSpeed(speed);
  if (clamped >= 10) return (Math.round(clamped * 10) / 10).toFixed(1);
  const twoDec = Math.round(clamped * 100) / 100;
  return Number.isInteger(twoDec) ? twoDec.toFixed(1) : String(twoDec);
}

function updateActionBadge(speed) {
  const clamped = clampSpeed(speed);
  const isNormal = Math.abs(clamped - DEFAULT_SPEED) < 0.0005;
  chrome.action.setBadgeText({ text: formatBadgeText(clamped) });
  chrome.action.setBadgeBackgroundColor({
    color: isNormal ? '#334155' : '#0891b2',
  });
  if (chrome.action.setBadgeTextColor) {
    chrome.action.setBadgeTextColor({ color: '#ffffff' });
  }
}

function syncFromStorage() {
  chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_SPEED }, (result) => {
    updateActionBadge(result[STORAGE_KEY]);
  });
}

chrome.runtime.onInstalled.addListener(syncFromStorage);
chrome.runtime.onStartup.addListener(syncFromStorage);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
  updateActionBadge(changes[STORAGE_KEY].newValue);
});

syncFromStorage();
