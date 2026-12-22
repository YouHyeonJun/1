import { HISTORY_CONFIG, UI_CONFIG } from '../data.js';
import { escapeHTML, showToast } from '../utils/dom.js';
import { UI_STYLE } from '../utils/styles.js';

export function readHistoryList() {
  try {
    const raw = localStorage.getItem(HISTORY_CONFIG.STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export function writeHistoryList(list) {
  try {
    localStorage.setItem(
      HISTORY_CONFIG.STORAGE_KEY,
      JSON.stringify(list.slice(0, HISTORY_CONFIG.MAX_ITEMS))
    );
  } catch (_) {}
}

export function saveHistoryEntry(rawText, sugarRes, proteinRes, calcFormState = null) {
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
    calc: calcFormState && calcFormState.calc ? calcFormState.calc : null,
    hiddenCarb: calcFormState && calcFormState.hiddenCarb ? calcFormState.hiddenCarb : null,
    savedAt: Date.now()
  };
  list.unshift(entry);
  writeHistoryList(list);
  renderHistoryUI();
}

export function renderHistoryUI() {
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
  if (countEl) countEl.textContent = `(${list.length}/${HISTORY_CONFIG.MAX_ITEMS})`;

  const previewLen = UI_CONFIG.HISTORY_LABEL_PREVIEW_LEN;
  const verdictClsMap = UI_STYLE.VERDICT_SOFT;

  container.innerHTML = list
    .map(item => {
      const label = item.memo || (item.text.length > previewLen ? `${item.text.slice(0, previewLen)}…` : item.text);
      const badgeCls = verdictClsMap[item.verdict] || verdictClsMap['미검출'];
      const rankHint = item.weightedRank !== null ? ` ${item.weightedRank}위` : '';
      return `
        <div class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 pl-2 pr-1.5 py-1 text-xs transition max-w-full dark:border-slate-700">
          <button type="button" data-history-load-id="${escapeHTML(item.id)}" class="inline-flex items-center gap-1.5 min-w-0 text-left">
            <span class="px-1.5 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${badgeCls}">${escapeHTML(item.verdict)}${escapeHTML(rankHint)}</span>
            <span class="font-medium text-slate-700 truncate max-w-[180px] dark:text-slate-200">${escapeHTML(label)}</span>
          </button>
          <button type="button" data-history-delete-id="${escapeHTML(item.id)}" class="text-slate-400 hover:text-rose-600 px-1 font-bold dark:text-slate-500 dark:hover:text-rose-400" aria-label="기록 삭제">✕</button>
        </div>`;
    })
    .join('');
}

export function initHistoryEvents({ onLoadEntry }) {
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
          onLoadEntry(found);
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
}
