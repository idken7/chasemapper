import * as Location from 'expo-location';

/** This phone's position. Rejects with a message that can be shown as is. */
export async function getDevicePosition(): Promise<Location.LocationObjectCoords> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error("Location access is off. Allow it for ChaseMapper in your phone's settings.");
  try {
    return (await Location.getCurrentPositionAsync({})).coords;
  } catch {
    throw new Error("Couldn't get your location. Try again with a clear view of the sky.");
  }
}
