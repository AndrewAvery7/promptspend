/**
 * Where a link to a promptspend.com page opens inside the app.
 *
 * The phone hands the app only the addresses it has claimed (`app.json` and
 * `public/.well-known/apple-app-site-association`). `/estimate` needs no help:
 * the app has a screen with that name. A page the app has no screen for opens
 * the section it belongs to. Anything else is passed on as it came.
 */
const PAGE =
  /^(https:\/\/promptspend\.com)?\/(models|images|video)(?:\/([a-z0-9-]*)(\/[^?#]*)?)?(?:[?#].*)?$/;

const SECTIONS = {
  models: { path: '/compare', parameter: 'details' },
  images: { path: '/images', parameter: 'model' },
  video: { path: '/video', parameter: 'model' },
} as const;

export function appPathFor(link: string): string {
  const [, site, name, page, rest] = PAGE.exec(link) ?? [];
  // `/images?model=…` without the website in front is the app's own address.
  if (!name || (!site && page === undefined)) return link;
  const section = SECTIONS[name as keyof typeof SECTIONS];
  // `/images/compare/a-vs-b/` and the like have no screen of their own.
  const deeper = rest !== undefined && rest !== '/';
  return page && !deeper ? `${section.path}?${section.parameter}=${page}` : section.path;
}
