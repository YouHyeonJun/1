/* =========================================================================
   엔진 · UI 렌더링 · 이벤트 컨트롤러
   (사전 및 설정값은 ./data.js에서 먼저 로드됨)
========================================================================= */
const REGEX_PROTEIN_ENTRIES = PROTEIN_DB.filter(entry => entry.regex);

const UI_STYLE = {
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

function getVerdictSolidCls(verdict, isHighSugarLowProtein = false) {
  if (verdict === '추천') return isHighSugarLowProtein ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white';
  if (verdict === '무난') return 'bg-amber-500 text-white';
  if (verdict === '고려') return 'bg-rose-600 text-white';
  return 'bg-slate-200 text-slate-600';
}

function getProteinFlagSummaries(proteinRes) {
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

/* =========================================================================
   1. Step 1: 전처리(괄호 깊이 0 기준 알레르기 절단·마스킹) & 괄호 스택 파서
========================================================================= */
const BRACKET_PAIRS = { '(': ')', '[': ']', '{': '}' };
const OPEN_BRACKETS = new Set(Object.keys(BRACKET_PAIRS));
const CLOSE_BRACKETS = new Set(Object.values(BRACKET_PAIRS));
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function buildKeywordRegex(kw, flags = 'gi') {
  const isAscii = /^[A-Za-z0-9\-\s]+$/.test(kw);
  return isAscii
    ? new RegExp(`(?<![A-Za-z])${escapeRegExp(kw)}(?![A-Za-z])`, flags)
    : new RegExp(escapeRegExp(kw), flags);
}

/**
 * 공용 전처리 함수:
 * 괄호 깊이 depth === 0인 최상위 위치에서만 알레르기·제조시설 안내 문구를 절단하여
 * 괄호 내 '(WPI90, 우유 함유)' 및 복합어 '유청단백함유분말'이 잘리지 않도록 보존
 */
function preprocessRawText(raw) {
  const text = String(raw || '');
  // 각 인덱스별 괄호 깊이 계산
  const depths = new Array(text.length).fill(0);
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (OPEN_BRACKETS.has(ch)) {
      depth++;
      depths[i] = depth;
    } else if (CLOSE_BRACKETS.has(ch)) {
      depths[i] = depth;
      depth = Math.max(0, depth - 1);
    } else {
      depths[i] = depth;
    }
  }

  let splitIndex = text.length;
  for (const re of TRUNCATION_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (depths[m.index] === 0 && m.index < splitIndex) {
        splitIndex = m.index;
        break;
      }
    }
  }

  return {
    activeText: text.slice(0, splitIndex),
    truncatedText: text.slice(splitIndex),
    splitIndex
  };
}

function applyMasking(text, keywords, patterns = []) {
  let masked = text;
  const found = [];
  const foundSet = new Set();
  const sorted = [...keywords].sort((a, b) => b.length - a.length);
  for (const kw of sorted) {
    const re = buildKeywordRegex(kw, 'gi');
    if (re.test(masked)) {
      if (!foundSet.has(kw)) {
        foundSet.add(kw);
        found.push(kw);
      }
      masked = masked.replace(re, ' ');
    }
  }
  for (const pat of patterns) {
    const re = new RegExp(pat.source, pat.flags.includes('g') ? pat.flags : `${pat.flags}g`);
    masked = masked.replace(re, match => {
      const cleaned = match.trim();
      if (cleaned && !foundSet.has(cleaned)) {
        foundSet.add(cleaned);
        found.push(cleaned);
      }
      return ' ';
    });
  }
  return { maskedText: masked, maskedFound: found };
}

/**
 * 괄호 스택 파서: 중첩·미닫힘 괄호를 안전하게 처리하여 최상위 콤마 블록 분리
 */
function splitTopLevelBlocks(text) {
  const blocks = [];
  const stack = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (BRACKET_PAIRS[ch]) {
      stack.push(BRACKET_PAIRS[ch]);
    } else if (CLOSE_BRACKETS.has(ch)) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s] === ch) {
          stack.length = s;
          break;
        }
      }
    } else if ((ch === ',' || ch === '\n') && stack.length === 0) {
      const part = text.slice(start, i).trim();
      if (part) blocks.push(part);
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail) blocks.push(tail);

  return blocks.map((raw, idx) => ({
    raw,
    pos1Based: idx + 1
  }));
}

/**
 * 다중 괄호 스택 추출기: 연속 괄호((...)(...), (...)[...]) 및 중첩·미닫힘 괄호 분리
 */
function extractTopLevelBrackets(blockText) {
  const stack = [];
  const bracketGroups = [];
  const outerChunks = [];
  let firstOpen = -1;
  let groupStart = -1;
  let outerStart = 0;

  for (let i = 0; i < blockText.length; i++) {
    const ch = blockText[i];
    if (BRACKET_PAIRS[ch]) {
      if (stack.length === 0) {
        if (firstOpen === -1) firstOpen = i;
        outerChunks.push(blockText.slice(outerStart, i));
        groupStart = i + 1;
      }
      stack.push(BRACKET_PAIRS[ch]);
    } else if (CLOSE_BRACKETS.has(ch) && stack.length > 0) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s] === ch) {
          stack.length = s;
          break;
        }
      }
      if (stack.length === 0 && groupStart !== -1) {
        const content = blockText.slice(groupStart, i).trim();
        if (content) bracketGroups.push(content);
        groupStart = -1;
        outerStart = i + 1;
      }
    }
  }

  if (stack.length > 0 && groupStart !== -1) {
    const content = blockText.slice(groupStart).trim();
    if (content) bracketGroups.push(content);
  } else {
    outerChunks.push(blockText.slice(outerStart));
  }

  const baseName = firstOpen === -1 ? blockText.trim() : blockText.slice(0, firstOpen).trim();
  const outerText = outerChunks.join(' ').trim();

  return {
    baseName,
    outerText,
    bracketGroups,
    hasBracket: bracketGroups.length > 0
  };
}

