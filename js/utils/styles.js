export const UI_STYLE = {
  MASK_HIGHLIGHT: 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-dashed border-slate-400 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-500 font-medium mx-0.5',
  REF_TAB_ACTIVE: 'px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white transition',
  REF_TAB_INACTIVE: 'px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition',
  MODE_TAB_ACTIVE: 'px-3.5 py-1.5 text-xs sm:text-sm font-extrabold rounded-lg bg-slate-900 text-white border border-slate-900 shadow-sm dark:bg-indigo-500 dark:text-white dark:border-indigo-400 transition',
  MODE_TAB_INACTIVE: 'px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg bg-white/90 text-slate-700 border border-slate-300/90 hover:bg-white hover:text-slate-900 dark:bg-slate-900/75 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white transition',
  VERDICT_SOFT: {
    '추천': 'bg-emerald-100 text-emerald-800 border border-transparent dark:bg-transparent dark:border-emerald-500/70 dark:text-emerald-300',
    '무난': 'bg-amber-100 text-amber-800 border border-transparent dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300',
    '고려': 'bg-rose-100 text-rose-800 border border-transparent dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300',
    '미검출': 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
  }
};

export function getVerdictSolidCls(verdict, isHighSugarLowProtein = false) {
  if (verdict === '추천') return isHighSugarLowProtein ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white';
  if (verdict === '무난') return 'bg-amber-500 text-white';
  if (verdict === '고려') return 'bg-rose-600 text-white';
  return 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200';
}

export function getProteinRankStyle(rank, subType = null) {
  if (rank <= 3) {
    return {
      badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-transparent dark:text-emerald-300 dark:border-emerald-500/70',
      highlightCls: 'px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-transparent dark:text-emerald-300 dark:border-emerald-500/70 font-semibold mx-0.5'
    };
  }
  if (rank <= 5) {
    return {
      badgeCls: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-transparent dark:text-blue-300 dark:border-blue-500/70',
      highlightCls: 'px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300 dark:bg-transparent dark:text-blue-300 dark:border-blue-500/70 font-semibold mx-0.5'
    };
  }
  if (rank <= 8) {
    return {
      badgeCls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-transparent dark:text-amber-300 dark:border-amber-500/70',
      highlightCls: 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 dark:bg-transparent dark:text-amber-300 dark:border-amber-500/70 font-semibold mx-0.5'
    };
  }
  const extra9B = subType === '9B'
    ? ' underline decoration-dashed decoration-rose-600 dark:decoration-rose-400 underline-offset-2'
    : '';
  return {
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-transparent dark:text-rose-300 dark:border-rose-500/70',
    highlightCls: `px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 dark:bg-transparent dark:text-rose-300 dark:border-rose-500/70 font-semibold mx-0.5${extra9B}`
  };
}

export function getProteinFlagSummaries(proteinRes) {
  if (!proteinRes || proteinRes.items.length === 0) return [];
  const flags = [];
  if (proteinRes.isRank9Override) {
    flags.push({
      key: 'rank9Override',
      tone: 'rose',
      shortLabel: '9위 주원료 하향',
      summaryLabel: '9위 주원료 강제 하향',
      chipCls: 'bg-rose-100 text-rose-800 border border-transparent dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300'
    });
  }
  if (proteinRes.isHighSugarLowProtein) {
    flags.push({
      key: 'highSugarLowProtein',
      tone: 'amber',
      shortLabel: '고당류·저함량 주의',
      summaryLabel: '고당류·저함량 교차 주의',
      chipCls: 'bg-amber-100 text-amber-900 border border-transparent dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300'
    });
  } else if (proteinRes.isLowProteinPos) {
    flags.push({
      key: 'lowProteinPos',
      tone: 'amber',
      shortLabel: '배합 비중 낮음',
      summaryLabel: '배합 비중 낮음 주의',
      chipCls: 'bg-amber-100 text-amber-900 border border-transparent dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300'
    });
  }
  if (proteinRes.hasTopFreeAminoSpiking) {
    flags.push({
      key: 'freeAminoSpiking',
      tone: 'rose',
      shortLabel: '9B 스파이킹 주의',
      summaryLabel: '9B 유리아미노산 스파이킹 주의',
      chipCls: 'bg-rose-100 text-rose-800 border border-transparent dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300'
    });
  }
  if (proteinRes.isBlendProduct) {
    flags.push({
      key: 'blendProduct',
      tone: 'amber',
      shortLabel: '블랜드형',
      summaryLabel: '',
      chipCls: 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300'
    });
  }
  if (proteinRes.hasPeaGrainPromotion) {
    flags.push({
      key: 'peaGrainPromotion',
      tone: 'blue',
      shortLabel: '완두+곡물 5위 승격',
      summaryLabel: '완두+곡물 5위 승격',
      chipCls: 'bg-blue-100 text-blue-800 border border-transparent dark:bg-transparent dark:border-blue-500/70 dark:text-blue-300'
    });
  }
  return flags;
}

export function getWeightModeMeta(weightMode) {
  if (weightMode === 'percent') {
    return {
      label: '명시 함량(%) 기준',
      shortLabel: '명시 함량(%)',
      isExplicit: true,
      cardTone: 'emerald',
      badgeCls: 'text-xs font-bold px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-transparent dark:text-emerald-300 dark:border-emerald-500/70'
    };
  }
  const label = weightMode === 'partial_percent'
    ? '일부 함량(%) + 단조 제한'
    : (weightMode === 'order' ? '원재료 순서 가중치 기준' : '순서 기준');
  return {
    label,
    shortLabel: label,
    isExplicit: false,
    cardTone: 'neutral',
    badgeCls: 'text-xs font-semibold px-2.5 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200 dark:bg-transparent dark:text-slate-200 dark:border-slate-700'
  };
}
