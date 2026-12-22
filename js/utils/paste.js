import { showToast } from './dom.js';
import {
  extractIngredientSectionFromOcr,
  extractNutritionFactsFromText
} from '../engine/parser.js';

/**
 * 구글 렌즈·상세페이지 텍스트 붙여넣기 공용 파이프라인 (단일 판독 & A/B 비교 탭 공용):
 * - 이미지 붙여넣기 및 입력창 일부 수정 붙여넣기는 건드리지 않음
 * - 영양정보 자동 파싱 + 원재료명 구간 자동 정리를 한 번에 처리
 */
export function attachSmartIngredientPaste(textarea, { onApplyNutrition, onAfterExtract, labelPrefix = '' } = {}) {
  if (!textarea) return;
  const prefix = labelPrefix ? `${labelPrefix}: ` : '';

  textarea.addEventListener('paste', e => {
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    if (items.some(item => item.type && item.type.startsWith('image/'))) return;
    const pasted = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (!pasted || !pasted.trim()) return;

    const isReplacingAll = !textarea.value.trim()
      || (textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length);
    if (!isReplacingAll) return;

    const facts = extractNutritionFactsFromText(pasted);
    const nutritionApplied = facts.hasAny && typeof onApplyNutrition === 'function'
      ? (onApplyNutrition(facts) || { appliedCount: 0, labels: [] })
      : { appliedCount: 0, labels: [] };
    const parsed = extractIngredientSectionFromOcr(pasted);

    if ((parsed.headerFound || parsed.trimmedTrailing) && parsed.text) {
      e.preventDefault();
      textarea.value = parsed.text;
      if (typeof onAfterExtract === 'function') onAfterExtract();
      const nutrNote = nutritionApplied.appliedCount > 0
        ? ` · 영양정보 ${nutritionApplied.appliedCount}개 항목 자동 입력`
        : '';
      showToast(
        parsed.headerFound
          ? `${prefix}'${parsed.matchedHeader}' 구간을 정리했습니다${nutrNote}.`
          : `${prefix}원재료명 구간을 정리했습니다${nutrNote}.`
      );
    } else if (nutritionApplied.appliedCount > 0) {
      if (typeof onAfterExtract === 'function') onAfterExtract();
      showToast(`${prefix}영양정보 ${nutritionApplied.appliedCount}개 항목(${nutritionApplied.labels.join('·')})을 계산기에 자동 입력했습니다.`);
    }
  });
}
