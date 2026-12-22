import { UI_CONFIG } from '../data.js';

/**
 * 단백질 원재료를 원재료명 앞순서(pos1Based, 괄호 내부 순서) 기준으로 정렬해 표준 표기 목록 반환 (SSOT)
 */
export function formatTopProteinsByOrder(items, limit = UI_CONFIG.TOP_PROTEIN_DISPLAY_LIMIT) {
  if (!Array.isArray(items) || items.length === 0) return [];
  return [...items]
    .sort((a, b) => (a.pos1Based - b.pos1Based) || ((a.innerPos1Based || 0) - (b.innerPos1Based || 0)))
    .slice(0, limit)
    .map(it => ({
      pos1Based: it.pos1Based,
      canonical: it.entry.canonical,
      effectiveRank: it.effectiveRank,
      label: `#${it.pos1Based} ${it.entry.canonical}(${it.effectiveRank}위)`
    }));
}

/**
 * 단백질 계산기 '1회 제공당 가격 · 총 제공량 / 총 단백질' 표기 포맷 단일화 (SSOT)
 * - 웹 계산기, A vs B 비교 표, 단일·비교 PNG 요약 카드에서 공통 사용
 */
export function formatServingCostDisplay(calcSnap, { compact = false } = {}) {
  if (!calcSnap || calcSnap.servings === null || calcSnap.servings === undefined) {
    return {
      hasServings: false,
      mainText: '-',
      subText: '총 제공 횟수와 총 단백질량이 표시됩니다.',
      inlineText: '미입력'
    };
  }

  const servingsStr = calcSnap.servings.toFixed(1);
  const mainText = calcSnap.pricePerServing !== null
    ? (compact
        ? `${calcSnap.pricePerServing.toLocaleString('ko-KR')}원 / 총 ${servingsStr}회`
        : `${calcSnap.pricePerServing.toLocaleString('ko-KR')}원 / 총 ${servingsStr}회 제공`)
    : `총 ${servingsStr}회 제공`;

  const hasTotalProtein = calcSnap.totalProtein !== null && calcSnap.totalProtein !== undefined;
  const subText = hasTotalProtein
    ? `총 단백질 ${calcSnap.totalProtein.toFixed(1)}g`
    : (compact ? '1회 단백질 미입력' : '1회 단백질을 입력하면 총 단백질이 산출됩니다.');

  const inlineText = hasTotalProtein
    ? `${mainText} (총 단백질 ${calcSnap.totalProtein.toFixed(1)}g)`
    : mainText;

  return {
    hasServings: true,
    hasTotalProtein,
    mainText,
    subText,
    inlineText
  };
}
