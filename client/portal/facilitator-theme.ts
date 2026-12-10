const themeKey = 'oberon:facilitator:theme';

export function readFacilitatorTheme(legacyActor?: string) {
  try {
    const current = localStorage.getItem(themeKey);
    if (current === 'dark' || current === 'light') return current;
    if (legacyActor) {
      const previous = localStorage.getItem(`${themeKey}:${legacyActor}`);
      if (previous === 'dark' || previous === 'light') return previous;
    }
  } catch {
    // Storage can be disabled in private browsing.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function writeFacilitatorTheme(theme: 'dark' | 'light') {
  localStorage.setItem(themeKey, theme);
}

export function migrateFacilitatorTheme(actor: string) {
  try {
    if (localStorage.getItem(themeKey) !== null) return;
    const previous = localStorage.getItem(themeKey + ':' + actor);
    if (previous === 'dark' || previous === 'light') writeFacilitatorTheme(previous);
  } catch {
    // The system preference remains available when storage is unavailable.
  }
}
