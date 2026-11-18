import type { RefObject } from 'react';
import type { AccessProblem } from './useTodoList.ts';

function recoveryLabel(accessProblem: AccessProblem | null, hasTodos: boolean): string {
  if (accessProblem === 'lost') return 'Start a new list';
  if (accessProblem === 'changed') return 'Open current list';
  return hasTodos ? 'Refresh tasks' : 'Retry';
}

export function RecoveryNotice({
  accessProblem,
  busy,
  buttonRef,
  failure,
  hasTodos,
  onRecover,
}: {
  accessProblem: AccessProblem | null;
  busy: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  failure: string | null;
  hasTodos: boolean;
  onRecover: () => void;
}) {
  return (
    <div className="todo-notice">
      <div role="alert">
        {accessProblem === 'lost' ? (
          <p>This browser can no longer access your saved list. You can start a new list.</p>
        ) : null}
        {accessProblem === 'changed' ? (
          <p>This browser is using a different list. Open the current list to make changes.</p>
        ) : null}
        {failure ? <p>{failure}</p> : null}
      </div>
      <button aria-disabled={busy} onClick={onRecover} ref={buttonRef} type="button">
        {recoveryLabel(accessProblem, hasTodos)}
      </button>
    </div>
  );
}
