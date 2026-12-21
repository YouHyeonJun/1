import {
  ANALYSIS_CONFIG,
  NON_PROTEIN_META_CONFIG,
  SUGAR_MASK_KEYWORDS,
  SUGAR_MASK_PATTERNS,
  PROTEIN_MASK_KEYWORDS,
  PROTEIN_MASK_PATTERNS,
  SUGAR_TIER_META,
  SUGAR_DB,
  PROTEIN_DB
} from '../data.js';
import { escapeRegExp } from '../utils/dom.js';
import { UI_STYLE, getProteinRankStyle } from '../utils/styles.js';
import {
  buildKeywordRegex,
  preprocessRawText,
  applyMasking,
  splitTopLevelBlocks,
  extractTopLevelBrackets,
  extractExplicitPercent
} from './parser.js';

const REGEX_PROTEIN_ENTRIES = PROTEIN_DB.filter(entry => entry.regex);

const SORTED_SUGAR_CANDIDATES = SUGAR_DB
  .flatMap(entry => entry.aliases.map(alias => ({ alias, entry })))
  .sort((a, b) => b.alias.length - a.alias.length);

const SORTED_PROTEIN_CANDIDATES = PROTEIN_DB
  .flatMap(entry => entry.aliases.map(alias => ({ alias, entry })))
  .sort((a, b) => b.alias.length - a.alias.length);

const PRECOMPILED_SUGAR_MASKS = [
  ...[...SUGAR_MASK_KEYWORDS]
    .sort((a, b) => b.length - a.length)
    .map(kw => buildKeywordRegex(kw, 'gi')),
  ...SUGAR_MASK_PATTERNS.map(pat => new RegExp(pat.source, 'gi'))
];

const PRECOMPILED_PROTEIN_MASKS = [
  ...[...PROTEIN_MASK_KEYWORDS]
    .sort((a, b) => b.length - a.length)
    .map(kw => buildKeywordRegex(kw, 'gi')),
  ...PROTEIN_MASK_PATTERNS.map(pat => new RegExp(pat.source, 'gi'))
];

const NON_PROTEIN_META_REGEX = new RegExp(
  `^(?:${[
    ...NON_PROTEIN_META_CONFIG.emulsifiers.map(escapeRegExp),
    ...NON_PROTEIN_META_CONFIG.originGeneral.map(escapeRegExp),
    ...NON_PROTEIN_META_CONFIG.originCountries.map(c => `${escapeRegExp(c)}산?`),
    ...NON_PROTEIN_META_CONFIG.allergenTags.map(t => `${escapeRegExp(t)}\\s*함유`)
  ].join('|')})$`,
  'i'
);

/**
 * 공용 비중첩 당류 매처:
 * analyzeSugars와 computeHighlightSpans가 동일한 긴 별칭 우선·비중첩 결과를 공유
 */
export function findNonOverlappingSugarMatches(text) {
  if (!text || !text.trim()) return [];
  const rawMatches = [];
  for (const { alias, entry } of SORTED_SUGAR_CANDIDATES) {
    const re = buildKeywordRegex(alias, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!m[0]) break;
      rawMatches.push({
        start: m.index,
        end: m.index + m[0].length,
        len: m[0].length,
        entry
      });
    }
  }

  rawMatches.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.len - a.len;
  });

  const chosen = [];
  let lastEnd = 0;
  for (const sp of rawMatches) {
    if (sp.start >= lastEnd) {
      chosen.push(sp);
      lastEnd = sp.end;
    }
  }
  return chosen;
}

export function matchProteinInText(text) {
  if (!text || !text.trim()) return null;

  for (const { alias, entry } of SORTED_PROTEIN_CANDIDATES) {
    const re = buildKeywordRegex(alias, 'i');
    if (re.test(text)) {
      return entry;
    }
  }

  for (const entry of REGEX_PROTEIN_ENTRIES) {
    if (entry.regex.test(text)) {
      return entry;
    }
  }
  return null;
}

