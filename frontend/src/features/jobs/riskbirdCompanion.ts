// SPDX-License-Identifier: Apache-2.0

const WINDOW_NAME = "jobforge_riskbird_companion";
const FOLLOW_DELAY_MS = 300;

let popup: Window | null = null;
let lastUrl: string | null = null;
let followTimer: number | undefined;
const listeners = new Set<() => void>();

export function subscribeRiskbirdCompanion(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isRiskbirdCompanionOpen() {
  return popup !== null;
}

function cancelFollow() {
  window.clearTimeout(followTimer);
  followTimer = undefined;
}

function setPopup(next: Window | null, url: string | null) {
  const wasOpen = isRiskbirdCompanionOpen();
  popup = next;
  lastUrl = url;
  if (wasOpen !== isRiskbirdCompanionOpen()) listeners.forEach((listener) => listener());
}

export function syncRiskbirdCompanion() {
  if (popup?.closed) {
    cancelFollow();
    setPopup(null, null);
  }
  return popup;
}

function popupFeatures() {
  const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
  const left = screen.availLeft ?? 0;
  const top = screen.availTop ?? 0;
  const availableWidth = screen.availWidth || screen.width || window.outerWidth;
  const height = screen.availHeight || screen.height || window.outerHeight;
  const gap = Math.min(availableWidth, window.screenX - left);
  const width =
    gap >= 420
      ? gap
      : Math.min(Math.max(availableWidth - 656, 520), Math.round(availableWidth * 0.62));
  return `popup,left=${left},top=${top},width=${Math.round(width)},height=${height}`;
}

export function openRiskbirdCompanion(url: string) {
  if (syncRiskbirdCompanion()) return true;
  const opened = window.open(url, WINDOW_NAME, popupFeatures());
  if (!opened) return false;
  setPopup(opened, url);
  return true;
}

function navigatePopup(url: string) {
  const opened = syncRiskbirdCompanion();
  if (!opened || url === lastUrl) return opened;

  try {
    opened.location.href = url;
    lastUrl = url;
    return opened;
  } catch {
    // A browser can deny location writes. Only try the name of a live window.
    if (!syncRiskbirdCompanion()) return null;
    try {
      const reused = window.open(url, WINDOW_NAME);
      if (reused) setPopup(reused, url);
      return reused;
    } catch {
      return null;
    }
  }
}

export function scheduleRiskbirdFollow(url: string) {
  cancelFollow();
  if (url === lastUrl) return;
  const timer = window.setTimeout(() => {
    followTimer = undefined;
    navigatePopup(url);
  }, FOLLOW_DELAY_MS);
  followTimer = timer;
  return () => {
    if (followTimer === timer) cancelFollow();
  };
}

export function showRiskbirdCompany(url: string) {
  cancelFollow();
  const opened = navigatePopup(url);
  opened?.focus();
  return opened !== null;
}

export function focusRiskbirdCompanion() {
  syncRiskbirdCompanion()?.focus();
}

export function closeRiskbirdCompanion() {
  cancelFollow();
  syncRiskbirdCompanion()?.close();
  setPopup(null, null);
}
