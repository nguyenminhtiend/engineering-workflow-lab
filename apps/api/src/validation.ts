import { InvalidInput } from './errors.ts';

export type TaskChanges = { title: string | null; completed: boolean | null };

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new InvalidInput('A JSON object is required.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InvalidInput('A JSON object is required.');
  }
  return body as Record<string, unknown>;
}

function readTitle(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new InvalidInput('Title must be a non-empty string.');
  }
  return value.trim();
}

/** Body for creating a task: only `title`. */
export function parseNewTask(body: Record<string, unknown>): { title: string } {
  const title = readTitle(body.title);
  if (Object.keys(body).some((key) => key !== 'title')) {
    throw new InvalidInput('Only title may be supplied when creating a task.');
  }
  return { title };
}

/** Body for changing a task: `title` and/or `completed`. A missing field stays null. */
export function parseTaskChanges(body: Record<string, unknown>): TaskChanges {
  const hasTitle = Object.hasOwn(body, 'title');
  const hasCompleted = Object.hasOwn(body, 'completed');
  if (
    (!hasTitle && !hasCompleted) ||
    Object.keys(body).some((key) => key !== 'title' && key !== 'completed')
  ) {
    throw new InvalidInput('Supply title and/or completed.');
  }
  const title = hasTitle ? readTitle(body.title) : null;
  let completed: boolean | null = null;
  if (hasCompleted) {
    if (typeof body.completed !== 'boolean') {
      throw new InvalidInput('Completed must be a boolean.');
    }
    completed = body.completed;
  }
  return { title, completed };
}