export function analyzeSugars(topBlocks) {
  const grouped = { 1: [], 2: [], 3: [] };
  const seen = { 1: new Set(), 2: new Set(), 3: new Set() };
  const allDetected = [];
  const maskedSet = new Set();

  for (const blk of topBlocks) {
    const { maskedText, maskedFound } = applyMasking(blk.raw, SUGAR_MASK_KEYWORDS, SUGAR_MASK_PATTERNS);
    maskedFound.forEach(k => maskedSet.add(k));

    const matches = findNonOverlappingSugarMatches(maskedText);
    const blockSeenNames = new Set();

    for (const { entry } of matches) {
      if (blockSeenNames.has(entry.name)) continue;
      blockSeenNames.add(entry.name);
      allDetected.push({ ...entry, pos1Based: blk.pos1Based });

      if (!seen[entry.tier].has(entry.name)) {
        seen[entry.tier].add(entry.name);
        grouped[entry.tier].push({ ...entry, pos1Based: blk.pos1Based });
      }
    }
  }

  return {
    grouped,
    allDetected,
    maskedFound: Array.from(maskedSet)
  };
}

/**
 * 계층 공용 가중치 계산기 (최상위 블록 & 블랜드 괄호 내부 공용)
 */
export function computeTierWeights(slots, budget, decay, limitTop3ProteinsOnly = false) {
  const n = slots.length;
  const weights = new Array(n).fill(0);
  if (n === 0 || budget <= 0) return weights;

  const explicitIndices = [];
  let sumExplicit = 0;
  slots.forEach((s, i) => {
    if (typeof s.explicitPct === 'number' && !isNaN(s.explicitPct)) {
      explicitIndices.push(i);
      sumExplicit += s.explicitPct;
    }
  });

  if (explicitIndices.length === n) {
    const scale = sumExplicit > budget ? budget / sumExplicit : 1;
    return slots.map(s => s.explicitPct * scale);
  }

  if (explicitIndices.length === 0) {
    let proteinSeen = 0;
    const raw = slots.map((s, idx) => {
      if (limitTop3ProteinsOnly) {
        if (!s.isProtein) return 0;
        if (proteinSeen >= ANALYSIS_CONFIG.TOP_BLOCK_LIMIT) return 0;
        const w = Math.pow(decay, proteinSeen);
        proteinSeen++;
        return w;
      }
      return idx < ANALYSIS_CONFIG.TOP_BLOCK_LIMIT ? Math.pow(decay, idx) : 0;
    });
    const rawSum = raw.reduce((a, b) => a + b, 0);
    return rawSum > 0 ? raw.map(w => budget * (w / rawSum)) : weights;
  }

  const remaining = Math.max(0, budget - sumExplicit);
  const unlabeledIndices = [];
  slots.forEach((s, i) => {
    if (typeof s.explicitPct === 'number' && !isNaN(s.explicitPct)) {
      weights[i] = s.explicitPct;
    } else {
      unlabeledIndices.push(i);
    }
  });

  const rawUnlabeled = unlabeledIndices.map(idx => Math.pow(decay, idx));
  const rawUnlabeledSum = rawUnlabeled.reduce((a, b) => a + b, 0);
  unlabeledIndices.forEach((idx, k) => {
    weights[idx] = rawUnlabeledSum > 0 ? remaining * (rawUnlabeled[k] / rawUnlabeledSum) : 0;
  });

  for (let i = 1; i < n; i++) {
    if (typeof slots[i].explicitPct !== 'number' && weights[i] > weights[i - 1]) {
      weights[i] = weights[i - 1];
    }
  }
  for (let i = n - 2; i >= 0; i--) {
    if (typeof slots[i].explicitPct !== 'number' && weights[i] < weights[i + 1]) {
      weights[i] = weights[i + 1];
    }
  }

  const total = weights.reduce((a, b) => a + b, 0);
  if (total > budget + 1e-6) {
    let excess = total - budget;
    for (let iter = 0; iter < 5 && excess > 1e-6; iter++) {
      let totalSlack = 0;
      const slacks = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        if (typeof slots[i].explicitPct === 'number') continue;
        const floorVal = i < n - 1 ? weights[i + 1] : 0;
        const slack = Math.max(0, weights[i] - floorVal);
        slacks[i] = slack;
        totalSlack += slack;
      }
      if (totalSlack <= 1e-9) break;
      const ratio = Math.min(1, excess / totalSlack);
      for (let i = 0; i < n; i++) {
        if (slacks[i] > 0) {
          const cut = slacks[i] * ratio;
          weights[i] -= cut;
          excess -= cut;
        }
      }
    }
  }

  return weights;
}

