import type { ReactNode } from 'react';
import { jumpTo } from './jumpTo';

/** A pill that appears only when Tab reaches it, and moves the keyboard past what follows. */
export function SkipLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      className="skip-link"
      href={`#${to}`}
      onClick={(event) => {
        // In place: the address holds the visitor's estimate, and `#` opens views.
        if (jumpTo(to)) event.preventDefault();
      }}
    >
      {children}
    </a>
  );
}