function extractExplicitPercent(text) {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

/* =========================================================================
   2. Step 1~2: 공용 당류 비중첩 매처 & 단백질 매칭 함수
========================================================================= */
const SORTED_SUGAR_CANDIDATES = SUGAR_DB
  .flatMap(entry => entry.aliases.map(alias => ({ alias, entry })))
  .sort((a, b) => b.alias.length - a.alias.length);

const SORTED_PROTEIN_CANDIDATES = PROTEIN_DB
  .flatMap(entry => entry.aliases.map(alias => ({ alias, entry })))
  .sort((a, b) => b.alias.length - a.alias.length);

/**
 * 공용 비중첩 당류 매처:
 * analyzeSugars와 renderHighlightUI가 동일한 긴 별칭 우선·비중첩 결과를 공유
 * (예: 이소말토올리고당 검출 시 하위 '올리고당' 중복 카운트 차단)
 */
function findNonOverlappingSugarMatches(text) {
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

function matchProteinInText(text) {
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

function analyzeSugars(topBlocks) {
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

/* =========================================================================
   3. Step 3~5: 공용 계층 가중치 계산기 & 단백질 판독 엔진
========================================================================= */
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
 * 계층 공용 가중치 계산기 (최상위 블록 & 블랜드 괄호 내부 공용)
 */
function computeTierWeights(slots, budget, decay, limitTop3ProteinsOnly = false) {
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

  // Case 1: 모든 슬롯에 %가 명시된 경우
  if (explicitIndices.length === n) {
    const scale = sumExplicit > budget ? budget / sumExplicit : 1;
    return slots.map(s => s.explicitPct * scale);
  }

  // Case 2: %가 하나도 없는 순수 순서 감쇠 모드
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

  // Case 3: 일부만 %가 명시된 경우 (partial_percent)
  const remaining = Math.max(0, budget - sumExplicit);
  const unlabeledIndices = [];
  slots.forEach((s, i) => {
    if (typeof s.explicitPct === 'number' && !isNaN(s.explicitPct)) {
      weights[i] = s.explicitPct;
    } else {
      unlabeledIndices.push(i);
    }
  });

  // 실제 슬롯 순번(idx) 기준 감쇠 배분
  const rawUnlabeled = unlabeledIndices.map(idx => Math.pow(decay, idx));
  const rawUnlabeledSum = rawUnlabeled.reduce((a, b) => a + b, 0);
  unlabeledIndices.forEach((idx, k) => {
    weights[idx] = rawUnlabeledSum > 0 ? remaining * (rawUnlabeled[k] / rawUnlabeledSum) : 0;
  });

  // 좌 -> 우 상한 캡 (뒤 미표기 원료는 앞 원료보다 클 수 없음)
  for (let i = 1; i < n; i++) {
    if (typeof slots[i].explicitPct !== 'number' && weights[i] > weights[i - 1]) {
      weights[i] = weights[i - 1];
    }
  }

  // 우 -> 좌 하한 캡 (앞 미표기 원료는 뒤 원료보다 작을 수 없음)
  for (let i = n - 2; i >= 0; i--) {
    if (typeof slots[i].explicitPct !== 'number' && weights[i] < weights[i + 1]) {
      weights[i] = weights[i + 1];
    }
  }

  // 우 -> 좌 하한 캡으로 총합이 budget을 초과한 경우에만 여유 미표기 슬롯에서 차감 보정
  let total = weights.reduce((a, b) => a + b, 0);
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

/**
 * 블랜드 괄호 내부 원료들의 완제품 대비 절대 비중 산출
 */
function computeInnerBlendWeights(innerSlots, outerBlockWeight) {
  const explicitSlots = innerSlots.filter(s => typeof s.explicitPct === 'number' && !isNaN(s.explicitPct));
  const explicitCount = explicitSlots.length;

  if (explicitCount === 0) {
    return computeTierWeights(innerSlots, outerBlockWeight, ANALYSIS_CONFIG.DECAY_RATE, true);
  }

  const sumInnerExplicit = explicitSlots.reduce((acc, s) => acc + s.explicitPct, 0);
  const allHavePct = explicitCount === innerSlots.length;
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

function analyzeProteins(topBlocks, sugarResult) {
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
          rawAllBlocks.push({
            type: 'single',
            isProtein: true,
            pos1Based: blk.pos1Based,
            explicitPct: outerPct,
            item: {
              entry: outerMatch,
              rawText: blk.raw,
              explicitPct: outerPct,
              pos1Based: blk.pos1Based,
              mergedCount: 1,
              mergedCanonicals: new Set([outerMatch.canonical])
            }
          });
          continue;
        }

        const concreteInnerSlots = allInnerSlots.filter(s => !s.isProtein || !s.entry.ambiguous);
        const hasConcreteProtein = concreteInnerSlots.some(s => s.isProtein);
        if (hasConcreteProtein) {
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

      if (outerMatch) {
        rawAllBlocks.push({
          type: 'single',
          isProtein: true,
          pos1Based: blk.pos1Based,
          explicitPct: outerPct,
          item: {
            entry: outerMatch,
            rawText: blk.raw,
            explicitPct: outerPct,
            pos1Based: blk.pos1Based,
            mergedCount: 1,
            mergedCanonicals: new Set([outerMatch.canonical])
          }
        });
      } else {
        rawAllBlocks.push({
          type: 'non_protein',
          isProtein: false,
          pos1Based: blk.pos1Based,
          explicitPct: outerPct
        });
      }
    } else if (outerMatch) {
      rawAllBlocks.push({
        type: 'single',
        isProtein: true,
        pos1Based: blk.pos1Based,
        explicitPct: outerPct,
        item: {
          entry: outerMatch,
          rawText: blk.raw,
          explicitPct: outerPct,
          pos1Based: blk.pos1Based,
          mergedCount: 1,
          mergedCanonicals: new Set([outerMatch.canonical])
        }
      });
    } else {
      rawAllBlocks.push({
        type: 'non_protein',
        isProtein: false,
        pos1Based: blk.pos1Based,
        explicitPct: outerPct
      });
    }
  }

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
      isDynamicRank5Promoted: false,
      unwrappedWrappers,
      isBlendProduct: false,
      firstProteinPos1Based: null
    };
  }

  proteinBlocks.forEach((blk, k) => {
    blk.k = k;
  });

  // 최상위 가중치 산정 (단백질 블록 기준 모드 판별, 안팎 0.2 감쇠 통일)
  const proteinExplicitCount = proteinBlocks.filter(b => b.explicitPct !== null).length;
  let weightMode = 'order';

  const { DECAY_RATE, TOP_BLOCK_LIMIT, BUDGET_PERCENT } = ANALYSIS_CONFIG;

  if (proteinExplicitCount === 0) {
    weightMode = 'order';
    const top3Sum = proteinBlocks
      .slice(0, TOP_BLOCK_LIMIT)
      .reduce((acc, _, k) => acc + Math.pow(DECAY_RATE, k), 0);
    consolidatedAllBlocks.forEach(blk => {
      if (!blk.isProtein) {
        blk.outerWeight = 0;
      } else {
        blk.outerWeight =
          blk.k < TOP_BLOCK_LIMIT && top3Sum > 0
            ? BUDGET_PERCENT * (Math.pow(DECAY_RATE, blk.k) / top3Sum)
            : 0;
      }
    });
  } else if (proteinExplicitCount === proteinBlocks.length) {
    weightMode = 'percent';
    const totalExplicit = proteinBlocks.reduce((acc, b) => acc + b.explicitPct, 0);
    const scale = totalExplicit > BUDGET_PERCENT ? BUDGET_PERCENT / totalExplicit : 1;
    consolidatedAllBlocks.forEach(blk => {
      blk.outerWeight = blk.isProtein ? blk.explicitPct * scale : 0;
    });
  } else {
    weightMode = 'partial_percent';
    const topWeights = computeTierWeights(consolidatedAllBlocks, BUDGET_PERCENT, DECAY_RATE, false);
    consolidatedAllBlocks.forEach((blk, idx) => {
      blk.outerWeight = topWeights[idx];
    });
  }

  // 블랜드 내부 전개 및 최종 단백질 항목 리스트 생성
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

  // Step 5-1: 완두 + 곡물 5위 동적 승격
  const { PEA_GRAIN_PROMOTION, LATE_RANK9_DAMPING, VERDICT_THRESHOLDS, FLAGS } = ANALYSIS_CONFIG;
  const peaItems = flatItems.filter(it => it.entry.tag === 'pea');
  const grainItems = flatItems.filter(it => it.entry.tag === 'grain');
  const qualifiesForPromotion = it =>
    it.k <= PEA_GRAIN_PROMOTION.MAX_BLOCK_INDEX ||
    (it.explicitPct !== null && it.explicitPct >= PEA_GRAIN_PROMOTION.MIN_EXPLICIT_PCT);
  const peaQualifies = peaItems.some(qualifiesForPromotion);
  const grainQualifies = grainItems.some(qualifiesForPromotion);
  let hasPeaGrainPromotion = false;

  if (peaQualifies && grainQualifies) {
    hasPeaGrainPromotion = true;
    [...peaItems, ...grainItems].forEach(it => {
      it.effectiveRank = PEA_GRAIN_PROMOTION.TARGET_RANK;
      it.isPromoted = true;
    });
  }

  // Step 5-2: 후반부 9위 감쇠 (순서 모드)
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

  // Step 5-3: 가중 평균 및 3단계 판정 + 9위 주원료(동률 포함) 강제 오버라이드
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

  // Step 5-4: 교차 플래그 산출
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
    items: flatItems,
    maskedFound: Array.from(maskedSet),
    weightedRank,
    verdict,
    weightMode,
    isRank9Override,
    isLowProteinPos,
    isHighSugarLowProtein,
    hasTopFreeAminoSpiking,
    hasPeaGrainPromotion,
    isDynamicRank5Promoted: hasPeaGrainPromotion,
    unwrappedWrappers,
    isBlendProduct,
    firstProteinPos1Based
  };
}

/* =========================================================================
   4. Step 6: UI 렌더링 (당류 · 단백질 · 원문 하이라이트 · 기준표)
========================================================================= */
function renderSugarUI(sugarRes, hasInput) {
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
    banner.className = 'rounded-2xl border p-4 bg-slate-50 border-slate-200';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200 text-slate-700 shrink-0';
    badge.textContent = '대기';
    title.textContent = '원재료명을 입력하면 당류 분석이 표시됩니다.';
    desc.textContent = '1그룹(당류 미표시 · 혈당 영향), 2그룹(당류 표시), 3그룹(대체감미료)으로 분류합니다.';
    maskedInfo.classList.add('hidden');
  } else if (c1 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-rose-50/70 border-rose-200';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-600 text-white shrink-0';
    badge.textContent = highGlycemicInTier1.length > 0 ? '숨은 혈당 주의' : '당류 미표시 주의';
    title.textContent = `1그룹 당류 미표시·혈당 영향 원료가 ${c1}종 검출되었습니다.`;
    desc.textContent = highGlycemicInTier1.length > 0
      ? `${highGlycemicInTier1.join(', ')} 등은 영양성분표 '당류(g)'에 표기되지 않아도 실제 혈당을 올릴 수 있어 주의가 필요합니다.`
      : "영양성분표 '당류(g)'에 집계되지 않는 당알코올·올리고당류입니다. 일반 설탕보다 완만하나 혈당·탄수화물 영향과 과량 섭취에 유의하세요.";
  } else if (c2 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-orange-50/70 border-orange-200';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-orange-600 text-white shrink-0';
    badge.textContent = '당류 표시 주의';
    title.textContent = `2그룹 당류 표시 원료가 ${c2}종 검출되었습니다.`;
    desc.textContent = "영양성분표 '당류(g)'에 직접 표기되는 정제당·시럽류가 포함되어 있습니다. 원재료 앞순위에 있을수록 함량이 높습니다.";
  } else if (c3 > 0) {
    banner.className = 'rounded-2xl border p-4 bg-emerald-50/70 border-emerald-200';
    badge.className = 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-600 text-white shrink-0';
    badge.textContent = '대체감미료 위주';
    title.textContent = `혈당 영향 당류 없이 3그룹 대체감미료(${c3}종)만 검출되었습니다.`;
    desc.textContent = '혈당 상승 영향이 거의 없는 감미료 위주로 배합된 제품입니다.';
  } else {
    banner.className = 'rounded-2xl border p-4 bg-slate-50 border-slate-200';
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

  const renderTierList = (tier, elId, chipClass) => {
    const container = document.getElementById(elId);
    const items = sugarRes.grouped[tier];
    if (!hasInput) {
      container.innerHTML = '<p class="text-xs text-slate-400">입력 대기 중</p>';
      return;
    }
    if (items.length === 0) {
      container.innerHTML = '<p class="text-xs text-slate-400">검출된 항목 없음</p>';
      return;
    }
    container.innerHTML = items
      .map(
        it => `
        <div class="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="text-xs font-bold text-slate-800">${escapeHTML(it.name)}</span>
          </div>
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${chipClass}">원재료 #${it.pos1Based}</span>
        </div>`
      )
      .join('');
  };

  renderTierList(1, 'sugarList1', 'bg-rose-100 text-rose-800');
  renderTierList(2, 'sugarList2', 'bg-orange-100 text-orange-800');
  renderTierList(3, 'sugarList3', 'bg-emerald-100 text-emerald-800');
}

function renderProteinUI(proteinRes, hasInput) {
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
    card.className = 'rounded-2xl border p-4 sm:p-5 bg-slate-50 border-slate-200 transition-all overflow-visible';
    gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-slate-200 text-slate-600 font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px]';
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
      listEl.innerHTML = '<p class="text-xs text-slate-400">원재료명을 입력하면 검출된 단백질 목록과 가중치 비중이 표시됩니다.</p>';
    } else {
      titleEl.textContent = '유효한 단백질 원재료가 검출되지 않았습니다.';
      descEl.textContent = `일반 식품 원료이거나 유당·유지방 위주의 원료(${PROTEIN_MASK_KEYWORDS.join(', ')} 등)만 포함되어 있습니다.`;
      listEl.innerHTML = '<p class="text-xs text-slate-400">검출된 단백질 원재료가 없습니다.</p>';
    }

    if (hasInput && proteinRes.maskedFound.length > 0) {
      maskedEl.textContent = `예외 마스킹(단백질 제외): ${proteinRes.maskedFound.join(', ')}`;
      maskedEl.classList.remove('hidden');
    } else {
      maskedEl.classList.add('hidden');
    }
    return;
  }

  rankBadge.textContent = `가중 평균: ${proteinRes.weightedRank.toFixed(2)}위`;
  rankBadge.classList.remove('hidden');

  const modeTextMap = {
    percent: '명시 함량(%) 기준',
    partial_percent: '일부 함량(%) + 단조 제한',
    order: '원재료 순서 가중치 기준'
  };
  modeBadge.textContent = modeTextMap[proteinRes.weightMode] || '순서 기준';
  modeBadge.classList.remove('hidden');

  if (proteinRes.isBlendProduct) {
    blendBadge.classList.remove('hidden');
  } else {
    blendBadge.classList.add('hidden');
  }

  const { VERDICT_THRESHOLDS, FLAGS, PEA_GRAIN_PROMOTION, LATE_RANK9_DAMPING } = ANALYSIS_CONFIG;
  const recMaxStr = VERDICT_THRESHOLDS.RECOMMEND_MAX.toFixed(2);
  const okMaxStr = VERDICT_THRESHOLDS.OK_MAX.toFixed(2);
  const verdict = proteinRes.verdict;
  gradeBadge.textContent = verdict;

  if (verdict === '추천') {
    if (proteinRes.isHighSugarLowProtein) {
      card.className = 'rounded-2xl border p-4 sm:p-5 bg-amber-50/70 border-amber-300 transition-all overflow-visible';
      gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-amber-500 text-white font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] shadow-sm';
      titleEl.textContent = '단백질 원료 질은 우수하나, 고당류·소량 배합 제품입니다.';
      descEl.textContent = `배합된 단백질 자체의 근합성 효율은 높지만(${recMaxStr}위 이하), 앞순위가 당류로 채워진 간식류 특성에 유의하세요.`;
    } else {
      card.className = 'rounded-2xl border p-4 sm:p-5 bg-emerald-50/70 border-emerald-200 transition-all overflow-visible';
      gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] shadow-sm';
      titleEl.textContent = '근합성 효율이 우수한 완전 단백질 중심 배합입니다.';
      descEl.textContent = `필수아미노산(EAA) 균형과 류신 밀도가 높은 상위권 단백질 원료가 주를 이룹니다(가중 평균 ${recMaxStr}위 이하).`;
    }
  } else if (verdict === '무난') {
    if (proteinRes.isHighSugarLowProtein) {
      card.className = 'rounded-2xl border p-4 sm:p-5 bg-amber-50/70 border-amber-300 transition-all overflow-visible';
      gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-amber-500 text-white font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] shadow-sm';
      titleEl.textContent = '단백질 원료는 무난하나, 고당류·소량 배합 제품입니다.';
      descEl.textContent = '단백질 품질은 실용적인 수준이나 앞순위 고혈당 당류 비중이 높아 보충제 대용으로는 적합하지 않습니다.';
    } else {
      card.className = 'rounded-2xl border p-4 sm:p-5 bg-amber-50/50 border-amber-200 transition-all overflow-visible';
      gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-amber-500 text-white font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] shadow-sm';
      titleEl.textContent = '일상적인 단백질 보충에 무난한 배합입니다.';
      descEl.textContent = `대두단백이나 상호 보완 식물성·혼합 배합으로 필수아미노산 균형을 갖춘 수준입니다(가중 평균 ${recMaxStr}위 초과 ~ ${okMaxStr}위 이하).`;
    }
  } else {
    card.className = 'rounded-2xl border p-4 sm:p-5 bg-rose-50/70 border-rose-200 transition-all overflow-visible';
    gradeBadge.className = 'px-3.5 py-2.5 rounded-xl bg-rose-600 text-white font-extrabold text-base sm:text-lg shrink-0 text-center min-w-[72px] shadow-sm';
    titleEl.textContent = proteinRes.isRank9Override
      ? `주원료에 근합성 효율이 극히 낮은 ${LATE_RANK9_DAMPING.TARGET_RANK}위 원료가 포함되어 재검토가 필요합니다.`
      : '근합성 효율이 낮거나 제한 아미노산 한계가 있는 배합입니다.';
    descEl.textContent = `단독 비완전 식물성 원료, 글루텐, 저순도 유청분말 또는 콜라겐·유리아미노산 비중이 높습니다(가중 평균 ${okMaxStr}위 초과).`;
  }

  if (proteinRes.maskedFound.length > 0) {
    maskedEl.textContent = `예외 마스킹(단백질 제외): ${proteinRes.maskedFound.join(', ')}`;
    maskedEl.classList.remove('hidden');
  } else {
    maskedEl.classList.add('hidden');
  }

  const alerts = [];
  if (proteinRes.isRank9Override) {
    alerts.push({
      tone: 'bg-rose-50 border-rose-200 text-rose-900',
      title: '9위 주원료(동률 포함) 강제 하향 적용',
      body: '가중 평균 점수와 무관하게 가장 큰 비중을 차지하는 주원료가 9위(콜라겐·젤라틴·유리아미노산)이므로 최종 등급이 고려로 판정되었습니다.'
    });
  }
  if (proteinRes.isHighSugarLowProtein) {
    alerts.push({
      tone: 'bg-amber-50 border-amber-300 text-amber-950',
      title: `고당류 주원료 + 저함량 단백질 교차 주의 (첫 단백질 #${proteinRes.firstProteinPos1Based})`,
      body: `상위 ${FLAGS.HIGH_SUGAR_TOP_POS}개 원재료에 혈당 영향 당류(1·2그룹)가 포함되고, 첫 단백질 원료가 ${proteinRes.firstProteinPos1Based}번째에 배치되어 있습니다. 단백질 원료 질과 별개로 실제 단백질 함량 대비 당류 비중을 확인하세요.`
    });
  } else if (proteinRes.isLowProteinPos) {
    alerts.push({
      tone: 'bg-amber-50 border-amber-200 text-amber-900',
      title: `배합 비중 낮음 주의 (첫 단백질 #${proteinRes.firstProteinPos1Based})`,
      body: `첫 번째 단백질 원료가 전체 원재료 ${proteinRes.firstProteinPos1Based}번째 이후에 등장하므로 일반 원료 대비 실제 단백질 투입 비율이 낮을 수 있습니다.`
    });
  }
  if (proteinRes.hasPeaGrainPromotion) {
    alerts.push({
      tone: 'bg-blue-50 border-blue-200 text-blue-900',
      title: `완두 + 곡물(쌀·귀리) 아미노산 상호 보완 → ${PEA_GRAIN_PROMOTION.TARGET_RANK}위 동적 승격 적용`,
      body: `라이신이 풍부한 완두단백(6위)과 메티오닌이 풍부한 곡물단백(7위)이 상위권에 함께 배합되어 필수아미노산 한계가 보완되므로 유효 순위 ${PEA_GRAIN_PROMOTION.TARGET_RANK}위로 상향 계산되었습니다.`
    });
  }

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
  listEl.innerHTML = proteinRes.items
    .map(it => {
      const r = it.effectiveRank;
      let rankBadgeCls = 'bg-rose-100 text-rose-800 border-rose-200';
      if (r <= 3) rankBadgeCls = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      else if (r <= 5) rankBadgeCls = 'bg-blue-100 text-blue-800 border-blue-200';
      else if (r <= 8) rankBadgeCls = 'bg-amber-100 text-amber-800 border-amber-200';

      const sharePct = totalWeight > 0 && it.weight > 0 ? ((it.weight / totalWeight) * 100).toFixed(1) : '0.0';
      const tags = [];
      if (it.mergedCount > 1) {
        tags.push(`<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">동일 계열 통합 (${it.mergedCount}건)</span>`);
      }
      if (it.isPromoted) {
        tags.push(`<span class="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">보완 조합 ${PEA_GRAIN_PROMOTION.TARGET_RANK}위 승격</span>`);
      }
      if (it.isLateDamped) {
        tags.push(`<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 font-semibold">후반부 감쇠(×${LATE_RANK9_DAMPING.MULTIPLIER})</span>`);
      }
      if (it.entry.uiTag) {
        tags.push(`<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">${escapeHTML(it.entry.uiTag)}</span>`);
      }

      return `
        <div class="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${it.weight <= 0 ? 'opacity-60 bg-slate-50' : 'bg-white'}">
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded-md text-xs font-extrabold border ${rankBadgeCls}">${r}위</span>
              <span class="text-sm font-bold text-slate-900">${escapeHTML(it.entry.canonical)}</span>
              <span class="text-[11px] text-slate-400">원재료 #${it.pos1Based}${it.isBlendMember ? ` · 괄호 #${it.innerPos1Based}` : ''}</span>
              ${tags.join('')}
            </div>
            <p class="text-xs text-slate-500 truncate" title="${escapeHTML(it.rawText)}">표기: ${escapeHTML(it.rawText)}</p>
          </div>
          <div class="shrink-0 text-left sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
            <div class="text-xs font-extrabold text-slate-900">반영 비중 ${sharePct}%</div>
            <div class="text-[11px] text-slate-500">${escapeHTML(it.weightLabel)}</div>
          </div>
        </div>`;
    })
    .join('');

  if (proteinRes.hasTopFreeAminoSpiking) {
    spikingBox.classList.remove('hidden');
  } else {
    spikingBox.classList.add('hidden');
  }
}

/**
 * 원문 하이라이트 분석 렌더러 (공용 전처리·마스킹·비중첩 당류 매처·5위 승격·9B 강조 연동)
 */
function renderHighlightUI(rawText, prep, sugarRes, proteinRes) {
  const outputEl = document.getElementById('highlightOutput');
  if (!rawText || !rawText.trim()) {
    outputEl.innerHTML = '<span class="text-slate-400 text-xs">원재료명을 입력하면 원문 하이라이트 분석 결과가 표시됩니다.</span>';
    return;
  }

  const active = prep.activeText;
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

  // Priority 1: 당류 예외 마스킹 원료 (저항성*전분 등)
  const sortedSugarMasks = [...SUGAR_MASK_KEYWORDS].sort((a, b) => b.length - a.length);
  for (const kw of sortedSugarMasks) {
    addRegexMatches(
      buildKeywordRegex(kw, 'gi'),
      1,
      UI_STYLE.MASK_HIGHLIGHT,
      '당류 예외 마스킹 원료 (판독 제외)'
    );
  }
  for (const pat of SUGAR_MASK_PATTERNS) {
    addRegexMatches(
      new RegExp(pat.source, 'gi'),
      1,
      UI_STYLE.MASK_HIGHLIGHT,
      '당류 예외 마스킹 원료 (판독 제외)'
    );
  }

  // Priority 2A: 당류 1~3그룹 (공용 비중첩 매처 사용)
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

  // Priority 3: 단백질 예외 마스킹 원료 (당류 2그룹인 탈지·전지분유는 당류 하이라이트 우선, 단백질 매칭보다는 우선)
  const sortedProteinMasks = [...PROTEIN_MASK_KEYWORDS].sort((a, b) => b.length - a.length);
  for (const kw of sortedProteinMasks) {
    addRegexMatches(
      buildKeywordRegex(kw, 'gi'),
      3,
      UI_STYLE.MASK_HIGHLIGHT,
      '단백질 예외 마스킹 원료 (단백질 판독 제외)'
    );
  }
  for (const pat of PROTEIN_MASK_PATTERNS) {
    addRegexMatches(
      new RegExp(pat.source, 'gi'),
      3,
      UI_STYLE.MASK_HIGHLIGHT,
      '단백질 예외 마스킹 원료 (단백질 판독 제외)'
    );
  }

  // Priority 4: 단백질 1~9순위 (단백질 예외 마스킹보다 후순위)
  for (const { alias, entry } of SORTED_PROTEIN_CANDIDATES) {
    if (entry.ambiguous && proteinRes.unwrappedWrappers && proteinRes.unwrappedWrappers.has(entry.canonical)) {
      continue;
    }

    const isPromoted = proteinRes.hasPeaGrainPromotion && (entry.tag === 'pea' || entry.tag === 'grain');
    const effRank = isPromoted ? 5 : entry.rank;

    let cls = 'px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 font-semibold mx-0.5';
    if (effRank <= 3) {
      cls = 'px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold mx-0.5';
    } else if (effRank <= 5) {
      cls = 'px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300 font-semibold mx-0.5';
    } else if (effRank <= 8) {
      cls = 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-semibold mx-0.5';
    } else if (entry.subType === '9B') {
      cls += ' underline decoration-dashed decoration-rose-600 underline-offset-2';
    }

    const label = isPromoted
      ? `단백질 5위 승격 (원래 ${entry.rank}위) · ${entry.canonical}`
      : `단백질 ${effRank}위 · ${entry.canonical}${entry.subType === '9B' ? ' (유리아미노산 스파이킹 주의)' : ''}`;
    addRegexMatches(buildKeywordRegex(alias, 'gi'), 4, cls, label);
  }

  // 영문 9B 변형 추가 매칭 (PROTEIN_DB regex 항목에서 자동 생성)
  for (const entry of REGEX_PROTEIN_ENTRIES) {
    addRegexMatches(
      new RegExp(entry.regex.source, 'gi'),
      4,
      'px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-300 font-semibold underline decoration-dashed decoration-rose-600 underline-offset-2 mx-0.5',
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
    html += `<span class="text-slate-400 line-through ml-1" title="파싱에서 자동 제외된 알레르기·주의 문구">${escapeHTML(prep.truncatedText)}</span>`;
  }

  outputEl.innerHTML = html;
}

/* =========================================================================
   5. 하단 분류 기준표 렌더링 (단백질·당류 탭 SSOT 동적 생성)
========================================================================= */
function formatDecayRatioText(decayRate, limit) {
  const weights = Array.from({ length: limit }, (_, idx) => Math.pow(decayRate, idx));
  const sum = weights.reduce((acc, w) => acc + w, 0);
  return weights.map(w => `${((w / sum) * 100).toFixed(1)}%`).join(' : ');
}

function formatProteinRefItems(rank) {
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
let activeRefTab = 'sugar';
let lastSugarRes = null;
let lastProteinRes = null;
let refreshSugarRefExplorer = null;
let activeAppMode = 'single';
let lastCalcSnapshot = null;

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

function setRefTab(tab) {
  activeRefTab = tab;
  const btnP = document.getElementById('refTabProtein');
  const btnS = document.getElementById('refTabSugar');
  const body = document.getElementById('referenceBody');

  if (btnP) btnP.setAttribute('aria-selected', tab === 'protein' ? 'true' : 'false');
  if (btnS) btnS.setAttribute('aria-selected', tab === 'sugar' ? 'true' : 'false');
  if (body) body.setAttribute('aria-labelledby', tab === 'protein' ? 'refTabProtein' : 'refTabSugar');

  if (tab === 'protein') {
    refreshSugarRefExplorer = null;
    btnP.className = UI_STYLE.REF_TAB_ACTIVE;
    btnS.className = UI_STYLE.REF_TAB_INACTIVE;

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
          <td class="py-2.5 px-3 font-extrabold text-slate-900 whitespace-nowrap">${r.rank}위</td>
          <td class="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">${escapeHTML(r.group)}</td>
          <td class="py-2.5 px-3 text-slate-700">${escapeHTML(r.items)}</td>
          <td class="py-2.5 px-3 text-slate-500">${escapeHTML(r.note)}</td>
        </tr>`
      )
      .join('');

    const proteinCardsHtml = proteinRows
      .map(
        r => `
        <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
          <div class="flex items-center gap-2 flex-wrap pb-2 border-b border-slate-100">
            <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white font-extrabold">${r.rank}위</span>
            <span class="font-bold text-slate-900 text-sm">${escapeHTML(r.group)}</span>
          </div>
          <div class="space-y-1">
            <div class="text-[11px] font-bold text-slate-400">대표 원재료명</div>
            <p class="text-slate-700 leading-relaxed break-keep">${escapeHTML(r.items)}</p>
          </div>
          <div class="space-y-1 pt-1">
            <div class="text-[11px] font-bold text-slate-400">영양·생리학적 평가 기준</div>
            <p class="text-slate-500 leading-relaxed break-keep">${escapeHTML(r.note)}</p>
          </div>
        </div>`
      )
      .join('');

    body.innerHTML = `
      <div class="space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div class="font-extrabold text-emerald-900 text-sm">추천 · 가중 평균 ${recMaxStr}위 이하</div>
            <p class="text-emerald-800 mt-1 leading-relaxed">1~3위 완전 단백질 위주 배합. 대두(4위) 주원료 제품은 유청 등이 최소 20% 이상 확실히 뒷받침될 때만 진입합니다.</p>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div class="font-extrabold text-amber-900 text-sm">무난 · ${recMaxStr}위 초과 ~ ${okMaxStr}위 이하</div>
            <p class="text-amber-800 mt-1 leading-relaxed">대두단백(4위) 중심이거나 완두+곡물 보완 조합(${PEA_GRAIN_PROMOTION.TARGET_RANK}위)으로 일상적인 단백질 보충에 무리가 없는 구간입니다.</p>
          </div>
          <div class="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
            <div class="font-extrabold text-rose-900 text-sm">고려 · ${okMaxStr}위 초과 (또는 ${LATE_RANK9_DAMPING.TARGET_RANK}위 주원료)</div>
            <p class="text-rose-800 mt-1 leading-relaxed">단독 비완전 식물성 단백(6~7위), 유청분말(8위), 콜라겐·유리아미노산(${LATE_RANK9_DAMPING.TARGET_RANK}위) 비중이 높은 배합입니다.</p>
          </div>
        </div>

        <!-- Desktop Table -->
        <div class="hidden md:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table class="w-full text-left text-xs border-collapse">
            <thead class="bg-slate-100 text-slate-700 border-b border-slate-200">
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

        <!-- Mobile Stacked Cards -->
        <div class="space-y-3 md:hidden">
          ${proteinCardsHtml}
        </div>

        <div class="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600 space-y-1.5 leading-relaxed">
          <div class="font-bold text-slate-900">핵심 판독 알고리즘 요약</div>
          <p>1. <strong>안팎 동일 보수적 감쇠 (상위 ${TOP_BLOCK_LIMIT}개)</strong>: 바깥 블록(<code>${DECAY_RATE}^k</code>)과 블랜드 괄호 내부(<code>${DECAY_RATE}^m</code>) 모두 상위 ${TOP_BLOCK_LIMIT}개까지만 보수적 비중(약 ${decayRatioText})을 부여하며 ${TOP_BLOCK_LIMIT + 1}번째부터는 0으로 제외합니다.</p>
          <p>2. <strong>원재료 쪼개기(Ingredient Splitting) 통합</strong>: 동일 계층 내 동일 대표명 또는 인접 동일 순위 원료는 최초 등장 슬롯 1개로 병합해 슬롯 왜곡을 방지합니다.</p>
          <p>3. <strong>${LATE_RANK9_DAMPING.TARGET_RANK}위 주원료 오버라이드 &amp; 후반부 감쇠</strong>: 최대 비중 주원료(동률 포함)가 ${LATE_RANK9_DAMPING.TARGET_RANK}위이면 점수와 무관하게 <strong>고려</strong>로 판정하며, 순서 모드에서 ${LATE_RANK9_DAMPING.MIN_POS_1BASED}번째 이후 미량 첨가된 ${LATE_RANK9_DAMPING.TARGET_RANK}위는 <code>×${LATE_RANK9_DAMPING.MULTIPLIER}</code> 감쇠합니다.</p>
          <p>4. <strong>고당류 교차 주의 &amp; 예외 마스킹</strong>: 상위 ${FLAGS.HIGH_SUGAR_TOP_POS}개 내 혈당 영향 당류(1·2그룹) + 첫 단백질 ${FLAGS.LOW_PROTEIN_MIN_POS}번째 이후 배합은 앰버 톤으로 교차 경고하며, <code>${escapeHTML(proteinMaskText)}</code>은(는) 판독에서 제외합니다.</p>
        </div>
      </div>`;
  } else {
    btnS.className = UI_STYLE.REF_TAB_ACTIVE;
    btnP.className = UI_STYLE.REF_TAB_INACTIVE;

    const maskChipsHtml = SUGAR_MASK_KEYWORDS
      .map(k => `<code>${escapeHTML(k)}</code>`)
      .join(', ');

    body.innerHTML = `
      <div class="space-y-4">
        <div class="rounded-xl bg-slate-900 text-slate-100 border border-slate-700 p-4 text-xs leading-relaxed space-y-1">
          <div class="font-bold text-amber-300">왜 영양성분표 '당류 0g · 저당' 제품도 원재료명을 확인해야 할까요?</div>
          <p class="text-slate-300">
            식약처 영양성분표의 <strong class="text-white">당류(g)</strong>는 단당류·이당류만 집계합니다.
            따라서 다당류(<strong class="text-white">말토덱스트린</strong>), 당알코올(<strong class="text-white">말티톨·소르비톨·폴리글리시톨시럽</strong>), 올리고당(<strong class="text-white">이소말토올리고당</strong>)은 법적으로 당류 표기에서 제외되어 '당류 0g' 제품에도 숨어 있을 수 있으며, 실제로는 혈당을 올릴 수 있습니다.
          </p>
        </div>

        <!-- 기준표 실시간 검색바 -->
        <div class="rounded-xl border border-slate-200 bg-white p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div class="relative flex-1">
            <input
              type="text"
              id="sugarRefSearchInput"
              placeholder="공식명 또는 라벨 이명 검색 (예: 폴리글리시톨액, IMO, 환원물엿)"
              class="w-full rounded-lg border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 pl-3 pr-8 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 transition"
            />
            <button
              type="button"
              id="sugarRefSearchClear"
              class="hidden absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold px-1.5 py-0.5 rounded"
              aria-label="검색어 지우기"
            >✕</button>
          </div>
          <div class="flex items-center justify-between sm:justify-end gap-2 text-xs shrink-0">
            <span class="text-slate-400">칩을 누르면 이명·주의사항이 펼쳐집니다</span>
            <span id="sugarRefMatchCount" class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">총 ${SUGAR_DB.length}종</span>
          </div>
        </div>

        <!-- 그룹별 공식명 칩 + 클릭 상세 영역 -->
        <div id="sugarRefGroupsContainer" class="space-y-3"></div>

        <div class="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600 leading-relaxed">
          <strong class="text-slate-900">당류 예외 마스킹 안내:</strong> ${maskChipsHtml}은(는) 이름 유사성으로 인한 오탐을 막기 위해 당류 판독에서 자동 제외됩니다.
        </div>
      </div>`;

    setupSugarRefExplorer();
  }
}

