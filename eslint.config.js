import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'coverage',
      'node_modules',
      'worker/node_modules',
      'worker/dist',
      'api/node_modules',
      'api/dist',
      'updates/node_modules',
      'updates/dist',
      'mcp/node_modules',
      'mcp/dist',
      'vscode/node_modules',
      'vscode/dist',
      // The Expo app has its own SDK-aware lint configuration and gate. Running
      // the web config over it both duplicates that work and treats generated
      // Metro bundles and Node maintenance scripts as browser source.
      'apps/mobile/**',
      // Wrangler's scratch directory. It holds the bundled output of the last
      // `wrangler dev` — machine-generated, transient, and linting it produced
      // a wall of errors about a file nobody wrote.
      '**/.wrangler',
      // Regenerated from wrangler.jsonc by `wrangler types` on every worker
      // typecheck. Half a megabyte of machine-written declarations, and not
      // ours to lint or to fix.
      'worker/worker-configuration.d.ts',
      'api/worker-configuration.d.ts',
      'updates/worker-configuration.d.ts',
      // Playwright's own output: traces, screenshots and a static HTML report.
      'test-results',
      'playwright-report',
      // Git worktrees, which land here as a complete second copy of the
      // repository nested inside the first. Linting it reports every problem
      // twice and, worse, reports false ones: the path-scoped override that
      // gives the service worker its globals matches `public/sw.js` and not
      // `.claude/worktrees/<branch>/public/sw.js`, so a checked-out branch
      // failed the lint with twenty-one undefined-global errors in a file that
      // is perfectly fine where it actually lives.
      '.claude',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // The phone app runs this package too, and the iPhone's engine lacks parts
    // of Intl. Plain U.S. grouping is the one thing every engine writes alike.
    files: ['packages/core/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Identifier[name="Intl"]', message: 'Not all of Intl exists on an iPhone.' },
        {
          selector:
            'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]:not([arguments.0.value="en-US"])',
          message: "Only toLocaleString('en-US') is safe on an iPhone.",
        },
      ],
    },
  },
  {
    // These are CLIs: printing is the point.
    files: ['scripts/**/*.ts', 'tools/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // The service worker runs in its own global scope — `self` and the
    // registration APIs, none of `window` or `document`.
    files: ['public/sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.serviceworker },
    },
  },
  {
    // The GitHub Action is plain ESM run by the Actions runner's Node, with no
    // build step, and its console output is the workflow-command protocol.
    // tools/*.mjs (the Explore artifact build) and the scripts the
    // workflows run without an install are plain Node ESM the same way.
    files: ['github-action/**/*.mjs', 'tools/**/*.mjs', 'scripts/**/*.mjs', '.github/scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    // The alerts worker runs on workerd. Its console output is not debug
    // clutter — logs are the only observability a Worker has, and the fan-out
    // counts printed after a notify run are how a delivery problem gets found.
    files: ['worker/**/*.ts', 'api/**/*.ts', 'updates/**/*.ts', 'mcp/**/*.ts', 'vscode/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.worker, ...globals.node },
    },
    rules: { 'no-console': 'off' },
  },
);
