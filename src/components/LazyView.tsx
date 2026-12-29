import { Component, Suspense, useEffect, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Called once the view is on the page, whether its code was already here or not. */
  onShown: () => void;
}

/**
 * A view whose code is fetched the first time it is opened.
 *
 * The fetch can fail: the connection drops, or the site was updated while this
 * tab was open and the file it names is gone. Reloading cures both, and loses
 * nothing, because the estimate lives in the address.
 */
export class LazyView extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error): void {
    // A bug inside the view is the page's own boundary's to explain.
    if (!isLoadFailure(error)) throw error;
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="state-message" role="alert">
          <p>This part of the page could not be loaded. Your estimate is kept.</p>
          <p>
            <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
              Reload the page
            </button>
          </p>
        </div>
      );
    }
    return (
      <Suspense
        fallback={
          <p className="state-message" role="status">
            Loading…
          </p>
        }
      >
        {this.props.children}
        <Shown run={this.props.onShown} />
      </Suspense>
    );
  }
}

/** Suspense holds this back with its siblings, so it runs when they are really there. */
function Shown({ run }: { run: () => void }) {
  useEffect(run, [run]);
  return null;
}

/** What browsers and Vite say when a script or its stylesheet cannot be fetched. */
function isLoadFailure(error: Error): boolean {
  return /dynamically imported module|importing a module script failed|preload CSS/i.test(error.message);
}
