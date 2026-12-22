import { OCR_CONFIG } from '../data.js';
import {
  normalizeCropRect,
  mapDisplayRectToSourceRect,
  rotateImageFile90
} from './ocr-preprocess.js';

const ZOOM_MIN = 0.2;
const ZOOM_MAX = 3.0;
const ZOOM_STEP = 1.25;

/**
 * 이미지 비율과 뷰포트 크기에 따른 초기 배율 계산 (순수 함수)
 * - 상세페이지처럼 세로로 긴 이미지(높이/너비 > 1.55)는 글씨가 찌그러지지 않도록 '폭 맞춤' 배율 자동 적용
 * - 일반 비율 이미지는 한눈에 보이도록 '전체 맞춤' 배율 적용
 */
export function computeInitialCropZoom(naturalW, naturalH, viewportW, viewportH) {
  const nw = Math.max(1, Number(naturalW) || 1);
  const nh = Math.max(1, Number(naturalH) || 1);
  const vw = Math.max(120, Number(viewportW) || 640);
  const vh = Math.max(120, Number(viewportH) || 480);

  const fitAll = Math.min(vw / nw, vh / nh, 1);
  const fitWidth = Math.min(vw / nw, 1.5);
  const aspectRatio = nh / nw;

  if (aspectRatio > 1.55 && fitAll < fitWidth * 0.78) {
    return {
      scale: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, fitWidth)),
      mode: 'width'
    };
  }
  return {
    scale: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, fitAll)),
    mode: 'all'
  };
}

/**
 * OCR 영역 선택(드래그 크롭) 모달 컨트롤러
 * - 마우스·터치(Pointer Events) 드래그로 원재료명 영역만 선택
 * - 세로로 긴 상세페이지 이미지 자동 폭 맞춤 + 확대/축소/스크롤 지원
 * - 90° 회전 및 인식 언어(한글 전용 / 한글+영문) 선택 지원
 */