export function computeInnerBlendWeights(innerSlots, outerBlockWeight) {
  const explicitSlots = innerSlots.filter(s => typeof s.explicitPct === 'number' && !isNaN(s.explicitPct));
  if (explicitSlots.length === 0) {
    return computeTierWeights(innerSlots, outerBlockWeight, ANALYSIS_CONFIG.DECAY_RATE, true);
  }

  const sumInnerExplicit = explicitSlots.reduce((acc, s) => acc + s.explicitPct, 0);
  const allHavePct = explicitSlots.length === innerSlots.length;
  const isProductBasis =
    allHavePct &&
    Math.abs(sumInnerExplicit - outerBlockWeight) < ANALYSIS_CONFIG.PRODUCT_BASIS_TOLERANCE;
  const innerBudget = isProductBasis ? outerBlockWeight : ANALYSIS_CONFIG.BUDGET_PERCENT;

  const innerLocalWeights = computeTierWeights(innerSlots, innerBudget, ANALYSIS_CONFIG.DECAY_RATE, false);
  const scaleToProduct = outerBlockWeight / innerBudget;
  return innerLocalWeights.map(w => w * scaleToProduct);
}

function consolidateInnerSlots(slots) {
  const result = [];
  for (const s of slots) {
    if (!s.isProtein) {
      result.push(s);
      continue;
    }
    const currHasPct = s.explicitPct !== null;
    let mergeTarget = null;

    for (const prev of result) {
      if (!prev.isProtein) continue;
      if ((prev.explicitPct !== null) !== currHasPct) continue;
      if (prev.mergedCanonicals.has(s.entry.canonical)) {
        mergeTarget = prev;
        break;
      }
    }

    if (!mergeTarget && result.length > 0) {
      const prev = result[result.length - 1];
      if (
        prev.isProtein &&
        (prev.explicitPct !== null) === currHasPct &&
        s.innerPos1Based - prev.innerPos1Based === 1 &&
        prev.entry.rank === s.entry.rank
      ) {
        mergeTarget = prev;
      }
    }

    if (mergeTarget) {
      if (currHasPct) mergeTarget.explicitPct += s.explicitPct;
      mergeTarget.mergedCount += s.mergedCount;
      s.mergedCanonicals.forEach(c => mergeTarget.mergedCanonicals.add(c));
      mergeTarget.rawText = `${mergeTarget.rawText}, ${s.rawText}`;
    } else {
      result.push(s);
    }
  }
  return result;
}

function consolidateAllTopBlocks(blocks) {
  const result = [];
  for (const blk of blocks) {
    if (blk.type !== 'single') {
      result.push(blk);
      continue;
    }
    const currHasPct = blk.explicitPct !== null;
    let mergeTarget = null;

    for (const prev of result) {
      if (prev.type !== 'single') continue;
      if ((prev.explicitPct !== null) !== currHasPct) continue;
      if (prev.item.mergedCanonicals.has(blk.item.entry.canonical)) {
        mergeTarget = prev;
        break;
      }
    }

    if (!mergeTarget && result.length > 0) {
      const prev = result[result.length - 1];
      if (
        prev.type === 'single' &&
        (prev.explicitPct !== null) === currHasPct &&
        blk.pos1Based - prev.pos1Based === 1 &&
        prev.item.entry.rank === blk.item.entry.rank
      ) {
        mergeTarget = prev;
      }
    }

    if (mergeTarget) {
      if (currHasPct) {
        mergeTarget.explicitPct += blk.explicitPct;
        mergeTarget.item.explicitPct += blk.explicitPct;
      }
      mergeTarget.item.mergedCount += blk.item.mergedCount;
      blk.item.mergedCanonicals.forEach(c => mergeTarget.item.mergedCanonicals.add(c));
      mergeTarget.item.rawText = `${mergeTarget.item.rawText}, ${blk.item.rawText}`;
    } else {
      result.push(blk);
    }
  }
  return result;
}

function makeSingleProteinBlock(pos1Based, outerPct, outerMatch, rawText) {
  return {
    type: 'single',
    isProtein: true,
    pos1Based,
    explicitPct: outerPct,
    item: {
      entry: outerMatch,
      rawText,
      explicitPct: outerPct,
      pos1Based,
      mergedCount: 1,
      mergedCanonicals: new Set([outerMatch.canonical])
    }
  };
}

