/**
 * Migration đánh số tăng dần. Chỉ thêm vào cuối, không sửa migration đã phát hành:
 * index + 1 là `user_version` sau khi chạy.
 */
export const MIGRATIONS: string[] = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    progress TEXT,
    log_tail TEXT NOT NULL DEFAULT '[]',
    result TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT
  );
  CREATE INDEX jobs_kind_created ON jobs (kind, created_at DESC);`,
]
