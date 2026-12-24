import { colors } from '../../theme/tokens';
import type { Level } from './logEntry';

export const LEVELS: Level[] = ['debug', 'info', 'warn', 'error'];

export const LEVEL_LABEL: Record<Level, string> = { debug: 'Debug', info: 'Info', warn: 'Warn', error: 'Error' };

export const LEVEL_COLOR: Record<Level, string> = {
  debug: colors.telemetryBlue,
  info: colors.text,
  warn: colors.warn,
  error: colors.error,
};
