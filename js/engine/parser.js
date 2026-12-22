import {
  TRUNCATION_PATTERNS,
  OCR_CONFIG,
  OCR_INGREDIENT_START_PATTERNS,
  OCR_TRAILING_SECTION_PATTERNS,
  OCR_INLINE_TRAILING_SECTION_PATTERNS,
  OCR_SECONDARY_INGREDIENTS_PATTERN,
  SUGAR_DB,
  PROTEIN_DB,
  SUGAR_MASK_KEYWORDS,
  PROTEIN_MASK_KEYWORDS
} from '../data.js';
import { escapeRegExp } from '../utils/dom.js';

const BRACKET_PAIRS = { '(': ')', '[': ']', '{': '}' };
const OPEN_BRACKETS = new Set(Object.keys(BRACKET_PAIRS));
const CLOSE_BRACKETS = new Set(Object.values(BRACKET_PAIRS));

export function buildKeywordRegex(kw, flags = 'gi') {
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
const FULLWIDTH_CHAR_MAP = {
  '（': '(',
  '）': ')',
  '［': '[',
  '］': ']',
  '｛': '[',
  '｝': ']',
  '{': '[',
  '}': ']',
  '，': ',',
  '：': ':'
};

/**
 * 구글 렌즈·상세페이지 복사본의 전각 괄호·중괄호·전각 쉼표를 1:1 반각 기호로 정규화 (문자열 길이 보존)
 */
export function normalizeIngredientPunctuation(raw) {
  return String(raw || '').replace(/[（）［］｛｝{}，：]/g, ch => FULLWIDTH_CHAR_MAP[ch] || ch);
}

function findUnmatchedOpenBracketIndices(text) {
  const openStack = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (BRACKET_PAIRS[ch]) {
      openStack.push({ index: i, expectedClose: BRACKET_PAIRS[ch] });
    } else if (CLOSE_BRACKETS.has(ch)) {
      for (let s = openStack.length - 1; s >= 0; s--) {
        if (openStack[s].expectedClose === ch) {
          openStack.length = s;
          break;
        }
      }
    }
  }
  return new Set(openStack.map(item => item.index));
}

export function preprocessRawText(raw) {
  const text = normalizeIngredientPunctuation(raw);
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

export function applyMasking(text, keywords, patterns = []) {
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
export function splitTopLevelBlocks(text) {
  const normalized = normalizeIngredientPunctuation(text);
  const unmatchedOpen = findUnmatchedOpenBracketIndices(normalized);
  const blocks = [];
  const stack = [];
  let start = 0;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (BRACKET_PAIRS[ch] && !unmatchedOpen.has(i)) {
      stack.push(BRACKET_PAIRS[ch]);
    } else if (CLOSE_BRACKETS.has(ch)) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s] === ch) {
          stack.length = s;
          break;
        }
      }
    } else if ((ch === ',' || ch === '\n') && stack.length === 0) {
      const part = normalized.slice(start, i).trim();
      if (part) blocks.push(part);
      start = i + 1;
    }
  }
  const tail = normalized.slice(start).trim();
  if (tail) blocks.push(tail);

  return blocks.map((raw, idx) => ({
    raw,
    pos1Based: idx + 1
  }));
}

/**
 * 다중 괄호 스택 추출기: 연속 괄호((...)(...), (...)[...]) 및 중첩·미닫힘 괄호 분리
 */
