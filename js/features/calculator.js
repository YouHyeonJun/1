import { ANALYSIS_CONFIG } from '../data.js';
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

/**
 * 1그룹 다당류·전분류 검출 시 영양성분표 기반 '숨은 혈당 탄수화물(g)' 추정 (순수 함수)
 */
export function computeHiddenCarbMetrics({ totalCarb, dietaryFiber, sugar }) {
  const hasCarb = Number.isFinite(totalCarb) && totalCarb >= 0;
  const fiber = Number.isFinite(dietaryFiber) && dietaryFiber >= 0 ? dietaryFiber : 0;
  const sug = Number.isFinite(sugar) && sugar >= 0 ? sugar : 0;

  if (!hasCarb) {
    return {
      hasValue: false,
      hiddenCarb: null,
      isInvalidSum: false,
      level: 'idle',
      badgeText: '',
      badgeCls: '',
      desc: '1회 제공량 기준 수치를 입력하면 자동 계산됩니다.'
    };
  }

  const rawDiff = totalCarb - fiber - sug;
  const isInvalidSum = rawDiff < -0.05;
  const hiddenCarb = Math.max(0, Number(rawDiff.toFixed(1)));
  const { LOW_MAX, HIGH_MIN } = ANALYSIS_CONFIG.HIDDEN_CARB_THRESHOLDS;

  if (isInvalidSum) {
    return {
      hasValue: true,
      hiddenCarb: 0,
      isInvalidSum: true,
      level: 'warn',
      badgeText: '수치 확인 필요',
      badgeCls: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300',
      desc: '식이섬유 + 당류 합계가 총 탄수화물보다 큽니다. 영양성분표 수치를 다시 확인하세요.'
    };
  }

  if (hiddenCarb >= HIGH_MIN) {
    return {
      hasValue: true,
      hiddenCarb,
      isInvalidSum: false,
      level: 'high',
      badgeText: '비중 높음 · 원재료 확인',
      badgeCls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300',
      desc: `1회당 약 ${hiddenCarb.toFixed(1)}g의 기타 탄수화물이 추정됩니다. 곡물·전분이나 대체감미료(알룰로스·에리스리톨 등)가 없다면 말토덱스트린·덱스트린 등의 혈당 영향을 함께 고려해 보세요.`
    };
  }

  if (hiddenCarb >= LOW_MAX) {
    return {
      hasValue: true,
      hiddenCarb,
      isInvalidSum: false,
      level: 'mid',
      badgeText: '보통 · 배합 확인',
      badgeCls: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300',
      desc: `1회당 약 ${hiddenCarb.toFixed(1)}g 수준입니다. 곡물·전분·대체감미료 포함 여부와 원재료 순서를 함께 고려해 보세요.`
    };
  }

  return {
    hasValue: true,
    hiddenCarb,
    isInvalidSum: false,
    level: 'low',
    badgeText: '소량 · 부형제 가능성',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-transparent dark:border-emerald-500/70 dark:text-emerald-300',
    desc: `1회당 ${hiddenCarb.toFixed(1)}g으로 비교적 소량입니다. 향료·비타민 분말화용 미량 부형제일 가능성도 함께 고려해 볼 수 있습니다.`
  };
}

export function updateHiddenCarbCalculator() {
  const valEl = document.getElementById('hcResultValue');
  const badgeEl = document.getElementById('hcResultBadge');
  const descEl = document.getElementById('hcResultDesc');
  if (!valEl || !badgeEl || !descEl) return;

  const res = computeHiddenCarbMetrics({
    totalCarb: readNumericInputById('hcTotalCarb'),
    dietaryFiber: readNumericInputById('hcDietaryFiber'),
    sugar: readNumericInputById('hcSugar')
  });

  if (!res.hasValue) {
    valEl.textContent = '-';
    badgeEl.className = 'hidden text-[10px] font-bold px-1.5 py-0.5 rounded border';
    badgeEl.textContent = '';
    descEl.textContent = res.desc;
    return;
  }

  valEl.textContent = `${res.hiddenCarb.toFixed(1)}g`;
  badgeEl.className = `text-[10px] font-bold px-1.5 py-0.5 rounded border ${res.badgeCls}`;
  badgeEl.textContent = res.badgeText;
  descEl.textContent = res.desc;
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

  ['hcTotalCarb', 'hcDietaryFiber', 'hcSugar'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateHiddenCarbCalculator);
  });

  const hcResetBtn = document.getElementById('hcResetBtn');
  if (hcResetBtn) {
    hcResetBtn.addEventListener('click', () => {
      ['hcTotalCarb', 'hcDietaryFiber', 'hcSugar'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      updateHiddenCarbCalculator();
    });
  }
}

