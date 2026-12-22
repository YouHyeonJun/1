import {
  ANALYSIS_CONFIG,
  SAMPLE_PRESETS,
  PROTEIN_MASK_KEYWORDS,
  SUGAR_TIER_META
} from '../data.js';
import { escapeHTML } from '../utils/dom.js';
import { getProteinRankStyle, getWeightModeMeta } from '../utils/styles.js';
import { computeHighlightSpans } from '../engine/analyzer.js';
import { formatDecayRatioText } from './reference.js';

export function renderSugarUI(sugarRes, hasInput) {
  const c1 = sugarRes.grouped[1].length;
  const c2 = sugarRes.grouped[2].length;
  const c3 = sugarRes.grouped[3].length;
  const highGlycemicInTier1 = sugarRes.grouped[1].filter(it => it.highGlycemic).map(it => it.name);

  document.getElementById('sugarCount1').textContent = `1그룹 ${c1}`;
  document.getElementById('sugarCount2').textContent = `2그룹 ${c2}`;
  document.getElementById('sugarCount3').textContent = `3그룹 ${c3}`;
  document.getElementById('sugarBadge1').textContent = `${c1}건`;
  document.getElementById('sugarBadge2').textContent = `${c2}건`;
  document.getElementById('sugarBadge3').textContent = `${c3}건`;

  const banner = document.getElementById('sugarSummaryBanner');
  const badge = document.getElementById('sugarSummaryBadge');
  const title = document.getElementById('sugarSummaryTitle');
  const desc = document.getElementById('sugarSummaryDesc');
  const maskedInfo = document.getElementById('sugarMaskedInfo');

  if (!hasInput) {
    banner.className = 'rounded-2xl border p-4 bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200 text-slate-700 shrink-0 dark:bg-slate-700 dark:text-slate-200';
    badge.textContent = '대기';
    title.textContent = '원재료명을 입력하면 당류 분석이 표시됩니다.';
    desc.textContent = `${SUGAR_TIER_META[1].summaryLabel}, ${SUGAR_TIER_META[2].summaryLabel}, ${SUGAR_TIER_META[3].summaryLabel}으로 분류합니다.`;
    maskedInfo.classList.add('hidden');
  } else if (c1 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-rose-50/70 border-rose-200 dark:bg-transparent dark:border-rose-500/70';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-600 text-white shrink-0';
    badge.textContent = highGlycemicInTier1.length > 0 ? '혈당 영향 확인' : '당류 미표시 확인';
    title.textContent = `1그룹 당류 미표시·혈당 영향 원료가 ${c1}종 검출되었습니다.`;
    desc.textContent = highGlycemicInTier1.length > 0
      ? `${highGlycemicInTier1.join(', ')} 등은 영양성분표 '당류(g)'에 표기되지 않아도 혈당에 영향을 줄 수 있으므로 원재료 순서와 총 탄수화물 수치를 함께 고려해 보세요.`
      : "영양성분표 '당류(g)'에 집계되지 않는 당알코올·올리고당류입니다. 일반 설탕보다 완만할 수 있으나 개인별 혈당·소화 반응과 섭취량을 함께 고려해 보세요.";
  } else if (c2 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-orange-50/70 border-orange-200 dark:bg-transparent dark:border-orange-500/70';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-orange-600 text-white shrink-0';
    badge.textContent = '당류 표시 주의';
    title.textContent = `2그룹 당류 표시 원료가 ${c2}종 검출되었습니다.`;
    desc.textContent = "영양성분표 '당류(g)'에 직접 표기되는 정제당·시럽류가 포함되어 있습니다. 원재료 앞순위에 있을수록 비중이 높을 수 있으므로 1회 당류(g)를 함께 고려해 보세요.";
  } else if (c3 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-emerald-50/70 border-emerald-200 dark:bg-transparent dark:border-emerald-500/70';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-600 text-white shrink-0';
    badge.textContent = '대체감미료 위주';
    title.textContent = `혈당 영향 당류 없이 3그룹 대체감미료(${c3}종)만 검출되었습니다.`;
    desc.textContent = '혈당 상승 영향이 적은 편인 대체감미료 위주 배합으로 보입니다. 개인별 소화 민감도나 섭취 목적도 함께 고려해 보세요.';
  } else {
    banner.className = 'rounded-2xl border p-4 bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-700 text-white shrink-0';
    badge.textContent = '미검출';
    title.textContent = '분류 대상 당류·감미료가 검출되지 않았습니다.';
    desc.textContent = '무가당 원료 위주이거나 별도 감미 원료가 표기되지 않은 배합입니다.';
  }

  if (hasInput && sugarRes.maskedFound.length > 0) {
    maskedInfo.textContent = `예외 마스킹(당류 제외): ${sugarRes.maskedFound.join(', ')}`;
    maskedInfo.classList.remove('hidden');
  } else {
    maskedInfo.classList.add('hidden');
  }

  const posLimit = ANALYSIS_CONFIG.FLAGS.HIDDEN_CARB_POS_THRESHOLD || 5;

  const renderTierList = (tier, elId) => {
    const container = document.getElementById(elId);
    const items = sugarRes.grouped[tier];
    const chipClass = SUGAR_TIER_META[tier].badgeCls;
    if (!hasInput) {
      container.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500">입력 대기 중</p>';
      return;
    }
    if (items.length === 0) {
      container.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500">검출된 항목 없음</p>';
      return;
    }
    container.innerHTML = items
      .map(it => {
        const extraBadges = [];
        if (tier === 1) {
          const isFront = it.pos1Based <= posLimit;
          extraBadges.push(
            isFront
              ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-800 border-rose-200 dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300">앞순위 · 비중 확인</span>'
              : '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-slate-100 text-slate-600 border-slate-200 dark:bg-transparent dark:border-slate-600 dark:text-slate-300">후순위 · 소량 가능성</span>'
          );
        }
        if (it.needsCheck) {
          extraBadges.push(
            '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300">종류 확인 필요</span>'
          );
        }
        const checkNote = it.needsCheck && it.parsingNote
          ? `<p class="text-[11px] text-amber-800 dark:text-amber-300/90 mt-1 leading-snug">${escapeHTML(it.parsingNote)}</p>`
          : '';
        return `
        <div class="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 dark:bg-slate-900 dark:border-slate-700">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="text-xs font-bold text-slate-800 dark:text-slate-100">${escapeHTML(it.name)}</span>
              ${extraBadges.join('')}
            </div>
            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${chipClass}">원재료 #${it.pos1Based}</span>
          </div>
          ${checkNote}
        </div>`;
      })
      .join('');
  };

  renderTierList(1, 'sugarList1');
  renderTierList(2, 'sugarList2');
  renderTierList(3, 'sugarList3');

  const guideBox = document.getElementById('hiddenCarbGuideBox');
  const matchedNamesEl = document.getElementById('hiddenCarbMatchedNames');
  if (guideBox) {
    const hiddenCarbItems = hasInput
      ? sugarRes.grouped[1].filter(it => it.hiddenCarbSource)
      : [];
    if (hiddenCarbItems.length > 0) {
      if (matchedNamesEl) {
        matchedNamesEl.textContent = hiddenCarbItems.map(it => it.name).join(', ');
      }
      guideBox.classList.remove('hidden');
    } else {
      guideBox.classList.add('hidden');
    }
  }
}

