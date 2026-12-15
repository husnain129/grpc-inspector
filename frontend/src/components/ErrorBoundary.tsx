import { Component, type ReactNode } from 'react';

type State = { error: Error | null };

// Shows a render crash instead of leaving the window blank.
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-xl rounded-xl border border-red-500/30 bg-red-500/5 p-5">
          <div className="text-sm font-semibold text-red-500">Something went wrong in the interface</div>
          <pre className="selectable mt-3 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--color-muted-foreground)]">
            {error.message}
            {'\n\n'}
            {error.stack}
          </pre>
          <div className="mt-4 flex gap-2">
            <button className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-foreground)]"
              onClick={() => this.setState({ error: null })}>Try again</button>
            <button className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs"
              onClick={() => { localStorage.removeItem('grpc-inspector-ui'); location.reload(); }}>Reset open tabs and reload</button>
          </div>
        </div>
      </div>
    );
  }
}
