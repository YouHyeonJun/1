import { OCR_CONFIG } from '../data.js';

/**
 * 드래그 시작·끝 좌표를 경계 내 정규화 사각형으로 변환 (순수 함수)
 */
export function normalizeCropRect(startX, startY, endX, endY, boundsW, boundsH) {
  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
  const x1 = clamp(startX, 0, boundsW);
  const y1 = clamp(startY, 0, boundsH);
  const x2 = clamp(endX, 0, boundsW);
  const y2 = clamp(endY, 0, boundsH);
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return {
    x,
    y,
    width: Math.max(0, Math.abs(x2 - x1)),
    height: Math.max(0, Math.abs(y2 - y1))
  };
}

/**
 * 화면 표시 기준 선택 사각형을 원본 이미지 픽셀 좌표로 매핑 (순수 함수)
 */
export function mapDisplayRectToSourceRect(displayRect, displayW, displayH, naturalW, naturalH) {
  if (!displayRect || displayW <= 0 || displayH <= 0 || naturalW <= 0 || naturalH <= 0) {
    return null;
  }
  const scaleX = naturalW / displayW;
  const scaleY = naturalH / displayH;
  const x = Math.max(0, Math.min(naturalW - 1, Math.round(displayRect.x * scaleX)));
  const y = Math.max(0, Math.min(naturalH - 1, Math.round(displayRect.y * scaleY)));
  const width = Math.max(1, Math.min(naturalW - x, Math.round(displayRect.width * scaleX)));
  const height = Math.max(1, Math.min(naturalH - y, Math.round(displayRect.height * scaleY)));
  return { x, y, width, height };
}

/**
 * OCR 인식률 향상을 위한 목표 리사이즈 크기 계산 (순수 함수)
 */
export function computeOcrTargetSize(width, height, cfg = OCR_CONFIG.preprocess, isCropped = false) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const maxDim = Math.max(w, h);
  const targetMinWidth = isCropped ? (cfg.cropMinWidth || cfg.minWidth) : cfg.minWidth;
  const targetMaxUpscale = isCropped ? (cfg.cropMaxUpscale || cfg.maxUpscale) : cfg.maxUpscale;

  if (maxDim > cfg.maxDimension) {
    const scale = cfg.maxDimension / maxDim;
    return {
      width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale)),
      scale
    };
  }

  if (w < targetMinWidth) {
    const desiredScale = Math.min(targetMinWidth / w, targetMaxUpscale);
    const cappedScale = Math.min(desiredScale, cfg.maxDimension / maxDim);
    if (cappedScale > 1) {
      return {
        width: Math.max(1, Math.round(w * cappedScale)),
        height: Math.max(1, Math.round(h * cappedScale)),
        scale: cappedScale
      };
    }
  }

  return { width: w, height: h, scale: 1 };
}

/**
 * RGBA 픽셀 버퍼에 Rec.709 그레이스케일 + 퍼센타일 오토레벨 스트레칭 + 대비 강조 적용 (순수 함수)
 */
export function applyGrayscaleContrastStretch(rgbaData, cfg = OCR_CONFIG.preprocess) {
  const len = rgbaData.length;
  const pixelCount = Math.floor(len / 4);
  if (pixelCount === 0) return rgbaData;

  const luminance = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; p < pixelCount; i += 4, p++) {
    const y = Math.round(0.2126 * rgbaData[i] + 0.7152 * rgbaData[i + 1] + 0.0722 * rgbaData[i + 2]);
    luminance[p] = y;
    hist[y]++;
  }

  const lowTarget = Math.max(1, Math.floor(pixelCount * cfg.lowClipPercentile));
  const highTarget = Math.max(1, Math.ceil(pixelCount * cfg.highClipPercentile));

  let low = 0;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      low = v;
      break;
    }
  }

  let high = 255;
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      high = v;
      break;
    }
  }

  const range = high - low;
  const useStretch = range >= cfg.minDynamicRange;
  const contrast = cfg.contrastFactor;

  for (let i = 0, p = 0; p < pixelCount; i += 4, p++) {
    let v = luminance[p];
    if (useStretch) {
      v = ((v - low) * 255) / range;
    }
    v = (v - 128) * contrast + 128;
    const clamped = v <= 0 ? 0 : (v >= 255 ? 255 : Math.round(v));
    rgbaData[i] = clamped;
    rgbaData[i + 1] = clamped;
    rgbaData[i + 2] = clamped;
    rgbaData[i + 3] = 255;
  }

  return rgbaData;
}