function makeNonProteinBlock(pos1Based, outerPct) {
  return {
    type: 'non_protein',
    isProtein: false,
    pos1Based,
    explicitPct: outerPct
  };
}

function extractProteinBlocks(topBlocks) {
  const maskedSet = new Set();
  const rawAllBlocks = [];
  const unwrappedWrappers = new Set();
  let isBlendProduct = false;

  for (const blk of topBlocks) {
    const { maskedText, maskedFound } = applyMasking(blk.raw, PROTEIN_MASK_KEYWORDS, PROTEIN_MASK_PATTERNS);
    maskedFound.forEach(k => maskedSet.add(k));

    const { baseName, outerText, bracketGroups, hasBracket } = extractTopLevelBrackets(maskedText);
    const outerPct = extractExplicitPercent(outerText);
    const outerMatch = matchProteinInText(baseName);

    if (hasBracket) {
      const adoptedGroups = [];
      for (const groupText of bracketGroups) {
        const innerParts = splitTopLevelBlocks(groupText);
        const innerSlots = [];
        let proteinCount = 0;
        let nonProteinGeneralCount = 0;

        for (const part of innerParts) {
          const pMatch = matchProteinInText(part.raw);
          const partPct = extractExplicitPercent(part.raw);
          if (pMatch) {
            proteinCount++;
            innerSlots.push({
              isProtein: true,
              entry: pMatch,
              rawText: part.raw,
              explicitPct: partPct,
              pos1Based: blk.pos1Based,
              innerPos1Based: part.pos1Based,
              mergedCount: 1,
              mergedCanonicals: new Set([pMatch.canonical])
            });
          } else if (part.raw && !NON_PROTEIN_META_REGEX.test(part.raw.trim())) {
            nonProteinGeneralCount++;
            innerSlots.push({
              isProtein: false,
              rawText: part.raw,
              explicitPct: partPct,
              pos1Based: blk.pos1Based,
              innerPos1Based: part.pos1Based
            });
          }
        }

        if (proteinCount > 0) {
          adoptedGroups.push({ innerSlots, nonProteinGeneralCount });
        }
      }

      if (adoptedGroups.length > 0) {
        const allInnerSlots = adoptedGroups.flatMap(g => g.innerSlots);
        const allInnerProteins = allInnerSlots.filter(s => s.isProtein);
        const totalNonProteinGeneral = adoptedGroups.reduce((acc, g) => acc + g.nonProteinGeneralCount, 0);

        const innerConcreteDifferent = allInnerProteins.filter(
          d => !d.entry.ambiguous && (!outerMatch || d.entry.canonical !== outerMatch.canonical)
        );
        if (outerMatch && !outerMatch.ambiguous && innerConcreteDifferent.length === 0) {
          rawAllBlocks.push(makeSingleProteinBlock(blk.pos1Based, outerPct, outerMatch, blk.raw));
          continue;
        }

        const concreteInnerSlots = allInnerSlots.filter(s => !s.isProtein || !s.entry.ambiguous);
        if (concreteInnerSlots.some(s => s.isProtein)) {
          if (outerMatch && outerMatch.ambiguous) {
            unwrappedWrappers.add(outerMatch.canonical);
          }
          const consolidatedInner = consolidateInnerSlots(concreteInnerSlots);
          const distinctCanonicals = new Set(
            consolidatedInner.filter(x => x.isProtein).map(x => x.entry.canonical)
          );
          if (distinctCanonicals.size >= 2 || totalNonProteinGeneral > 0) {
            isBlendProduct = true;
          }
          rawAllBlocks.push({
            type: 'blend',
            isProtein: true,
            pos1Based: blk.pos1Based,
            explicitPct: outerPct,
            outerName: baseName || '혼합단백',
            innerSlots: consolidatedInner
          });
          continue;
        }
      }
    }

    rawAllBlocks.push(
      outerMatch
        ? makeSingleProteinBlock(blk.pos1Based, outerPct, outerMatch, blk.raw)
        : makeNonProteinBlock(blk.pos1Based, outerPct)
    );
  }

  return { rawAllBlocks, maskedSet, unwrappedWrappers, isBlendProduct };
}

