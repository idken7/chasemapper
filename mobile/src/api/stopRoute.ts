import { deleteRoute } from './client';
import { useRouteStore } from '../store/routeStore';
import { useSettingsStore } from '../store/settingsStore';

/** Best effort: the server's copy only matters when this app next starts, and it expires. */
export function forgetServerRoute() {
  const { serverUrl, apiKey, clientId } = useSettingsStore.getState();
  if (!serverUrl || !clientId) return;
  deleteRoute(serverUrl, apiKey, clientId).catch(() => {});
}

/** Ends the active route here at once, and tells the server to forget its copy. */
export function stopRoute() {
  useRouteStore.getState().clearRoute();
  forgetServerRoute();
}
