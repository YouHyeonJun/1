import {
  ANALYSIS_CONFIG,
  PROTEIN_MASK_KEYWORDS,
  SUGAR_MASK_KEYWORDS,
  SUGAR_TIER_META,
  PROTEIN_RANK_META,
  SUGAR_DB,
  PROTEIN_DB
} from '../data.js';
import { appState } from '../state.js';
import { escapeHTML } from '../utils/dom.js';
import { UI_STYLE } from '../utils/styles.js';

export function formatDecayRatioText(decayRate, limit) {
  const weights = Array.from({ length: limit }, (_, idx) => Math.pow(decayRate, idx));
  const sum = weights.reduce((acc, w) => acc + w, 0);
  return weights.map(w => `${((w / sum) * 100).toFixed(1)}%`).join(' : ');
}

export function formatProteinRefItems(rank) {
  if (rank === ANALYSIS_CONFIG.PEA_GRAIN_PROMOTION.TARGET_RANK) {
    const peaNames = PROTEIN_DB.filter(e => e.tag === 'pea').map(e => e.canonical).join('·');
    const grainNames = PROTEIN_DB.filter(e => e.tag === 'grain').map(e => e.canonical).join('·');
    return `${peaNames} + ${grainNames} (동적 승격)`;
  }

  const entries = PROTEIN_DB.filter(e => e.rank === rank);
  if (rank === ANALYSIS_CONFIG.LATE_RANK9_DAMPING.TARGET_RANK) {
    const group9A = entries.filter(e => e.subType === '9A').map(e => e.canonical).join(', ');
    const group9B = entries.filter(e => e.subType === '9B').map(e => e.canonical).join(', ');
    return `9A: ${group9A} / 9B: ${group9B}`;
  }

  return entries
    .map(e => (e.ambiguous ? `${e.canonical}(미해소 시)` : e.canonical))
    .join(', ');
}

function getDefaultSelectedSugarByTier(sugarRes) {
  const map = { 1: null, 2: null, 3: null };
  if (!sugarRes || !sugarRes.grouped) return map;
  [1, 2, 3].forEach(tier => {
    const first = sugarRes.grouped[tier] && sugarRes.grouped[tier][0];
    if (first) {
      const idx = SUGAR_DB.findIndex(e => e.tier === tier && e.name === first.name);
      if (idx !== -1) map[tier] = idx;
    }
  });
  return map;
}