function resolveOuterWeights(consolidatedAllBlocks, proteinBlocks) {
  const { DECAY_RATE, TOP_BLOCK_LIMIT, BUDGET_PERCENT } = ANALYSIS_CONFIG;
  const proteinExplicitCount = proteinBlocks.filter(b => b.explicitPct !== null).length;

  if (proteinExplicitCount === 0) {
    const top3Sum = proteinBlocks
      .slice(0, TOP_BLOCK_LIMIT)
      .reduce((acc, _, k) => acc + Math.pow(DECAY_RATE, k), 0);
    consolidatedAllBlocks.forEach(blk => {
      blk.outerWeight = !blk.isProtein
        ? 0
        : (blk.k < TOP_BLOCK_LIMIT && top3Sum > 0
            ? BUDGET_PERCENT * (Math.pow(DECAY_RATE, blk.k) / top3Sum)
            : 0);
    });
    return 'order';
  }

  if (proteinExplicitCount === proteinBlocks.length) {
    const totalExplicit = proteinBlocks.reduce((acc, b) => acc + b.explicitPct, 0);
    const scale = totalExplicit > BUDGET_PERCENT ? BUDGET_PERCENT / totalExplicit : 1;
    consolidatedAllBlocks.forEach(blk => {
      blk.outerWeight = blk.isProtein ? blk.explicitPct * scale : 0;
    });
    return 'percent';
  }

  const topWeights = computeTierWeights(consolidatedAllBlocks, BUDGET_PERCENT, DECAY_RATE, false);
  consolidatedAllBlocks.forEach((blk, idx) => {
    blk.outerWeight = topWeights[idx];
  });
  return 'partial_percent';
}

function expandBlendItems(proteinBlocks, weightMode) {
  const { DECAY_RATE } = ANALYSIS_CONFIG;
  const flatItems = [];

  for (const blk of proteinBlocks) {
    if (blk.type === 'single') {
      const it = blk.item;
      flatItems.push({
        ...it,
        k: blk.k,
        isBlendMember: false,
        effectiveRank: it.entry.rank,
        isPromoted: false,
        isLateDamped: false,
        weight: blk.outerWeight,
        weightLabel: blk.outerWeight <= 0
          ? `블록 #${blk.k + 1} · 가중치 제외`
          : (blk.explicitPct !== null
              ? `블록 #${blk.k + 1} · 명시 ${blk.explicitPct}%`
              : (weightMode === 'partial_percent'
                  ? `블록 #${blk.k + 1} · 추정 ${blk.outerWeight.toFixed(1)}%`
                  : `블록 #${blk.k + 1} · 순서 가중치 (${DECAY_RATE}^${blk.k})`))
      });
    } else {
      const innerSlots = blk.innerSlots;
      const innerWeights = blk.outerWeight > 0
        ? computeInnerBlendWeights(innerSlots, blk.outerWeight)
        : innerSlots.map(() => 0);

      let proteinInnerIdx = 0;
      innerSlots.forEach((slot, sIdx) => {
        if (!slot.isProtein) return;
        const m = proteinInnerIdx++;
        const w = innerWeights[sIdx];
        flatItems.push({
          ...slot,
          k: blk.k,
          m,
          isBlendMember: true,
          effectiveRank: slot.entry.rank,
          isPromoted: false,
          isLateDamped: false,
          weight: w,
          weightLabel: w <= 0
            ? `블록 #${blk.k + 1} · 가중치 제외`
            : (slot.explicitPct !== null
                ? `블록 #${blk.k + 1}(${blk.outerWeight.toFixed(0)}%) · 내부 ${slot.explicitPct}% → ${w.toFixed(1)}%`
                : `블록 #${blk.k + 1} · 괄호 내 #${m + 1} (추정 ${w.toFixed(1)}%)`)
        });
      });
    }
  }

  return flatItems;
}

