import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { AppText, FONT_FAMILIES, fontFace } from '@/components/AppText';

describe('AppText', () => {
  test('uses the display family for semantic headings', async () => {
    const { getByRole } = await render(
      <AppText accessibilityRole="header" style={{ fontWeight: '700' }}>
        Cost brief
      </AppText>,
    );
    expect(StyleSheet.flatten(getByRole('header').props.style).fontFamily).toBe(FONT_FAMILIES.display);
  });

  test('uses the numeric family for tabular figures', async () => {
    const { getByText } = await render(<AppText style={{ fontVariant: ['tabular-nums'] }}>$1,613</AppText>);
    expect(StyleSheet.flatten(getByText('$1,613').props.style).fontFamily).toBe(FONT_FAMILIES.numeric);
  });

  test('keeps font scaling enabled and honors an explicit family override', async () => {
    const { getByText } = await render(<AppText style={{ fontFamily: 'System' }}>Readable</AppText>);
    const text = getByText('Readable');
    expect(text.props.allowFontScaling).toBe(true);
    expect(StyleSheet.flatten(text.props.style).fontFamily).toBe('System');
  });

  test('maps requested heavy weights to font files that are actually embedded', async () => {
    const { getByRole, getByText } = await render(
      <>
        <AppText accessibilityRole="header" style={{ fontWeight: '900' }}>
          Headline
        </AppText>
        <AppText style={{ fontWeight: '800' }}>Body label</AppText>
      </>,
    );
    expect(StyleSheet.flatten(getByRole('header').props.style).fontWeight).toBe('700');
    expect(StyleSheet.flatten(getByText('Body label').props.style).fontWeight).toBe('600');
  });

  // The name React Native has to ask for is the one inside the file.
  test('asks an iPhone for the bold and medium files by the names they carry', () => {
    const name = (file: string) => {
      const font = readFileSync(join(__dirname, '../../../assets/fonts', file));
      const table = Array.from({ length: font.readUInt16BE(4) }, (_, index) => 12 + index * 16).find(
        (at) => font.toString('latin1', at, at + 4) === 'name',
      )!;
      const start = font.readUInt32BE(table + 8);
      const strings = start + font.readUInt16BE(start + 4);
      for (let index = 0; index < font.readUInt16BE(start + 2); index += 1) {
        const record = start + 6 + index * 12;
        // 3 = Windows (UTF-16), 6 = PostScript name
        if (font.readUInt16BE(record) !== 3 || font.readUInt16BE(record + 6) !== 6) continue;
        const at = strings + font.readUInt16BE(record + 10);
        return Buffer.from(font.subarray(at, at + font.readUInt16BE(record + 8)))
          .swap16()
          .toString('utf16le');
      }
      return null;
    };
    const original = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
      expect(fontFace('body', 700).fontFamily).toBe(name('ibm-plex-sans-600.ttf'));
      expect(fontFace('display', 500).fontFamily).toBe(name('space-grotesk-500.ttf'));
      expect(fontFace('body', 400).fontFamily).toBe(FONT_FAMILIES.body);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
      expect(fontFace('body', 700)).toEqual({ fontFamily: FONT_FAMILIES.body, fontWeight: '600' });
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
    }
  });
});
