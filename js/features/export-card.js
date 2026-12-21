import {
  UI_CONFIG,
  SUGAR_TIER_META,
  SUMMARY_CARD_THEME
} from '../data.js';
import { appState } from '../state.js';
import { copyTextToClipboard, showToast } from '../utils/dom.js';
import { getProteinFlagSummaries } from '../utils/styles.js';

export function buildAnalysisSummaryText(raw, sugarRes, proteinRes, memo = '') {
  const header = memo.trim()
    ? `[원재료 정밀 판독] ${memo.trim()}`
    : '[원재료 정밀 판독 결과]';

  const topProteins = proteinRes && proteinRes.items.length > 0
    ? proteinRes.items.slice(0, UI_CONFIG.TOP_PROTEIN_DISPLAY_LIMIT)
    : [];
  const protLine = topProteins.length > 0
    ? `• 단백질: ${proteinRes.verdict} (가중 평균 ${proteinRes.weightedRank.toFixed(2)}위) — ${topProteins.map(i => `${i.entry.canonical}(${i.effectiveRank}위)`).join(', ')}`
    : '• 단백질: 검출된 유효 단백질 원료 없음';

  const sugarParts = [1, 2, 3].reduce((acc, tier) => {
    const names = sugarRes && sugarRes.grouped[tier] ? sugarRes.grouped[tier].map(i => i.name) : [];
    if (names.length > 0) {
      acc.push(`${SUGAR_TIER_META[tier].summaryLabel} ${names.join(', ')}`);
    }
    return acc;
  }, []);
  const sugarLine = sugarParts.length > 0
    ? `• 당류·감미료: ${sugarParts.join(' / ')}`
    : '• 당류·감미료: 검출 없음';

  const flags = getProteinFlagSummaries(proteinRes)
    .map(f => f.summaryLabel)
    .filter(Boolean);
  const flagLine = flags.length > 0 ? `• 참고 플래그: ${flags.join(', ')}` : '';

  return [header, protLine, sugarLine, flagLine].filter(Boolean).join('\n');
}