export function openOcrCropModal(file) {
  const modal = document.getElementById('ocrCropModal');
  const viewport = document.getElementById('ocrCropViewport');
  const stage = document.getElementById('ocrCropStage');
  const img = document.getElementById('ocrCropPreviewImg');
  const selectionBox = document.getElementById('ocrCropSelectionBox');
  const hintText = document.getElementById('ocrCropHintText');
  const confirmBtn = document.getElementById('ocrCropConfirmBtn');
  const fullBtn = document.getElementById('ocrCropFullBtn');
  const cancelBtn = document.getElementById('ocrCropCancelBtn');
  const closeBtn = document.getElementById('ocrCropCloseBtn');
  const rotateBtn = document.getElementById('ocrCropRotateBtn');
  const langSelect = document.getElementById('ocrLangSelect');
  const zoomOutBtn = document.getElementById('ocrCropZoomOutBtn');
  const zoomInBtn = document.getElementById('ocrCropZoomInBtn');
  const zoomFitWidthBtn = document.getElementById('ocrCropZoomFitWidthBtn');
  const zoomFitAllBtn = document.getElementById('ocrCropZoomFitAllBtn');
  const zoomPctLabel = document.getElementById('ocrCropZoomPct');

  if (!modal || !stage || !img || !selectionBox || !confirmBtn || !fullBtn) {
    return Promise.resolve({
      action: 'full',
      cropRect: null,
      lang: OCR_CONFIG.lang,
      sourceFile: file
    });
  }

  return new Promise(resolve => {
    let workingFile = file;
    let currentUrl = URL.createObjectURL(workingFile);
    const minPx = OCR_CONFIG.preprocess.minSelectionPx || 14;

    let isDragging = false;
    let isRotating = false;
    let startX = 0;
    let startY = 0;
    let currentDisplayRect = null;
    let currentScale = 1;
    let settled = false;

    const getSelectedLang = () => (
      langSelect && langSelect.value === OCR_CONFIG.langOptions.koEn
        ? OCR_CONFIG.langOptions.koEn
        : OCR_CONFIG.langOptions.koOnly
    );

    const getViewportInnerSize = () => {
      const vp = viewport || stage.parentElement;
      const vw = vp ? Math.max(160, vp.clientWidth - 32) : 720;
      const vh = vp ? Math.max(180, vp.clientHeight - 32) : 480;
      return { vw, vh };
    };

    const updateSelectionUI = rect => {
      if (!rect || rect.width < minPx || rect.height < minPx) {
        selectionBox.classList.add('hidden');
        confirmBtn.disabled = true;
        confirmBtn.classList.add('opacity-50', 'cursor-not-allowed');
        if (hintText) {
          hintText.textContent = '스크롤·확대 후 원재료명 영역을 드래그하거나 "전체 그대로 추출"을 누르세요.';
        }
        return;
      }

      selectionBox.style.left = `${rect.x}px`;
      selectionBox.style.top = `${rect.y}px`;
      selectionBox.style.width = `${rect.width}px`;
      selectionBox.style.height = `${rect.height}px`;
      selectionBox.classList.remove('hidden');

      confirmBtn.disabled = false;
      confirmBtn.classList.remove('opacity-50', 'cursor-not-allowed');

      const srcRect = mapDisplayRectToSourceRect(
        rect,
        img.clientWidth,
        img.clientHeight,
        img.naturalWidth,
        img.naturalHeight
      );
      if (hintText && srcRect) {
        hintText.textContent = `선택 영역: ${srcRect.width} × ${srcRect.height}px (고배율 확대 · PSM 6 추출)`;
      }
    };

    const applyZoom = (nextScale, { resetScrollTop = false } = {}) => {
      const natW = img.naturalWidth || 0;
      const natH = img.naturalHeight || 0;
      if (natW <= 0 || natH <= 0) return;

      const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextScale));
      const ratio = currentScale > 0 ? clamped / currentScale : 1;
      currentScale = clamped;

      const targetW = Math.max(1, Math.round(natW * currentScale));
      const targetH = Math.max(1, Math.round(natH * currentScale));
      img.style.width = `${targetW}px`;
      img.style.height = `${targetH}px`;

      if (zoomPctLabel) {
        zoomPctLabel.textContent = `${Math.round(currentScale * 100)}%`;
      }

      if (currentDisplayRect) {
        currentDisplayRect = {
          x: currentDisplayRect.x * ratio,
          y: currentDisplayRect.y * ratio,
          width: currentDisplayRect.width * ratio,
          height: currentDisplayRect.height * ratio
        };
        updateSelectionUI(currentDisplayRect);
      }

      if (resetScrollTop && viewport) {
        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;
      }
    };

    const fitInitialZoom = () => {
      const natW = img.naturalWidth || 0;
      const natH = img.naturalHeight || 0;
      if (natW <= 0 || natH <= 0) return;
      const { vw, vh } = getViewportInnerSize();
      const { scale } = computeInitialCropZoom(natW, natH, vw, vh);
      currentDisplayRect = null;
      applyZoom(scale, { resetScrollTop: true });
      updateSelectionUI(null);
    };

    const onZoomIn = () => applyZoom(currentScale * ZOOM_STEP);
    const onZoomOut = () => applyZoom(currentScale / ZOOM_STEP);
    const onFitWidth = () => {
      const natW = img.naturalWidth || 0;
      if (natW <= 0) return;
      const { vw } = getViewportInnerSize();
      applyZoom(Math.min(vw / natW, ZOOM_MAX));
    };
    const onFitAll = () => {
      const natW = img.naturalWidth || 0;
      const natH = img.naturalHeight || 0;
      if (natW <= 0 || natH <= 0) return;
      const { vw, vh } = getViewportInnerSize();
      applyZoom(Math.min(vw / natW, vh / natH, 1), { resetScrollTop: true });
    };

    const onWheelZoom = e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.deltaY < 0) onZoomIn();
      else onZoomOut();
    };

    const getLocalPoint = e => {
      const bounds = img.getBoundingClientRect();
      return {
        x: e.clientX - bounds.left,
        y: e.clientY - bounds.top,
        w: bounds.width,
        h: bounds.height
      };
    };

    const onPointerDown = e => {
      if (isRotating) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const pt = getLocalPoint(e);
      if (pt.w <= 0 || pt.h <= 0) return;
      e.preventDefault();
      isDragging = true;
      startX = pt.x;
      startY = pt.y;
      currentDisplayRect = { x: pt.x, y: pt.y, width: 0, height: 0 };
      if (typeof stage.setPointerCapture === 'function') {
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      }
      updateSelectionUI(null);
    };

    const onPointerMove = e => {
      if (!isDragging) return;
      const pt = getLocalPoint(e);
      currentDisplayRect = normalizeCropRect(startX, startY, pt.x, pt.y, pt.w, pt.h);
      updateSelectionUI(currentDisplayRect);
    };

    const finishDrag = e => {
      if (!isDragging) return;
      isDragging = false;
      if (typeof stage.releasePointerCapture === 'function') {
        try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      if (!currentDisplayRect || currentDisplayRect.width < minPx || currentDisplayRect.height < minPx) {
        currentDisplayRect = null;
        updateSelectionUI(null);
      }
    };

    const onRotate = async () => {
      if (isRotating) return;
      isRotating = true;
      if (rotateBtn) rotateBtn.disabled = true;
      try {
        workingFile = await rotateImageFile90(workingFile);
        const nextUrl = URL.createObjectURL(workingFile);
        const prevUrl = currentUrl;
        currentUrl = nextUrl;
        currentDisplayRect = null;
        updateSelectionUI(null);
        img.src = nextUrl;
        URL.revokeObjectURL(prevUrl);
      } finally {
        isRotating = false;
        if (rotateBtn) rotateBtn.disabled = false;
      }
    };

    const cleanupAndResolve = result => {
      if (settled) return;
      settled = true;

      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', finishDrag);
      stage.removeEventListener('pointercancel', finishDrag);
      viewport?.removeEventListener('wheel', onWheelZoom);
      zoomInBtn?.removeEventListener('click', onZoomIn);
      zoomOutBtn?.removeEventListener('click', onZoomOut);
      zoomFitWidthBtn?.removeEventListener('click', onFitWidth);
      zoomFitAllBtn?.removeEventListener('click', onFitAll);
      confirmBtn.removeEventListener('click', onConfirm);
      fullBtn.removeEventListener('click', onFull);
      rotateBtn?.removeEventListener('click', onRotate);
      cancelBtn?.removeEventListener('click', onCancel);
      closeBtn?.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdropClick);
      document.removeEventListener('keydown', onKeyDown);

      modal.classList.add('hidden');
      document.body.classList.remove('overflow-hidden');
      selectionBox.classList.add('hidden');
      img.onload = null;
      img.onerror = null;
      img.style.width = '';
      img.style.height = '';
      img.removeAttribute('src');
      URL.revokeObjectURL(currentUrl);

      resolve(result);
    };

    const onConfirm = () => {
      if (!currentDisplayRect || currentDisplayRect.width < minPx || currentDisplayRect.height < minPx) return;
      const cropRect = mapDisplayRectToSourceRect(
        currentDisplayRect,
        img.clientWidth,
        img.clientHeight,
        img.naturalWidth,
        img.naturalHeight
      );
      cleanupAndResolve({
        action: 'crop',
        cropRect,
        lang: getSelectedLang(),
        sourceFile: workingFile
      });
    };

    const onFull = () => cleanupAndResolve({
      action: 'full',
      cropRect: null,
      lang: getSelectedLang(),
      sourceFile: workingFile
    });

    const onCancel = () => cleanupAndResolve({
      action: 'cancel',
      cropRect: null,
      lang: getSelectedLang(),
      sourceFile: workingFile
    });

    const onBackdropClick = e => {
      if (e.target === modal) onCancel();
    };
    const onKeyDown = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter' && !confirmBtn.disabled) {
        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
        if (['BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'A'].includes(tag)) return;
        e.preventDefault();
        onConfirm();
      }
    };

    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    updateSelectionUI(null);

    img.onload = () => fitInitialZoom();
    img.onerror = () => cleanupAndResolve({
      action: 'full',
      cropRect: null,
      lang: getSelectedLang(),
      sourceFile: workingFile
    });
    img.src = currentUrl;

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', finishDrag);
    stage.addEventListener('pointercancel', finishDrag);
    viewport?.addEventListener('wheel', onWheelZoom, { passive: false });
    zoomInBtn?.addEventListener('click', onZoomIn);
    zoomOutBtn?.addEventListener('click', onZoomOut);
    zoomFitWidthBtn?.addEventListener('click', onFitWidth);
    zoomFitAllBtn?.addEventListener('click', onFitAll);
    confirmBtn.addEventListener('click', onConfirm);
    fullBtn.addEventListener('click', onFull);
    rotateBtn?.addEventListener('click', onRotate);
    cancelBtn?.addEventListener('click', onCancel);
    closeBtn?.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdropClick);
    document.addEventListener('keydown', onKeyDown);
  });
}
