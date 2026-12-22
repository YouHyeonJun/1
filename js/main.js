import { ANALYSIS_CONFIG, SAMPLE_PRESETS } from './data.js';
import { appState, cancelPendingInputAnalysis } from './state.js';
import { showToast } from './utils/dom.js';
import { UI_STYLE } from './utils/styles.js';
import { preprocessRawText, splitTopLevelBlocks, extractIngredientSectionFromOcr, extractNutritionFactsFromText } from './engine/parser.js';
import { analyzeSugars, analyzeProteins } from './engine/analyzer.js';
import {
  renderSugarUI,
  renderProteinUI,
  renderHighlightUI,
  renderSampleButtons,
  syncConfigTooltips
} from './ui/render.js';
import { setRefTab } from './ui/reference.js';
import { saveHistoryEntry, renderHistoryUI, initHistoryEvents } from './features/history.js';
import { runCompareAnalysis, initCompareEvents } from './features/compare.js';
import { updateNutritionCalculator, initCalculatorEvents, applyParsedNutritionToCalculators, clearHiddenCarbInputs, readCalculatorFormSnapshot, restoreCalculatorFormSnapshot } from './features/calculator.js';
import { loadFromUrlQuery, initExportEvents } from './features/export-card.js';
import { initOcrEvents } from './features/ocr.js';
import { initThemeToggle } from './features/theme.js';

