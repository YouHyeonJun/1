import { appState } from '../state.js';
import { readNumericInputById, showToast } from '../utils/dom.js';

export function syncCalcUnitUI() {
  const unit = document.getElementById('calcWeightUnit')?.value === 'ml' ? 'ml' : 'g';
  const unitLabel = document.getElementById('calcServingUnitLabel');
  const servingInput = document.getElementById('calcServingWeight');
  const totalInput = document.getElementById('calcTotalWeight');
  const densityLabel = document.getElementById('calcDensityLabel');
  if (unitLabel) unitLabel.textContent = unit;
  if (servingInput) servingInput.placeholder = unit === 'ml' ? '예: 250' : '예: 30';
  if (totalInput) totalInput.placeholder = unit === 'ml' ? '예: 6000' : '예: 1000';
  if (densityLabel) {
    densityLabel.textContent = unit === 'ml' ? '100ml당 단백질 (g)' : '단백질 함량비 (%)';
  }
}

export function computeProteinCalcSnapshot({ priceWon, totalWeight, unit, servingWeight, servingProtein }) {
  const safeUnit = unit === 'ml' ? 'ml' : 'g';
  const hasPrice = Number.isFinite(priceWon) && priceWon > 0;
  const hasTotal = Number.isFinite(totalWeight) && totalWeight > 0;
  const hasServing = Number.isFinite(servingWeight) && servingWeight > 0;
  const hasProtein = Number.isFinite(servingProtein) && servingProtein >= 0;

  const warnings = [];
  if (hasTotal && hasServing && servingWeight > totalWeight) {
    warnings.push('1회 제공 중량이 제품 총 중량보다 큽니다. 입력 단위를 확인하세요.');
  }
  if (safeUnit === 'g' && hasServing && hasProtein && servingProtein > servingWeight) {
    warnings.push('1회 제공 단백질(g)이 1회 제공 중량(g)보다 큽니다. 수치를 확인하세요.');
  }

  const servings = hasTotal && hasServing ? totalWeight / servingWeight : null;
  const totalProtein = servings !== null && hasProtein ? servings * servingProtein : null;
  const pricePerServing = servings !== null && hasPrice ? Math.round(priceWon / servings) : null;
  const pricePerG = hasPrice && totalProtein !== null && totalProtein > 0 ? priceWon / totalProtein : null;
  const cost20g = pricePerG !== null ? Math.round(pricePerG * 20) : null;

  let densityValue = null;
  let densityText = '-';
  let densityHint = '1회 제공 중량과 단백질을 입력하세요.';
  if (hasServing && hasProtein) {
    densityValue = (servingProtein / servingWeight) * 100;
    if (safeUnit === 'ml') {
      densityText = `${densityValue.toFixed(1)}g / 100ml`;
      if (densityValue >= 8) densityHint = '고단백 RTD 음료 수준 (100ml당 8g 이상)';
      else if (densityValue >= 5) densityHint = '중함량 단백질 음료·두유 수준 (100ml당 5~7.9g)';
      else densityHint = '저함량·일반 음료 수준 (100ml당 5g 미만)';
    } else {
      densityText = `${densityValue.toFixed(1)}%`;
      if (densityValue > 100) densityHint = '단백질(g)이 1회 중량(g)보다 큽니다.';
      else if (densityValue >= 70) densityHint = '고순도 보충제(파우더) 수준 (70% 이상)';
      else if (densityValue >= 50) densityHint = '중순도 혼합형·쉐이크 수준 (50~69%)';
      else densityHint = '간식·바·일반 식품 수준 (50% 미만)';
    }
  }

  return {
    unit: safeUnit,
    hasAnyInput: hasPrice || hasTotal || hasServing || hasProtein,
    hasPrice,
    hasTotal,
    hasServing,
    hasProtein,
    warnings,
    servings,
    totalProtein,
    pricePerServing,
    pricePerG,
    cost20g,
    densityLabel: safeUnit === 'ml' ? '100ml당 단백질 (g)' : '단백질 함량비 (%)',
    densityValue,
    densityText,
    densityHint
  };
}

