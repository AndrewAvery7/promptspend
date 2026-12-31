/** Whether a browser would show this answer inside a page on another site. */
export function frameable(headers: Pick<Headers, 'get'>): boolean {
  const policies = [
    ...(headers.get('content-security-policy') ?? '').matchAll(/(?:^|[;,])\s*frame-ancestors\s+([^;,]*)/gi),
  ];
  // Where a policy names who may frame a page, browsers ignore the older
  // header. With several policies, every one must allow it.
  if (policies.length > 0) return policies.every(([, who]) => who!.trim().toLowerCase() !== "'none'");
  return !/(?:^|,)\s*(deny|sameorigin)\s*(?:,|$)/i.test(headers.get('x-frame-options') ?? '');
}
