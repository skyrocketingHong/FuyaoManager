import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, Card, Result } from "antd";

export function ErrorFallbackView({ title, retryLabel, onRetry, homeLink }: {
  title: string;
  retryLabel: string;
  onRetry: () => void;
  homeLink?: ReactNode;
}) {
  return (
    <section className="panel" role="alert">
      <div className="panel-body">
        <Result
          status="error"
          title={title}
          extra={
            <div className="control-group">
              <Button type="primary" onClick={onRetry}>{retryLabel}</Button>
              {homeLink}
            </div>
          }
        />
      </div>
    </section>
  );
}

export function RouteErrorView({ title, reloadLabel, homeLink, onReload = () => window.location.reload() }: {
  title: string;
  reloadLabel: string;
  homeLink?: ReactNode;
  onReload?: () => void;
}) {
  return (
    <main className="auth-screen" role="alert">
      <Card className="auth-card">
        <Result
          status="error"
          title={title}
          extra={
            <div className="control-group">
              <Button type="primary" onClick={onReload}>{reloadLabel}</Button>
              {homeLink}
            </div>
          }
        />
      </Card>
    </main>
  );
}

type BoundaryProps = { resetKey: string; children: ReactNode; renderFallback: (retry: () => void) => ReactNode };

class Boundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page render failed", error, info.componentStack);
  }
  componentDidUpdate(previous: BoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.renderFallback(() => this.setState({ failed: false }));
  }
}

export function ErrorBoundary({ resetKey, renderFallback, children }: BoundaryProps) {
  return <Boundary resetKey={resetKey} renderFallback={renderFallback}>{children}</Boundary>;
}