/**
 * 그레이스케일 RGBA 버퍼에 약한 3x3 샤프닝(Unsharp) 커널 적용 (순수 함수)
 * - 업스케일 시 흐려진 한글 자모 경계만 절제된 강도(기본 0.35)로 보강
 */
export function applyMildSharpen(rgbaData, width, height, amount = OCR_CONFIG.preprocess.sharpenAmount) {
  if (!amount || amount <= 0 || width < 3 || height < 3) return rgbaData;
  const pixelCount = width * height;
  if (rgbaData.length < pixelCount * 4) return rgbaData;

  const srcY = new Uint8Array(pixelCount);
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    srcY[p] = rgbaData[i];
  }

  const centerWeight = 1 + 4 * amount;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const p = row + x;
      const val =
        srcY[p] * centerWeight -
        amount * (srcY[p - 1] + srcY[p + 1] + srcY[p - width] + srcY[p + width]);
      const clamped = val <= 0 ? 0 : (val >= 255 ? 255 : Math.round(val));
      const idx = p * 4;
      rgbaData[idx] = clamped;
      rgbaData[idx + 1] = clamped;
      rgbaData[idx + 2] = clamped;
    }
  }

  return rgbaData;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        if (typeof bitmap.close === 'function') bitmap.close();
      }
    };
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url)
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지를 불러올 수 없습니다.'));
    };
    img.src = url;
  });
}

/**
 * 이미지 파일을 시계 방향 90도 회전한 PNG Blob으로 변환 (크롭 모달 90° 회전 버튼용)
 */
export async function rotateImageFile90(file, cfg = OCR_CONFIG.preprocess) {
  let decoded = null;
  try {
    decoded = await decodeImageSource(file);
    const maxDim = Math.max(decoded.width, decoded.height);
    const scale = maxDim > cfg.maxDimension ? cfg.maxDimension / maxDim : 1;
    const drawW = Math.max(1, Math.round(decoded.width * scale));
    const drawH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = drawH;
    canvas.height = drawW;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(decoded.source, -drawW / 2, -drawH / 2, drawW, drawH);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return blob || file;
  } catch (_) {
    return file;
  } finally {
    if (decoded && typeof decoded.cleanup === 'function') {
      decoded.cleanup();
    }
  }
}

/**
 * 브라우저 Canvas로 OCR 입력 이미지를 전처리:
 * 선택 크롭 → 흰 여백 → 고배율 업스케일 → 그레이스케일·오토레벨 대비 → 약한 3x3 샤프닝
 */
export async function preprocessImageForOcr(file, options = {}) {
  const cfg = options.cfg || OCR_CONFIG.preprocess;
  const cropRect = options.cropRect || null;
  let decoded = null;

  try {
    decoded = await decodeImageSource(file);

    const sx = cropRect ? Math.max(0, Math.min(decoded.width - 1, Math.round(cropRect.x))) : 0;
    const sy = cropRect ? Math.max(0, Math.min(decoded.height - 1, Math.round(cropRect.y))) : 0;
    const sw = cropRect
      ? Math.max(1, Math.min(decoded.width - sx, Math.round(cropRect.width)))
      : decoded.width;
    const sh = cropRect
      ? Math.max(1, Math.min(decoded.height - sy, Math.round(cropRect.height)))
      : decoded.height;

    const isCropped = Boolean(cropRect);
    const { width, height } = computeOcrTargetSize(sw, sh, cfg, isCropped);
    const pad = isCropped ? (cfg.cropPaddingPx || 0) : 0;

    const canvas = document.createElement('canvas');
    canvas.width = width + pad * 2;
    canvas.height = height + pad * 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return file;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, sx, sy, sw, sh, pad, pad, width, height);

    const imageData = ctx.getImageData(pad, pad, width, height);
    applyGrayscaleContrastStretch(imageData.data, cfg);
    applyMildSharpen(imageData.data, width, height, cfg.sharpenAmount);
    ctx.putImageData(imageData, pad, pad);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return blob || file;
  } catch (_) {
    return file;
  } finally {
    if (decoded && typeof decoded.cleanup === 'function') {
      decoded.cleanup();
    }
  }
}