function buildProteinRefTabHtml() {
  const {
    DECAY_RATE,
    TOP_BLOCK_LIMIT,
    PEA_GRAIN_PROMOTION,
    LATE_RANK9_DAMPING,
    VERDICT_THRESHOLDS,
    FLAGS
  } = ANALYSIS_CONFIG;
  const recMaxStr = VERDICT_THRESHOLDS.RECOMMEND_MAX.toFixed(2);
  const okMaxStr = VERDICT_THRESHOLDS.OK_MAX.toFixed(2);
  const decayRatioText = formatDecayRatioText(DECAY_RATE, TOP_BLOCK_LIMIT);
  const proteinMaskText = [...PROTEIN_MASK_KEYWORDS, '글루타민산류(MSG)'].join('·');

  const proteinRows = Object.keys(PROTEIN_RANK_META)
    .map(Number)
    .sort((a, b) => a - b)
    .map(rank => {
      const meta = PROTEIN_RANK_META[rank];
      const note = meta.isDynamicPromotion
        ? `상위 ${PEA_GRAIN_PROMOTION.MAX_BLOCK_INDEX + 1}블록 이내 또는 각 명시 ${PEA_GRAIN_PROMOTION.MIN_EXPLICIT_PCT}% 이상 동시 배합 시 ${PEA_GRAIN_PROMOTION.TARGET_RANK}위 승격`
        : meta.note;
      return {
        rank,
        group: meta.group,
        items: formatProteinRefItems(rank),
        note
      };
    });

  const rowsHtml = proteinRows
    .map(
      r => `
      <tr class="border-b border-slate-200/80 last:border-b-0">
        <td class="py-2.5 px-3 font-extrabold text-slate-900 whitespace-nowrap dark:text-slate-100">${r.rank}위</td>
        <td class="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap dark:text-slate-100">${escapeHTML(r.group)}</td>
        <td class="py-2.5 px-3 text-slate-700 dark:text-slate-200">${escapeHTML(r.items)}</td>
        <td class="py-2.5 px-3 text-slate-500 dark:text-slate-400">${escapeHTML(r.note)}</td>
      </tr>`
    )
    .join('');

  const proteinCardsHtml = proteinRows
    .map(
      r => `
      <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs dark:border-slate-700 dark:bg-slate-900">
        <div class="flex items-center gap-2 flex-wrap pb-2 border-b border-slate-100 dark:border-slate-800">
          <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white font-extrabold">${r.rank}위</span>
          <span class="font-bold text-slate-900 text-sm dark:text-slate-100">${escapeHTML(r.group)}</span>
        </div>
        <div class="space-y-1">
          <div class="text-[11px] font-bold text-slate-400 dark:text-slate-500">대표 원재료명</div>
          <p class="text-slate-700 leading-relaxed break-keep dark:text-slate-200">${escapeHTML(r.items)}</p>
        </div>
        <div class="space-y-1 pt-1">
          <div class="text-[11px] font-bold text-slate-400 dark:text-slate-500">영양·생리학적 평가 기준</div>
          <p class="text-slate-500 leading-relaxed break-keep dark:text-slate-400">${escapeHTML(r.note)}</p>
        </div>
      </div>`
    )
    .join('');

  return `
    <div class="space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:bg-transparent p-3.5 dark:border-emerald-500/70">
          <div class="font-extrabold text-emerald-900 text-sm dark:text-emerald-300">추천 · 가중 평균 ${recMaxStr}위 이하</div>
          <p class="text-emerald-800 mt-1 leading-relaxed dark:text-emerald-300">1~3위 완전 단백질 위주 배합. 대두(4위) 주원료 제품은 유청 등이 최소 20% 이상 확실히 뒷받침될 때만 진입합니다.</p>
        </div>
        <div class="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-transparent p-3.5 dark:border-amber-500/70">
          <div class="font-extrabold text-amber-900 text-sm dark:text-amber-300">무난 · ${recMaxStr}위 초과 ~ ${okMaxStr}위 이하</div>
          <p class="text-amber-800 mt-1 leading-relaxed dark:text-amber-300">대두단백(4위) 중심이거나 완두+곡물 보완 조합(${PEA_GRAIN_PROMOTION.TARGET_RANK}위)으로 일상적인 단백질 보충에 무리가 없는 구간입니다.</p>
        </div>
        <div class="rounded-xl border border-rose-200 bg-rose-50/70 dark:bg-transparent p-3.5 dark:border-rose-500/70">
          <div class="font-extrabold text-rose-900 text-sm dark:text-rose-300">고려 · ${okMaxStr}위 초과 (또는 ${LATE_RANK9_DAMPING.TARGET_RANK}위 주원료)</div>
          <p class="text-rose-800 mt-1 leading-relaxed dark:text-rose-300">단독 비완전 식물성 단백(6~7위), 유청분말(8위), 콜라겐·유리아미노산(${LATE_RANK9_DAMPING.TARGET_RANK}위) 비중이 높은 배합입니다.</p>
        </div>
      </div>

      <div class="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <table class="w-full text-left text-xs border-collapse">
          <thead class="bg-slate-100 text-slate-700 border-b border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
            <tr>
              <th class="py-2.5 px-3 font-bold">순위</th>
              <th class="py-2.5 px-3 font-bold">원료군</th>
              <th class="py-2.5 px-3 font-bold">대표 원재료명</th>
              <th class="py-2.5 px-3 font-bold">영양·생리학적 평가 기준</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      <div class="space-y-3 md:hidden">
        ${proteinCardsHtml}
      </div>

      <div class="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600 space-y-1.5 leading-relaxed dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
        <div class="font-bold text-slate-900 dark:text-slate-100">핵심 판독 알고리즘 요약</div>
        <p>1. <strong>안팎 동일 보수적 감쇠 (상위 ${TOP_BLOCK_LIMIT}개)</strong>: 바깥 블록(<code>${DECAY_RATE}^k</code>)과 블랜드 괄호 내부(<code>${DECAY_RATE}^m</code>) 모두 상위 ${TOP_BLOCK_LIMIT}개까지만 보수적 비중(약 ${decayRatioText})을 부여하며 ${TOP_BLOCK_LIMIT + 1}번째부터는 0으로 제외합니다.</p>
        <p>2. <strong>원재료 쪼개기(Ingredient Splitting) 통합</strong>: 동일 계층 내 동일 대표명 또는 인접 동일 순위 원료는 최초 등장 슬롯 1개로 병합해 슬롯 왜곡을 방지합니다.</p>
        <p>3. <strong>${LATE_RANK9_DAMPING.TARGET_RANK}위 주원료 오버라이드 &amp; 후반부 감쇠</strong>: 최대 비중 주원료(동률 포함)가 ${LATE_RANK9_DAMPING.TARGET_RANK}위이면 점수와 무관하게 <strong>고려</strong>로 판정하며, 순서 모드에서 ${LATE_RANK9_DAMPING.MIN_POS_1BASED}번째 이후 미량 첨가된 ${LATE_RANK9_DAMPING.TARGET_RANK}위는 <code>×${LATE_RANK9_DAMPING.MULTIPLIER}</code> 감쇠합니다.</p>
        <p>4. <strong>고당류 교차 주의 &amp; 예외 마스킹</strong>: 상위 ${FLAGS.HIGH_SUGAR_TOP_POS}개 내 혈당 영향 당류(1·2그룹) + 첫 단백질 ${FLAGS.LOW_PROTEIN_MIN_POS}번째 이후 배합은 앰버 톤으로 교차 경고하며, <code>${escapeHTML(proteinMaskText)}</code>은(는) 판독에서 제외합니다.</p>
      </div>
    </div>`;
}

