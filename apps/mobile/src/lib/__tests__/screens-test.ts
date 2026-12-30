import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { USAGE_SCREENS } from '../usageStats';

const APP = join(__dirname, '../../app');
const screens = readdirSync(APP)
  .filter((file) => file.endsWith('.tsx') && file !== '_layout.tsx' && file !== 'index.tsx')
  .map((file) => file.replace('.tsx', ''));

test('every screen is counted by name in usage statistics', () => {
  expect([...USAGE_SCREENS].sort()).toEqual([...screens].sort());
});

test.each([...screens, '_layout'])('%s has an error screen of its own', (screen) => {
  expect(readFileSync(join(APP, `${screen}.tsx`), 'utf8')).toMatch(
    /export \{ \w+ErrorBoundary as ErrorBoundary \} from '@\/components\/ErrorScreen';/,
  );
});

test('the root layout listens for errors outside any screen', () => {
  expect(readFileSync(join(APP, '_layout.tsx'), 'utf8')).toMatch(/<SafeAreaProvider>\s*<LateErrors \/>/);
});
