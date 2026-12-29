import adoptionJson from '../../data/adoption.json';
import type { AdoptionFile } from '@/lib/adoption';
import { OPEN_VSX_URL, VSCODE_MARKETPLACE_URL } from '@/lib/links';

// Not validated here: src/lib/adoption.test.ts checks the committed file and
// scripts/sync-adoption.ts checks it before every write, so the page ships no
// validator (the homepage's script budget, scripts/check-bundle-budget.ts).
const ADOPTION = adoptionJson as AdoptionFile;

/**
 * The tools PromptSpend plugs into, each linked to the page that says how.
 * Only names the project's own install pages already document (src/content/
 * information/mcp.md, github-action.md, the app page and the extension
 * listings): a "works with" claim nobody can follow to an install step is the
 * kind of logo wall this site does not do. Cursor is not listed beside Grok
 * Build because it is the same editor under its new name (CHANGELOG, app 0.2.3).
 */
function worksWith(base: string): Array<{ name: string; href: string; external?: boolean }> {
  const mcp = `${base}mcp/`;
  return [
    { name: 'Claude Code', href: mcp },
    { name: 'Claude.ai', href: mcp },
    { name: 'ChatGPT', href: mcp },
    { name: 'Windsurf', href: mcp },
    { name: 'Grok Build', href: mcp },
    { name: 'VS Code', href: VSCODE_MARKETPLACE_URL, external: true },
    { name: 'VSCodium', href: OPEN_VSX_URL, external: true },
    { name: 'GitHub Actions', href: `${base}github-action/` },
    { name: 'iPhone', href: `${base}app/` },
    { name: 'Android', href: `${base}app/` },
  ];
}

/**
 * The homepage's social proof, under the calculator: where PromptSpend runs, and how
 * often its packages have been downloaded.
 *
 * Added after an outside audit (December 2026) marked the site down for having
 * no visible social proof. The site has no accounts, so it cannot honestly
 * claim a number of users. What it can show is what the registries count,
 * with a link to each count and the date it was read, the same way every price
 * on the site names its source. The note says the counts include automated
 * installs, because they do.
 *
 * Drawn inside `HomeBelow`, so it is in the homepage's pre-drawn HTML too
 * (scripts/build-chrome-data.ts): a crawler that runs no script still sees it.
 */
export function AdoptionStrip({ base }: { base: string }) {
  // The newest row's date; ISO dates compare as strings.
  const countedOn = ADOPTION.counts.reduce(
    (latest, row) => (row.countedOn > latest ? row.countedOn : latest),
    '',
  );
  const counts = ADOPTION.counts.filter((row) => row.total > 0);
  return (
    <section className="proof" aria-labelledby="proof-title">
      <div className="proof__works">
        <h2 className="proof__eyebrow" id="proof-title">
          Works with
        </h2>
        {/* `role="list"` because `list-style: none` strips list semantics in Safari. */}
        <ul className="proof__tools" role="list">
          {worksWith(base).map((tool) => (
            <li key={tool.name}>
              <a
                className="proof__tool"
                href={tool.href}
                {...(tool.external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
              >
                {tool.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
      {counts.length > 0 && countedOn && (
        <div className="proof__counts">
          <ul className="proof__figures" role="list">
            {counts.map((row) => (
              <li key={row.id} className="proof__figure">
                <b className="proof__number">{row.total.toLocaleString('en-US')}</b>{' '}
                <span>
                  {row.label}, per{' '}
                  <a href={row.url} target="_blank" rel="noreferrer noopener">
                    {row.registry}
                  </a>
                  {row.countedOn !== countedOn ? ` (as of ${row.countedOn})` : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="proof__note">
            Registry totals since launch, counted {countedOn}. They include automated installs, so they count
            downloads, not people.
          </p>
        </div>
      )}
    </section>
  );
}