function applyRankAdjustments(flatItems, weightMode) {
  const { PEA_GRAIN_PROMOTION, LATE_RANK9_DAMPING } = ANALYSIS_CONFIG;
  const peaItems = flatItems.filter(it => it.entry.tag === 'pea');
  const grainItems = flatItems.filter(it => it.entry.tag === 'grain');
  const qualifiesForPromotion = it =>
    it.k <= PEA_GRAIN_PROMOTION.MAX_BLOCK_INDEX ||
    (it.explicitPct !== null && it.explicitPct >= PEA_GRAIN_PROMOTION.MIN_EXPLICIT_PCT);

  let hasPeaGrainPromotion = false;
  if (peaItems.some(qualifiesForPromotion) && grainItems.some(qualifiesForPromotion)) {
    hasPeaGrainPromotion = true;
    [...peaItems, ...grainItems].forEach(it => {
      it.effectiveRank = PEA_GRAIN_PROMOTION.TARGET_RANK;
      it.isPromoted = true;
    });
  }

  if (weightMode === 'order') {
    flatItems.forEach(it => {
      if (
        it.k >= LATE_RANK9_DAMPING.MIN_BLOCK_INDEX &&
        it.pos1Based >= LATE_RANK9_DAMPING.MIN_POS_1BASED &&
        it.entry.rank === LATE_RANK9_DAMPING.TARGET_RANK &&
        it.weight > 0
      ) {
        it.weight *= LATE_RANK9_DAMPING.MULTIPLIER;
        it.isLateDamped = true;
      }
    });
  }

  return { hasPeaGrainPromotion };
}

function evaluateVerdictAndFlags(flatItems, proteinBlocks, sugarResult) {
  const { LATE_RANK9_DAMPING, VERDICT_THRESHOLDS, FLAGS } = ANALYSIS_CONFIG;
  const activeItems = flatItems.filter(it => it.weight > 0);
  const totalWeight = activeItems.reduce((acc, it) => acc + it.weight, 0);
  const weightedRank = totalWeight > 0
    ? activeItems.reduce((acc, it) => acc + it.effectiveRank * it.weight, 0) / totalWeight
    : LATE_RANK9_DAMPING.TARGET_RANK;

  let verdict = '고려';
  if (weightedRank <= VERDICT_THRESHOLDS.RECOMMEND_MAX) {
    verdict = '추천';
  } else if (weightedRank <= VERDICT_THRESHOLDS.OK_MAX) {
    verdict = '무난';
  }

  let isRank9Override = false;
  if (activeItems.length > 0) {
    const maxWeight = Math.max(...activeItems.map(it => it.weight));
    const hasMaxRank9 = activeItems.some(
      it => it.effectiveRank === LATE_RANK9_DAMPING.TARGET_RANK && Math.abs(it.weight - maxWeight) <= 1e-9
    );
    if (hasMaxRank9) {
      verdict = '고려';
      isRank9Override = true;
    }
  }

  const firstProteinPos1Based = proteinBlocks[0].pos1Based;
  const isLowProteinPos = firstProteinPos1Based >= FLAGS.LOW_PROTEIN_MIN_POS;
  const hasGlycemicSugarTop = sugarResult.allDetected.some(
    s => FLAGS.HIGH_SUGAR_TIERS.includes(s.tier) && s.pos1Based <= FLAGS.HIGH_SUGAR_TOP_POS
  );
  const isHighSugarLowProtein = isLowProteinPos && hasGlycemicSugarTop;
  const hasTopFreeAminoSpiking = flatItems.some(
    it => it.entry.subType === '9B' && it.pos1Based <= FLAGS.FREE_AMINO_SPIKING_MAX_POS
  );

  return {
    weightedRank,
    verdict,
    isRank9Override,
    isLowProteinPos,
    isHighSugarLowProtein,
    hasTopFreeAminoSpiking,
    firstProteinPos1Based
  };
}

export function analyzeProteins(topBlocks, sugarResult) {
  const { rawAllBlocks, maskedSet, unwrappedWrappers, isBlendProduct } = extractProteinBlocks(topBlocks);
  const consolidatedAllBlocks = consolidateAllTopBlocks(rawAllBlocks);
  const proteinBlocks = consolidatedAllBlocks.filter(b => b.isProtein);

  if (proteinBlocks.length === 0) {
    return {
      items: [],
      maskedFound: Array.from(maskedSet),
      weightedRank: null,
      verdict: null,
      weightMode: null,
      isRank9Override: false,
      isLowProteinPos: false,
      isHighSugarLowProtein: false,
      hasTopFreeAminoSpiking: false,
      hasPeaGrainPromotion: false,
      unwrappedWrappers,
      isBlendProduct: false,
      firstProteinPos1Based: null
    };
  }

  proteinBlocks.forEach((blk, k) => {
    blk.k = k;
  });

  const weightMode = resolveOuterWeights(consolidatedAllBlocks, proteinBlocks);
  const flatItems = expandBlendItems(proteinBlocks, weightMode);
  const { hasPeaGrainPromotion } = applyRankAdjustments(flatItems, weightMode);
  const summary = evaluateVerdictAndFlags(flatItems, proteinBlocks, sugarResult);

  return {
    items: flatItems,
    maskedFound: Array.from(maskedSet),
    weightMode,
    hasPeaGrainPromotion,
    unwrappedWrappers,
    isBlendProduct,
    ...summary
  };
}

