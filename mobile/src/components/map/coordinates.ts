import type { LatLng } from 'react-native-maps';
import type { LatLonAlt } from '../../api/types';
import type { GeoPoint } from '../../utils/lookAngles';

export const toLatLng = ([latitude, longitude]: LatLonAlt): LatLng => ({ latitude, longitude });

export const toGeoPoint = ([lat, lon, alt]: LatLonAlt): GeoPoint => ({ lat, lon, alt });

export const formatLatLon = ([lat, lon]: LatLonAlt): string => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
