export const appState = {
  activeRefTab: 'sugar',
  activeAppMode: 'single',
  lastSugarRes: null,
  lastProteinRes: null,
  lastCalcSnapshot: null,
  refreshSugarRefExplorer: null,
  toastTimer: null,
  inputDebounceTimer: null,
  compareDebounceTimer: null,
  tesseractLoaderPromise: null,
  ocrWorkers: {},
  ocrProgressHandler: null,
  ocrStatusHideTimer: null,
  isCropModalOpen: false,
  isOcrRunning: false
};

export function cancelPendingInputAnalysis() {
  if (appState.inputDebounceTimer) {
    clearTimeout(appState.inputDebounceTimer);
    appState.inputDebounceTimer = null;
  }
}

export function cancelPendingCompareAnalysis() {
  if (appState.compareDebounceTimer) {
    clearTimeout(appState.compareDebounceTimer);
    appState.compareDebounceTimer = null;
  }
}
