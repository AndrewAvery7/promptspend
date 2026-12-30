import { redirectSystemPath } from '@/app/+native-intent';
import { appPathFor } from '@/lib/websiteLinks';

const SITE = 'https://promptspend.com';

describe('links to website pages', () => {
  it.each([
    ['/models/gpt-5-6-sol/', '/compare?details=gpt-5-6-sol'],
    ['/models/gpt-5-6-sol', '/compare?details=gpt-5-6-sol'],
    ['/models/gpt-5-6-sol/?utm_source=x#prices', '/compare?details=gpt-5-6-sol'],
    ['/models/', '/compare'],
    ['/models', '/compare'],
    ['/images/google-nano-banana-2/', '/images?model=google-nano-banana-2'],
    ['/images/compare/a-vs-b/', '/images'],
    ['/video/openai-sora-2/', '/video?model=openai-sora-2'],
    ['/video/compare/a-vs-b/', '/video'],
  ])('opens %s at %s', (page, screen) => {
    expect(appPathFor(SITE + page)).toBe(screen);
  });

  it.each([
    `${SITE}/estimate/?m=gpt-5.6-sol`,
    `${SITE}/modelsx/`,
    `${SITE}.example/models/a/`,
    'promptspend://home',
    '/images?model=google-nano-banana-2',
    '/compare',
    '/',
    '',
  ])('passes %s on as it came', (link) => {
    expect(appPathFor(link)).toBe(link);
    expect(redirectSystemPath({ path: link, initial: true })).toBe(link);
  });
});