function buildSugarRefTabHtml() {
  const maskChipsHtml = SUGAR_MASK_KEYWORDS.map(k => `<code>${escapeHTML(k)}</code>`).join(', ');
  return `
    <div class="space-y-4">
      <div class="rounded-xl bg-slate-900 text-slate-100 border border-slate-700 p-4 text-xs leading-relaxed space-y-1">
        <div class="font-bold text-amber-300">왜 영양성분표 '당류 0g · 저당' 제품도 원재료명을 확인해야 할까요?</div>
        <p class="text-slate-300">
          식약처 영양성분표의 <strong class="text-white">당류(g)</strong>는 단당류·이당류만 집계합니다.
          따라서 다당류(<strong class="text-white">말토덱스트린</strong>), 당알코올(<strong class="text-white">말티톨·소르비톨·폴리글리시톨시럽</strong>), 올리고당(<strong class="text-white">이소말토올리고당</strong>)은 법적으로 당류 표기에서 제외되어 '당류 0g' 제품에도 숨어 있을 수 있으며, 실제로는 혈당을 올릴 수 있습니다.
        </p>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5 dark:border-slate-700 dark:bg-slate-900">
        <div class="relative flex-1">
          <input
            type="text"
            id="sugarRefSearchInput"
            placeholder="공식명 또는 라벨 이명 검색 (예: 폴리글리시톨액, IMO, 환원물엿)"
            class="w-full rounded-lg border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 pl-3 pr-8 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 transition dark:border-slate-600 dark:bg-slate-800/70 dark:focus:bg-slate-900 dark:focus:border-indigo-400 dark:focus:ring-indigo-400/20 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="button"
            id="sugarRefSearchClear"
            class="hidden absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold px-1.5 py-0.5 rounded dark:text-slate-500"
            aria-label="검색어 지우기"
          >✕</button>
        </div>
        <div class="flex items-center justify-between sm:justify-end gap-2 text-xs shrink-0">
          <span class="text-slate-400 dark:text-slate-500">칩을 누르면 이명·주의사항이 펼쳐집니다</span>
          <span id="sugarRefMatchCount" class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold dark:bg-slate-800 dark:text-slate-200">총 ${SUGAR_DB.length}종</span>
        </div>
      </div>

      <div id="sugarRefGroupsContainer" class="space-y-3"></div>

      <div class="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
        <strong class="text-slate-900 dark:text-slate-100">당류 예외 마스킹 안내:</strong> ${maskChipsHtml}은(는) 이름 유사성으로 인한 오탐을 막기 위해 당류 판독에서 자동 제외됩니다.
      </div>
    </div>`;
}

