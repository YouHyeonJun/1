import {
  ANALYSIS_CONFIG,
  UI_CONFIG,
  SAMPLE_PRESETS,
  SUGAR_TIER_META
} from '../data.js';
import { appState, cancelPendingCompareAnalysis } from '../state.js';
import { escapeHTML, readNumericInputById, showToast } from '../utils/dom.js';
import { getVerdictSolidCls, getProteinFlagSummaries, getWeightModeMeta, SEMANTIC_TONE } from '../utils/styles.js';
import { formatTopProteinsByOrder, formatServingCostDisplay } from '../utils/format.js';
import { attachSmartIngredientPaste } from '../utils/paste.js';
import { analyzeSingleSnapshot } from '../engine/analyzer.js';
import { computeProteinCalcSnapshot, applyProteinNutritionToFieldIds } from './calculator.js';
import { handleSaveCompareCardPng } from './export-card.js';

function getCompareCalcSnapshot(side) {
  return computeProteinCalcSnapshot({
    priceWon: readNumericInputById(`comparePrice${side}`),
    totalWeight: readNumericInputById(`compareTotal${side}`),
    unit: document.getElementById(`compareUnit${side}`)?.value,
    servingWeight: readNumericInputById(`compareServing${side}`),
    servingProtein: readNumericInputById(`compareProtein${side}`)
  });
}

/**
 * 순수 비교 모델 생성기 (DOM 비의존)
 */
export function buildCompareModel({ nameA, nameB, snapA, snapB, calcA, calcB }) {
  const hasAnyCalc = calcA.hasAnyInput || calcB.hasAnyInput;
  const hasAnyData = snapA.hasInput || snapB.hasInput || hasAnyCalc;

  const summaryParts = [];
  if (snapA.hasInput && snapB.hasInput) {
    const pA = snapA.proteinRes.items.length > 0 ? snapA.proteinRes.weightedRank : 99;
    const pB = snapB.proteinRes.items.length > 0 ? snapB.proteinRes.weightedRank : 99;
    const s1A = snapA.sugarRes.grouped[1].length;
    const s1B = snapB.sugarRes.grouped[1].length;

    summaryParts.push(
      Math.abs(pA - pB) < UI_CONFIG.COMPARE_RANK_TIE_THRESHOLD
        ? '단백질 근합성 효율은 두 제품이 비슷합니다.'
        : (pA < pB
            ? `단백질 근합성 효율은 ${nameA}(${pA.toFixed(2)}위)이 우세합니다.`
            : `단백질 근합성 효율은 ${nameB}(${pB.toFixed(2)}위)이 우세합니다.`)
    );
    summaryParts.push(
      s1A === s1B
        ? `숨은 혈당 당류(1그룹)는 두 제품 모두 ${s1A}건입니다.`
        : (s1A < s1B
            ? `숨은 혈당 당류(1그룹)는 ${nameA}(${s1A}건 vs ${s1B}건)이 더 적습니다.`
            : `숨은 혈당 당류(1그룹)는 ${nameB}(${s1B}건 vs ${s1A}건)이 더 적습니다.`)
    );
  }

  if (calcA.pricePerG !== null && calcB.pricePerG !== null) {
    const diffPct = Math.abs((calcA.pricePerG - calcB.pricePerG) / Math.max(calcA.pricePerG, calcB.pricePerG)) * 100;
    if (diffPct < UI_CONFIG.COMPARE_PRICE_TIE_PCT) {
      summaryParts.push('단백질 1g당 단가는 두 제품이 비슷합니다.');
    } else if (calcA.pricePerG < calcB.pricePerG) {
      summaryParts.push(`단백질 1g당 단가는 ${nameA}(${Math.round(calcA.pricePerG).toLocaleString('ko-KR')}원)이 약 ${diffPct.toFixed(0)}% 저렴합니다.`);
    } else {
      summaryParts.push(`단백질 1g당 단가는 ${nameB}(${Math.round(calcB.pricePerG).toLocaleString('ko-KR')}원)이 약 ${diffPct.toFixed(0)}% 저렴합니다.`);
    }
  }

  return {
    nameA,
    nameB,
    snapA,
    snapB,
    calcA,
    calcB,
    hasAnyCalc,
    hasAnyData,
    verdictNote: summaryParts.length > 0
      ? summaryParts.join(' ')
      : '두 제품을 모두 입력하면 단백질 효율·숨은 당류·단백질 1g당 단가 차이를 한눈에 요약합니다.'
  };
}