function setupSugarRefExplorer() {
  const container = document.getElementById('sugarRefGroupsContainer');
  const searchInput = document.getElementById('sugarRefSearchInput');
  const clearBtn = document.getElementById('sugarRefSearchClear');
  const countEl = document.getElementById('sugarRefMatchCount');
  if (!container) return;

  const tierChipStyles = {
    1: {
      base: 'bg-rose-50/80 text-rose-900 border-rose-200 hover:bg-rose-100',
      active: 'bg-rose-600 text-white border-rose-600 shadow-sm'
    },
    2: {
      base: 'bg-orange-50/80 text-orange-900 border-orange-200 hover:bg-orange-100',
      active: 'bg-orange-600 text-white border-orange-600 shadow-sm'
    },
    3: {
      base: 'bg-emerald-50/80 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
      active: 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
    }
  };

  const selectedByTier = getDefaultSelectedSugarByTier(lastSugarRes);
  const userTouchedTiers = new Set();

  const renderGroups = (rawQuery = '') => {
    const query = rawQuery.trim().toLowerCase();
    const indexed = SUGAR_DB.map((entry, idx) => ({ entry, idx }));
    const filtered = query
      ? indexed.filter(({ entry }) => {
          const inName = entry.name.toLowerCase().includes(query);
          const inAliases = entry.aliases.some(a => a.toLowerCase().includes(query));
          const inNote = (entry.parsingNote || '').toLowerCase().includes(query);
          return inName || inAliases || inNote;
        })
      : indexed;

    if (countEl) {
      countEl.textContent = query ? `검색 ${filtered.length}종` : `총 ${SUGAR_DB.length}종`;
    }
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !query);
    }

    const html = [1, 2, 3]
      .map(tier => {
        const meta = SUGAR_TIER_META[tier];
        const tierItems = filtered.filter(item => item.entry.tier === tier);
        const styles = tierChipStyles[tier];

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
          : '<p class="text-xs text-slate-400">일치하는 원재료가 없습니다.</p>';

        const selectedInTier = tierItems.find(item => item.idx === activeIdx);
        let detailHtml = '';
        if (selectedInTier) {
          const { entry } = selectedInTier;
          const isDetectedFirst = Boolean(
            lastSugarRes &&
            lastSugarRes.grouped[tier] &&
            lastSugarRes.grouped[tier].some(item => item.name === entry.name)
          );
          const detectedBadge = isDetectedFirst
            ? '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">현재 판독 검출</span>'
            : '';
          const aliasBadges = entry.aliases
            .map(a => `<span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px]">${escapeHTML(a)}</span>`)
            .join('');
          const noteHtml = entry.parsingNote
            ? `<div class="pt-2 border-t border-slate-200/80 text-xs text-slate-600 leading-relaxed"><span class="font-bold text-slate-800">파싱·판독 참고:</span> ${escapeHTML(entry.parsingNote)}</div>`
            : '';
          detailHtml = `
            <div class="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-extrabold text-slate-900">${escapeHTML(entry.name)}</span>
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700">식약처 공식명</span>
                  ${detectedBadge}
                </div>
                <button
                  type="button"
                  data-sugar-close-tier="${tier}"
                  class="text-xs font-bold text-slate-400 hover:text-slate-700 px-1.5 py-0.5 rounded"
                  aria-label="상세 닫기"
                >닫기 ✕</button>
              </div>
              <div class="space-y-1.5">
                <div class="text-[11px] font-bold text-slate-500">실제 라벨 표기 및 이명 (${entry.aliases.length}개)</div>
                <div class="flex flex-wrap gap-1.5">${aliasBadges}</div>
              </div>
              ${noteHtml}
            </div>`;
        }

        return `
          <div class="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-slate-100">
              <span class="font-extrabold text-sm ${meta.refTextCls}">${escapeHTML(meta.label)}</span>
              <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${tierItems.length}종</span>
            </div>
            <p class="text-xs text-slate-500 leading-relaxed break-keep">${escapeHTML(meta.desc)}</p>
            <div class="flex flex-wrap gap-1.5 pt-0.5">${chipsHtml}</div>
            ${detailHtml}
          </div>`;
      })
      .join('');

    container.innerHTML = html;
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

  refreshSugarRefExplorer = () => {
    const defaults = getDefaultSelectedSugarByTier(lastSugarRes);
    [1, 2, 3].forEach(tier => {
      if (!userTouchedTiers.has(tier)) {
        selectedByTier[tier] = defaults[tier];
      }
    });
    renderGroups(searchInput ? searchInput.value : '');
  };

  renderGroups('');
}

