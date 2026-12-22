import { UI_CONFIG, SUGAR_TIER_META } from '../data.js';
import { appState } from '../state.js';
import { copyTextToClipboard, showToast } from '../utils/dom.js';
import { getProteinFlagSummaries } from '../utils/styles.js';
import { formatTopProteinsByOrder } from '../utils/format.js';
import { readCalculatorFormSnapshot, restoreCalculatorFormSnapshot } from './calculator.js';

export function buildAnalysisSummaryText(raw, sugarRes, proteinRes, memo = '') {
  const header = memo.trim()
    ? `[원재료 정밀 판독] ${memo.trim()}`
    : '[원재료 정밀 판독 결과]';

  const topProteins = proteinRes && proteinRes.items.length > 0
    ? formatTopProteinsByOrder(proteinRes.items)
    : [];
  const protLine = topProteins.length > 0
    ? `• 단백질: ${proteinRes.verdict} (가중 평균 ${proteinRes.weightedRank.toFixed(2)}위) — ${topProteins.map(i => i.label).join(', ')}`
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

const SHARE_QUERY_KEYS = {
  q: 'q',
  name: 'name',
  priceWon: 'p',
  totalWeight: 'tw',
  unit: 'u',
  servingWeight: 'sw',
  servingProtein: 'sp',
  totalCarb: 'tc',
  dietaryFiber: 'df',
  sugar: 'sg'
};

export function buildShareUrl(raw, memo = '', calcFormState = null) {
  const baseUrl = location.origin && location.origin !== 'null'
    ? `${location.origin}${location.pathname}`
    : location.href.split('?')[0];
  const params = new URLSearchParams();
  params.set(SHARE_QUERY_KEYS.q, raw);
  if (memo.trim()) params.set(SHARE_QUERY_KEYS.name, memo.trim());

  const calc = calcFormState && calcFormState.calc ? calcFormState.calc : null;
  if (calc) {
    if (calc.priceWon) params.set(SHARE_QUERY_KEYS.priceWon, String(calc.priceWon));
    if (calc.totalWeight) params.set(SHARE_QUERY_KEYS.totalWeight, String(calc.totalWeight));
    if (calc.unit === 'ml') params.set(SHARE_QUERY_KEYS.unit, 'ml');
    if (calc.servingWeight) params.set(SHARE_QUERY_KEYS.servingWeight, String(calc.servingWeight));
    if (calc.servingProtein) params.set(SHARE_QUERY_KEYS.servingProtein, String(calc.servingProtein));
  }
  const hc = calcFormState && calcFormState.hiddenCarb ? calcFormState.hiddenCarb : null;
  if (hc) {
    if (hc.totalCarb) params.set(SHARE_QUERY_KEYS.totalCarb, String(hc.totalCarb));
    if (hc.dietaryFiber) params.set(SHARE_QUERY_KEYS.dietaryFiber, String(hc.dietaryFiber));
    if (hc.sugar) params.set(SHARE_QUERY_KEYS.sugar, String(hc.sugar));
  }
  return `${baseUrl}?${params.toString()}`;
}

export function handleCopyShareLink() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw) {
    showToast('공유할 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = document.getElementById('productMemoInput')?.value || '';
  const calcFormState = readCalculatorFormSnapshot();
  const hasCalc = Boolean(calcFormState.calc || calcFormState.hiddenCarb);
  const url = buildShareUrl(raw, memo, calcFormState);
  const isTooLong = url.length > UI_CONFIG.SHARE_URL_WARN_LENGTH;
  if (isTooLong) {
    showToast('원재료명이 매우 길어 일부 앱에서 링크가 잘릴 수 있습니다. (복사 진행)');
  }
  copyTextToClipboard(url)
    .then(() => {
      if (!isTooLong) {
        showToast(
          hasCalc
            ? '원재료명과 계산기 수치가 담긴 공유 링크를 복사했습니다.'
            : '공유 링크가 클립보드에 복사되었습니다.'
        );
      }
    })
    .catch(() => showToast('링크 복사에 실패했습니다.'));
}

export function loadFromUrlQuery() {
  try {
    const params = new URLSearchParams(location.search);
    const q = params.get(SHARE_QUERY_KEYS.q);
    const name = params.get(SHARE_QUERY_KEYS.name);
    const safeNumParam = key => {
      const v = (params.get(key) || '').trim();
      return v && /^[0-9.,]+$/.test(v) ? v.slice(0, 12) : '';
    };

    const calc = {
      priceWon: safeNumParam(SHARE_QUERY_KEYS.priceWon),
      totalWeight: safeNumParam(SHARE_QUERY_KEYS.totalWeight),
      unit: params.get(SHARE_QUERY_KEYS.unit) === 'ml' ? 'ml' : 'g',
      servingWeight: safeNumParam(SHARE_QUERY_KEYS.servingWeight),
      servingProtein: safeNumParam(SHARE_QUERY_KEYS.servingProtein)
    };
    const hiddenCarb = {
      totalCarb: safeNumParam(SHARE_QUERY_KEYS.totalCarb),
      dietaryFiber: safeNumParam(SHARE_QUERY_KEYS.dietaryFiber),
      sugar: safeNumParam(SHARE_QUERY_KEYS.sugar)
    };
    const hasCalc = Boolean(calc.priceWon || calc.totalWeight || calc.servingWeight || calc.servingProtein);
    const hasHc = Boolean(hiddenCarb.totalCarb || hiddenCarb.dietaryFiber || hiddenCarb.sugar);

    if (hasCalc || hasHc) {
      restoreCalculatorFormSnapshot({
        calc: hasCalc ? calc : null,
        hiddenCarb: hasHc ? hiddenCarb : null
      });
    }

    if (q && q.trim()) {
      const input = document.getElementById('ingredientInput');
      const memo = document.getElementById('productMemoInput');
      if (input) input.value = q;
      if (memo && name) memo.value = name.slice(0, UI_CONFIG.MEMO_MAX_LENGTH);
      return { loaded: true, hasCalc: hasCalc || hasHc };
    }
    if (hasCalc || hasHc) {
      return { loaded: true, hasCalc: true };
    }
  } catch (_) {}
  return { loaded: false, hasCalc: false };
}

export function initShareEvents() {
  const copySummaryBtn = document.getElementById('copySummaryBtn');
  if (copySummaryBtn) copySummaryBtn.addEventListener('click', handleCopySummary);

  const copyShareLinkBtn = document.getElementById('copyShareLinkBtn');
  if (copyShareLinkBtn) copyShareLinkBtn.addEventListener('click', handleCopyShareLink);
}