const TIER_CHIP_STYLES = {
  1: {
    base: 'bg-rose-50/80 text-rose-900 border-rose-200 hover:bg-rose-100 dark:bg-transparent dark:text-rose-300 dark:border-rose-500/70 dark:hover:bg-slate-800',
    active: 'bg-rose-600 text-white border-rose-600 shadow-sm'
  },
  2: {
    base: 'bg-orange-50/80 text-orange-900 border-orange-200 hover:bg-orange-100 dark:bg-transparent dark:text-orange-300 dark:border-orange-500/70 dark:hover:bg-slate-800',
    active: 'bg-orange-600 text-white border-orange-600 shadow-sm'
  },
  3: {
    base: 'bg-emerald-50/80 text-emerald-900 border-emerald-200 hover:bg-emerald-100 dark:bg-transparent dark:text-emerald-300 dark:border-emerald-500/70 dark:hover:bg-slate-800',
    active: 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
  }
};

function buildSugarDetailCardHtml(entry, tier) {
  const isDetected = Boolean(
    appState.lastSugarRes &&
    appState.lastSugarRes.grouped[tier] &&
    appState.lastSugarRes.grouped[tier].some(item => item.name === entry.name)
  );
  const detectedBadge = isDetected
    ? '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-transparent dark:text-indigo-300">현재 판독 검출</span>'
    : '';
  const aliasBadges = entry.aliases
    .map(a => `<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200">${escapeHTML(a)}</span>`)
    .join('');
  const noteHtml = entry.parsingNote
    ? `<div class="pt-2 border-t border-slate-200/80 text-xs text-slate-600 leading-relaxed dark:text-slate-300"><span class="font-bold text-slate-800 dark:text-slate-100">파싱·판독 참고:</span> ${escapeHTML(entry.parsingNote)}</div>`
    : '';

  return `
    <div class="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 dark:bg-slate-800/70 dark:border-slate-700">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-sm font-extrabold text-slate-900 dark:text-slate-100">${escapeHTML(entry.name)}</span>
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">식약처 공식명</span>
          ${detectedBadge}
        </div>
        <button
          type="button"
          data-sugar-close-tier="${tier}"
          class="text-xs font-bold text-slate-400 hover:text-slate-700 px-1.5 py-0.5 rounded dark:text-slate-500"
          aria-label="상세 닫기"
        >닫기 ✕</button>
      </div>
      <div class="space-y-1.5">
        <div class="text-[11px] font-bold text-slate-500 dark:text-slate-400">실제 라벨 표기 및 이명 (${entry.aliases.length}개)</div>
        <div class="flex flex-wrap gap-1.5">${aliasBadges}</div>
      </div>
      ${noteHtml}
    </div>`;
}

function buildSugarTierGroupHtml(tier, tierItems, query, selectedByTier) {
  const meta = SUGAR_TIER_META[tier];
  const styles = TIER_CHIP_STYLES[tier];

  if (query && tierItems.length === 1) {
    selectedByTier[tier] = tierItems[0].idx;
  } else if (
    selectedByTier[tier] !== null &&
    !tierItems.some(item => item.idx === selectedByTier[tier])
  ) {
    selectedByTier[tier] = null;
  }

  const activeIdx = selectedByTier[tier];
  const chipsHtml = tierItems.length > 0
    ? tierItems
        .map(({ entry, idx }) => {
          const isSelected = idx === activeIdx;
          const matchedAlias = query && !entry.name.toLowerCase().includes(query)
            ? entry.aliases.find(a => a.toLowerCase().includes(query))
            : null;
          const aliasHint = matchedAlias
            ? `<span class="opacity-75 font-normal">(${escapeHTML(matchedAlias)})</span>`
            : '';
          return `
            <button
              type="button"
              data-sugar-idx="${idx}"
              data-sugar-tier="${tier}"
              aria-expanded="${isSelected ? 'true' : 'false'}"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${isSelected ? styles.active : styles.base}"
            >${escapeHTML(entry.name)}${aliasHint}</button>`;
        })
        .join('')
    : '<p class="text-xs text-slate-400 dark:text-slate-500">일치하는 원재료가 없습니다.</p>';

  const selectedInTier = tierItems.find(item => item.idx === activeIdx);
  const detailHtml = selectedInTier ? buildSugarDetailCardHtml(selectedInTier.entry, tier) : '';

  return `
    <div class="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-2.5 dark:border-slate-700 dark:bg-slate-900">
      <div class="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-slate-100 dark:border-slate-800">
        <span class="font-extrabold text-sm ${meta.refTextCls}">${escapeHTML(meta.label)}</span>
        <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">${tierItems.length}종</span>
      </div>
      <p class="text-xs text-slate-500 leading-relaxed break-keep dark:text-slate-400">${escapeHTML(meta.desc)}</p>
      <div class="flex flex-wrap gap-1.5 pt-0.5">${chipsHtml}</div>
      ${detailHtml}
    </div>`;
}

