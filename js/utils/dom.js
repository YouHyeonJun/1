import { ANALYSIS_CONFIG } from '../data.js';
import { appState } from '../state.js';

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function parseNumericInput(rawValue) {
  const cleaned = String(rawValue ?? '').replace(/,/g, '').trim();
  if (!cleaned) return NaN;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : NaN;
}

export function readNumericInputById(id) {
  return parseNumericInput(document.getElementById(id)?.value || '');
}

export async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    document.body.removeChild(ta);
  }
  if (!ok) {
    throw new Error('클립보드 복사에 실패했습니다.');
  }
  return true;
}

export function showToast(msg) {
  const box = document.getElementById('toastBox');
  const text = document.getElementById('toastMessage');
  if (!box || !text) return;
  text.textContent = msg;
  box.classList.remove('opacity-0');
  box.classList.add('opacity-100');
  clearTimeout(appState.toastTimer);
  appState.toastTimer = setTimeout(() => {
    box.classList.remove('opacity-100');
    box.classList.add('opacity-0');
  }, ANALYSIS_CONFIG.TOAST_DURATION_MS);
}

export function sanitizeFilename(rawName, fallback = 'file', maxLen = 24) {
  const base = String(rawName || '').trim() || fallback;
  return base.replace(/[\\/:*?"<>|]/g, '_').slice(0, maxLen);
}
