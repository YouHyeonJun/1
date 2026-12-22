import {
  UI_CONFIG,
  SUGAR_TIER_META,
  SUMMARY_CARD_THEME,
  SUMMARY_CARD_THEME_DARK
} from '../data.js';
import { isDarkThemeActive } from './theme.js';
import { appState } from '../state.js';
import { showToast, sanitizeFilename } from '../utils/dom.js';
import { getProteinFlagSummaries, getWeightModeMeta } from '../utils/styles.js';
import { formatTopProteinsByOrder, formatServingCostDisplay } from '../utils/format.js';
import {
  drawRoundedRect,
  wrapCanvasLines,
  drawPill,
  downloadCanvasAsPng
} from '../utils/canvas.js';

export function buildSummaryCardData(raw, sugarRes, proteinRes, memo = '', calcSnap = null) {
  const title = memo.trim() || '원재료 정밀 판독 요약';
  const hasProtein = Boolean(proteinRes && proteinRes.items.length > 0);
  const verdict = hasProtein ? proteinRes.verdict : '미검출';
  const verdictKey = verdict === '추천' && proteinRes.isHighSugarLowProtein ? '추천_주의' : verdict;
  const weightedRankText = hasProtein ? `가중 평균 ${proteinRes.weightedRank.toFixed(2)}위` : '단백질 미검출';
  const weightModeMeta = hasProtein ? getWeightModeMeta(proteinRes.weightMode) : null;
  const weightModeLabel = weightModeMeta ? weightModeMeta.label : '';
  const weightModeTone = weightModeMeta ? weightModeMeta.cardTone : 'neutral';

  const topProteins = hasProtein
    ? formatTopProteinsByOrder(proteinRes.items).map(item => item.label)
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
    .filter(f => Boolean(f.shortLabel))
    .map(f => ({ label: f.shortLabel, tone: f.tone || 'neutral' }));

  const calcMetrics = [];
  if (calcSnap && calcSnap.hasAnyInput) {
    if (calcSnap.pricePerG !== null) {
      calcMetrics.push({
        label: '단백질 1g당 단가',
        value: `${Math.round(calcSnap.pricePerG).toLocaleString('ko-KR')}원 / g`,
        sub: `20g 약 ${calcSnap.cost20g.toLocaleString('ko-KR')}원`
      });
    }
    const servingFmt = formatServingCostDisplay(calcSnap, { compact: true });
    if (servingFmt.hasServings) {
      calcMetrics.push({
        label: calcSnap.pricePerServing !== null ? '1회 제공당 가격 · 총 제공량' : '총 제공 횟수',
        value: servingFmt.mainText,
        sub: servingFmt.subText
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
    weightModeLabel,
    weightModeTone,
    topProteins,
    sugars,
    flags,
    calcMetrics,
    dateText,
    rawLength: String(raw || '').trim().length
  };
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

  if (cardData.weightModeLabel) {
    const rankW = ctx.measureText(cardData.weightedRankText).width;
    const mp = (T.flagPalette && T.flagPalette[cardData.weightModeTone]) || { bg: T.flagBg, fg: T.flagFg, border: T.border };
    ctx.font = `700 16px ${T.fontFamily}`;
    const estW = ctx.measureText(cardData.weightModeLabel).width + 22;
    const mx = innerX + 178 + rankW + 14;
    if (mx + estW <= innerX + innerW - 16) {
      drawPill(ctx, mx, y + 23, cardData.weightModeLabel, mp, T.fontFamily, {
        fontSize: 16,
        height: 30,
        padX: 11,
        radius: 8
      });
    }
  }

  ctx.font = `600 21px ${T.fontFamily}`;
  ctx.fillStyle = T.textSecondary;
  const protSummary = cardData.topProteins.length > 0
    ? cardData.topProteins.join('  ·  ')
    : '검출된 유효 단백질 원료가 없습니다.';
  ctx.fillText(wrapCanvasLines(ctx, protSummary, innerW - 202, 1)[0], innerX + 178, y + 63);
  y += bannerH + 24;

  if (cardData.flags.length > 0) {
    let fx = innerX;
    for (const flag of cardData.flags) {
      const label = typeof flag === 'string' ? flag : flag.label;
      const tone = typeof flag === 'string' ? 'neutral' : (flag.tone || 'neutral');
      const fp = (T.flagPalette && T.flagPalette[tone]) || { bg: T.flagBg, fg: T.flagFg, border: T.border };
      ctx.font = `700 18px ${T.fontFamily}`;
      const estW = ctx.measureText(label).width + 28;
      if (fx + estW > innerX + innerW) break;
      const fw = drawPill(ctx, fx, y, label, fp, T.fontFamily, {
        fontSize: 18,
        height: 36,
        padX: 14,
        radius: 10
      });
      fx += fw + 10;
    }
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

    ctx.font = m.value.length > 12 ? `800 21px ${T.fontFamily}` : `800 26px ${T.fontFamily}`;
    ctx.fillStyle = T.textPrimary;
    ctx.fillText(wrapCanvasLines(ctx, m.value, colW - 36, 1)[0], bx + 18, m.value.length > 12 ? y + 43 : y + 40);

    ctx.font = `500 15px ${T.fontFamily}`;
    ctx.fillStyle = T.textMuted;
    ctx.fillText(wrapCanvasLines(ctx, m.sub, colW - 36, 1)[0], bx + 18, y + 71);
  });
  return y + boxH + 16;
}

export function renderSummaryCardCanvas(cardData, { isDark = isDarkThemeActive() } = {}) {
  const T = isDark ? SUMMARY_CARD_THEME_DARK : SUMMARY_CARD_THEME;
  const W = T.width;
  const outerPad = 36;
  const cardX = outerPad;
  const cardW = W - outerPad * 2;
  const innerX = cardX + T.pad;
  const innerW = cardW - T.pad * 2;
  const H = 612 + (cardData.flags.length > 0 ? 56 : 0) + (cardData.calcMetrics.length > 0 ? 160 : 0);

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

  const safeName = sanitizeFilename(memo, '요약카드', UI_CONFIG.CARD_FILENAME_MAX_LEN);
  downloadCanvasAsPng(canvas, `원재료판독_${safeName}.png`, '판독 요약 카드 이미지(PNG)가 저장되었습니다.');
}

function getCompareSideProteinsText(snap) {
  if (!snap || !snap.hasInput) return '-';
  const p = snap.proteinRes;
  if (!p || p.items.length === 0) return '검출 없음';
  return formatTopProteinsByOrder(p.items).map(item => item.label).join(' · ');
}

function getCompareSideSugarText(snap, tier) {
  if (!snap || !snap.hasInput) return { count: null, text: '-' };
  const items = snap.sugarRes.grouped[tier];
  if (items.length === 0) return { count: 0, text: '없음 (0건)' };
  return { count: items.length, text: items.map(i => i.name).join(', ') };
}

function getCompareSideCalcTexts(calc) {
  const pricePerG = calc && calc.pricePerG !== null
    ? `${Math.round(calc.pricePerG).toLocaleString('ko-KR')}원/g (20g 약 ${calc.cost20g.toLocaleString('ko-KR')}원)`
    : '미입력';
  const serving = formatServingCostDisplay(calc, { compact: true }).inlineText;
  const density = calc && calc.densityText && calc.densityText !== '-' ? calc.densityText : '미입력';
  return { pricePerG, serving, density };
}

export function renderCompareCardCanvas(model, { isDark = isDarkThemeActive() } = {}) {
  const T = isDark ? SUMMARY_CARD_THEME_DARK : SUMMARY_CARD_THEME;
  const W = T.width;
  const outerPad = 36;
  const cardX = outerPad;
  const cardW = W - outerPad * 2;
  const innerX = cardX + T.pad;
  const innerW = cardW - T.pad * 2;

  const labelColW = 220;
  const sideColW = Math.floor((innerW - labelColW) / 2);

  const rows = [
    { kind: 'grade', label: '단백질 등급 · 점수', h: 68 },
    { kind: 'proteins', label: '주요 단백질 원료', h: 76 },
    { kind: 'sugar', tier: 1, label: SUGAR_TIER_META[1].shortLabel, h: 62 },
    { kind: 'sugar', tier: 2, label: SUGAR_TIER_META[2].shortLabel, h: 62 },
    { kind: 'sugar', tier: 3, label: SUGAR_TIER_META[3].shortLabel, h: 62 }
  ];
  if (model.hasAnyCalc) {
    rows.push(
      { kind: 'calc', field: 'pricePerG', label: '단백질 1g당 단가', h: 56 },
      { kind: 'calc', field: 'serving', label: '1회당 가격 · 제공량', h: 56 },
      { kind: 'calc', field: 'density', label: '단백질 밀도', h: 56 }
    );
  }
  rows.push({ kind: 'flags', label: '주의 · 참고 플래그', h: 72 });

  const tableHeaderH = 48;
  const tableTotalH = tableHeaderH + rows.reduce((acc, r) => acc + r.h, 0);
  const headerTopY = outerPad + 42;
  const tableStartY = headerTopY + 104;
  const H = tableStartY + tableTotalH + 40 + outerPad;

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

  const now = new Date();
  const dateText = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  ctx.font = `700 20px ${T.fontFamily}`;
  ctx.fillStyle = T.textMuted;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('단백질 · 당류 원재료명 정밀 판독기 · A vs B 비교', innerX, headerTopY);
  ctx.font = `600 18px ${T.fontFamily}`;
  const dw = ctx.measureText(dateText).width;
  ctx.fillText(dateText, innerX + innerW - dw, headerTopY + 2);

  ctx.font = `800 32px ${T.fontFamily}`;
  ctx.fillStyle = T.textPrimary;
  const titleText = wrapCanvasLines(ctx, `${model.nameA}  vs  ${model.nameB}`, innerW, 1)[0];
  ctx.fillText(titleText, innerX, headerTopY + 38);

  ctx.save();
  drawRoundedRect(ctx, innerX, tableStartY, innerW, tableTotalH, 16);
  ctx.clip();

  ctx.fillStyle = T.panelBg;
  ctx.fillRect(innerX, tableStartY, innerW, tableHeaderH);
  ctx.font = `800 17px ${T.fontFamily}`;
  ctx.fillStyle = T.textSecondary;
  ctx.textBaseline = 'middle';
  ctx.fillText('비교 항목', innerX + 18, tableStartY + tableHeaderH / 2 + 1);
  ctx.fillStyle = T.textPrimary;
  ctx.fillText(wrapCanvasLines(ctx, model.nameA, sideColW - 28, 1)[0], innerX + labelColW + 16, tableStartY + tableHeaderH / 2 + 1);
  ctx.fillText(wrapCanvasLines(ctx, model.nameB, sideColW - 28, 1)[0], innerX + labelColW + sideColW + 16, tableStartY + tableHeaderH / 2 + 1);

  const sides = [
    { snap: model.snapA, calcText: getCompareSideCalcTexts(model.calcA), x: innerX + labelColW },
    { snap: model.snapB, calcText: getCompareSideCalcTexts(model.calcB), x: innerX + labelColW + sideColW }
  ];

  let ry = tableStartY + tableHeaderH;
  rows.forEach(row => {
    ctx.strokeStyle = T.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, ry);
    ctx.lineTo(innerX + innerW, ry);
    ctx.stroke();

    if (row.kind === 'sugar') {
      const sp = T.sugarPalette[row.tier];
      ctx.fillStyle = sp.bg;
      ctx.fillRect(innerX, ry + 1, labelColW, row.h - 1);
      ctx.font = `800 16px ${T.fontFamily}`;
      ctx.fillStyle = sp.fg;
    } else {
      ctx.fillStyle = T.panelBg;
      ctx.fillRect(innerX, ry + 1, labelColW, row.h - 1);
      ctx.font = `700 16px ${T.fontFamily}`;
      ctx.fillStyle = T.textSecondary;
    }
    ctx.textBaseline = 'middle';
    ctx.fillText(row.label, innerX + 18, ry + row.h / 2 + 1);

    sides.forEach(side => {
      const cx = side.x + 16;
      const cw = sideColW - 32;
      ctx.textBaseline = 'middle';

      if (row.kind === 'grade') {
        const snap = side.snap;
        if (!snap || !snap.hasInput) {
          ctx.font = `600 16px ${T.fontFamily}`;
          ctx.fillStyle = T.textMuted;
          ctx.fillText('미입력', cx, ry + row.h / 2 + 1);
        } else if (!snap.proteinRes || snap.proteinRes.items.length === 0) {
          drawPill(ctx, cx, ry + (row.h - 30) / 2, '미검출', T.verdictPalette['미검출'], T.fontFamily, { fontSize: 15, height: 30 });
        } else {
          const pr = snap.proteinRes;
          const vKey = pr.verdict === '추천' && pr.isHighSugarLowProtein ? '추천_주의' : pr.verdict;
          const vp = T.verdictPalette[vKey] || T.verdictPalette['미검출'];
          const bw = drawPill(ctx, cx, ry + (row.h - 30) / 2, pr.verdict, { bg: vp.bg, fg: vp.fg }, T.fontFamily, { fontSize: 15, height: 30 });
          ctx.font = `800 18px ${T.fontFamily}`;
          ctx.fillStyle = T.textPrimary;
          ctx.textBaseline = 'middle';
          const rankStr = `${pr.weightedRank.toFixed(2)}위`;
          ctx.fillText(rankStr, cx + bw + 10, ry + row.h / 2 + 1);
          const modeMeta = getWeightModeMeta(pr.weightMode);
          if (modeMeta.isExplicit) {
            const rw = ctx.measureText(rankStr).width;
            const px = cx + bw + 10 + rw + 8;
            if (px + 100 <= side.x + sideColW - 10) {
              drawPill(ctx, px, ry + (row.h - 26) / 2, modeMeta.shortLabel, T.flagPalette.emerald, T.fontFamily, { fontSize: 13, height: 26 });
            }
          }
        }
      } else if (row.kind === 'proteins') {
        const txt = getCompareSideProteinsText(side.snap);
        ctx.font = `600 15px ${T.fontFamily}`;
        ctx.fillStyle = txt === '-' || txt === '검출 없음' ? T.textMuted : T.textPrimary;
        const lines = wrapCanvasLines(ctx, txt, cw, 2);
        const startTextY = lines.length === 1 ? ry + row.h / 2 + 1 : ry + row.h / 2 - 10;
        lines.forEach((ln, idx) => {
          ctx.fillText(ln, cx, startTextY + idx * 22);
        });
      } else if (row.kind === 'sugar') {
        const info = getCompareSideSugarText(side.snap, row.tier);
        if (info.count === null || info.count === 0) {
          ctx.font = `600 15px ${T.fontFamily}`;
          ctx.fillStyle = T.textMuted;
          ctx.fillText(info.text, cx, ry + row.h / 2 + 1);
        } else {
          const sp = T.sugarPalette[row.tier];
          const bw = drawPill(ctx, cx, ry + (row.h - 26) / 2, `${info.count}건`, { bg: sp.bg, fg: sp.fg, border: sp.border }, T.fontFamily, { fontSize: 14, height: 26 });
          ctx.font = `600 15px ${T.fontFamily}`;
          ctx.fillStyle = T.textSecondary;
          ctx.textBaseline = 'middle';
          ctx.fillText(wrapCanvasLines(ctx, info.text, cw - bw - 10, 1)[0], cx + bw + 10, ry + row.h / 2 + 1);
        }
      } else if (row.kind === 'calc') {
        const txt = side.calcText[row.field];
        ctx.font = row.field === 'pricePerG' ? `800 16px ${T.fontFamily}` : `600 15px ${T.fontFamily}`;
        ctx.fillStyle = txt === '미입력' ? T.textMuted : T.textPrimary;
        ctx.fillText(wrapCanvasLines(ctx, txt, cw, 1)[0], cx, ry + row.h / 2 + 1);
      } else if (row.kind === 'flags') {
        const snap = side.snap;
        if (!snap || !snap.hasInput) {
          ctx.font = `600 15px ${T.fontFamily}`;
          ctx.fillStyle = T.textMuted;
          ctx.fillText('-', cx, ry + row.h / 2 + 1);
        } else {
          const flags = getProteinFlagSummaries(snap.proteinRes);
          if (flags.length === 0) {
            ctx.font = `700 15px ${T.fontFamily}`;
            ctx.fillStyle = T.flagPalette.emerald.fg;
            ctx.fillText('특이 경고 없음', cx, ry + row.h / 2 + 1);
          } else {
            let fx = cx;
            let fy = ry + 10;
            for (const f of flags) {
              const fp = (T.flagPalette && T.flagPalette[f.tone]) || T.flagPalette.neutral;
              ctx.font = `700 13px ${T.fontFamily}`;
              const estW = ctx.measureText(f.shortLabel).width + 20;
              if (fx > cx && fx + estW > side.x + sideColW - 14) {
                fx = cx;
                fy += 30;
              }
              if (fy + 26 > ry + row.h) break;
              const pw = drawPill(ctx, fx, fy, f.shortLabel, fp, T.fontFamily, { fontSize: 13, height: 24 });
              fx += pw + 6;
            }
          }
        }
      }
    });

    ry += row.h;
  });

  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1;
  [innerX + labelColW, innerX + labelColW + sideColW].forEach(vx => {
    ctx.beginPath();
    ctx.moveTo(vx, tableStartY);
    ctx.lineTo(vx, tableStartY + tableTotalH);
    ctx.stroke();
  });

  ctx.restore();

  drawRoundedRect(ctx, innerX, tableStartY, innerW, tableTotalH, 16);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = T.border;
  ctx.stroke();

  return canvas;
}

export function handleSaveCompareCardPng(model) {
  if (!model || !model.hasAnyData) {
    showToast('저장할 비교 결과가 없습니다. 제품 A 또는 제품 B를 먼저 입력해주세요.');
    return;
  }
  const canvas = renderCompareCardCanvas(model);
  const safeA = sanitizeFilename(model.nameA, '제품A', 14);
  const safeB = sanitizeFilename(model.nameB, '제품B', 14);
  downloadCanvasAsPng(canvas, `원재료비교_${safeA}_vs_${safeB}.png`, 'A vs B 비교 카드 이미지(PNG)가 저장되었습니다.');
}

export function initExportCardEvents() {
  const saveCardPngBtn = document.getElementById('saveCardPngBtn');
  if (saveCardPngBtn) saveCardPngBtn.addEventListener('click', handleSaveSummaryCardPng);
}