/* =========================================================================
   6. 이벤트 바인딩 & 실행 컨트롤러
========================================================================= */
let toastTimer = null;
let inputDebounceTimer = null;

function cancelPendingInputAnalysis() {
  if (inputDebounceTimer) {
    clearTimeout(inputDebounceTimer);
    inputDebounceTimer = null;
  }
}
function showToast(msg) {
  const box = document.getElementById('toastBox');
  const text = document.getElementById('toastMessage');
  text.textContent = msg;
  box.classList.remove('opacity-0');
  box.classList.add('opacity-100');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.classList.remove('opacity-100');
    box.classList.add('opacity-0');
  }, ANALYSIS_CONFIG.TOAST_DURATION_MS);
}

function scrollToReference() {
  const el = document.getElementById('referenceSection');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function runAnalysisFromInput(showFeedback) {
  cancelPendingInputAnalysis();
  const raw = document.getElementById('ingredientInput').value;
  const hasInput = raw.trim().length > 0;
  const prep = preprocessRawText(raw);

  const noticeBox = document.getElementById('truncatedNoticeBox');
  if (hasInput && prep.truncatedText.trim().length > 0) {
    noticeBox.textContent = `알레르기·제조시설 안내 문구 자동 제외됨: ${prep.truncatedText.trim()}`;
    noticeBox.classList.remove('hidden');
  } else {
    noticeBox.classList.add('hidden');
  }

  const topBlocks = hasInput ? splitTopLevelBlocks(prep.activeText) : [];
  const sugarRes = analyzeSugars(topBlocks);
  const proteinRes = analyzeProteins(topBlocks, sugarRes);
  lastSugarRes = hasInput ? sugarRes : null;
  lastProteinRes = hasInput ? proteinRes : null;

  renderSugarUI(sugarRes, hasInput);
  renderProteinUI(proteinRes, hasInput);
  renderHighlightUI(raw, prep, sugarRes, proteinRes);

  if (activeRefTab === 'sugar' && typeof refreshSugarRefExplorer === 'function') {
    refreshSugarRefExplorer();
  }

  if (showFeedback) {
    if (hasInput) {
      saveHistoryEntry(raw, sugarRes, proteinRes);
      showToast('원재료명 정밀 판독 및 최근 기록 저장이 완료되었습니다.');
    } else {
      showToast('분석할 원재료명을 먼저 입력해주세요.');
    }
  }
}

function renderSampleButtons() {
  const container = document.getElementById('samplePresetContainer');
  if (!container) return;
  container.innerHTML = SAMPLE_PRESETS
    .map(
      sample =>
        `<button type="button" data-sample-id="${sample.id}" class="text-xs font-semibold px-3 py-1.5 rounded-xl ${sample.btnClass} transition">${escapeHTML(sample.label)}</button>`
    )
    .join('');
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
    if (!e.target.closest('.tooltip-group')) {
      closeAll();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeAll();
    }
  });
}

