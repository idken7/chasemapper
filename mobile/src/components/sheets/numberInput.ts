/**
 * Reads a typed number, or null when it is blank, malformed or out of range.
 * Accepts a decimal comma, which is what the keypad offers in many regions.
 */
export function parseNumber(text: string, min: number, max: number): number | null {
  const trimmed = text.trim();
  const value = Number(trimmed.replace(',', '.'));
  return trimmed !== '' && value >= min && value <= max ? value : null;
}
