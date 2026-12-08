CREATE TABLE participants (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  condition TEXT NOT NULL,
  assigned_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  submitted_at INTEGER,
  exited_at INTEGER,
  answers TEXT,
  events TEXT NOT NULL DEFAULT '[]',
  duration REAL,
  version TEXT NOT NULL DEFAULT 'campus-2026-12-v1'
);