function getProteinBannerConfig(proteinRes) {
  const { VERDICT_THRESHOLDS, LATE_RANK9_DAMPING } = ANALYSIS_CONFIG;
  const recMaxStr = VERDICT_THRESHOLDS.RECOMMEND_MAX.toFixed(2);
  const okMaxStr = VERDICT_THRESHOLDS.OK_MAX.toFixed(2);

  if (proteinRes.verdict === '추천') {
    return proteinRes.isHighSugarLowProtein
      ? {
          cardCls: 'bg-amber-50/70 border-amber-300 dark:bg-transparent dark:border-amber-500/70',
          badgeCls: 'bg-amber-500 text-white shadow-sm',
          title: '단백질 원료 질은 우수하나, 고당류·소량 배합 여부를 고려해 보세요.',
          desc: `배합된 단백질 자체의 근합성 효율은 높은 편(${recMaxStr}위 이하)이나, 앞순위에 당류가 배치된 간식류 특성일 수 있어 영양성분표를 함께 확인해 보세요.`
        }
      : {
          cardCls: 'bg-emerald-50/70 border-emerald-200 dark:bg-transparent dark:border-emerald-500/70',
          badgeCls: 'bg-emerald-600 text-white shadow-sm',
          title: '근합성 효율이 우수한 완전 단백질 중심 배합입니다.',
          desc: `필수아미노산(EAA) 균형과 류신 밀도가 높은 상위권 단백질 원료가 주를 이룹니다(가중 평균 ${recMaxStr}위 이하).`
        };
  }

  if (proteinRes.verdict === '무난') {
    return proteinRes.isHighSugarLowProtein
      ? {
          cardCls: 'bg-amber-50/70 border-amber-300 dark:bg-transparent dark:border-amber-500/70',
          badgeCls: 'bg-amber-500 text-white shadow-sm',
          title: '단백질 원료는 무난하나, 앞순위 당류 비중을 함께 고려해 보세요.',
          desc: '단백질 품질은 실용적인 수준이나 앞순위 당류 비중이 높을 수 있어 보충제 대용으로는 영양성분표를 함께 고려해 보세요.'
        }
      : {
          cardCls: 'bg-amber-50/50 border-amber-200 dark:bg-transparent dark:border-amber-500/70',
          badgeCls: 'bg-amber-500 text-white shadow-sm',
          title: '일상적인 단백질 보충에 무난한 배합입니다.',
          desc: `대두단백이나 상호 보완 식물성·혼합 배합으로 필수아미노산 균형을 갖춘 수준입니다(가중 평균 ${recMaxStr}위 초과 ~ ${okMaxStr}위 이하).`
        };
  }

  return {
    cardCls: 'bg-rose-50/70 border-rose-200 dark:bg-transparent dark:border-rose-500/70',
    badgeCls: 'bg-rose-600 text-white shadow-sm',
    title: proteinRes.isRank9Override
      ? `주원료에 근합성 효율이 낮은 편인 ${LATE_RANK9_DAMPING.TARGET_RANK}위 원료가 포함되어 목적에 맞는지 고려해 보세요.`
      : '근합성 효율이 낮거나 제한 아미노산 한계가 있을 수 있는 배합입니다.',
    desc: `단독 비완전 식물성 원료, 글루텐, 저순도 유청분말 또는 콜라겐·유리아미노산 비중이 높을 수 있어 섭취 목적과 영양성분표를 함께 고려해 보세요(가중 평균 ${okMaxStr}위 초과).`
  };
}