export function handleCopySummary() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw || !appState.lastSugarRes || !appState.lastProteinRes) {
    showToast('복사할 판독 결과가 없습니다. 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = document.getElementById('productMemoInput')?.value || '';
  const summary = buildAnalysisSummaryText(raw, appState.lastSugarRes, appState.lastProteinRes, memo);
  copyTextToClipboard(summary)
    .then(() => showToast('판독 결과 요약이 클립보드에 복사되었습니다.'))
    .catch(() => showToast('클립보드 복사에 실패했습니다.'));
}

export function buildShareUrl(raw, memo = '') {
  const baseUrl = location.origin && location.origin !== 'null'
    ? `${location.origin}${location.pathname}`
    : location.href.split('?')[0];
  const params = new URLSearchParams();
  params.set('q', raw);
  if (memo.trim()) params.set('name', memo.trim());
  return `${baseUrl}?${params.toString()}`;
}

export function handleCopyShareLink() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw) {
    showToast('공유할 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = document.getElementById('productMemoInput')?.value || '';
  const url = buildShareUrl(raw, memo);
  const isTooLong = url.length > UI_CONFIG.SHARE_URL_WARN_LENGTH;
  if (isTooLong) {
    showToast('원재료명이 매우 길어 일부 앱에서 링크가 잘릴 수 있습니다. (복사 진행)');
  }
  copyTextToClipboard(url)
    .then(() => {
      if (!isTooLong) showToast('공유 링크가 클립보드에 복사되었습니다.');
    })
    .catch(() => showToast('링크 복사에 실패했습니다.'));
}

export function loadFromUrlQuery() {
  try {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    const name = params.get('name');
    if (q && q.trim()) {
      const input = document.getElementById('ingredientInput');
      const memo = document.getElementById('productMemoInput');
      if (input) input.value = q;
      if (memo && name) memo.value = name.slice(0, UI_CONFIG.MEMO_MAX_LENGTH);
      return true;
    }
  } catch (_) {}
  return false;
}

export function buildSummaryCardData(raw, sugarRes, proteinRes, memo = '', calcSnap = null) {
  const title = memo.trim() || '원재료 정밀 판독 요약';
  const hasProtein = Boolean(proteinRes && proteinRes.items.length > 0);
  const verdict = hasProtein ? proteinRes.verdict : '미검출';
  const verdictKey = verdict === '추천' && proteinRes.isHighSugarLowProtein ? '추천_주의' : verdict;
  const weightedRankText = hasProtein ? `가중 평균 ${proteinRes.weightedRank.toFixed(2)}위` : '단백질 미검출';

  const totalW = hasProtein
    ? proteinRes.items.reduce((acc, it) => acc + it.weight, 0)
    : 0;
  const topProteins = hasProtein
    ? proteinRes.items.slice(0, UI_CONFIG.TOP_PROTEIN_DISPLAY_LIMIT).map(it => {
        const pct = totalW > 0 && it.weight > 0 ? `${((it.weight / totalW) * 100).toFixed(0)}%` : '제외';
        return `${it.entry.canonical} (${it.effectiveRank}위 · ${pct})`;
      })
    : [];

  const sugars = [1, 2, 3].map(tier => {
    const items = sugarRes && sugarRes.grouped[tier] ? sugarRes.grouped[tier].map(i => i.name) : [];
    return {
      tier,
      count: items.length,
      text: items.length > 0 ? items.join(', ') : '검출 없음'
    };
  });

  const flags = getProteinFlagSummaries(proteinRes)
    .map(f => f.shortLabel)
    .filter(Boolean);

  const calcMetrics = [];
  if (calcSnap && calcSnap.hasAnyInput) {
    if (calcSnap.pricePerG !== null) {
      calcMetrics.push({
        label: '단백질 1g당 단가',
        value: `${Math.round(calcSnap.pricePerG).toLocaleString('ko-KR')}원 / g`,
        sub: `20g 약 ${calcSnap.cost20g.toLocaleString('ko-KR')}원`
      });
    }
    if (calcSnap.servings !== null) {
      calcMetrics.push({
        label: calcSnap.pricePerServing !== null ? '1회 제공당 가격' : '총 제공 횟수',
        value: calcSnap.pricePerServing !== null
          ? `${calcSnap.pricePerServing.toLocaleString('ko-KR')}원 / 회`
          : `총 ${calcSnap.servings.toFixed(1)}회`,
        sub: calcSnap.totalProtein !== null
          ? `총 ${calcSnap.servings.toFixed(1)}회 · ${calcSnap.totalProtein.toFixed(1)}g`
          : `총 ${calcSnap.servings.toFixed(1)}회 제공`
      });
    }
    if (calcSnap.densityText && calcSnap.densityText !== '-') {
      calcMetrics.push({
        label: calcSnap.densityLabel,
        value: calcSnap.densityText,
        sub: calcSnap.unit === 'ml' ? '음료 기준 밀도' : '고형 기준 함량비'
      });
    }
  }

  const now = new Date();
  const dateText = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

  return {
    title,
    verdict,
    verdictKey,
    weightedRankText,
    topProteins,
    sugars,
    flags,
    calcMetrics,
    dateText,
    rawLength: String(raw || '').trim().length
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCanvasLines(ctx, text, maxWidth, maxLines = 2) {
  const str = String(text || '');
  if (!str) return [''];
  const tokens = str.split(/(\s+)/);
  const lines = [];
  let current = '';

  for (const tk of tokens) {
    const candidate = current + tk;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (current.trim().length > 0) {
      lines.push(current.trim());
      if (lines.length === maxLines) break;
      current = tk.trimStart();
    } else {
      let chunk = '';
      for (const ch of tk) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          if (lines.length === maxLines) break;
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && current.trim()) {
    lines.push(current.trim());
  }
  if (lines.length === maxLines && str.length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 2 ? `${last.slice(0, -1)}…` : `${last}…`;
  }
  return lines;
}

function drawCardHeader(ctx, cardData, innerX, innerW, startY, T) {
  let y = startY;
  ctx.font = `700 22px ${T.fontFamily}`;
  ctx.fillStyle = T.textMuted;
  ctx.textBaseline = 'top';
  ctx.fillText('단백질 · 당류 원재료명 정밀 판독기', innerX, y);
  ctx.font = `600 20px ${T.fontFamily}`;
  const dateW = ctx.measureText(cardData.dateText).width;
  ctx.fillText(cardData.dateText, innerX + innerW - dateW, y + 1);
  y += 44;

  ctx.font = `800 40px ${T.fontFamily}`;
  ctx.fillStyle = T.textPrimary;
  const titleLines = wrapCanvasLines(ctx, cardData.title, innerW, 1);
  ctx.fillText(titleLines[0], innerX, y);
  return y + 66;
}

function drawCardProteinSection(ctx, cardData, innerX, innerW, startY, T) {
  let y = startY;
  const vp = T.verdictPalette[cardData.verdictKey] || T.verdictPalette['미검출'];
  const bannerH = 112;
  drawRoundedRect(ctx, innerX, y, innerW, bannerH, 20);
  ctx.fillStyle = vp.soft;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = vp.border;
  ctx.stroke();

  drawRoundedRect(ctx, innerX + 24, y + 24, 128, 64, 16);
  ctx.fillStyle = vp.bg;
  ctx.fill();
  ctx.font = `800 30px ${T.fontFamily}`;
  ctx.fillStyle = vp.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cardData.verdict, innerX + 24 + 64, y + 57);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `800 26px ${T.fontFamily}`;
  ctx.fillStyle = T.textPrimary;
  ctx.fillText(cardData.weightedRankText, innerX + 178, y + 24);
  ctx.font = `600 21px ${T.fontFamily}`;
  ctx.fillStyle = T.textSecondary;
  const protSummary = cardData.topProteins.length > 0
    ? cardData.topProteins.join('  ·  ')
    : '검출된 유효 단백질 원료가 없습니다.';
  ctx.fillText(wrapCanvasLines(ctx, protSummary, innerW - 202, 1)[0], innerX + 178, y + 63);
  y += bannerH + 24;

  if (cardData.flags.length > 0) {
    let fx = innerX;
    ctx.font = `700 18px ${T.fontFamily}`;
    for (const label of cardData.flags) {
      const fw = ctx.measureText(label).width + 28;
      if (fx + fw > innerX + innerW) break;
      drawRoundedRect(ctx, fx, y, fw, 36, 10);
      ctx.fillStyle = '#F1F5F9';
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, fx + 14, y + 19);
      fx += fw + 10;
    }
    ctx.textBaseline = 'top';
    y += 56;
  }
  return y;
}

function drawCardSugarSection(ctx, cardData, innerX, innerW, startY, T) {
  let y = startY;
  ctx.font = `800 22px ${T.fontFamily}`;
  ctx.fillStyle = T.textPrimary;
  ctx.fillText('당류 · 감미료 검출 요약', innerX, y);
  y += 38;

  const rowH = 54;
  cardData.sugars.forEach(s => {
    const sp = T.sugarPalette[s.tier];
    drawRoundedRect(ctx, innerX, y, innerW, rowH, 14);
    ctx.fillStyle = sp.bg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = sp.border;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.font = `800 19px ${T.fontFamily}`;
    ctx.fillStyle = sp.fg;
    ctx.fillText(`${sp.label} (${s.count})`, innerX + 20, y + rowH / 2 + 1);

    ctx.font = `600 19px ${T.fontFamily}`;
    ctx.fillStyle = T.textSecondary;
    ctx.fillText(wrapCanvasLines(ctx, s.text, innerW - 310, 1)[0], innerX + 290, y + rowH / 2 + 1);
    y += rowH + 12;
  });
  return y;
}

function drawCardCalcSection(ctx, cardData, innerX, innerW, startY, T) {
  let y = startY + 16;
  ctx.textBaseline = 'top';
  ctx.font = `800 22px ${T.fontFamily}`;
  ctx.fillStyle = T.textPrimary;
  ctx.fillText('단백질 계산기 지표', innerX, y);
  y += 36;

  const colCount = cardData.calcMetrics.length;
  const gap = 16;
  const colW = (innerW - gap * (colCount - 1)) / colCount;
  const boxH = 92;

  cardData.calcMetrics.forEach((m, idx) => {
    const bx = innerX + idx * (colW + gap);
    drawRoundedRect(ctx, bx, y, colW, boxH, 14);
    ctx.fillStyle = T.panelBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = T.border;
    ctx.stroke();

    ctx.font = `600 17px ${T.fontFamily}`;
    ctx.fillStyle = T.textSecondary;
    ctx.fillText(m.label, bx + 18, y + 16);

    ctx.font = `800 26px ${T.fontFamily}`;
    ctx.fillStyle = T.textPrimary;
    ctx.fillText(m.value, bx + 18, y + 40);

    ctx.font = `500 15px ${T.fontFamily}`;
    ctx.fillStyle = T.textMuted;
    ctx.fillText(wrapCanvasLines(ctx, m.sub, colW - 36, 1)[0], bx + 18, y + 71);
  });
  return y + boxH + 16;
}

export function renderSummaryCardCanvas(cardData) {
  const T = SUMMARY_CARD_THEME;
  const W = T.width;
  const outerPad = 36;
  const cardX = outerPad;
  const cardW = W - outerPad * 2;
  const innerX = cardX + T.pad;
  const innerW = cardW - T.pad * 2;
  const H = 610 + (cardData.flags.length > 0 ? 56 : 0) + (cardData.calcMetrics.length > 0 ? 148 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  const segW = W / T.accentBar.length;
  T.accentBar.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i * segW, 0, segW + 1, 10);
  });

  drawRoundedRect(ctx, cardX, outerPad, cardW, H - outerPad * 2, 28);
  ctx.fillStyle = T.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = T.border;
  ctx.stroke();

  let y = drawCardHeader(ctx, cardData, innerX, innerW, outerPad + 46, T);
  y = drawCardProteinSection(ctx, cardData, innerX, innerW, y, T);
  y = drawCardSugarSection(ctx, cardData, innerX, innerW, y, T);
  if (cardData.calcMetrics.length > 0) {
    drawCardCalcSection(ctx, cardData, innerX, innerW, y, T);
  }

  ctx.textBaseline = 'bottom';
  ctx.font = `500 17px ${T.fontFamily}`;
  ctx.fillStyle = T.textMuted;
  ctx.fillText('식약처 원재료명 표시기준 및 근합성 효율 문헌 기반 분석 결과', innerX, H - outerPad - 26);
  return canvas;
}

