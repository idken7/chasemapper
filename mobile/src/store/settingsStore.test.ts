jest.mock('expo-secure-store', () => ({ setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ setItem: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSettingsStore } from './settingsStore';

it('applies a setting at once, even if saving it fails', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(AsyncStorage.setItem).mockRejectedValue(new Error('disk full'));

  useSettingsStore.getState().setUnits('imperial');
  expect(useSettingsStore.getState().units).toBe('imperial');

  await new Promise(process.nextTick);
  expect(warn).toHaveBeenCalled();
  expect(useSettingsStore.getState().units).toBe('imperial');
  warn.mockRestore();
});