function buildProteinAlerts(proteinRes) {
  const { FLAGS, PEA_GRAIN_PROMOTION } = ANALYSIS_CONFIG;
  const alerts = [];

  if (proteinRes.isRank9Override) {
    alerts.push({
      tone: 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-transparent dark:border-rose-500/70 dark:text-rose-300',
      title: '9위 주원료(동률 포함) 강제 하향 적용',
      body: '가중 평균 점수와 별개로 가장 큰 비중을 차지하는 주원료가 9위(콜라겐·젤라틴·유리아미노산)로 추정되어 근합성 목적이라면 재검토를 고려해 보세요.'
    });
  }
  if (proteinRes.isHighSugarLowProtein) {
    alerts.push({
      tone: 'bg-amber-50 border-amber-300 text-amber-950 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300',
      title: `고당류 주원료 + 저함량 단백질 교차 주의 (첫 단백질 #${proteinRes.firstProteinPos1Based})`,
      body: `상위 ${FLAGS.HIGH_SUGAR_TOP_POS}개 원재료에 혈당 영향 당류(1·2그룹)가 포함되고, 첫 단백질 원료가 ${proteinRes.firstProteinPos1Based}번째에 배치되어 있습니다. 단백질 원료 질과 별개로 실제 단백질 대비 당류 비중을 함께 고려해 보세요.`
    });
  } else if (proteinRes.isLowProteinPos) {
    alerts.push({
      tone: 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-transparent dark:border-amber-500/70 dark:text-amber-300',
      title: `배합 비중 낮음 주의 (첫 단백질 #${proteinRes.firstProteinPos1Based})`,
      body: `첫 번째 단백질 원료가 전체 원재료 ${proteinRes.firstProteinPos1Based}번째 이후에 등장하므로 일반 원료 대비 실제 단백질 투입 비율이 낮을 수 있어 1회 단백질(g)을 함께 고려해 보세요.`
    });
  }
  if (proteinRes.hasPeaGrainPromotion) {
    alerts.push({
      tone: 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-transparent dark:border-blue-500/70 dark:text-blue-300',
      title: `완두 + 곡물(쌀·귀리) 아미노산 상호 보완 → ${PEA_GRAIN_PROMOTION.TARGET_RANK}위 동적 승격 적용`,
      body: `라이신이 풍부한 완두단백(6위)과 메티오닌이 풍부한 곡물단백(7위)이 상위권에 함께 배합되어 필수아미노산 한계가 보완되므로 유효 순위 ${PEA_GRAIN_PROMOTION.TARGET_RANK}위로 상향 계산되었습니다.`
    });
  }
  return alerts;
}

