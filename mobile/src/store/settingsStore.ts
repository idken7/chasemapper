import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getOrCreateClientId } from '../location/clientIdentity';
import type { UnitSystem } from '../utils/units';

// API key is treated as sensitive (it gates a shared, internet-exposed server) and
// lives in SecureStore. Everything else here is a plain local preference in
// AsyncStorage. `clientId` is device identity, not a user preference — see
// location/clientIdentity.ts — but is mirrored here for convenient access.
const SERVER_URL_KEY = 'chasemapper.serverUrl';
const CHASER_NAME_KEY = 'chasemapper.chaserName';
const UNITS_KEY = 'chasemapper.units';
const API_KEY_SECURE_KEY = 'chasemapper.apiKey';
const SHARE_LOCATION_KEY = 'chasemapper.shareLocation';

interface SettingsState {
  isHydrated: boolean;
  serverUrl: string;
  apiKey: string | null;
  chaserName: string;
  units: UnitSystem;
  clientId: string | null;
  // Local device preference — mirrors the desktop web app's "Share My Live Location"
  // toggle (Settings > My Chase Car). Not synced to server config: each device
  // decides independently whether it broadcasts its own GPS as a chase car.
  shareLocation: boolean;

  hydrate: () => Promise<void>;
  setServerUrl: (url: string) => void;
  setApiKey: (key: string | null) => void;
  setChaserName: (name: string) => void;
  setUnits: (units: UnitSystem) => void;
  setShareLocation: (enabled: boolean) => void;
}

// Settings apply at once. If saving fails, they still hold until the app restarts.
function persist(write: Promise<void>) {
  write.catch((err) => console.warn('Could not save a setting', err));
}

export const useSettingsStore = create<SettingsState>((set) => ({
  isHydrated: false,
  serverUrl: '',
  apiKey: null,
  chaserName: '',
  units: 'metric',
  clientId: null,
  shareLocation: false,

  hydrate: async () => {
    const [serverUrl, chaserName, unitsRaw, apiKey, clientId, shareLocationRaw] = await Promise.all([
      AsyncStorage.getItem(SERVER_URL_KEY),
      AsyncStorage.getItem(CHASER_NAME_KEY),
      AsyncStorage.getItem(UNITS_KEY),
      SecureStore.getItemAsync(API_KEY_SECURE_KEY),
      getOrCreateClientId(),
      AsyncStorage.getItem(SHARE_LOCATION_KEY),
    ]);
    set({
      serverUrl: serverUrl ?? '',
      chaserName: chaserName ?? '',
      units: unitsRaw === 'imperial' ? 'imperial' : 'metric',
      apiKey,
      clientId,
      shareLocation: shareLocationRaw === '1',
      isHydrated: true,
    });
  },

  setServerUrl: (serverUrl) => {
    set({ serverUrl });
    persist(AsyncStorage.setItem(SERVER_URL_KEY, serverUrl));
  },

  setApiKey: (apiKey) => {
    set({ apiKey });
    persist(apiKey ? SecureStore.setItemAsync(API_KEY_SECURE_KEY, apiKey) : SecureStore.deleteItemAsync(API_KEY_SECURE_KEY));
  },

  setChaserName: (chaserName) => {
    set({ chaserName });
    persist(AsyncStorage.setItem(CHASER_NAME_KEY, chaserName));
  },

  setUnits: (units) => {
    set({ units });
    persist(AsyncStorage.setItem(UNITS_KEY, units));
  },

  setShareLocation: (shareLocation) => {
    set({ shareLocation });
    persist(AsyncStorage.setItem(SHARE_LOCATION_KEY, shareLocation ? '1' : '0'));
  },
}));
