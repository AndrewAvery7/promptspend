import { describe, expect, it } from 'vitest';
import { frameable } from './frameable';

const answer = (headers: Record<string, string>): boolean => frameable(new Headers(headers));

describe('who may frame an address, as a browser decides it', () => {
  it('refuses on either header alone', () => {
    expect(answer({ 'X-Frame-Options': 'DENY' })).toBe(false);
    expect(answer({ 'X-Frame-Options': 'sameorigin' })).toBe(false);
    expect(answer({ 'X-Frame-Options': 'DENY, DENY' })).toBe(false);
    expect(answer({ 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'" })).toBe(false);
  });

  it('lets frame-ancestors decide when both are sent', () => {
    expect(answer({ 'X-Frame-Options': 'DENY', 'Content-Security-Policy': 'frame-ancestors *' })).toBe(true);
    expect(
      answer({ 'X-Frame-Options': 'ALLOWALL', 'Content-Security-Policy': "frame-ancestors 'none'" }),
    ).toBe(false);
  });

  it('counts a page that says nothing as frameable', () => {
    expect(answer({})).toBe(true);
    expect(answer({ 'Content-Security-Policy': "default-src 'none'" })).toBe(true);
  });

  it('refuses when one of two policies does', () => {
    expect(answer({ 'Content-Security-Policy': "frame-ancestors *, frame-ancestors 'none'" })).toBe(false);
  });
});
