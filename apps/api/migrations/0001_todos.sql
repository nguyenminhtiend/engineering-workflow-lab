CREATE TABLE lists (
  id TEXT PRIMARY KEY NOT NULL,
  credential_hash TEXT NOT NULL
);

CREATE TABLE tasks (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  list_id TEXT NOT NULL REFERENCES lists(id),
  title TEXT NOT NULL CHECK (length(title) > 0),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1))
);

CREATE INDEX tasks_list_order ON tasks(list_id, sequence DESC);