function setupEventListeners() {
  const input = document.getElementById('ingredientInput');
  if (input) {
    input.addEventListener('input', () => {
      cancelPendingInputAnalysis();
      inputDebounceTimer = setTimeout(() => {
        inputDebounceTimer = null;
        runAnalysisFromInput(false);
      }, ANALYSIS_CONFIG.INPUT_DEBOUNCE_MS || 180);
    });
  }

  const scrollBtn = document.getElementById('scrollToRefBtn');
  if (scrollBtn) {
    scrollBtn.addEventListener('click', scrollToReference);
  }

  const clearBtn = document.getElementById('clearInputBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', clearInput);
  }

  const runBtn = document.getElementById('runAnalysisBtn');
  if (runBtn) {
    runBtn.addEventListener('click', () => runAnalysisFromInput(true));
  }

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
}

function syncConfigTooltips() {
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


/* =========================================================================
   7. 클라이언트 확장 기능 (결과 복사 · URL 공유 · localStorage 기록 · A vs B 비교 · 단가 계산기)
========================================================================= */
const HISTORY_STORAGE_KEY = 'ingredient_analyzer_history_v1';
const HISTORY_MAX_ITEMS = 8;

async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

function buildAnalysisSummaryText(raw, sugarRes, proteinRes, memo = '') {
  const header = memo.trim()
    ? `[원재료 정밀 판독] ${memo.trim()}`
    : '[원재료 정밀 판독 결과]';

  const protLine = proteinRes && proteinRes.items.length > 0
    ? `• 단백질: ${proteinRes.verdict} (가중 평균 ${proteinRes.weightedRank.toFixed(2)}위) — ${proteinRes.items.slice(0, 3).map(i => `${i.entry.canonical}(${i.effectiveRank}위)`).join(', ')}`
    : '• 단백질: 검출된 유효 단백질 원료 없음';

  const s1 = sugarRes ? sugarRes.grouped[1].map(i => i.name) : [];
  const s2 = sugarRes ? sugarRes.grouped[2].map(i => i.name) : [];
  const s3 = sugarRes ? sugarRes.grouped[3].map(i => i.name) : [];
  const sugarParts = [];
  if (s1.length > 0) sugarParts.push(`1그룹(숨은 혈당) ${s1.join(', ')}`);
  if (s2.length > 0) sugarParts.push(`2그룹(당류 표시) ${s2.join(', ')}`);
  if (s3.length > 0) sugarParts.push(`3그룹(대체감미료) ${s3.join(', ')}`);
  const sugarLine = sugarParts.length > 0
    ? `• 당류·감미료: ${sugarParts.join(' / ')}`
    : '• 당류·감미료: 검출 없음';

  const flags = getProteinFlagSummaries(proteinRes)
    .map(f => f.summaryLabel)
    .filter(Boolean);
  const flagLine = flags.length > 0 ? `• 참고 플래그: ${flags.join(', ')}` : '';

  return [header, protLine, sugarLine, flagLine].filter(Boolean).join('\n');
}

function handleCopySummary() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw || !lastSugarRes || !lastProteinRes) {
    showToast('복사할 판독 결과가 없습니다. 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = document.getElementById('productMemoInput')?.value || '';
  const summary = buildAnalysisSummaryText(raw, lastSugarRes, lastProteinRes, memo);
  copyTextToClipboard(summary)
    .then(() => showToast('판독 결과 요약이 클립보드에 복사되었습니다.'))
    .catch(() => showToast('클립보드 복사에 실패했습니다.'));
}

function buildShareUrl(raw, memo = '') {
  const baseUrl = location.origin && location.origin !== 'null' ? `${location.origin}${location.pathname}` : location.href.split('?')[0];
  const params = new URLSearchParams();
  params.set('q', raw);
  if (memo.trim()) params.set('name', memo.trim());
  return `${baseUrl}?${params.toString()}`;
}

function handleCopyShareLink() {
  const raw = (document.getElementById('ingredientInput')?.value || '').trim();
  if (!raw) {
    showToast('공유할 원재료명을 먼저 입력해주세요.');
    return;
  }
  const memo = document.getElementById('productMemoInput')?.value || '';
  const url = buildShareUrl(raw, memo);
  if (url.length > 2000) {
    showToast('원재료명이 매우 길어 일부 앱에서 링크가 잘릴 수 있습니다. (복사 진행)');
  }
  copyTextToClipboard(url)
    .then(() => {
      if (url.length <= 2000) showToast('공유 링크가 클립보드에 복사되었습니다.');
    })
    .catch(() => showToast('링크 복사에 실패했습니다.'));
}

function loadFromUrlQuery() {
  try {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    const name = params.get('name');
    if (q && q.trim()) {
      const input = document.getElementById('ingredientInput');
      const memo = document.getElementById('productMemoInput');
      if (input) input.value = q;
      if (memo && name) memo.value = name.slice(0, 40);
      return true;
    }
  } catch (_) {}
  return false;
}

function readHistoryList() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writeHistoryList(list) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list.slice(0, HISTORY_MAX_ITEMS)));
  } catch (_) {}
}

