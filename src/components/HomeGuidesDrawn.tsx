import { Suspense, lazy, useState } from 'react';
import { drawnGuides } from '@/lib/static-shell';

const Guides = lazy(async () => ({ default: (await import('./HomeGuides')).HomeGuides }));

/**
 * The lists of guides at the foot of the home page.
 *
 * They are links and nothing else, and the build and the app would draw them
 * from the same facts. So the build's drawing (`HomeShell`) stays, and its code
 * and list of newest models are fetched only where there is no drawing: the
 * development server and the tests.
 */
export function HomeGuidesDrawn() {
  const [drawn] = useState(drawnGuides);
  // Our own build's HTML, read back from this page.
  if (drawn) return <div dangerouslySetInnerHTML={{ __html: drawn }} />;
  return (
    <Suspense fallback={null}>
      <Guides base={import.meta.env.BASE_URL} newest={__PS_NEWEST_MODELS__} />
    </Suspense>
  );
}
