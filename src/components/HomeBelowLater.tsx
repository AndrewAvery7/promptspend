import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from 'react';
import { drawnBelow } from '@/lib/static-shell';
import type { HomeBelow } from './HomeBelow';

/**
 * The blocks under the calculator, whose code is fetched as a visitor nears them.
 *
 * They are screens below the first one, so their code was weight for everyone
 * and use to few. The build has already drawn them into the page (`HomeShell`),
 * so that drawing stays, every word and link of it, until the live one is here.
 * If the live one never comes, nothing is missing.
 */
export function HomeBelowLater(props: ComponentProps<typeof HomeBelow>) {
  const [Live, setLive] = useState<typeof HomeBelow | null>(null);
  const [drawn] = useState(drawnBelow);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    const load = () =>
      void import('./HomeBelow').then(
        (module) => !gone && setLive(() => module.HomeBelow),
        () => undefined,
      );
    let watcher: IntersectionObserver | undefined;
    if (drawn && box.current && typeof IntersectionObserver !== 'undefined') {
      watcher = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          watcher?.disconnect();
          load();
        },
        { rootMargin: '900px 0px' },
      );
      watcher.observe(box.current);
    } else {
      load();
    }
    return () => {
      gone = true;
      watcher?.disconnect();
    };
  }, [drawn]);

  if (Live) return <Live {...props} />;
  // Both of the drawing's buttons open the same screen (HomeBelow.tsx).
  const press = (event: MouseEvent) => {
    if ((event.target as Element).closest('button')) props.onOpenData();
  };
  // Our own build's HTML, read back from this page.
  return <div ref={box} onClick={press} dangerouslySetInnerHTML={{ __html: drawn ?? '' }} />;
}