function formatCompareFlags(proteinRes) {
  if (!proteinRes || proteinRes.items.length === 0) return '<span class="text-slate-400 dark:text-slate-500">없음</span>';
  const tags = getProteinFlagSummaries(proteinRes).map(
    f => `<span class="px-1.5 py-0.5 rounded ${f.chipCls} font-semibold">${escapeHTML(f.shortLabel)}</span>`
  );
  return tags.length > 0
    ? `<div class="flex flex-wrap gap-1">${tags.join('')}</div>`
    : '<span class="text-emerald-700 font-semibold dark:text-emerald-300">특이 경고 없음</span>';
}

function formatCompareGrade(snap) {
  if (!snap.hasInput) return '<span class="text-slate-400 dark:text-slate-500">미입력</span>';
  const p = snap.proteinRes;
  if (!p || p.items.length === 0) {
    return '<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold dark:bg-slate-800 dark:text-slate-300">미검출</span>';
  }
  const cls = getVerdictSolidCls(p.verdict, p.isHighSugarLowProtein);
  const modeMeta = getWeightModeMeta(p.weightMode);
  const modeHtml = modeMeta.isExplicit
    ? ` <span class="inline-block ml-1 px-1.5 py-0.5 rounded text-[11px] font-bold border ${SEMANTIC_TONE.badge.emeraldStrong}">${escapeHTML(modeMeta.label)}</span>`
    : '';
  return `<span class="px-2 py-0.5 rounded-md font-extrabold ${cls}">${escapeHTML(p.verdict)}</span> <span class="font-bold text-slate-800 ml-1 dark:text-slate-100">${p.weightedRank.toFixed(2)}위</span>${modeHtml}`;
}

function formatCompareProteins(snap) {
  if (!snap.hasInput) return '<span class="text-slate-400 dark:text-slate-500">-</span>';
  const p = snap.proteinRes;
  if (!p || p.items.length === 0) return '<span class="text-slate-400 dark:text-slate-500">검출 없음</span>';
  return formatTopProteinsByOrder(p.items)
    .map(it => `<span class="inline-block mr-1.5 mb-1 px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold dark:bg-slate-800 dark:text-slate-100">${escapeHTML(it.label)}</span>`)
    .join('');
}

function formatCompareSugarTier(snap, tier) {
  if (!snap.hasInput) return '<span class="text-slate-400 dark:text-slate-500">-</span>';
  const items = snap.sugarRes.grouped[tier];
  if (items.length === 0) return '<span class="text-slate-400 dark:text-slate-500">없음 (0건)</span>';
  const badgeCls = SUGAR_TIER_META[tier].badgeCls;
  return `<span class="px-1.5 py-0.5 rounded font-bold mr-1.5 ${badgeCls}">${items.length}건</span><span class="text-slate-700 dark:text-slate-200">${escapeHTML(items.map(i => i.name).join(', '))}</span>`;
}

function formatComparePricePerG(calc) {
  if (!calc || calc.pricePerG === null) return '<span class="text-slate-400 dark:text-slate-500">미입력</span>';
  return `<span class="font-extrabold text-slate-900 dark:text-slate-100">${Math.round(calc.pricePerG).toLocaleString('ko-KR')}원 / g</span> <span class="text-[11px] text-slate-500 ml-1 dark:text-slate-400">(20g 약 ${calc.cost20g.toLocaleString('ko-KR')}원)</span>`;
}

function formatCompareServingCost(calc) {
  const fmt = formatServingCostDisplay(calc);
  if (!fmt.hasServings) return '<span class="text-slate-400 dark:text-slate-500">미입력</span>';
  const sub = fmt.hasTotalProtein
    ? ` <span class="text-[11px] text-slate-500 ml-1 dark:text-slate-400">(${escapeHTML(fmt.subText)})</span>`
    : '';
  return `<span class="font-bold text-slate-800 dark:text-slate-100">${escapeHTML(fmt.mainText)}</span>${sub}`;
}

function formatCompareDensity(calc) {
  if (!calc || !calc.densityText || calc.densityText === '-') return '<span class="text-slate-400 dark:text-slate-500">미입력</span>';
  return `<span class="font-bold text-slate-800 dark:text-slate-100">${escapeHTML(calc.densityText)}</span>`;
}

