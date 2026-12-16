import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Changing this (e.g. the page address) clears a previous error. */
  resetKey: string;
}

/**
 * Catches a crash in one page so the rest of the app stays usable. Saved data
 * (books, progress, lists) is in IndexedDB and is not affected.
 */
export class ErrorBoundary extends Component<Props, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // A page file that no longer exists usually means Fableframe was updated while open.
    const stale = /dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(
      error.message,
    );
    return (
      <div role="alert" className="grid min-h-full place-items-center bg-[#15110d] p-6 text-[#f4ead5]">
        <div className="max-w-md text-center">
          <h1 className="font-display text-3xl">This page stopped working</h1>
          <p className="mt-3 text-sm opacity-80">
            {stale
              ? 'Fableframe was updated or restarted while this page was open. Reloading fixes it.'
              : 'Something went wrong while showing this page. Your books, progress and lists are safe.'}
          </p>
          <p className="mt-2 text-xs opacity-50">Details: {error.message}</p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              onClick={() => location.reload()}
              className="rounded-full bg-[#f4ead5] px-5 py-2 text-sm text-[#15110d]"
            >
              Reload
            </button>
            <a href="/" className="rounded-full px-5 py-2 text-sm ring-1 ring-[#f4ead5]/40">
              Go to the entrance
            </a>
          </div>
        </div>
      </div>
    );
  }
}