export function analyzeSingleSnapshot(rawText) {
  const raw = String(rawText || '');
  const hasInput = raw.trim().length > 0;
  if (!hasInput) return { hasInput: false, sugarRes: null, proteinRes: null };
  const prep = preprocessRawText(raw);
  const topBlocks = splitTopLevelBlocks(prep.activeText);
  const sugarRes = analyzeSugars(topBlocks);
  const proteinRes = analyzeProteins(topBlocks, sugarRes);
  return { hasInput: true, sugarRes, proteinRes };
}

/**
 * 순수 하이라이트 스팬 계산기 (DOM 비의존 · 사전 컴파일된 마스크 정규식 사용)
 */
export function computeHighlightSpans(active, proteinRes) {
  const spans = [];

  const addRegexMatches = (re, priority, cls, titleAttr) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(active)) !== null) {
      if (!m[0]) break;
      spans.push({
        start: m.index,
        end: m.index + m[0].length,
        priority,
        cls,
        titleAttr
      });
    }
  };

  for (const re of PRECOMPILED_SUGAR_MASKS) {
    addRegexMatches(re, 1, UI_STYLE.MASK_HIGHLIGHT, '당류 예외 마스킹 원료 (판독 제외)');
  }

  const sugarSpans = findNonOverlappingSugarMatches(active);
  for (const { start, end, entry } of sugarSpans) {
    const meta = SUGAR_TIER_META[entry.tier];
    spans.push({
      start,
      end,
      priority: 2,
      cls: meta.highlightCls,
      titleAttr: `당류 ${entry.tier}그룹 · ${entry.name}`
    });
  }

  for (const re of PRECOMPILED_PROTEIN_MASKS) {
    addRegexMatches(re, 3, UI_STYLE.MASK_HIGHLIGHT, '단백질 예외 마스킹 원료 (단백질 판독 제외)');
  }

  for (const { alias, entry } of SORTED_PROTEIN_CANDIDATES) {
    if (entry.ambiguous && proteinRes.unwrappedWrappers && proteinRes.unwrappedWrappers.has(entry.canonical)) {
      continue;
    }

    const isPromoted = proteinRes.hasPeaGrainPromotion && (entry.tag === 'pea' || entry.tag === 'grain');
    const effRank = isPromoted ? ANALYSIS_CONFIG.PEA_GRAIN_PROMOTION.TARGET_RANK : entry.rank;
    const { highlightCls } = getProteinRankStyle(effRank, entry.subType);

    const label = isPromoted
      ? `단백질 ${ANALYSIS_CONFIG.PEA_GRAIN_PROMOTION.TARGET_RANK}위 승격 (원래 ${entry.rank}위) · ${entry.canonical}`
      : `단백질 ${effRank}위 · ${entry.canonical}${entry.subType === '9B' ? ' (유리아미노산 스파이킹 주의)' : ''}`;
    addRegexMatches(buildKeywordRegex(alias, 'gi'), 4, highlightCls, label);
  }

  for (const entry of REGEX_PROTEIN_ENTRIES) {
    const { highlightCls } = getProteinRankStyle(entry.rank, entry.subType);
    addRegexMatches(
      new RegExp(entry.regex.source, 'gi'),
      4,
      highlightCls,
      `단백질 ${entry.rank}위 · ${entry.canonical} (유리아미노산 스파이킹 주의)`
    );
  }

  spans.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (b.end - b.start) - (a.end - a.start);
  });

  const chosen = [];
  let lastEnd = 0;
  for (const sp of spans) {
    if (sp.start >= lastEnd) {
      chosen.push(sp);
      lastEnd = sp.end;
    }
  }
  return chosen;
}