export function extractTopLevelBrackets(blockText) {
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

export function extractExplicitPercent(text) {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * OCR 추출 텍스트 정제 및 원재료명 섹션 파싱:
 * '원재료명 및 함량', '원재료명', 'Ingredients:' 등 시작 헤더 이후의 원재료명만 추출하고,
 * 줄바꿈으로 시작하는 뒤쪽 타 섹션(영양정보·보관방법·제조원 등)을 절단한다.
 */
export function extractIngredientSectionFromOcr(rawText) {
  const normalized = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\n{2,}/g, '\n')
    .trim();

  if (!normalized) {
    return {
      text: '',
      headerFound: false,
      matchedHeader: '',
      trimmedTrailing: false
    };
  }

  let body = normalized;
  let headerFound = false;
  let matchedHeader = '';

  for (const pat of OCR_INGREDIENT_START_PATTERNS) {
    const m = pat.exec(normalized);
    if (m) {
      const candidate = normalized.slice(m.index + m[0].length).replace(/^[\s:：\-–—|·\]\)]+/, '').trim();
      if (candidate) {
        body = candidate;
        headerFound = true;
        matchedHeader = m[0].replace(/[\s:：\-–—|·\[\]()]+$/g, '').replace(/^[\[(]+/, '').trim();
        break;
      }
    }
  }

  let trimmedTrailing = false;

  // 1) 줄바꿈 이후 시작하는 후속 섹션 절단 (영양정보·보관방법·CONTAINS·ALLERGEN·Manufactured in 등)
  const newlineIndex = body.indexOf('\n');
  if (newlineIndex !== -1) {
    const afterFirstLine = body.slice(newlineIndex + 1);
    let cutOffset = -1;
    for (const pat of OCR_TRAILING_SECTION_PATTERNS) {
      const m = pat.exec(afterFirstLine);
      if (m && (cutOffset === -1 || m.index < cutOffset)) {
        cutOffset = m.index;
      }
    }
    if (cutOffset !== -1) {
      const trimmed = body.slice(0, newlineIndex + 1 + cutOffset).trim();
      if (trimmed) {
        body = trimmed;
        trimmedTrailing = true;
      }
    }
  }

  // 2) 표(테이블)가 한 줄로 인식된 경우 '|' 뒤 후속 섹션 절단
  let inlineCut = -1;
  for (const pat of OCR_INLINE_TRAILING_SECTION_PATTERNS) {
    const m = pat.exec(body);
    if (m && m.index > 0 && (inlineCut === -1 || m.index < inlineCut)) {
      inlineCut = m.index;
    }
  }
  if (inlineCut !== -1) {
    const trimmed = body.slice(0, inlineCut).trim();
    if (trimmed) {
      body = trimmed;
      trimmedTrailing = true;
    }
  }

  // 3) 영문 보충제 라벨에서 중간 'Other Ingredients:' 라벨을 쉼표로 자연스럽게 병합
  body = body.replace(OCR_SECONDARY_INGREDIENTS_PATTERN, ', ');

  return {
    text: body
      .replace(/\s*,\s*/g, ', ')
      .replace(/\.\s*,\s*/g, ', ')
      .replace(/^,\s*/, '')
      .replace(/\n{2,}/g, '\n')
      .trim(),
    headerFound,
    matchedHeader,
    trimmedTrailing
  };
}

/**
 * 두 문자열 간 레벤슈타인 편집 거리 계산 (순수 함수)
 */
export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const chA = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const cost = chA === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

const OCR_FUZZY_DICT = (() => {
  const minLen = OCR_CONFIG.fuzzyCorrection.minKoreanLength;
  const exactKnownSet = new Set();
  const koreanCandidates = new Set();
  const hangulOnlyRe = /^[가-힣]+$/;

  const register = term => {
    const cleaned = String(term || '').trim();
    if (!cleaned) return;
    exactKnownSet.add(cleaned);
    if (hangulOnlyRe.test(cleaned) && cleaned.length >= minLen) {
      koreanCandidates.add(cleaned);
    }
  };

  for (const entry of PROTEIN_DB) {
    register(entry.canonical);
    (entry.aliases || []).forEach(register);
  }
  for (const entry of SUGAR_DB) {
    register(entry.name);
    (entry.aliases || []).forEach(register);
  }
  SUGAR_MASK_KEYWORDS.forEach(register);
  PROTEIN_MASK_KEYWORDS.forEach(register);

  const termsByLength = new Map();
  for (const term of koreanCandidates) {
    const len = term.length;
    if (!termsByLength.has(len)) termsByLength.set(len, []);
    termsByLength.get(len).push(term);
  }

  return {
    exactKnownSet,
    termsByLength
  };
})();

/**
 * 사전 기반 OCR 1글자 오탈자 자동 보정 (안전장치 포함 순수 함수):
 * - 4글자 이상 순수 한글 토큰만 대상 (짧은 단어·WPI/WPC 영문 약어 오보정 원천 차단)
 * - 이미 사전에 등록된 정상 원료명은 절대 변경하지 않음
 * - 편집 거리 1인 사전 후보가 유일하게 1개일 때만 치환 (모호한 혼동 쌍 스킵)
 */
export function correctOcrIngredientTypos(text, cfg = OCR_CONFIG.fuzzyCorrection) {
  const str = String(text || '');
  if (!str) return { text: '', corrections: [] };

  const minLen = Math.max(1, Number(cfg.minKoreanLength) || OCR_CONFIG.fuzzyCorrection.minKoreanLength);
  const maxDist = Math.max(0, Number(cfg.maxEditDistance) || 0);
  if (maxDist === 0) return { text: str, corrections: [] };

  const { exactKnownSet, termsByLength } = OCR_FUZZY_DICT;
  const tokenRe = new RegExp(`[가-힣]{${minLen},}`, 'g');
  const corrections = [];
  const seenPairs = new Set();

  const corrected = str.replace(tokenRe, token => {
    if (exactKnownSet.has(token)) {
      return token;
    }

    const matches = [];
    for (let len = token.length - maxDist; len <= token.length + maxDist; len++) {
      const bucket = termsByLength.get(len);
      if (!bucket) continue;
      for (const candidate of bucket) {
        if (levenshteinDistance(token, candidate) <= maxDist) {
          matches.push(candidate);
          if (matches.length > 1) break;
        }
      }
      if (matches.length > 1) break;
    }

    if (matches.length === 1) {
      const target = matches[0];
      const pairKey = `${token}->${target}`;
      if (!seenPairs.has(pairKey)) {
        seenPairs.add(pairKey);
        corrections.push({ from: token, to: target });
      }
      return target;
    }
    return token;
  });

  return { text: corrected, corrections };
}

function parsePositiveNumber(numStr) {
  if (!numStr) return null;
  const cleaned = String(numStr).replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function normalizeWeightUnit(val, rawUnit) {
  const u = String(rawUnit || '').toLowerCase();
  if (u === 'kg') return { value: Number((val * 1000).toFixed(2)), unit: 'g' };
  if (u === 'l') return { value: Number((val * 1000).toFixed(2)), unit: 'ml' };
  if (u === 'ml') return { value: Number(val.toFixed(2)), unit: 'ml' };
  return { value: Number(val.toFixed(2)), unit: 'g' };
}

/**
 * 구글 렌즈 복붙·OCR 텍스트에서 영양정보 수치(총내용량·1회 제공량·단백질·탄수화물·식이섬유·당류) 안전 추출 (순수 함수)
 * - 영양정보 섹션 헤더가 있으면 해당 구간을 우선 파싱해 상단 홍보 문구 오매칭 방지
 * - kg→g, L→ml 자동 환산 및 멀티팩(예: 30g x 30포) 곱셈 환산 지원
 * - % 기준치 및 mg 아미노산 오매칭 차단 (g 단위 엄격 매칭)
 * - 비정상 수치(1회 단백질 > 1회 중량 등) 자동 폐기
 */
export function extractNutritionFactsFromText(rawText) {
  const text = normalizeIngredientPunctuation(String(rawText || ''));
  const empty = {
    hasAny: false,
    totalWeight: null,
    unit: null,
    servingWeight: null,
    servingBasis: null,
    protein: null,
    totalCarb: null,
    dietaryFiber: null,
    sugar: null
  };
  if (!text.trim()) return empty;

  const nutrHeaderMatch = text.match(/(?:영\s*양\s*정\s*보|영\s*양\s*성\s*분|Nutrition\s*Facts)/i);
  const macroScope = nutrHeaderMatch ? text.slice(nutrHeaderMatch.index) : text;

  // 1) 총내용량 / 내용량 (멀티팩 '30g x 30포' 우선, 이후 단일 kg/g/mL/L)
  let totalWeight = null;
  let totalUnit = null;
  let packServingWeight = null;
  let packServingUnit = null;

  const matchTotalIn = src => {
    const multiPack =
      src.match(/(?:총\s*)?내\s*용\s*량\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(kg|g|mL|ml|L)\s*[xX×*]\s*(\d+)\s*(?:포|봉|팩|병|캔|개|입)?/i);
    if (multiPack) {
      const eachVal = parsePositiveNumber(multiPack[1]);
      const count = parsePositiveNumber(multiPack[3]);
      if (eachVal !== null && eachVal > 0 && count !== null && count > 1) {
        const eachConv = normalizeWeightUnit(eachVal, multiPack[2]);
        return {
          totalWeight: Number((eachConv.value * count).toFixed(2)),
          totalUnit: eachConv.unit,
          packServingWeight: eachConv.value,
          packServingUnit: eachConv.unit
        };
      }
    }

    const single =
      src.match(/총\s*내\s*용\s*량\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(kg|g|mL|ml|L)(?![A-Za-z가-힣])/i) ||
      src.match(/(?:^|[\s|｜(·•])내\s*용\s*량\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(kg|g|mL|ml|L)(?![A-Za-z가-힣])/i) ||
      src.match(/Net\s*(?:Wt\.?|Weight)\s*[:：]?\s*([0-9,]+(?:\.[0-9]+)?)\s*(kg|g|mL|ml|L)(?![A-Za-z])/i);

    if (single) {
      const rawVal = parsePositiveNumber(single[1]);
      if (rawVal !== null && rawVal > 0) {
        const conv = normalizeWeightUnit(rawVal, single[2]);
        return {
          totalWeight: conv.value,
          totalUnit: conv.unit,
          packServingWeight: null,
          packServingUnit: null
        };
      }
    }
    return null;
  };

  const totalRes = matchTotalIn(macroScope) || (macroScope !== text ? matchTotalIn(text) : null);
  if (totalRes) {
    totalWeight = totalRes.totalWeight;
    totalUnit = totalRes.totalUnit;
    packServingWeight = totalRes.packServingWeight;
    packServingUnit = totalRes.packServingUnit;
  }

  // 2) 1회 제공량 / 섭취참고량 / 100g(ml)당 기준
  let servingWeight = null;
  let servingUnit = null;
  let servingBasis = null;

  const matchServingIn = src => {
    const servingMatch =
      src.match(/1\s*(?:회|포|봉|팩|병|캔|개|스쿱)\s*(?:섭\s*취\s*참\s*고\s*량|섭\s*취\s*량|제\s*공\s*량|분\s*량|기\s*준)?\s*[:：]?\s*(?:1\s*(?:포|봉|팩|병|캔|개|스쿱)\s*)?\(?\s*([0-9,]+(?:\.[0-9]+)?)\s*(g|mL|ml)\s*\)?(?:\s*당)?/i) ||
      src.match(/Serving\s*Size\s*[:：]?[^\n]{0,24}?\(?\s*([0-9,]+(?:\.[0-9]+)?)\s*(g|mL|ml)\s*\)?/i);
    if (servingMatch) {
      const rawVal = parsePositiveNumber(servingMatch[1]);
      if (rawVal !== null && rawVal > 0) {
        const conv = normalizeWeightUnit(rawVal, servingMatch[2]);
        return { servingWeight: conv.value, servingUnit: conv.unit, servingBasis: 'serving' };
      }
    }
    const per100Match = src.match(/100\s*(g|mL|ml)\s*당/i) || src.match(/per\s*100\s*(g|mL|ml)/i);
    if (per100Match) {
      return {
        servingWeight: 100,
        servingUnit: String(per100Match[1]).toLowerCase() === 'ml' ? 'ml' : 'g',
        servingBasis: 'per100'
      };
    }
    return null;
  };

  const servingRes = matchServingIn(macroScope) || (macroScope !== text ? matchServingIn(text) : null);
  if (servingRes) {
    servingWeight = servingRes.servingWeight;
    servingUnit = servingRes.servingUnit;
    servingBasis = servingRes.servingBasis;
  } else if (packServingWeight !== null) {
    servingWeight = packServingWeight;
    servingUnit = packServingUnit;
    servingBasis = 'serving';
  }

  // 3) g 단위 영양성분 (단백질·탄수화물·식이섬유·당류) — mg/% 오매칭 원천 차단
  const matchGramMacro = (src, patterns) => {
    for (const re of patterns) {
      const m = src.match(re);
      if (m) {
        const v = parsePositiveNumber(m[1]);
        if (v !== null) return v;
      }
    }
    return null;
  };

  const proteinPatterns = [
    /(?:^|[\s|｜,/(·•])(?:조\s*)?단\s*백\s*질\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z가-힣])/i,
    /\bProtein\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z])/i
  ];
  const carbPatterns = [
    /(?:^|[\s|｜,/(·•])(?:총\s*)?탄\s*수\s*화\s*물\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z가-힣])/i,
    /\bTotal\s*Carbohydrate(?:s)?\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z])/i
  ];
  const fiberPatterns = [
    /(?:^|[\s|｜,/(·•])식\s*이\s*섬\s*유\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z가-힣])/i,
    /\bDietary\s*Fiber\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z])/i
  ];
  const sugarPatterns = [
    /(?:^|[\s|｜,/(·•])(?:총\s*)?당\s*류\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z가-힣])/i,
    /\b(?:Total\s*)?Sugars?\s*[:：]?\s*(?:<\s*)?([0-9,]+(?:\.[0-9]+)?)\s*g(?![A-Za-z])/i
  ];

  let protein = matchGramMacro(macroScope, proteinPatterns);
  let totalCarb = matchGramMacro(macroScope, carbPatterns);
  let dietaryFiber = matchGramMacro(macroScope, fiberPatterns);
  let sugar = matchGramMacro(macroScope, sugarPatterns);

  const hasMacroInScope = protein !== null || totalCarb !== null || dietaryFiber !== null || sugar !== null;
  if (!hasMacroInScope && macroScope !== text) {
    protein = matchGramMacro(text, proteinPatterns);
    totalCarb = matchGramMacro(text, carbPatterns);
    dietaryFiber = matchGramMacro(text, fiberPatterns);
    sugar = matchGramMacro(text, sugarPatterns);
  }

  const hasAnyMacro = protein !== null || totalCarb !== null || dietaryFiber !== null || sugar !== null;

  // 단일 RTD/팩 음료(총내용량당 표기 또는 500ml 이하 음료에서 1회 표기 생략 시)
  if (servingWeight === null && totalWeight !== null && hasAnyMacro) {
    const isTotalPerServing = /총\s*내\s*용\s*량\s*(?:\([^)]+\)\s*)?당/.test(macroScope)
      || /총\s*내\s*용\s*량\s*(?:\([^)]+\)\s*)?당/.test(text);
    if (isTotalPerServing || (totalUnit === 'ml' && totalWeight <= 500)) {
      servingWeight = totalWeight;
      servingUnit = totalUnit;
      servingBasis = 'total';
    }
  }

  const unit = servingUnit || totalUnit || null;

  // 4) 상식 검증 안전장치
  if (unit === 'g' && servingWeight !== null && protein !== null && protein > servingWeight) {
    protein = null;
  }
  if (totalWeight !== null && servingWeight !== null && totalUnit === servingUnit && servingWeight > totalWeight) {
    totalWeight = null;
  }

  const hasAny =
    totalWeight !== null ||
    servingWeight !== null ||
    protein !== null ||
    totalCarb !== null ||
    dietaryFiber !== null ||
    sugar !== null;

  return {
    hasAny,
    totalWeight,
    unit,
    servingWeight,
    servingBasis,
    protein,
    totalCarb,
    dietaryFiber,
    sugar
  };
}
