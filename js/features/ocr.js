import { OCR_CONFIG } from '../data.js';
import { appState } from '../state.js';
import { showToast } from '../utils/dom.js';
import { extractIngredientSectionFromOcr } from '../engine/parser.js';

function loadTesseractLazily() {
  if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
    return Promise.resolve(window.Tesseract);
  }
  if (appState.tesseractLoaderPromise) return appState.tesseractLoaderPromise;

  appState.tesseractLoaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = OCR_CONFIG.scriptUrl;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
        resolve(window.Tesseract);
      } else {
        appState.tesseractLoaderPromise = null;
        reject(new Error('Tesseract 객체를 찾을 수 없습니다.'));
      }
    };
    script.onerror = () => {
      appState.tesseractLoaderPromise = null;
      reject(new Error('OCR 라이브러리 로드에 실패했습니다. 네트워크 상태를 확인해주세요.'));
    };
    document.head.appendChild(script);
  });
  return appState.tesseractLoaderPromise;
}

function setOcrStatus(visible, message = '', progressText = '') {
  const box = document.getElementById('ocrStatusBox');
  const textEl = document.getElementById('ocrStatusText');
  const badgeEl = document.getElementById('ocrProgressBadge');
  if (!box) return;
  box.classList.toggle('hidden', !visible);
  if (textEl && message) textEl.textContent = message;
  if (badgeEl) badgeEl.textContent = progressText;
}

function setOcrTriggerDisabled(disabled) {
  const btn = document.getElementById('ocrUploadBtn');
  if (btn) {
    btn.disabled = disabled;
    btn.classList.toggle('opacity-60', disabled);
    btn.classList.toggle('cursor-not-allowed', disabled);
  }
}

export async function runOcrFromImageFile(file, { onExtracted }) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    showToast('이미지 파일만 추출할 수 있습니다.');
    return;
  }
  if (appState.isOcrRunning) {
    showToast('이미 이미지 텍스트를 추출하는 중입니다.');
    return;
  }

  appState.isOcrRunning = true;
  setOcrTriggerDisabled(true);
  setOcrStatus(true, 'OCR 엔진을 불러오는 중입니다... (최초 1회만 다운로드)', '준비');

  try {
    const Tesseract = await loadTesseractLazily();
    const result = await Tesseract.recognize(file, OCR_CONFIG.lang, {
      logger: info => {
        if (!info) return;
        const pct = typeof info.progress === 'number' ? Math.round(info.progress * 100) : 0;
        const msg = info.status === 'recognizing text'
          ? '이미지에서 원재료명 텍스트를 인식하는 중...'
          : '한국어·영문 OCR 데이터를 준비하는 중...';
        setOcrStatus(true, msg, `${pct}%`);
      }
    });

    const parsed = extractIngredientSectionFromOcr(result && result.data ? result.data.text : '');
    if (!parsed.text) {
      setOcrStatus(false);
      showToast('이미지에서 텍스트를 찾지 못했습니다. 더 선명한 사진으로 시도해 주세요.');
      return;
    }

    onExtracted(parsed.text);
    const statusMsg = parsed.headerFound
      ? `'${parsed.matchedHeader}' 이후 원재료명 영역을 자동 추출했습니다. 오탈자가 있으면 보정하세요.`
      : '추출이 완료되었습니다. 오탈자가 있으면 입력창에서 가볍게 보정하세요.';
    setOcrStatus(true, statusMsg, '완료');
    setTimeout(() => setOcrStatus(false), OCR_CONFIG.autoHideMs);
    showToast(
      parsed.headerFound
        ? `'${parsed.matchedHeader}' 이후 원재료명을 추출했습니다.`
        : '이미지에서 원재료명 텍스트를 추출했습니다.'
    );
  } catch (err) {
    setOcrStatus(false);
    showToast(err && err.message ? err.message : '이미지 텍스트 추출에 실패했습니다.');
  } finally {
    appState.isOcrRunning = false;
    setOcrTriggerDisabled(false);
  }
}

export function initOcrEvents({ onExtracted }) {
  const uploadBtn = document.getElementById('ocrUploadBtn');
  const fileInput = document.getElementById('ocrFileInput');
  const singleSection = document.getElementById('singleInputSection');

  if (uploadBtn && fileInput) {
    uploadBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (file) runOcrFromImageFile(file, { onExtracted });
    });
  }

  if (singleSection) {
    singleSection.addEventListener('paste', e => {
      const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
      const imgItem = items.find(item => item.type && item.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      runOcrFromImageFile(file, { onExtracted });
    });
  }
}
