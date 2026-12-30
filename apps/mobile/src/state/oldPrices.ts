import { createContext, useEffect, useState } from 'react';

import { oldPricesDay } from '@/lib/priceCheck';
import { useOnReturn } from '@/lib/useOnReturn';

/** The day the text prices on this phone were checked, once they are over a day old. */
export const OldPricesDay = createContext<string | null>(null);

/** The same for image and video prices, which are downloaded on their own. */
export function useOldPricesDay(refreshedAt: Date | undefined): string | null {
  const [now, setNow] = useState(() => new Date());
  useOnReturn(() => setNow(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return refreshedAt ? oldPricesDay(refreshedAt, now) : null;
}
