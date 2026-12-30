import { tabFor } from '../tabBarLayout';

describe('which tab is lit', () => {
  test.each(['home', 'estimate', 'compare', 'data', 'learn'])('%s lights its own', (name) => {
    expect(tabFor(`/${name}`, {})).toBe(name);
  });

  test('Images and Video light the tab that opened them', () => {
    expect(tabFor('/images', {})).toBe('estimate');
    expect(tabFor('/video', { from: 'prices' })).toBe('data');
  });

  test('Settings and PromptSpend It are part of Home', () => {
    expect(tabFor('/data', { view: 'alerts' })).toBe('home');
    expect(tabFor('/receipt', {})).toBe('home');
  });
});
