/**
 * Whether a page must skip the third-party scripts that send its address raw
 * (Ahrefs Web Analytics, Microsoft Clarity, the Meta Pixel and LinkedIn Insight
 * Tag): when the page's own address, or
 * the address it was reached from, carries an alert link's private key
 * (`PRIVATE_ADDRESS_PARAMS`). Neither script lets us clean the address first,
 * so skipping the page is the only way to keep the key from them.
 */
import { PRIVATE_ADDRESS_PARAMS } from './config';

/** Whether an address carries an alert link's private key. Unparseable addresses count as carrying one. */
export function carriesPrivateKey(address: string): boolean {
  if (!address) return false;
  try {
    const url = new URL(address);
    return (
      PRIVATE_ADDRESS_PARAMS.some((name) => url.searchParams.has(name)) || hashCarriesPrivateKey(url.hash)
    );
  } catch {
    return true;
  }
}

/** Whether the part after `#` is a private key (`#alerts=<token>`), where links emailed since 2027 put it. */
export function hashCarriesPrivateKey(hash: string): boolean {
  return PRIVATE_ADDRESS_PARAMS.some((name) => hash.startsWith(`#${name}=`));
}

/** Whether this page view's address or referrer carries an alert link's private key. */
export function pageCarriesPrivateKey(href: string, referrer: string): boolean {
  return carriesPrivateKey(href) || carriesPrivateKey(referrer);
}
