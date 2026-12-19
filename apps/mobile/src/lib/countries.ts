const COUNTRY_NAMES: Record<string, string> = {
  CA: 'Canada',
  CN: 'China',
  DE: 'Germany',
  FR: 'France',
  JP: 'Japan',
  KR: 'South Korea',
  US: 'United States',
};

/** True when a written-out name exists for this ISO alpha-2 code. */
export function hasCountryName(code: string): boolean {
  return code.trim().toUpperCase() in COUNTRY_NAMES;
}

export function countryName(code: string): string {
  const upper = code.trim().toUpperCase();
  return COUNTRY_NAMES[upper] ?? upper;
}

/** Returns a compact, platform-native flag for an ISO alpha-2 country code. */
export function countryFlag(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '🌐';
  return String.fromCodePoint(...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}