export function handleSaveSummaryCardPng() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw || !appState.lastSugarRes || !appState.lastProteinRes) {
    showToast('저장할 판독 결과가 없습니다. 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = (document.getElementById('productMemoInput')?.value || '').trim();
  const cardData = buildSummaryCardData(raw, appState.lastSugarRes, appState.lastProteinRes, memo, appState.lastCalcSnapshot);
  const canvas = renderSummaryCardCanvas(cardData);

  const safeName = (memo || '요약카드').replace(/[\\/:*?"<>|]/g, '_').slice(0, UI_CONFIG.CARD_FILENAME_MAX_LEN);
  const fileName = `원재료판독_${safeName}.png`;

  canvas.toBlob(blob => {
    if (!blob) {
      showToast('이미지 생성에 실패했습니다.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('판독 요약 카드 이미지(PNG)가 저장되었습니다.');
  }, 'image/png');
}

export function initExportEvents() {
  const copySummaryBtn = document.getElementById('copySummaryBtn');
  if (copySummaryBtn) copySummaryBtn.addEventListener('click', handleCopySummary);

  const saveCardPngBtn = document.getElementById('saveCardPngBtn');
  if (saveCardPngBtn) saveCardPngBtn.addEventListener('click', handleSaveSummaryCardPng);

  const copyShareLinkBtn = document.getElementById('copyShareLinkBtn');
  if (copyShareLinkBtn) copyShareLinkBtn.addEventListener('click', handleCopyShareLink);
}
