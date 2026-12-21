import {
  TRUNCATION_PATTERNS,
  OCR_INGREDIENT_START_PATTERNS,
  OCR_TRAILING_SECTION_PATTERNS,
  OCR_INLINE_TRAILING_SECTION_PATTERNS,
  OCR_SECONDARY_INGREDIENTS_PATTERN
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
export function preprocessRawText(raw) {
  const text = String(raw || '');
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
