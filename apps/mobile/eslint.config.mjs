import { defineConfig, globalIgnores } from 'eslint/config';
import expoConfig from 'eslint-config-expo/flat.js';

export default defineConfig([
  globalIgnores(['dist/*']),
  expoConfig,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // The iPhone's engine lacks parts of Intl that Node and Android have, and a
    // figure written on its own misses the phone's region. Both have reached
    // iPhones, so every number and date goes through one file.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/format.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]',
          message:
            'Use @/lib/format. For text that leaves the phone, use formatCount or formatMoney from @promptspend/core.',
        },
        {
          selector: 'Identifier[name="Intl"]',
          message: 'Use @/lib/format, the only file that may call Intl.',
        },
      ],
    },
  },
]);
