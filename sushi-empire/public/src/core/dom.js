// ── Shared cached DOM accessor ────────────────────────────────────────────────
// Replaces the 3 duplicated copies that existed pre-refactor (getEl/_domCache in
// ui.js, getGameEl/_gameEls in game.js, and raw document.getElementById calls
// scattered everywhere else).
const _cache = {};

export function getEl(id) {
  if (!_cache[id]) _cache[id] = document.getElementById(id);
  return _cache[id];
}

// Escapes user-supplied text (e.g. player names) before interpolating into innerHTML.
export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// True while the title screen is up (not fading out).
export function isTitleVisible() {
  const ts = getEl('titleScreen');
  return !!ts && ts.style.display !== 'none' && !ts.classList.contains('out');
}

// Game clocks (customer anger, events, story, spoil, mood) stop while the title
// screen or the pause menu is showing — the pause menu promises a pause — and
// while the tab is hidden, so customers don't walk out on a player who left.
export function isGamePaused() {
  return document.hidden || isTitleVisible() || !!getEl('pauseMenu')?.classList.contains('vis');
}
