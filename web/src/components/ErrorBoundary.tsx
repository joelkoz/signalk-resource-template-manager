// Last line of defence: an unexpected render error shows a message instead of
// unmounting the whole app to a blank page.

import { Component, ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="list" role="alert">
        <h1>Something went wrong</h1>
        <p className="error">{this.state.error.message}</p>
        <p>
          Unsaved changes in the editor are lost. <button type="button" onClick={() => location.reload()}>Reload</button>
        </p>
      </main>
    )
  }
}
