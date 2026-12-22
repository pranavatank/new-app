import { create } from 'zustand';
import { getDayData } from '../db/queries';

let ledgerOperationInProgress = false;

export const runLedgerOperation = async (task) => {
  if (ledgerOperationInProgress) throw new Error('Another ledger operation is already in progress.');
  ledgerOperationInProgress = true;
  useAppStore.setState({ ledgerOperationLocked: true });
  try { return await task(); }
  finally {
    ledgerOperationInProgress = false;
    useAppStore.setState({ ledgerOperationLocked: false });
  }
};

const toDateString = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const useAppStore = create((set, get) => ({
  // ── Selected Date ──────────────────────────────────────────────────────────
  selectedDate: toDateString(new Date()),

  setSelectedDate: (date) => {
    set({ selectedDate: date });
    get().refreshDayData(date);
  },

  goToPrevDay: () => {
    const { selectedDate } = get();
    const [y, m, d] = selectedDate.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() - 1);
    const newDate = toDateString(date);
    set({ selectedDate: newDate });
  },

  goToNextDay: () => {
    const { selectedDate } = get();
    const [y, m, d] = selectedDate.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + 1);
    const newDate = toDateString(date);
    set({ selectedDate: newDate });
  },

  // ── Day Data ───────────────────────────────────────────────────────────────
  dayData:     null,
  isLoadingDay: false,

  refreshDayData: (date) => {
    const targetDate = date || get().selectedDate;
    set({ isLoadingDay: true });
    try {
      const data = getDayData(targetDate);
      set({ dayData: data, isLoadingDay: false });
    } catch (e) {
      console.error('refreshDayData error:', e);
      set({ dayData: null, isLoadingDay: false });
    }
  },

  // ── DB initialized ─────────────────────────────────────────────────────────
  dbReady: false,
  ledgerRevision: 0,
  setDbReady: (val) => set({ dbReady: val }),
  ledgerOperationLocked: false,
}));

export default useAppStore;
