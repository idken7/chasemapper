import { create } from 'zustand';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface ConnectionState {
  status: ConnectionStatus;
  lastError: string | null;
  connectedChasers: number;
  setStatus: (status: ConnectionStatus, error?: string | null) => void;
  setConnectedChasers: (count: number) => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  status: 'disconnected',
  lastError: null,
  connectedChasers: 0,
  setStatus: (status, error = null) => set({ status, lastError: error }),
  setConnectedChasers: (count) => set({ connectedChasers: count }),
}));
