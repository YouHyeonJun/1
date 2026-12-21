export const UI_STYLE = {
  MASK_HIGHLIGHT: 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-dashed border-slate-400 font-medium mx-0.5',
  REF_TAB_ACTIVE: 'px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-white text-slate-900 shadow-sm transition',
  REF_TAB_INACTIVE: 'px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition',
  MODE_TAB_ACTIVE: 'px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg bg-white text-slate-900 shadow-sm transition',
  MODE_TAB_INACTIVE: 'px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition',
  VERDICT_SOFT: {
    '추천': 'bg-emerald-100 text-emerald-800',
    '무난': 'bg-amber-100 text-amber-800',
    '고려': 'bg-rose-100 text-rose-800',
    '미검출': 'bg-slate-200 text-slate-600'
  }
};

export function getVerdictSolidCls(verdict, isHighSugarLowProtein = false) {
  if (verdict === '추천') return isHighSugarLowProtein ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white';
  if (verdict === '무난') return 'bg-amber-500 text-white';
  if (verdict === '고려') return 'bg-rose-600 text-white';
  return 'bg-slate-200 text-slate-600';
}

export function getProteinRankStyle(rank, subType = null) {
  if (rank <= 3) {
    return {
      badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      highlightCls: 'px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold mx-0.5'
    };
  }
  if (rank <= 5) {
    return {
      badgeCls: 'bg-blue-100 text-blue-800 border-blue-200',
      highlightCls: 'px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300 font-semibold mx-0.5'
    };
  }
  if (rank <= 8) {
    return {
      badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
      highlightCls: 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-semibold mx-0.5'
    };
  }
  const extra9B = subType === '9B'
    ? ' underline decoration-dashed decoration-rose-600 underline-offset-2'
    : '';
  return {
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
    highlightCls: `px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 font-semibold mx-0.5${extra9B}`
  };
}

export function getProteinFlagSummaries(proteinRes) {
  if (!proteinRes || proteinRes.items.length === 0) return [];
  const flags = [];
  if (proteinRes.isRank9Override) {
    flags.push({
      key: 'rank9Override',
      shortLabel: '9위 주원료 하향',
      summaryLabel: '9위 주원료 강제 하향',
      chipCls: 'bg-rose-100 text-rose-800'
    });
  }
  if (proteinRes.isHighSugarLowProtein) {
    flags.push({
      key: 'highSugarLowProtein',
      shortLabel: '고당류·저함량 주의',
      summaryLabel: '고당류·저함량 교차 주의',
      chipCls: 'bg-amber-100 text-amber-900'
    });
  } else if (proteinRes.isLowProteinPos) {
    flags.push({
      key: 'lowProteinPos',
      shortLabel: '배합 비중 낮음',
      summaryLabel: '배합 비중 낮음 주의',
      chipCls: 'bg-amber-100 text-amber-900'
    });
  }
  if (proteinRes.hasTopFreeAminoSpiking) {
    flags.push({
      key: 'freeAminoSpiking',
      shortLabel: '9B 스파이킹 주의',
      summaryLabel: '9B 유리아미노산 스파이킹 주의',
      chipCls: 'bg-rose-100 text-rose-800'
    });
  }
  if (proteinRes.isBlendProduct) {
    flags.push({
      key: 'blendProduct',
      shortLabel: '블랜드형',
      summaryLabel: '',
      chipCls: 'bg-slate-100 text-slate-700'
    });
  }
  if (proteinRes.hasPeaGrainPromotion) {
    flags.push({
      key: 'peaGrainPromotion',
      shortLabel: '완두+곡물 5위 승격',
      summaryLabel: '완두+곡물 5위 승격',
      chipCls: 'bg-blue-100 text-blue-800'
    });
  }
  return flags;
}
