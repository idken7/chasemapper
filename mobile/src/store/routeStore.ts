import { create } from 'zustand';
import type { RouteAlternative, RouteState } from '../api/types';

export type RouteStartMode = 'chaseCar' | 'myGps' | 'manual';

interface RouteStoreState {
  // The server's copy of this phone's route, used only to restore it after an app
  // restart. Undefined until the first poll answers or the user starts or stops a
  // route; from then on this app decides, so no poll can revive a stopped route.
  route: RouteState | null | undefined;
  // Populated after a client-initiated POST /api/route (Start Routing sheet) so the
  // Fastest/Shortest pills can switch locally without re-hitting the server — mirrors
  // static/js/chase_routing.js's `window.currentRouteAlternatives`. Only the server's
  // persisted "fastest" pick (in `route` above) is visible to other chasers.
  alternatives: RouteAlternative[] | null;
  selectedLabel: 'fastest' | 'shortest';
  targetCallsign: string | null;
  // How the active route's start point was chosen — kept so useRouteAutoRefresh can
  // re-resolve the same kind of start point (car/GPS/fixed) on each periodic
  // recompute without the sheet needing to stay mounted. Null once no route is active.
  startMode: RouteStartMode | null;
  manualStart: { lat: number; lon: number } | null;

  restoreRoute: (route: RouteState) => void;
  startRoute: (route: {
    alternatives: RouteAlternative[];
    selectedLabel: 'fastest' | 'shortest';
    targetCallsign: string;
    startMode: RouteStartMode;
    manualStart: { lat: number; lon: number } | null;
  }) => void;
  // For the auto-refresh: keeps the Fastest/Shortest pick and the start point.
  updateAlternatives: (alternatives: RouteAlternative[], targetCallsign: string) => void;
  selectAlternative: (label: 'fastest' | 'shortest') => void;
  clearRoute: () => void;
}

export const useRouteStore = create<RouteStoreState>((set) => ({
  route: undefined,
  alternatives: null,
  selectedLabel: 'fastest',
  targetCallsign: null,
  startMode: null,
  manualStart: null,

  restoreRoute: (route) => set((s) => (s.route === undefined ? { route } : s)),
  startRoute: (route) => set({ route: null, ...route }),
  updateAlternatives: (alternatives, targetCallsign) => set({ alternatives, targetCallsign }),
  selectAlternative: (label) => set({ selectedLabel: label }),
  clearRoute: () =>
    set({
      route: null,
      alternatives: null,
      selectedLabel: 'fastest',
      targetCallsign: null,
      startMode: null,
      manualStart: null,
    }),
}));

export function selectedAlternative(state: RouteStoreState): RouteAlternative | null {
  if (!state.alternatives) return null;
  return state.alternatives.find((a) => a.label === state.selectedLabel) ?? state.alternatives[0];
}
