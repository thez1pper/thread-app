import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Changing this key (e.g. the route) clears a previous failure. */
  resetKey: string;
}
interface State {
  failed: boolean;
}

/**
 * Keeps a render error on one page from blanking the whole app. Nothing about the content reaches
 * the console – only the error type – because notes and habit names may be in component props.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, _info: ErrorInfo): void {
    console.error("page failed to render:", error instanceof Error ? error.name : typeof error);
  }

  override componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="glass card" role="alert">
        <h2 className="card-title">This page hit an error</h2>
        <p className="muted">Your records are on the server; nothing is lost unless the sync pill said “Not synced”. Try again, or go back to Today.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => this.setState({ failed: false })}>
            Try again
          </button>
          <a href="/today" className="btn">
            Go to Today
          </a>
        </div>
      </div>
    );
  }
}