export function renderCompareUI(model) {
  const box = document.getElementById('compareResultBox');
  if (!box) return;

  if (!model.hasAnyData) {
    box.innerHTML = '<p class="text-xs text-slate-400 text-center py-4 dark:text-slate-500">제품 A와 제품 B의 원재료명을 입력하면 나란히 비교 결과가 표시됩니다.</p>';
    return;
  }

  const sugarRowsHtml = [1, 2, 3].map(tier => {
    const meta = SUGAR_TIER_META[tier];
    return `
      <tr>
        <td class="py-2.5 px-3 font-bold ${meta.tableRowCls}">${escapeHTML(meta.shortLabel)}</td>
        <td class="py-2.5 px-3">${formatCompareSugarTier(model.snapA, tier)}</td>
        <td class="py-2.5 px-3">${formatCompareSugarTier(model.snapB, tier)}</td>
      </tr>`;
  }).join('');

  const calcRowsHtml = model.hasAnyCalc
    ? `
      <tr>
        <td class="py-2.5 px-3 font-bold text-indigo-800 bg-indigo-50/40 dark:bg-transparent dark:text-indigo-300">단백질 1g당 단가</td>
        <td class="py-2.5 px-3">${formatComparePricePerG(model.calcA)}</td>
        <td class="py-2.5 px-3">${formatComparePricePerG(model.calcB)}</td>
      </tr>
      <tr>
        <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60 dark:bg-slate-800/70 dark:text-slate-200">1회당 가격 · 제공량</td>
        <td class="py-2.5 px-3">${formatCompareServingCost(model.calcA)}</td>
        <td class="py-2.5 px-3">${formatCompareServingCost(model.calcB)}</td>
      </tr>
      <tr>
        <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60 dark:bg-slate-800/70 dark:text-slate-200">단백질 밀도</td>
        <td class="py-2.5 px-3">${formatCompareDensity(model.calcA)}</td>
        <td class="py-2.5 px-3">${formatCompareDensity(model.calcB)}</td>
      </tr>`
    : '';

  box.innerHTML = `
    <div class="space-y-4">
      <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-100 text-slate-700 border-b border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
              <th class="py-2.5 px-3 font-bold w-36">비교 항목</th>
              <th class="py-2.5 px-3 font-bold">${escapeHTML(model.nameA)}</th>
              <th class="py-2.5 px-3 font-bold">${escapeHTML(model.nameB)}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 bg-white dark:bg-slate-900">
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60 dark:bg-slate-800/70 dark:text-slate-200">단백질 등급 · 점수</td>
              <td class="py-2.5 px-3">${formatCompareGrade(model.snapA)}</td>
              <td class="py-2.5 px-3">${formatCompareGrade(model.snapB)}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60 dark:bg-slate-800/70 dark:text-slate-200">주요 단백질 원료</td>
              <td class="py-2.5 px-3">${formatCompareProteins(model.snapA)}</td>
              <td class="py-2.5 px-3">${formatCompareProteins(model.snapB)}</td>
            </tr>
            ${sugarRowsHtml}
            ${calcRowsHtml}
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60 dark:bg-slate-800/70 dark:text-slate-200">주의 · 참고 플래그</td>
              <td class="py-2.5 px-3">${model.snapA.hasInput ? formatCompareFlags(model.snapA.proteinRes) : '<span class="text-slate-400 dark:text-slate-500">-</span>'}</td>
              <td class="py-2.5 px-3">${model.snapB.hasInput ? formatCompareFlags(model.snapB.proteinRes) : '<span class="text-slate-400 dark:text-slate-500">-</span>'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
}

export function getCurrentCompareModel() {
  return buildCompareModel({
    nameA: (document.getElementById('compareNameA')?.value || '').trim() || '제품 A',
    nameB: (document.getElementById('compareNameB')?.value || '').trim() || '제품 B',
    snapA: analyzeSingleSnapshot(document.getElementById('compareInputA')?.value || ''),
    snapB: analyzeSingleSnapshot(document.getElementById('compareInputB')?.value || ''),
    calcA: getCompareCalcSnapshot('A'),
    calcB: getCompareCalcSnapshot('B')
  });
}

export function runCompareAnalysis() {
  renderCompareUI(getCurrentCompareModel());
}

function fillCompareCalc(side, calc) {
  if (!calc) return;
  document.getElementById(`comparePrice${side}`).value = calc.priceWon || '';
  document.getElementById(`compareTotal${side}`).value = calc.totalWeight || '';
  document.getElementById(`compareUnit${side}`).value = calc.unit || 'g';
  document.getElementById(`compareServing${side}`).value = calc.servingWeight || '';
  document.getElementById(`compareProtein${side}`).value = calc.servingProtein || '';
}

export function applyParsedNutritionToCompareSide(side, facts) {
  const res = applyProteinNutritionToFieldIds(facts, {
    unitId: `compareUnit${side}`,
    totalId: `compareTotal${side}`,
    servingId: `compareServing${side}`,
    proteinId: `compareProtein${side}`
  });
  return { appliedCount: res.labels.length, labels: res.labels };
}

export function initCompareEvents() {
  const scheduleCompare = () => {
    cancelPendingCompareAnalysis();
    appState.compareDebounceTimer = setTimeout(() => {
      appState.compareDebounceTimer = null;
      runCompareAnalysis();
    }, ANALYSIS_CONFIG.INPUT_DEBOUNCE_MS);
  };

  [
    'compareNameA', 'compareNameB', 'compareInputA', 'compareInputB',
    'comparePriceA', 'compareTotalA', 'compareServingA', 'compareProteinA',
    'comparePriceB', 'compareTotalB', 'compareServingB', 'compareProteinB'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', scheduleCompare);
  });

  ['compareUnitA', 'compareUnitB'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', runCompareAnalysis);
  });

  ['A', 'B'].forEach(side => {
    attachSmartIngredientPaste(document.getElementById(`compareInput${side}`), {
      labelPrefix: `제품 ${side}`,
      onApplyNutrition: facts => applyParsedNutritionToCompareSide(side, facts),
      onAfterExtract: runCompareAnalysis
    });
  });

  const loadSingleBtn = document.getElementById('compareLoadSingleBtn');
  if (loadSingleBtn) {
    loadSingleBtn.addEventListener('click', () => {
      const raw = document.getElementById('ingredientInput')?.value || '';
      const memo = document.getElementById('productMemoInput')?.value || '';
      if (!raw.trim()) {
        showToast('단일 판독 입력창에 원재료명이 없습니다.');
        return;
      }
      document.getElementById('compareInputA').value = raw;
      if (memo.trim()) document.getElementById('compareNameA').value = memo.trim();
      fillCompareCalc('A', {
        priceWon: document.getElementById('calcPriceWon')?.value || '',
        totalWeight: document.getElementById('calcTotalWeight')?.value || '',
        unit: document.getElementById('calcWeightUnit')?.value || 'g',
        servingWeight: document.getElementById('calcServingWeight')?.value || '',
        servingProtein: document.getElementById('calcServingProtein')?.value || ''
      });
      runCompareAnalysis();
      showToast('단일 판독 내용과 계산기 수치를 제품 A로 가져왔습니다.');
    });
  }

  const loadExampleBtn = document.getElementById('compareLoadExampleBtn');
  if (loadExampleBtn) {
    loadExampleBtn.addEventListener('click', () => {
      const presetA = SAMPLE_PRESETS[0];
      const presetB = SAMPLE_PRESETS[1];
      document.getElementById('compareNameA').value = presetA.label;
      document.getElementById('compareInputA').value = presetA.text;
      fillCompareCalc('A', presetA.calc);
      document.getElementById('compareNameB').value = presetB.label;
      document.getElementById('compareInputB').value = presetB.text;
      fillCompareCalc('B', presetB.calc);
      runCompareAnalysis();
      showToast('비교 예시 2종과 단가 정보를 불러왔습니다.');
    });
  }

  const swapBtn = document.getElementById('compareSwapBtn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      ['Name', 'Input', 'Price', 'Total', 'Unit', 'Serving', 'Protein'].forEach(key => {
        const a = document.getElementById(`compare${key}A`);
        const b = document.getElementById(`compare${key}B`);
        if (a && b) [a.value, b.value] = [b.value, a.value];
      });
      runCompareAnalysis();
      showToast('제품 A와 제품 B를 교체했습니다.');
    });
  }

  const saveComparePngBtn = document.getElementById('saveComparePngBtn');
  if (saveComparePngBtn) {
    saveComparePngBtn.addEventListener('click', () => {
      handleSaveCompareCardPng(getCurrentCompareModel());
    });
  }
}