export function updateNutritionCalculator(showFeedback = false) {
  syncCalcUnitUI();
  const snap = computeProteinCalcSnapshot({
    priceWon: readNumericInputById('calcPriceWon'),
    totalWeight: readNumericInputById('calcTotalWeight'),
    unit: document.getElementById('calcWeightUnit')?.value,
    servingWeight: readNumericInputById('calcServingWeight'),
    servingProtein: readNumericInputById('calcServingProtein')
  });
  appState.lastCalcSnapshot = snap.hasAnyInput ? snap : null;

  const warnBox = document.getElementById('calcWarningBox');
  const perGVal = document.getElementById('calcPricePerGVal');
  const perGHint = document.getElementById('calcPricePerGHint');
  const perServVal = document.getElementById('calcPricePerServingVal');
  const perServHint = document.getElementById('calcPricePerServingHint');
  const densityVal = document.getElementById('calcDensityVal');
  const densityHint = document.getElementById('calcDensityHint');

  if (!perGVal || !perServVal || !densityVal) return;

  if (warnBox) {
    if (snap.warnings.length > 0) {
      warnBox.textContent = snap.warnings.join(' ');
      warnBox.classList.remove('hidden');
    } else {
      warnBox.textContent = '';
      warnBox.classList.add('hidden');
    }
  }

  if (snap.servings !== null) {
    perServVal.textContent = snap.pricePerServing !== null
      ? `${snap.pricePerServing.toLocaleString('ko-KR')}원 / 회`
      : `총 ${snap.servings.toFixed(1)}회`;
    perServHint.textContent = snap.totalProtein !== null
      ? `총 ${snap.servings.toFixed(1)}회 제공 · 총 단백질 ${snap.totalProtein.toFixed(1)}g`
      : `총 ${snap.servings.toFixed(1)}회 제공 (1회 단백질을 입력하면 총 단백질 산출)`;
  } else {
    perServVal.textContent = '-';
    perServHint.textContent = '총 제공 횟수와 총 단백질량이 표시됩니다.';
  }

  if (snap.pricePerG !== null) {
    perGVal.textContent = `${Math.round(snap.pricePerG).toLocaleString('ko-KR')}원 / g`;
    perGHint.textContent = `단백질 20g 섭취 비용 약 ${snap.cost20g.toLocaleString('ko-KR')}원`;
  } else {
    perGVal.textContent = '-';
    perGHint.textContent = '가격·중량·단백질 입력 후 계산하기를 누르세요.';
  }

  densityVal.textContent = snap.densityText;
  densityHint.textContent = snap.densityHint;

  if (showFeedback) {
    showToast(snap.hasAnyInput ? '단백질 계산이 완료되었습니다.' : '계산할 수치를 먼저 입력해주세요.');
  }
}

export function initCalculatorEvents() {
  const calcForm = document.getElementById('proteinCalcForm');
  if (calcForm) {
    calcForm.addEventListener('submit', e => {
      e.preventDefault();
      updateNutritionCalculator(true);
    });
  }

  const calcUnitSel = document.getElementById('calcWeightUnit');
  if (calcUnitSel) {
    calcUnitSel.addEventListener('change', () => {
      syncCalcUnitUI();
      if (appState.lastCalcSnapshot) {
        updateNutritionCalculator(false);
      }
    });
  }

  const calcResetBtn = document.getElementById('calcResetBtn');
  if (calcResetBtn) {
    calcResetBtn.addEventListener('click', () => {
      ['calcPriceWon', 'calcTotalWeight', 'calcServingWeight', 'calcServingProtein'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      if (calcUnitSel) calcUnitSel.value = 'g';
      updateNutritionCalculator(false);
    });
  }
}