function saveHistoryEntry(rawText, sugarRes, proteinRes) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return;
  const memo = (document.getElementById('productMemoInput')?.value || '').trim();
  const list = readHistoryList().filter(item => item.text !== cleaned);
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    memo,
    text: cleaned,
    verdict: proteinRes && proteinRes.items.length > 0 ? proteinRes.verdict : '미검출',
    weightedRank: proteinRes && proteinRes.items.length > 0 ? Number(proteinRes.weightedRank.toFixed(2)) : null,
    sugar1: sugarRes ? sugarRes.grouped[1].length : 0,
    savedAt: Date.now()
  };
  list.unshift(entry);
  writeHistoryList(list);
  renderHistoryUI();
}

function renderHistoryUI() {
  const section = document.getElementById('historySection');
  const container = document.getElementById('historyList');
  const countEl = document.getElementById('historyCount');
  if (!section || !container) return;

  const list = readHistoryList();
  if (list.length === 0) {
    section.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  section.classList.remove('hidden');
  if (countEl) countEl.textContent = `(${list.length}/${HISTORY_MAX_ITEMS})`;

  const verdictClsMap = UI_STYLE.VERDICT_SOFT;

  container.innerHTML = list
    .map(item => {
      const label = item.memo || (item.text.length > 20 ? `${item.text.slice(0, 20)}…` : item.text);
      const badgeCls = verdictClsMap[item.verdict] || verdictClsMap['미검출'];
      const rankHint = item.weightedRank !== null ? ` ${item.weightedRank}위` : '';
      return `
        <div class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 pl-2 pr-1.5 py-1 text-xs transition max-w-full">
          <button type="button" data-history-load-id="${escapeHTML(item.id)}" class="inline-flex items-center gap-1.5 min-w-0 text-left">
            <span class="px-1.5 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${badgeCls}">${escapeHTML(item.verdict)}${escapeHTML(rankHint)}</span>
            <span class="font-medium text-slate-700 truncate max-w-[180px]">${escapeHTML(label)}</span>
          </button>
          <button type="button" data-history-delete-id="${escapeHTML(item.id)}" class="text-slate-400 hover:text-rose-600 px-1 font-bold" aria-label="기록 삭제">✕</button>
        </div>`;
    })
    .join('');
}

function setAppMode(mode) {
  activeAppMode = mode === 'compare' ? 'compare' : 'single';
  const btnSingle = document.getElementById('modeTabSingle');
  const btnCompare = document.getElementById('modeTabCompare');
  const singleInput = document.getElementById('singleInputSection');
  const singleResults = document.getElementById('singleResultsSection');
  const highlight = document.getElementById('highlightSection');
  const compare = document.getElementById('compareSection');

  const isCompare = activeAppMode === 'compare';
  if (btnSingle) {
    btnSingle.setAttribute('aria-selected', isCompare ? 'false' : 'true');
    btnSingle.className = isCompare
      ? UI_STYLE.MODE_TAB_INACTIVE
      : UI_STYLE.MODE_TAB_ACTIVE;
  }
  if (btnCompare) {
    btnCompare.setAttribute('aria-selected', isCompare ? 'true' : 'false');
    btnCompare.className = isCompare
      ? UI_STYLE.MODE_TAB_ACTIVE
      : UI_STYLE.MODE_TAB_INACTIVE;
  }

  [singleInput, singleResults, highlight].forEach(el => {
    if (el) el.classList.toggle('hidden', isCompare);
  });
  if (compare) {
    compare.classList.toggle('hidden', !isCompare);
    if (isCompare) runCompareAnalysis();
  }
}

function analyzeSingleSnapshot(rawText) {
  const raw = String(rawText || '');
  const hasInput = raw.trim().length > 0;
  if (!hasInput) return { hasInput: false, sugarRes: null, proteinRes: null };
  const prep = preprocessRawText(raw);
  const topBlocks = splitTopLevelBlocks(prep.activeText);
  const sugarRes = analyzeSugars(topBlocks);
  const proteinRes = analyzeProteins(topBlocks, sugarRes);
  return { hasInput: true, sugarRes, proteinRes };
}

function formatCompareFlags(proteinRes) {
  if (!proteinRes || proteinRes.items.length === 0) return '<span class="text-slate-400">없음</span>';
  const tags = getProteinFlagSummaries(proteinRes).map(
    f => `<span class="px-1.5 py-0.5 rounded ${f.chipCls} font-semibold">${escapeHTML(f.shortLabel)}</span>`
  );
  return tags.length > 0 ? `<div class="flex flex-wrap gap-1">${tags.join('')}</div>` : '<span class="text-emerald-700 font-semibold">특이 경고 없음</span>';
}

function formatCompareGrade(snap) {
  if (!snap.hasInput) return '<span class="text-slate-400">미입력</span>';
  const p = snap.proteinRes;
  if (!p || p.items.length === 0) return '<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold">미검출</span>';
  const cls = getVerdictSolidCls(p.verdict, p.isHighSugarLowProtein);
  return `<span class="px-2 py-0.5 rounded-md font-extrabold ${cls}">${escapeHTML(p.verdict)}</span> <span class="font-bold text-slate-800 ml-1">${p.weightedRank.toFixed(2)}위</span>`;
}

function formatCompareProteins(snap) {
  if (!snap.hasInput) return '<span class="text-slate-400">-</span>';
  const p = snap.proteinRes;
  if (!p || p.items.length === 0) return '<span class="text-slate-400">검출 없음</span>';
  const totalW = p.items.reduce((acc, it) => acc + it.weight, 0);
  return p.items
    .slice(0, 3)
    .map(it => {
      const pct = totalW > 0 && it.weight > 0 ? `${((it.weight / totalW) * 100).toFixed(0)}%` : '제외';
      return `<span class="inline-block mr-1.5 mb-1 px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">${escapeHTML(it.entry.canonical)} (${it.effectiveRank}위 · ${pct})</span>`;
    })
    .join('');
}

function formatCompareSugarTier(snap, tier, badgeCls) {
  if (!snap.hasInput) return '<span class="text-slate-400">-</span>';
  const items = snap.sugarRes.grouped[tier];
  if (items.length === 0) return '<span class="text-slate-400">없음 (0건)</span>';
  return `<span class="px-1.5 py-0.5 rounded font-bold mr-1.5 ${badgeCls}">${items.length}건</span><span class="text-slate-700">${escapeHTML(items.map(i => i.name).join(', '))}</span>`;
}

function runCompareAnalysis() {
  const box = document.getElementById('compareResultBox');
  if (!box) return;
  const nameA = (document.getElementById('compareNameA')?.value || '').trim() || '제품 A';
  const nameB = (document.getElementById('compareNameB')?.value || '').trim() || '제품 B';
  const snapA = analyzeSingleSnapshot(document.getElementById('compareInputA')?.value || '');
  const snapB = analyzeSingleSnapshot(document.getElementById('compareInputB')?.value || '');

  if (!snapA.hasInput && !snapB.hasInput) {
    box.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">제품 A와 제품 B의 원재료명을 입력하면 나란히 비교 결과가 표시됩니다.</p>';
    return;
  }

  let verdictNote = '두 제품을 모두 입력하면 단백질 효율과 숨은 당류 차이를 한눈에 요약합니다.';
  if (snapA.hasInput && snapB.hasInput) {
    const pA = snapA.proteinRes.items.length > 0 ? snapA.proteinRes.weightedRank : 99;
    const pB = snapB.proteinRes.items.length > 0 ? snapB.proteinRes.weightedRank : 99;
    const s1A = snapA.sugarRes.grouped[1].length;
    const s1B = snapB.sugarRes.grouped[1].length;
    const protWinner = Math.abs(pA - pB) < 0.05
      ? '단백질 근합성 효율은 두 제품이 비슷합니다.'
      : (pA < pB ? `단백질 근합성 효율은 ${nameA}(${pA.toFixed(2)}위)이 우세합니다.` : `단백질 근합성 효율은 ${nameB}(${pB.toFixed(2)}위)이 우세합니다.`);
    const sugarWinner = s1A === s1B
      ? `숨은 혈당 당류(1그룹)는 두 제품 모두 ${s1A}건입니다.`
      : (s1A < s1B ? `숨은 혈당 당류(1그룹)는 ${nameA}(${s1A}건 vs ${s1B}건)이 더 적습니다.` : `숨은 혈당 당류(1그룹)는 ${nameB}(${s1B}건 vs ${s1A}건)이 더 적습니다.`);
    verdictNote = `${protWinner} ${sugarWinner}`;
  }

  box.innerHTML = `
    <div class="space-y-4">
      <div class="rounded-xl bg-slate-900 text-slate-100 px-4 py-3 text-xs sm:text-sm leading-relaxed">
        <span class="font-bold text-amber-300 mr-1.5">비교 요약:</span>${escapeHTML(verdictNote)}
      </div>
      <div class="overflow-x-auto rounded-xl border border-slate-200">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-100 text-slate-700 border-b border-slate-200">
              <th class="py-2.5 px-3 font-bold w-32">비교 항목</th>
              <th class="py-2.5 px-3 font-bold">${escapeHTML(nameA)}</th>
              <th class="py-2.5 px-3 font-bold">${escapeHTML(nameB)}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 bg-white">
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60">단백질 등급 · 점수</td>
              <td class="py-2.5 px-3">${formatCompareGrade(snapA)}</td>
              <td class="py-2.5 px-3">${formatCompareGrade(snapB)}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60">주요 단백질 원료</td>
              <td class="py-2.5 px-3">${formatCompareProteins(snapA)}</td>
              <td class="py-2.5 px-3">${formatCompareProteins(snapB)}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-rose-800 bg-rose-50/40">1그룹 · 숨은 혈당</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapA, 1, 'bg-rose-100 text-rose-800')}</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapB, 1, 'bg-rose-100 text-rose-800')}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-orange-800 bg-orange-50/40">2그룹 · 당류 표시</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapA, 2, 'bg-orange-100 text-orange-800')}</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapB, 2, 'bg-orange-100 text-orange-800')}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-emerald-800 bg-emerald-50/40">3그룹 · 대체감미료</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapA, 3, 'bg-emerald-100 text-emerald-800')}</td>
              <td class="py-2.5 px-3">${formatCompareSugarTier(snapB, 3, 'bg-emerald-100 text-emerald-800')}</td>
            </tr>
            <tr>
              <td class="py-2.5 px-3 font-bold text-slate-700 bg-slate-50/60">주의 · 참고 플래그</td>
              <td class="py-2.5 px-3">${snapA.hasInput ? formatCompareFlags(snapA.proteinRes) : '<span class="text-slate-400">-</span>'}</td>
              <td class="py-2.5 px-3">${snapB.hasInput ? formatCompareFlags(snapB.proteinRes) : '<span class="text-slate-400">-</span>'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
}

function parseCalcNumber(id) {
  const raw = (document.getElementById(id)?.value || '').replace(/,/g, '').trim();
  if (!raw) return NaN;
  const val = Number(raw);
  return Number.isFinite(val) ? val : NaN;
}

function syncCalcUnitUI() {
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

function computeProteinCalcSnapshot({ priceWon, totalWeight, unit, servingWeight, servingProtein }) {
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

function updateNutritionCalculator(showFeedback = false) {
  syncCalcUnitUI();
  const snap = computeProteinCalcSnapshot({
    priceWon: parseCalcNumber('calcPriceWon'),
    totalWeight: parseCalcNumber('calcTotalWeight'),
    unit: document.getElementById('calcWeightUnit')?.value,
    servingWeight: parseCalcNumber('calcServingWeight'),
    servingProtein: parseCalcNumber('calcServingProtein')
  });
  lastCalcSnapshot = snap.hasAnyInput ? snap : null;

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

function setupStep2EventListeners() {
  const copySummaryBtn = document.getElementById('copySummaryBtn');
  if (copySummaryBtn) copySummaryBtn.addEventListener('click', handleCopySummary);

  const copyShareLinkBtn = document.getElementById('copyShareLinkBtn');
  if (copyShareLinkBtn) copyShareLinkBtn.addEventListener('click', handleCopyShareLink);

  const historyList = document.getElementById('historyList');
  if (historyList) {
    historyList.addEventListener('click', e => {
      const delBtn = e.target.closest('[data-history-delete-id]');
      if (delBtn) {
        const id = delBtn.dataset.historyDeleteId;
        writeHistoryList(readHistoryList().filter(item => item.id !== id));
        renderHistoryUI();
        return;
      }
      const loadBtn = e.target.closest('[data-history-load-id]');
      if (loadBtn) {
        const id = loadBtn.dataset.historyLoadId;
        const found = readHistoryList().find(item => item.id === id);
        if (found) {
          const input = document.getElementById('ingredientInput');
          const memo = document.getElementById('productMemoInput');
          if (input) input.value = found.text;
          if (memo) memo.value = found.memo || '';
          runAnalysisFromInput(false);
          showToast('저장된 판독 기록을 불러왔습니다.');
        }
      }
    });
  }

  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener('click', () => {
      writeHistoryList([]);
      renderHistoryUI();
      showToast('최근 판독 기록을 모두 삭제했습니다.');
    });
  }

  document.querySelectorAll('[data-app-mode]').forEach(btn => {
    btn.addEventListener('click', () => setAppMode(btn.dataset.appMode));
  });

  let compareTimer = null;
  const scheduleCompare = () => {
    if (compareTimer) clearTimeout(compareTimer);
    compareTimer = setTimeout(() => {
      compareTimer = null;
      runCompareAnalysis();
    }, ANALYSIS_CONFIG.INPUT_DEBOUNCE_MS || 180);
  };
  ['compareNameA', 'compareNameB', 'compareInputA', 'compareInputB'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', scheduleCompare);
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
      runCompareAnalysis();
      showToast('단일 판독 원재료명을 제품 A로 가져왔습니다.');
    });
  }

  const loadExampleBtn = document.getElementById('compareLoadExampleBtn');
  if (loadExampleBtn) {
    loadExampleBtn.addEventListener('click', () => {
      document.getElementById('compareNameA').value = '샘플 A (블랜드 내부 % 정규화)';
      document.getElementById('compareInputA').value = SAMPLE_PRESETS[0].text;
      document.getElementById('compareNameB').value = '샘플 B (고당류·저함량 간식류)';
      document.getElementById('compareInputB').value = SAMPLE_PRESETS[1].text;
      runCompareAnalysis();
      showToast('비교 예시 2종을 불러왔습니다.');
    });
  }

  const swapBtn = document.getElementById('compareSwapBtn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      const nA = document.getElementById('compareNameA');
      const nB = document.getElementById('compareNameB');
      const iA = document.getElementById('compareInputA');
      const iB = document.getElementById('compareInputB');
      [nA.value, nB.value] = [nB.value, nA.value];
      [iA.value, iB.value] = [iB.value, iA.value];
      runCompareAnalysis();
      showToast('제품 A와 제품 B를 교체했습니다.');
    });
  }

  const calcForm = document.getElementById('proteinCalcForm');
  if (calcForm) {
    calcForm.addEventListener('submit', e => {
      e.preventDefault();
      updateNutritionCalculator(true);
    });
  }

  const calcUnitSel = document.getElementById('calcWeightUnit');
  if (calcUnitSel) {
    calcUnitSel.addEventListener('change', syncCalcUnitUI);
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

document.addEventListener('DOMContentLoaded', () => {
  syncConfigTooltips();
  renderSampleButtons();
  setupEventListeners();
  setupStep2EventListeners();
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