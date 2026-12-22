import { STORAGE_CONFIG } from '../data.js';

export function isDarkThemeActive() {
  return typeof document !== 'undefined'
    && document.documentElement.classList.contains('dark');
}

export function getSavedThemePreference() {
  try {
    const val = localStorage.getItem(STORAGE_CONFIG.THEME_KEY);
    return val === 'dark' || val === 'light' ? val : null;
  } catch (_) {
    return null;
  }
}

export function resolveInitialTheme() {
  const saved = getSavedThemePreference();
  if (saved) return saved;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function updateThemeToggleButton(isDark) {
  const btn = document.getElementById('themeToggleBtn');
  const iconEl = document.getElementById('themeToggleIcon');
  const labelEl = document.getElementById('themeToggleLabel');
  if (btn) {
    btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    btn.setAttribute('aria-label', isDark ? '라이트 모드로 전환' : '다크 모드로 전환');
    btn.setAttribute('title', isDark ? '라이트 모드로 전환' : '다크 모드로 전환');
  }
  if (iconEl) iconEl.textContent = isDark ? '☀️' : '🌙';
  if (labelEl) labelEl.textContent = isDark ? '라이트' : '다크';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#020617' : '#F8FAFC');
  }
}

export function applyTheme(theme, { persist = false } = {}) {
  const isDark = theme === 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', isDark);
    updateThemeToggleButton(isDark);
  }
  if (persist) {
    try {
      localStorage.setItem(STORAGE_CONFIG.THEME_KEY, isDark ? 'dark' : 'light');
    } catch (_) {}
  }
  return isDark ? 'dark' : 'light';
}

export function initThemeToggle() {
  applyTheme(resolveInitialTheme(), { persist: false });

  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      const next = isDarkThemeActive() ? 'light' : 'dark';
      applyTheme(next, { persist: true });
    });
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = e => {
      if (!getSavedThemePreference()) {
        applyTheme(e.matches ? 'dark' : 'light', { persist: false });
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onSystemChange);
    }
  }
}