export function setupSugarRefExplorer() {
  const container = document.getElementById('sugarRefGroupsContainer');
  const searchInput = document.getElementById('sugarRefSearchInput');
  const clearBtn = document.getElementById('sugarRefSearchClear');
  const countEl = document.getElementById('sugarRefMatchCount');
  if (!container) return;

  const selectedByTier = getDefaultSelectedSugarByTier(appState.lastSugarRes);
  const userTouchedTiers = new Set();

  const renderGroups = (rawQuery = '') => {
    const query = rawQuery.trim().toLowerCase();
    const indexed = SUGAR_DB.map((entry, idx) => ({ entry, idx }));
    const filtered = query
      ? indexed.filter(({ entry }) => (
          entry.name.toLowerCase().includes(query) ||
          entry.aliases.some(a => a.toLowerCase().includes(query)) ||
          (entry.parsingNote || '').toLowerCase().includes(query)
        ))
      : indexed;

    if (countEl) {
      countEl.textContent = query ? `검색 ${filtered.length}종` : `총 ${SUGAR_DB.length}종`;
    }
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !query);
    }

    container.innerHTML = [1, 2, 3]
      .map(tier => buildSugarTierGroupHtml(
        tier,
        filtered.filter(item => item.entry.tier === tier),
        query,
        selectedByTier
      ))
      .join('');
  };

  container.addEventListener('click', e => {
    const closeBtn = e.target.closest('[data-sugar-close-tier]');
    if (closeBtn) {
      const tier = Number(closeBtn.dataset.sugarCloseTier);
      userTouchedTiers.add(tier);
      selectedByTier[tier] = null;
      renderGroups(searchInput ? searchInput.value : '');
      return;
    }
    const chip = e.target.closest('[data-sugar-idx]');
    if (chip) {
      const idx = Number(chip.dataset.sugarIdx);
      const tier = Number(chip.dataset.sugarTier);
      userTouchedTiers.add(tier);
      selectedByTier[tier] = selectedByTier[tier] === idx ? null : idx;
      renderGroups(searchInput ? searchInput.value : '');
    }
  });

  if (searchInput) {
    searchInput.addEventListener('input', () => renderGroups(searchInput.value));
  }
  if (clearBtn && searchInput) {
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      renderGroups('');
      searchInput.focus();
    });
  }

  appState.refreshSugarRefExplorer = () => {
    const defaults = getDefaultSelectedSugarByTier(appState.lastSugarRes);
    [1, 2, 3].forEach(tier => {
      if (!userTouchedTiers.has(tier)) {
        selectedByTier[tier] = defaults[tier];
      }
    });
    renderGroups(searchInput ? searchInput.value : '');
  };

  renderGroups('');
}

export function setRefTab(tab) {
  appState.activeRefTab = tab;
  const btnP = document.getElementById('refTabProtein');
  const btnS = document.getElementById('refTabSugar');
  const body = document.getElementById('referenceBody');

  if (btnP) btnP.setAttribute('aria-selected', tab === 'protein' ? 'true' : 'false');
  if (btnS) btnS.setAttribute('aria-selected', tab === 'sugar' ? 'true' : 'false');
  if (body) body.setAttribute('aria-labelledby', tab === 'protein' ? 'refTabProtein' : 'refTabSugar');

  if (tab === 'protein') {
    appState.refreshSugarRefExplorer = null;
    if (btnP) btnP.className = UI_STYLE.REF_TAB_ACTIVE;
    if (btnS) btnS.className = UI_STYLE.REF_TAB_INACTIVE;
    if (body) body.innerHTML = buildProteinRefTabHtml();
  } else {
    if (btnS) btnS.className = UI_STYLE.REF_TAB_ACTIVE;
    if (btnP) btnP.className = UI_STYLE.REF_TAB_INACTIVE;
    if (body) body.innerHTML = buildSugarRefTabHtml();
    setupSugarRefExplorer();
  }
}
