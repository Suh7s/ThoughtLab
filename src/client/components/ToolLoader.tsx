import { Component, Suspense, type ReactNode } from 'react';

interface Props {
  name: string;
  dismiss: () => void;
  children: ReactNode;
}

// Keep the active run intact if an optional module is unreachable.
export class ToolLoader extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    const { children, dismiss, name } = this.props;
    if (this.state.failed)
      return (
        <div role="alert" className="lab-banner">
          <p>
            Couldn’t open {name}. Your experiment is still here. Check your connection and reload the page if
            needed.
          </p>
          <button onClick={dismiss}>Dismiss</button>
        </div>
      );
    return (
      <Suspense
        fallback={
          <div role="status" className="tool-loading">
            Opening {name}… <button onClick={dismiss}>Cancel</button>
          </div>
        }
      >
        {children}
      </Suspense>
    );
  }
}
