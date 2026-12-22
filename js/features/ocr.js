import { OCR_CONFIG } from '../data.js';
import { appState } from '../state.js';
import { showToast } from '../utils/dom.js';
import {
  extractIngredientSectionFromOcr,
  correctOcrIngredientTypos
} from '../engine/parser.js';
import { preprocessImageForOcr } from './ocr-preprocess.js';
import { openOcrCropModal } from './ocr-cropper.js';

function loadTesseractLazily() {
  if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
    return Promise.resolve(window.Tesseract);
  }
  if (appState.tesseractLoaderPromise) return appState.tesseractLoaderPromise;

  appState.tesseractLoaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = OCR_CONFIG.scriptUrl;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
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

/**
 * 언어별 Tesseract 워커를 1회 생성해 재사용 (고정밀 tessdata_best 우선, 실패 시 기본 모델 폴백)
 */
async function getOrCreateOcrWorker(lang) {
  if (appState.ocrWorkers[lang]) {
    return appState.ocrWorkers[lang];
  }

  const workerPromise = (async () => {
    const Tesseract = await loadTesseractLazily();
    const logger = info => {
      if (typeof appState.ocrProgressHandler === 'function') {
        appState.ocrProgressHandler(info);
      }
    };

    try {
      return await Tesseract.createWorker(lang, 1, {
        langPath: OCR_CONFIG.bestLangPath,
        logger
      });
    } catch (_) {
      return await Tesseract.createWorker(lang, 1, { logger });
    }
  })();

  appState.ocrWorkers[lang] = workerPromise;
  try {
    return await workerPromise;
  } catch (err) {
    delete appState.ocrWorkers[lang];
    throw err;
  }
}

async function evictBrokenOcrWorker(lang, worker) {
  delete appState.ocrWorkers[lang];
  if (worker && typeof worker.terminate === 'function') {
    try {
      await worker.terminate();
    } catch (_) {
      // 이미 종료되었거나 손상된 워커는 무시
    }
  }
}

function clearOcrStatusHideTimer() {
  if (appState.ocrStatusHideTimer) {
    clearTimeout(appState.ocrStatusHideTimer);
    appState.ocrStatusHideTimer = null;
  }
}

function setOcrStatus(visible, message = '', progressText = '') {
  clearOcrStatusHideTimer();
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

function formatCorrectionNote(corrections) {
  if (!corrections || corrections.length === 0) return '';
  const preview = corrections
    .slice(0, 2)
    .map(c => `${c.from}→${c.to}`)
    .join(', ');
  const extra = corrections.length > 2 ? ` 외 ${corrections.length - 2}건` : '';
  return ` · 오탈자 보정(${preview}${extra})`;
}

export async function runOcrFromImageFile(file, { onExtracted, skipCrop = false } = {}) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    showToast('이미지 파일만 추출할 수 있습니다.');
    return;
  }
  if (appState.isCropModalOpen) {
    showToast('영역 선택 창이 이미 열려 있습니다.');
    return;
  }
  if (appState.isOcrRunning) {
    showToast('이미 이미지 텍스트를 추출하는 중입니다.');
    return;
  }

  let cropRect = null;
  let lang = OCR_CONFIG.lang;
  let sourceFile = file;

  if (!skipCrop) {
    appState.isCropModalOpen = true;
    let selection;
    try {
      selection = await openOcrCropModal(file);
    } finally {
      appState.isCropModalOpen = false;
    }
    if (!selection || selection.action === 'cancel') return;
    cropRect = selection.action === 'crop' ? selection.cropRect : null;
    lang = selection.lang || OCR_CONFIG.lang;
    sourceFile = selection.sourceFile || file;
  }

  const isColdWorker = !appState.ocrWorkers[lang];
  appState.isOcrRunning = true;
  setOcrTriggerDisabled(true);
  setOcrStatus(
    true,
    isColdWorker
      ? '고정밀(best) OCR 모델을 준비하는 중... (최초 1회 다운로드 후 브라우저 캐시)'
      : (cropRect ? '선택 영역을 고배율 확대·샤프닝 전처리하는 중...' : '이미지를 전처리하는 중...'),
    '준비'
  );

  appState.ocrProgressHandler = info => {
    if (!info) return;
    const pct = typeof info.progress === 'number' ? Math.round(info.progress * 100) : 0;
    const msg = info.status === 'recognizing text'
      ? `이미지에서 원재료명을 인식하는 중... (${cropRect ? 'PSM 6' : 'PSM 3'})`
      : '고정밀 OCR 언어 데이터를 준비하는 중... (최초 1회만 다운로드)';
    setOcrStatus(true, msg, `${pct}%`);
  };

  let activeWorker = null;
  try {
    const [worker, preparedImage] = await Promise.all([
      getOrCreateOcrWorker(lang),
      preprocessImageForOcr(sourceFile, { cropRect })
    ]);
    activeWorker = worker;

    const psm = cropRect ? OCR_CONFIG.psm.crop : OCR_CONFIG.psm.full;
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const result = await worker.recognize(preparedImage);

    const rawOcrText = result && result.data ? result.data.text : '';
    const parsed = extractIngredientSectionFromOcr(rawOcrText);
    if (!parsed.text) {
      setOcrStatus(false);
      showToast('이미지에서 텍스트를 찾지 못했습니다. 더 선명한 사진으로 시도해 주세요.');
      return;
    }

    const { text: finalText, corrections } = correctOcrIngredientTypos(parsed.text);
    const extractedMeta = onExtracted(finalText, { rawOcrText }) || {};
    const nutrCount = extractedMeta.nutritionApplied ? extractedMeta.nutritionApplied.appliedCount : 0;
    const nutrNote = nutrCount > 0 ? ` · 영양정보 ${nutrCount}개 항목 계산기 자동 입력` : '';

    const correctionNote = formatCorrectionNote(corrections);
    const statusMsg = parsed.headerFound
      ? `'${parsed.matchedHeader}' 이후 원재료명을 추출했습니다${correctionNote}${nutrNote}. 오탈자가 있으면 보정하세요.`
      : `추출이 완료되었습니다${correctionNote}${nutrNote}. 오탈자가 있으면 입력창에서 가볍게 보정하세요.`;

    setOcrStatus(true, statusMsg, '완료');
    appState.ocrStatusHideTimer = setTimeout(() => {
      appState.ocrStatusHideTimer = null;
      setOcrStatus(false);
    }, OCR_CONFIG.autoHideMs);

    showToast(
      corrections.length > 0
        ? `원재료명을 추출하고 오탈자 ${corrections.length}건을 보정했습니다${nutrNote}.`
        : (parsed.headerFound
            ? `'${parsed.matchedHeader}' 이후 원재료명을 추출했습니다${nutrNote}.`
            : `이미지에서 원재료명 텍스트를 추출했습니다${nutrNote}.`)
    );
  } catch (err) {
    if (activeWorker) {
      await evictBrokenOcrWorker(lang, activeWorker);
    }
    setOcrStatus(false);
    showToast(err && err.message ? err.message : '이미지 텍스트 추출에 실패했습니다.');
  } finally {
    appState.ocrProgressHandler = null;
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