function scrollToReference() {
  const el = document.getElementById('referenceSection');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setAppMode(mode) {
  appState.activeAppMode = mode === 'compare' ? 'compare' : 'single';
  const btnSingle = document.getElementById('modeTabSingle');
  const btnCompare = document.getElementById('modeTabCompare');
  const singleInput = document.getElementById('singleInputSection');
  const singleResults = document.getElementById('singleResultsSection');
  const highlight = document.getElementById('highlightSection');
  const compare = document.getElementById('compareSection');

  const isCompare = appState.activeAppMode === 'compare';
  if (btnSingle) {
    btnSingle.setAttribute('aria-selected', isCompare ? 'false' : 'true');
    btnSingle.className = isCompare ? UI_STYLE.MODE_TAB_INACTIVE : UI_STYLE.MODE_TAB_ACTIVE;
  }
  if (btnCompare) {
    btnCompare.setAttribute('aria-selected', isCompare ? 'true' : 'false');
    btnCompare.className = isCompare ? UI_STYLE.MODE_TAB_ACTIVE : UI_STYLE.MODE_TAB_INACTIVE;
  }

  [singleInput, singleResults, highlight].forEach(el => {
    if (el) el.classList.toggle('hidden', isCompare);
  });
  if (compare) {
    compare.classList.toggle('hidden', !isCompare);
    if (isCompare) runCompareAnalysis();
  }
}

function runAnalysisFromInput(showFeedback) {
  cancelPendingInputAnalysis();
  const raw = document.getElementById('ingredientInput')?.value || '';
  const hasInput = raw.trim().length > 0;
  const prep = preprocessRawText(raw);

  const noticeBox = document.getElementById('truncatedNoticeBox');
  if (noticeBox) {
    if (hasInput && prep.truncatedText.trim().length > 0) {
      noticeBox.textContent = `알레르기·제조시설 안내 문구 자동 제외됨: ${prep.truncatedText.trim()}`;
      noticeBox.classList.remove('hidden');
    } else {
      noticeBox.classList.add('hidden');
    }
  }

  const topBlocks = hasInput ? splitTopLevelBlocks(prep.activeText) : [];
  const sugarRes = analyzeSugars(topBlocks);
  const proteinRes = analyzeProteins(topBlocks, sugarRes);
  appState.lastSugarRes = hasInput ? sugarRes : null;
  appState.lastProteinRes = hasInput ? proteinRes : null;

  renderSugarUI(sugarRes, hasInput);
  renderProteinUI(proteinRes, hasInput);
  renderHighlightUI(raw, prep, sugarRes, proteinRes);

  if (appState.activeRefTab === 'sugar' && typeof appState.refreshSugarRefExplorer === 'function') {
    appState.refreshSugarRefExplorer();
  }

  if (showFeedback) {
    if (hasInput) {
      saveHistoryEntry(raw, sugarRes, proteinRes, readCalculatorFormSnapshot());
      showToast('원재료명 정밀 판독 및 최근 기록 저장이 완료되었습니다.');
    } else {
      showToast('분석할 원재료명을 먼저 입력해주세요.');
    }
  }
}

function loadSample(num) {
  const sample = SAMPLE_PRESETS.find(s => s.id === Number(num));
  const input = document.getElementById('ingredientInput');
  if (input) input.value = sample ? sample.text : '';
  if (sample && sample.calc) {
    const { priceWon, totalWeight, unit, servingWeight, servingProtein } = sample.calc;
    const priceEl = document.getElementById('calcPriceWon');
    const totalEl = document.getElementById('calcTotalWeight');
    const unitEl = document.getElementById('calcWeightUnit');
    const servEl = document.getElementById('calcServingWeight');
    const protEl = document.getElementById('calcServingProtein');
    if (priceEl) priceEl.value = priceWon;
    if (totalEl) totalEl.value = totalWeight;
    if (unitEl) unitEl.value = unit || 'g';
    if (servEl) servEl.value = servingWeight;
    if (protEl) protEl.value = servingProtein;
    updateNutritionCalculator(false);
  }
  clearHiddenCarbInputs();
  runAnalysisFromInput(false);
  showToast(`샘플 ${num}번 원재료명과 단백질 계산기 예시를 불러왔습니다.`);
}

function clearInput() {
  const input = document.getElementById('ingredientInput');
  const memo = document.getElementById('productMemoInput');
  if (input) input.value = '';
  if (memo) memo.value = '';
  runAnalysisFromInput(false);
  showToast('입력창이 초기화되었습니다.');
}

function setupTooltips() {
  const groups = Array.from(document.querySelectorAll('.tooltip-group'));
  const closeAll = () => {
    groups.forEach(g => {
      g.classList.remove('is-open');
      const btn = g.querySelector('.tooltip-trigger');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  };

  groups.forEach(group => {
    const trigger = group.querySelector('.tooltip-trigger');
    if (!trigger) return;
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !group.classList.contains('is-open');
      closeAll();
      if (willOpen) {
        group.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.tooltip-group')) closeAll();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAll();
  });
}

function initCoreEvents() {
  const input = document.getElementById('ingredientInput');
  if (input) {
    input.addEventListener('input', () => {
      cancelPendingInputAnalysis();
      appState.inputDebounceTimer = setTimeout(() => {
        appState.inputDebounceTimer = null;
        runAnalysisFromInput(false);
      }, ANALYSIS_CONFIG.INPUT_DEBOUNCE_MS);
    });

    input.addEventListener('paste', e => {
      const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
      if (items.some(item => item.type && item.type.startsWith('image/'))) return;
      const pasted = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
      if (!pasted || !pasted.trim()) return;

      const isReplacingAll = !input.value.trim()
        || (input.selectionStart === 0 && input.selectionEnd === input.value.length);
      if (!isReplacingAll) return;

      const facts = extractNutritionFactsFromText(pasted);
      const nutritionApplied = facts.hasAny ? applyParsedNutritionToCalculators(facts) : { appliedCount: 0, labels: [] };
      const parsed = extractIngredientSectionFromOcr(pasted);

      if ((parsed.headerFound || parsed.trimmedTrailing) && parsed.text) {
        e.preventDefault();
        input.value = parsed.text;
        runAnalysisFromInput(false);
        const nutrNote = nutritionApplied.appliedCount > 0
          ? ` · 영양정보 ${nutritionApplied.appliedCount}개 항목 계산기 자동 입력`
          : '';
        showToast(
          parsed.headerFound
            ? `'${parsed.matchedHeader}' 구간을 정리했습니다${nutrNote}.`
            : `원재료명 구간을 정리했습니다${nutrNote}.`
        );
      } else if (nutritionApplied.appliedCount > 0) {
        showToast(`영양정보 ${nutritionApplied.appliedCount}개 항목(${nutritionApplied.labels.join('·')})을 계산기에 자동 입력했습니다.`);
      }
    });
  }

  document.getElementById('scrollToRefBtn')?.addEventListener('click', scrollToReference);
  document.getElementById('clearInputBtn')?.addEventListener('click', clearInput);
  document.getElementById('runAnalysisBtn')?.addEventListener('click', () => runAnalysisFromInput(true));

  const sampleContainer = document.getElementById('samplePresetContainer');
  if (sampleContainer) {
    sampleContainer.addEventListener('click', e => {
      const btn = e.target.closest('[data-sample-id]');
      if (btn) loadSample(btn.dataset.sampleId);
    });
  }

  document.querySelectorAll('[data-ref-tab]').forEach(btn => {
    btn.addEventListener('click', () => setRefTab(btn.dataset.refTab));
  });

  document.querySelectorAll('[data-app-mode]').forEach(btn => {
    btn.addEventListener('click', () => setAppMode(btn.dataset.appMode));
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initThemeToggle();
  syncConfigTooltips();
  renderSampleButtons();
  initCoreEvents();
  initExportEvents();
  initHistoryEvents({
    onLoadEntry: found => {
      const input = document.getElementById('ingredientInput');
      const memo = document.getElementById('productMemoInput');
      if (input) input.value = found.text;
      if (memo) memo.value = found.memo || '';
      if (found.calc || found.hiddenCarb) {
        restoreCalculatorFormSnapshot({
          calc: found.calc || null,
          hiddenCarb: found.hiddenCarb || null
        });
      } else {
        restoreCalculatorFormSnapshot({ calc: null, hiddenCarb: null });
        const facts = extractNutritionFactsFromText(found.text);
        if (facts.hasAny) {
          applyParsedNutritionToCalculators(facts);
        }
      }
      runAnalysisFromInput(false);
    }
  });
  initCompareEvents();
  initCalculatorEvents();
  initOcrEvents({
    onExtracted: (text, meta = {}) => {
      const input = document.getElementById('ingredientInput');
      if (input) input.value = text;
      let nutritionApplied = { appliedCount: 0, labels: [] };
      if (meta && meta.rawOcrText) {
        const facts = extractNutritionFactsFromText(meta.rawOcrText);
        if (facts.hasAny) {
          nutritionApplied = applyParsedNutritionToCalculators(facts);
        }
      }
      runAnalysisFromInput(false);
      return { nutritionApplied };
    }
  });
  setupTooltips();
  renderHistoryUI();
  setRefTab('sugar');
  const loadedFromUrl = loadFromUrlQuery();
  runAnalysisFromInput(false);
  if (loadedFromUrl) {
    showToast('공유 링크의 원재료명을 불러와 자동 판독했습니다.');
  }
});

if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistrations === 'function') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.getRegistrations()
      .then(regs => regs.forEach(reg => reg.unregister()))
      .catch(() => {});
  });
}
