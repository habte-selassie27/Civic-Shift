import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = {
  readonly children: ReactNode;
  readonly fallback: ReactNode;
  readonly onError?: (() => void) | undefined;
};

type State = { readonly failed: boolean };

/** If WebGL or the 3D scene fails, keep the game playable with the SVG city. */
export class CityErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[civic] city view failed, using fallback', error, info);
    this.props.onError?.();
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
