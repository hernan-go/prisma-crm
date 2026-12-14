const themeKey = 'oberon:facilitator:theme';
const participantThemeKey = 'oberon:participant:theme';
type PortalTheme = 'dark' | 'light';

function readTheme(key: string, legacyKey?: string): PortalTheme {
  try {
    const current = localStorage.getItem(key);
    if (current === 'dark' || current === 'light') return current;
    if (legacyKey) {
      const previous = localStorage.getItem(legacyKey);
      if (previous === 'dark' || previous === 'light') return previous;
    }
  } catch {
    // Storage can be disabled in private browsing.
  }
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function readFacilitatorTheme(legacyActor?: string) {
  return readTheme(themeKey, legacyActor ? `${themeKey}:${legacyActor}` : undefined);
}

export function readParticipantTheme() {
  return readTheme(participantThemeKey);
}

export function writeParticipantTheme(theme: PortalTheme) {
  localStorage.setItem(participantThemeKey, theme);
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
