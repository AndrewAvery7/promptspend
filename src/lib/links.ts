/**
 * Where the catalog can be installed from, in one place.
 *
 * These are shown by the app (`src/config.ts` re-exports them) and written into
 * `llms.txt` at build time by `src/lib/seo/llms.ts`. A marketplace URL that
 * differs between the two is one that is wrong in at least one of them, which
 * is the same reasoning that put `MCP_INSTALL_COMMAND` in a single constant.
 *
 * They live here rather than in `src/config.ts` because that module reads
 * `import.meta.env` for the alerts origin and the base path. `scripts/build-pages.ts`
 * runs under plain Node, where `import.meta.env` is undefined and the first
 * property access throws — so the generator cannot import the app's config, and
 * a shared module with no environment access is what both sides can hold.
 */

/** The MCP server on npm. */
export const MCP_PACKAGE_URL = 'https://www.npmjs.com/package/@promptspend/mcp';

/** The same server, hosted, for clients that take a URL instead of a command. */
export const MCP_HOSTED_URL = 'https://promptspend.dev/mcp';

/** The CI price check and the Agent Skill, both documented in the repository. */
export const GITHUB_ACTION_URL = 'https://github.com/AndrewAvery7/promptspend/tree/main/github-action';
export const AGENT_SKILL_URL = 'https://github.com/AndrewAvery7/promptspend/tree/main/skills';

/**
 * The extension, on both marketplaces.
 *
 * The Marketplace is the route VS Code itself uses. Open VSX carries the same
 * build for the editors that cannot reach it — Grok Build, Windsurf, VSCodium —
 * which between them are a large share of the people who are metered per token.
 */
export const VSCODE_MARKETPLACE_URL =
  'https://marketplace.visualstudio.com/items?itemName=promptspend.promptspend';
export const OPEN_VSX_URL = 'https://open-vsx.org/extension/promptspend/promptspend';

/** The LinkedIn company page. Also listed in the Organization `sameAs`. */
export const LINKEDIN_URL = 'https://www.linkedin.com/company/promptspend/';

/**
 * The native apps, on both stores.
 *
 * The App Store URL carries no country segment, so Apple sends each visitor to
 * their own storefront rather than the US one. These are also what the printed
 * QR codes under `public/store/` encode, so changing either means regenerating
 * those too.
 */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6800386428';
export const APP_STORE_ID = '6800386428';
export const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=com.promptspend.app';

/**
 * The permanent page for both apps, relative to the site root. The launch
 * banner can be dismissed; this page, and every link to it, cannot.
 */
export const APP_PAGE_PATH = '/app/';

/** What to type in a terminal, for people who would rather not click. */
export const VSCODE_INSTALL_COMMAND = 'code --install-extension promptspend.promptspend';

/**
 * The MCP install command, in one place because it is shown in three — the
 * landing view, the Data & Alerts panel, and `llms.txt`.
 */
export const MCP_INSTALL_COMMAND = 'claude mcp add promptspend -- npx -y @promptspend/mcp';

/**
 * The words on the site's navigation, in one place.
 *
 * Three headers draw them: the calculator's (`Header.tsx`), the Receipt page's
 * (`ReceiptPage.tsx`) and the generated pages' (`layout` in `seo/render.ts`).
 * They are separate pieces of code because the calculator's is a live
 * component, the Receipt's is a second entry point and the generated pages ship
 * no JavaScript - and each had its own copy of these words until the Receipt
 * page lost the Free Tiers link and the generated pages had no header at all.
 */
export const NAV_LABELS = {
  estimate: 'Estimate',
  compare: 'Compare',
  learn: 'Learn',
  data: 'Data & Alerts',
  receipt: 'PromptSpend It',
  freeTiers: 'Free Tiers',
  articles: 'Articles',
} as const;

/** The two policy pages, relative to the site root. */
export const SUPPORT_PATH = '/support/';
export const PRIVACY_PATH = '/privacy/';
export const TERMS_PATH = '/terms/';
export const ACCESSIBILITY_PATH = '/accessibility/';
/** The scoreboard of how many prices were seen on the vendor's page. */
export const ACCURACY_PATH = '/accuracy/';
/** Worked bills with exact answers, for testing code that turns tokens into dollars. */
export const COST_MATH_PATH = '/cost-math/';

/** The questions page (src/content/information/faq.md, answers in src/lib/seo/faq.ts). */
export const FAQ_PATH = '/faq/';
