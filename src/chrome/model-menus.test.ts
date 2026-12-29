import { afterEach, expect, it } from 'vitest';
import { modelMenus } from '@/lib/seo/media-parts';
import { fillModelMenus } from './model-menus';

afterEach(() => document.body.replaceChildren());

const CHOICES = ['a', 'b', 'c'].map((id) => ({ id, label: `Model ${id.toUpperCase()}` }));

it('prints the full list once and gives every menu the same choices once the script runs', () => {
  const html = modelMenus('ie', CHOICES, ['a', 'b', '']);
  expect(html.match(/>Model C</g)).toHaveLength(1);

  document.body.innerHTML = html;
  const menus = [...document.querySelectorAll('select')];
  expect(menus.map((menu) => menu.value)).toEqual(['a', 'b', '']);
  fillModelMenus(menus);
  for (const menu of menus)
    expect([...menu.options].map((option) => option.value)).toEqual(['', 'a', 'b', 'c']);
  expect(menus.map((menu) => menu.value)).toEqual(['a', 'b', '']);
});