export function clearHiddenCarbInputs() {
  ['hcTotalCarb', 'hcDietaryFiber', 'hcSugar'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  updateHiddenCarbCalculator();
}

/**
 * 파싱된 영양정보 수치를 단백질 계산기·숨은 탄수화물 계산기에 안전하게 자동 입력
 * - 기존 가격(#calcPriceWon)은 보존
 * - 이전 제품 수치가 섞이지 않도록 해당 계산기 내 미검출 항목은 깔끔하게 비움
 */
export function applyParsedNutritionToCalculators(facts) {
  if (!facts || !facts.hasAny) {
    return { appliedCount: 0, labels: [], servingBasis: null };
  }

  const labels = [];
  const hasProteinCalcData =
    facts.totalWeight !== null ||
    facts.servingWeight !== null ||
    facts.protein !== null;
  const hasHiddenCarbData =
    facts.totalCarb !== null ||
    facts.dietaryFiber !== null ||
    facts.sugar !== null;

  const setOrClear = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return false;
    if (val === null || val === undefined) {
      el.value = '';
      return false;
    }
    el.value = String(val);
    return true;
  };

  if (hasProteinCalcData) {
    if (facts.unit === 'g' || facts.unit === 'ml') {
      const unitSel = document.getElementById('calcWeightUnit');
      if (unitSel) unitSel.value = facts.unit;
    }
    if (setOrClear('calcTotalWeight', facts.totalWeight)) {
      labels.push('총중량');
    }
    if (setOrClear('calcServingWeight', facts.servingWeight)) {
      const per100Label = facts.unit === 'ml' ? '100ml 기준량' : '100g 기준량';
      labels.push(facts.servingBasis === 'per100' ? per100Label : '1회 중량');
    }
    if (setOrClear('calcServingProtein', facts.protein)) {
      labels.push('단백질');
    }
    updateNutritionCalculator(false);
  }

  if (hasHiddenCarbData) {
    if (setOrClear('hcTotalCarb', facts.totalCarb)) {
      labels.push('탄수화물');
    }
    if (setOrClear('hcDietaryFiber', facts.dietaryFiber)) {
      labels.push('식이섬유');
    }
    if (setOrClear('hcSugar', facts.sugar)) {
      labels.push('당류');
    }
    const detailsEl = document.getElementById('hiddenCarbCalcDetails');
    if (detailsEl) detailsEl.open = true;
    updateHiddenCarbCalculator();
  }

  return {
    appliedCount: labels.length,
    labels,
    servingBasis: facts.servingBasis
  };
}

export function readCalculatorFormSnapshot() {
  const val = id => String(document.getElementById(id)?.value || '').trim();
  const unit = document.getElementById('calcWeightUnit')?.value === 'ml' ? 'ml' : 'g';
  const calc = {
    priceWon: val('calcPriceWon'),
    totalWeight: val('calcTotalWeight'),
    unit,
    servingWeight: val('calcServingWeight'),
    servingProtein: val('calcServingProtein')
  };
  const hiddenCarb = {
    totalCarb: val('hcTotalCarb'),
    dietaryFiber: val('hcDietaryFiber'),
    sugar: val('hcSugar')
  };
  const hasCalc = Boolean(calc.priceWon || calc.totalWeight || calc.servingWeight || calc.servingProtein);
  const hasHiddenCarb = Boolean(hiddenCarb.totalCarb || hiddenCarb.dietaryFiber || hiddenCarb.sugar);
  return {
    calc: hasCalc ? calc : null,
    hiddenCarb: hasHiddenCarb ? hiddenCarb : null
  };
}

export function restoreCalculatorFormSnapshot(snapshot) {
  const calc = snapshot && snapshot.calc ? snapshot.calc : null;
  const hc = snapshot && snapshot.hiddenCarb ? snapshot.hiddenCarb : null;

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v !== null && v !== undefined ? String(v) : '';
  };

  setVal('calcPriceWon', calc ? calc.priceWon : '');
  setVal('calcTotalWeight', calc ? calc.totalWeight : '');
  const unitSel = document.getElementById('calcWeightUnit');
  if (unitSel) unitSel.value = calc && calc.unit === 'ml' ? 'ml' : 'g';
  setVal('calcServingWeight', calc ? calc.servingWeight : '');
  setVal('calcServingProtein', calc ? calc.servingProtein : '');
  updateNutritionCalculator(false);

  setVal('hcTotalCarb', hc ? hc.totalCarb : '');
  setVal('hcDietaryFiber', hc ? hc.dietaryFiber : '');
  setVal('hcSugar', hc ? hc.sugar : '');
  const hasHc = Boolean(hc && (hc.totalCarb || hc.dietaryFiber || hc.sugar));
  const detailsEl = document.getElementById('hiddenCarbCalcDetails');
  if (detailsEl && hasHc) detailsEl.open = true;
  updateHiddenCarbCalculator();
}
