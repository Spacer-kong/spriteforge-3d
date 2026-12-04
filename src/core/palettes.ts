export const PALETTES = {
  none: { label: '不限色板', hex: [] },
  pico8: {
    label: 'PICO-8',
    hex: [
      '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
      '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
    ],
  },
  gameboy: {
    label: 'Game Boy',
    hex: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
  endesga32: {
    label: 'Endesga 32',
    hex: [
      '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
      '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
      '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
      '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
    ],
  },
  sweetie16: {
    label: 'Sweetie 16',
    hex: [
      '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
      '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
    ],
  },
  apollo: {
    label: 'Apollo',
    hex: [
      '#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb', '#19332d', '#25562e',
      '#468232', '#75a743', '#a8ca58', '#d0da91', '#4d2b32', '#7a4841', '#ad7757', '#c09473',
      '#d7b594', '#e7d5b3', '#341c27', '#602c2c', '#884b2b', '#be772b', '#de9e41', '#e8c170',
      '#241527', '#411d31', '#752438', '#a53030', '#cf573c', '#da863e', '#1e1d39', '#402751',
      '#7a367b', '#a23e8c', '#c65197', '#df84a5', '#090a14', '#10141f', '#151d28', '#202e37',
      '#394a50', '#577277', '#819796', '#a8b5b2', '#c7cfcc', '#ebede9',
    ],
  },
} as const satisfies Record<string, { label: string; hex: readonly string[] }>;

export type PaletteId = keyof typeof PALETTES;
type NormalizedRgb = [red: number, green: number, blue: number];

/** Converts a six-digit HEX color to normalized sRGB channels. */
export function hexToNormalizedRgb(hex: string): NormalizedRgb {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

export function getPaletteRgb(id: string): NormalizedRgb[] {
  const palette = Object.hasOwn(PALETTES, id) ? PALETTES[id as PaletteId] : PALETTES.none;
  return palette.hex.map(hexToNormalizedRgb);
}