function buildProteinItemCardHtml(it, totalWeight) {
  const { PEA_GRAIN_PROMOTION, LATE_RANK9_DAMPING } = ANALYSIS_CONFIG;
  const r = it.effectiveRank;
  const { badgeCls } = getProteinRankStyle(r, it.entry.subType);
  const sharePct = totalWeight > 0 && it.weight > 0 ? ((it.weight / totalWeight) * 100).toFixed(1) : '0.0';

  const tags = [];
  if (it.mergedCount > 1) {
    tags.push(`<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold dark:bg-transparent dark:text-indigo-300 dark:border-indigo-500/70">동일 계열 통합 (${it.mergedCount}건)</span>`);
  }
  if (it.isPromoted) {
    tags.push(`<span class="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold dark:bg-transparent dark:text-blue-300 dark:border-blue-500/70">보완 조합 ${PEA_GRAIN_PROMOTION.TARGET_RANK}위 승격</span>`);
  }
  if (it.isLateDamped) {
    tags.push(`<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 font-semibold dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600">후반부 감쇠(×${LATE_RANK9_DAMPING.MULTIPLIER})</span>`);
  }
  if (it.entry.uiTag) {
    tags.push(`<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold dark:bg-transparent dark:text-rose-300 dark:border-rose-500/70">${escapeHTML(it.entry.uiTag)}</span>`);
  }

  return `
    <div class="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5  dark:border-slate-700 ${it.weight <= 0 ? 'opacity-60 bg-slate-50 dark:bg-slate-800/60' : 'bg-white dark:bg-slate-900'}">
      <div class="min-w-0 space-y-1">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="px-2 py-0.5 rounded-md text-xs font-extrabold border ${badgeCls}">${r}위</span>
          <span class="text-sm font-bold text-slate-900 dark:text-slate-100">${escapeHTML(it.entry.canonical)}</span>
          <span class="text-[11px] text-slate-400 dark:text-slate-500">원재료 #${it.pos1Based}${it.isBlendMember ? ` · 괄호 #${it.innerPos1Based}` : ''}</span>
          ${tags.join('')}
        </div>
        <p class="text-xs text-slate-500 truncate dark:text-slate-400" title="${escapeHTML(it.rawText)}">표기: ${escapeHTML(it.rawText)}</p>
      </div>
      <div class="shrink-0 text-left sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 dark:border-slate-800">
        <div class="text-xs font-extrabold text-slate-900 dark:text-slate-100">반영 비중 ${sharePct}%</div>
        <div class="text-[11px] text-slate-500 dark:text-slate-400">${escapeHTML(it.weightLabel)}</div>
      </div>
    </div>`;
}

export function renderProteinUI(proteinRes, hasInput) {
  const countEl = document.getElementById('proteinDetectedCount');
  const card = document.getElementById('proteinSummaryCard');
  const gradeBadge = document.getElementById('proteinGradeBadge');
  const rankBadge = document.getElementById('proteinWeightedRankBadge');
  const modeBadge = document.getElementById('proteinWeightModeBadge');
  const blendBadge = document.getElementById('proteinBlendBadge');
  const titleEl = document.getElementById('proteinSummaryTitle');
  const descEl = document.getElementById('proteinSummaryDesc');
  const maskedEl = document.getElementById('proteinMaskedInfo');
  const alertsEl = document.getElementById('proteinAlerts');
  const listEl = document.getElementById('proteinItemList');
  const spikingBox = document.getElementById('spikingGuidanceBox');

  countEl.textContent = `검출 ${proteinRes.items.length}종`;

  if (!hasInput || proteinRes.items.length === 0) {
    card.className = 'rounded-2xl border p-4 sm:p-5 bg-slate-50 border-slate-200 transition-all overflow-visible dark:bg-slate-800/70 dark:border-slate-700';
    gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-slate-200 text-slate-600 font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] dark:bg-slate-700 dark:text-slate-300';
    gradeBadge.textContent = hasInput ? '미검출' : '대기';
    rankBadge.classList.add('hidden');
    modeBadge.classList.add('hidden');
    blendBadge.classList.add('hidden');
    alertsEl.classList.add('hidden');
    alertsEl.innerHTML = '';
    spikingBox.classList.add('hidden');

    if (!hasInput) {
      titleEl.textContent = '원재료명을 입력하면 단백질 품질 분석이 표시됩니다.';
      descEl.textContent = '근합성 효율 1~9순위와 배합비(% 또는 계층 순서 가중치)를 종합 판독합니다.';
      listEl.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500">원재료명을 입력하면 검출된 단백질 목록과 가중치 비중이 표시됩니다.</p>';
    } else {
      titleEl.textContent = '유효한 단백질 원재료가 검출되지 않았습니다.';
      descEl.textContent = `일반 식품 원료이거나 유당·유지방 위주의 원료(${PROTEIN_MASK_KEYWORDS.join(', ')} 등)만 포함되어 있습니다.`;
      listEl.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500">검출된 단백질 원재료가 없습니다.</p>';
    }

    const showMask = hasInput && proteinRes.maskedFound.length > 0;
    if (showMask) maskedEl.textContent = `예외 마스킹(단백질 제외): ${proteinRes.maskedFound.join(', ')}`;
    maskedEl.classList.toggle('hidden', !showMask);
    return;
  }

  rankBadge.textContent = `가중 평균: ${proteinRes.weightedRank.toFixed(2)}위`;
  rankBadge.classList.remove('hidden');

  const modeMeta = getWeightModeMeta(proteinRes.weightMode);
  modeBadge.textContent = modeMeta.label;
  modeBadge.className = modeMeta.badgeCls;
  blendBadge.classList.toggle('hidden', !proteinRes.isBlendProduct);

  const bannerCfg = getProteinBannerConfig(proteinRes);
  card.className = `rounded-2xl border p-4 sm:p-5 transition-all overflow-visible ${bannerCfg.cardCls}`;
  gradeBadge.className = `px-3.5 py-2.5 rounded-xl font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] ${bannerCfg.badgeCls}`;
  gradeBadge.textContent = proteinRes.verdict;
  titleEl.textContent = bannerCfg.title;
  descEl.textContent = bannerCfg.desc;

  if (proteinRes.maskedFound.length > 0) {
    maskedEl.textContent = `예외 마스킹(단백질 제외): ${proteinRes.maskedFound.join(', ')}`;
    maskedEl.classList.remove('hidden');
  } else {
    maskedEl.classList.add('hidden');
  }

  const alerts = buildProteinAlerts(proteinRes);
  if (alerts.length > 0) {
    alertsEl.innerHTML = alerts
      .map(
        a => `
        <div class="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${a.tone}">
          <div class="font-bold">${escapeHTML(a.title)}</div>
          <div class="mt-0.5 opacity-90">${escapeHTML(a.body)}</div>
        </div>`
      )
      .join('');
    alertsEl.classList.remove('hidden');
  } else {
    alertsEl.classList.add('hidden');
    alertsEl.innerHTML = '';
  }

  const totalWeight = proteinRes.items.reduce((acc, it) => acc + it.weight, 0);
  listEl.innerHTML = proteinRes.items.map(it => buildProteinItemCardHtml(it, totalWeight)).join('');
  spikingBox.classList.toggle('hidden', !proteinRes.hasTopFreeAminoSpiking);
}

export function renderHighlightUI(rawText, prep, _sugarRes, proteinRes) {
  const outputEl = document.getElementById('highlightOutput');
  if (!rawText || !rawText.trim()) {
    outputEl.innerHTML = '<span class="text-slate-400 text-xs dark:text-slate-500">원재료명을 입력하면 원문 하이라이트 분석 결과가 표시됩니다.</span>';
    return;
  }

  const active = prep.activeText;
  const chosen = computeHighlightSpans(active, proteinRes);

  let html = '';
  let cursor = 0;
  for (const sp of chosen) {
    if (sp.start > cursor) {
      html += escapeHTML(active.slice(cursor, sp.start));
    }
    const matchedText = escapeHTML(active.slice(sp.start, sp.end));
    html += `<span class="${sp.cls}" title="${escapeHTML(sp.titleAttr)}">${matchedText}</span>`;
    cursor = sp.end;
  }
  if (cursor < active.length) {
    html += escapeHTML(active.slice(cursor));
  }
  if (prep.truncatedText) {
    html += `<span class="text-slate-400 line-through ml-1 dark:text-slate-500" title="파싱에서 자동 제외된 알레르기·주의 문구">${escapeHTML(prep.truncatedText)}</span>`;
  }
  outputEl.innerHTML = html;
}

export function renderSampleButtons() {
  const container = document.getElementById('samplePresetContainer');
  if (!container) return;
  container.innerHTML = SAMPLE_PRESETS
    .map(
      sample =>
        `<button type="button" data-sample-id="${sample.id}" class="text-xs font-semibold px-3 py-1.5 rounded-xl ${sample.btnClass} transition">${escapeHTML(sample.label)}</button>`
    )
    .join('');
}

export function syncConfigTooltips() {
  const { DECAY_RATE, TOP_BLOCK_LIMIT } = ANALYSIS_CONFIG;
  const twoSlotSum = 1 + DECAY_RATE;
  const topSlotSum = Array.from({ length: TOP_BLOCK_LIMIT }, (_, i) => Math.pow(DECAY_RATE, i))
    .reduce((acc, v) => acc + v, 0);

  const values = {
    decayRate: String(DECAY_RATE),
    topLimit: String(TOP_BLOCK_LIMIT),
    topLimitNext: String(TOP_BLOCK_LIMIT + 1),
    decayRatio: formatDecayRatioText(DECAY_RATE, TOP_BLOCK_LIMIT),
    twoSlotFirst: `${((1 / twoSlotSum) * 100).toFixed(1)}%`,
    twoSlotSecond: `${((DECAY_RATE / twoSlotSum) * 100).toFixed(1)}%`,
    topSlotApprox: `${Math.round((1 / topSlotSum) * 100)}%`
  };

  document.querySelectorAll('[data-cfg]').forEach(el => {
    const key = el.dataset.cfg;
    if (key in values) {
      el.textContent = values[key];
    }
  });
}
