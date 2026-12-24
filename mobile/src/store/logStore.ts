import { create } from 'zustand';
import type { LogEvent } from '../api/types';

const MAX_LOG_ENTRIES = 500;

// Entries are prepended, so rows need an id that survives their index shifting.
export type LogEntry = LogEvent & { id: number };

interface LogState {
  entries: LogEntry[];
  addEntry: (event: LogEvent) => void;
  clear: () => void;
}

export const useLogStore = create<LogState>((set) => ({
  entries: [],
  addEntry: (event) =>
    set(({ entries }) => ({
      entries: [{ ...event, id: (entries[0]?.id ?? 0) + 1 }, ...entries].slice(0, MAX_LOG_ENTRIES),
    })),
  clear: () => set({ entries: [] }),
}));
