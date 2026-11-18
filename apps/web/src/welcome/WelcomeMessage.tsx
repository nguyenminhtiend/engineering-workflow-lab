import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMessage } from './message.ts';

type MessageState =
  | { status: 'loading' }
  | { status: 'success'; message: string }
  | { status: 'error' };

export function WelcomeMessage() {
  const [state, setState] = useState<MessageState>({ status: 'loading' });
  const request = useRef<AbortController | null>(null);

  const loadMessage = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });

    fetchMessage(controller.signal).then(
      (message) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', message });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ status: 'error' });
        }
      },
    );
  }, []);

  useEffect(() => {
    loadMessage();
    return () => request.current?.abort();
  }, [loadMessage]);

  return (
    <section aria-labelledby="message-heading" className="welcome-message">
      <h2 id="message-heading">From the lab</h2>
      <p aria-atomic="true" aria-live="polite" id="welcome-message">
        {state.status === 'loading'
          ? 'Loading your welcome message…'
          : state.status === 'success'
            ? state.message
            : 'We couldn’t load your welcome message. Try again.'}
      </p>
      <button
        aria-controls="welcome-message"
        className="workflow-link message-button"
        disabled={state.status === 'loading'}
        onClick={loadMessage}
        type="button"
      >
        {state.status === 'loading'
          ? 'Loading…'
          : state.status === 'error'
            ? 'Try again'
            : 'Refresh message'}
      </button>
    </section>
  );
}
