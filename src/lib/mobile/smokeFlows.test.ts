import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as smoke from '../../../apps/mobile/scripts/prepare-smoke-build.mjs';

const read = (file: string) => readFileSync(file, 'utf8');
const flows = globSync('apps/mobile/maestro/**/*.yaml');

/** The app's source as one line, with `{expressions}` left as they are. Its examples are named in the shared list. */
const source = [...globSync('apps/mobile/src/**/*.{ts,tsx}'), 'packages/core/src/example-workloads.ts']
  .filter((file) => !file.includes('__tests__'))
  .map(read)
  .join('\n')
  .replace(/\s+/g, ' ');

/** Labels put together at run time or drawn by the phone, with why each is fine. */
const COMPOSED: Record<string, string> = {
  'Prices (last )?checked .*': 'Prices checked today',
  'Prices last checked .*Connect to update.*':
    '`Prices last checked ${formatPastDay(day, now)}. Connect to update.`',
  'Prices checked .*': '`Prices checked ${formatPastDay(checked)}`',
  'What are you building\\?': 'What are you building?',
  '1, .* a month, cheapest':
    '`${index + 1}, ${model.displayName}, ${company}, ${formatMoney(scaled.perMonth)} a month, ${',
  'Model: .*\\. Change': '`Model: ${selectedModel.displayName}. Change`',
  'Get price alerts for these models':
    "`Get price alerts for ${rows.length === 1 ? 'this model' : 'these models'}`",
  'Saved as .*': '`Saved as ${saved.name}`',
  'More actions for Support chatbot': '`More actions for ${scenario.name}`',
  'Support chatbot, .* a day · .*': '} a day`, savedOn(scenario.savedAt)',
  'GPT-5\\.4, OpenAI.*': '`${model.displayName}, ${catalog.providerName(model)}',
  '12 tokens, exact, for GPT-5\\.4': '`${tokens} tokens, exact, for ${modelName}`',
  // Whichever of the two the page shows; the test build gets the second.
  'Email Alert Center|Alert service unavailable': 'Alert service unavailable',
  'System prompt text.*': 'accessibilityLabel={`${label} text`}',
  '1,?234': 'value={numericValue}',
};

function selectors(flow: string): string[] {
  return [
    ...read(flow).matchAll(/(?:visible|tapOn|text|element|assertVisible|assertNotVisible): '([^']+)'/g),
  ].map(([, label]) => label!);
}

describe('phone smoke flows', () => {
  it('cover the seven journeys', () => {
    expect(flows.filter((file) => /[\\/]\d-/.test(file))).toHaveLength(7);
  });

  it.each(flows)('%s names only labels the app still has', (flow) => {
    for (const label of selectors(flow)) {
      const wanted = COMPOSED[label] ?? label.replace('(?i)open', 'Open');
      const pieces = COMPOSED[label] ? [wanted] : wanted.split(/\.\*/).map((part) => part.replace(/\\/g, ''));
      for (const piece of pieces.map((part) => part.trim()).filter(Boolean)) {
        expect(source.includes(piece), `"${label}" in ${flow}`).toBe(true);
      }
    }
  });
});

describe('the build they run on', () => {
  const app = smoke.smokeAppConfig(JSON.parse(read('apps/mobile/app.json')));
  const firebase = smoke.smokeFirebaseConfig(JSON.parse(read('apps/mobile/firebase.json')));

  it('asks for no update, so the code under test is the code that runs', () => {
    expect(app.expo.updates).toEqual({ enabled: false });
  });

  it('counts nobody', () => {
    expect(JSON.stringify(app)).not.toContain('1009646958884508');
    expect(firebase['react-native'].analytics_collection_deactivated).toBe(true);
  });

  // The app switches crash reports on for itself after one launch, so a setting
  // could not keep them away from the real project; no project at all does.
  it('reports crashes to no Firebase project', () => {
    const real = [
      ...read('apps/mobile/firebase/google-services.json').matchAll(
        /"(?:project_number|project_id|mobilesdk_app_id|current_key)": "([^"]+)"/g,
      ),
      ...read('apps/mobile/firebase/GoogleService-Info.plist').matchAll(
        /<key>(?:API_KEY|GCM_SENDER_ID|GOOGLE_APP_ID|PROJECT_ID)<\/key>\s*<string>([^<]+)</g,
      ),
    ].map((match) => match[1]!);
    expect(real).toHaveLength(8);
    const test =
      JSON.stringify(smoke.smokeGoogleServices('com.promptspend.app')) +
      smoke.smokeAppleServices('com.promptspend.app');
    expect(real.filter((value) => new RegExp(`["> ]${value}["<]`).test(test))).toEqual([]);
    expect(test.match(/com\.promptspend\.app/g)).toHaveLength(2);
    expect(read('apps/mobile/scripts/prepare-smoke-build.mjs')).toMatch(
      /smokeGoogleServices\(android\.package\)[\s\S]*smokeAppleServices\(ios\.bundleIdentifier\)/,
    );
  });

  it('is the only thing that switches analytics off', () => {
    expect(read('apps/mobile/firebase.json')).not.toContain('analytics_collection_deactivated');
    expect(read('.github/workflows/android-build.yml')).not.toContain('prepare-smoke-build');
  });

  it('holds no secret', () => {
    expect(read('.github/workflows/mobile-smoke.yml')).not.toMatch(/secrets\./);
  });
});
