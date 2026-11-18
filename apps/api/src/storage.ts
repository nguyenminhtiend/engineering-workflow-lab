import type { TaskChanges } from './validation.ts';

type TaskRow = { id: string; title: string; completed: number };
export type Task = { id: string; title: string; completed: boolean };

function toTask(row: TaskRow): Task {
  return { id: row.id, title: row.title, completed: row.completed === 1 };
}

async function rows<T>(statement: D1PreparedStatement): Promise<T[]> {
  const result = await statement.all<T>();
  if (!result.success) throw new Error('Storage operation failed');
  return result.results;
}

export async function createList(db: D1Database, id: string, credentialHash: string) {
  await rows(
    db.prepare('INSERT INTO lists (id, credential_hash) VALUES (?1, ?2)').bind(id, credentialHash),
  );
}

export async function listMatchesCredential(
  db: D1Database,
  listId: string,
  credentialHash: string,
): Promise<boolean> {
  const found = await rows(
    db
      .prepare('SELECT id FROM lists WHERE id = ?1 AND credential_hash = ?2')
      .bind(listId, credentialHash),
  );
  return found.length > 0;
}

export async function listTasks(db: D1Database, listId: string): Promise<Task[]> {
  const result = await rows<TaskRow>(
    db
      .prepare('SELECT id, title, completed FROM tasks WHERE list_id = ?1 ORDER BY sequence DESC')
      .bind(listId),
  );
  return result.map(toTask);
}

export async function insertTask(db: D1Database, listId: string, title: string): Promise<Task> {
  const [created] = await rows<TaskRow>(
    db
      .prepare(
        'INSERT INTO tasks (id, list_id, title) VALUES (?1, ?2, ?3) RETURNING id, title, completed',
      )
      .bind(crypto.randomUUID(), listId, title),
  );
  return toTask(created);
}

/** Returns null when the task does not exist in this list. */
export async function updateTask(
  db: D1Database,
  listId: string,
  taskId: string,
  changes: TaskChanges,
): Promise<Task | null> {
  // One statement validates ownership and changes both fields atomically.
  const [updated] = await rows<TaskRow>(
    db
      .prepare(
        `UPDATE tasks SET title = COALESCE(?1, title), completed = COALESCE(?2, completed)
     WHERE list_id = ?3 AND id = ?4 RETURNING id, title, completed`,
      )
      .bind(
        changes.title,
        changes.completed === null ? null : Number(changes.completed),
        listId,
        taskId,
      ),
  );
  return updated ? toTask(updated) : null;
}

/** Returns false when the task does not exist in this list. */
export async function deleteTask(db: D1Database, listId: string, taskId: string): Promise<boolean> {
  const result = await rows(
    db
      .prepare('DELETE FROM tasks WHERE list_id = ?1 AND id = ?2 RETURNING id')
      .bind(listId, taskId),
  );
  return result.length > 0;
}
