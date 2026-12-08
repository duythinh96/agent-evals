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
  `CREATE TABLE skill_steps (
    skill TEXT NOT NULL,
    skill_hash TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (skill, skill_hash)
  );`,
  `CREATE TABLE runs (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    skill TEXT NOT NULL,
    status TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX runs_skill_created ON runs (skill, created_at DESC);
  CREATE TABLE trials (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    skill TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX trials_run ON trials (run_id);
  CREATE INDEX trials_skill ON trials (skill);
  CREATE TABLE prompt_sets (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    suite TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (run_id, suite)
  );`,
  // Trial khóa theo (run_id, id): hai run cùng suite/prompt sinh cùng trial ID không còn ghi đè nhau.
  // Dữ liệu cũ giữ nguyên run_id đã lưu; bản ghi từng bị ghi đè trước migration này không khôi phục được.
  `CREATE TABLE trials_new (
    id TEXT NOT NULL,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    skill TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (run_id, id)
  );
  INSERT INTO trials_new (id, run_id, skill, data, created_at) SELECT id, run_id, skill, data, created_at FROM trials;
  DROP TABLE trials;
  ALTER TABLE trials_new RENAME TO trials;
  CREATE INDEX trials_run ON trials (run_id);
  CREATE INDEX trials_skill ON trials (skill);`,
  // Bảng record chung của các nguồn đánh giá (Pi, Claude eval) và summary do agent viết (plan 00017).
  `CREATE TABLE eval_records (
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    case_id TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (run_id, source, case_id)
  );
  CREATE TABLE skill_summaries (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    skill TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX skill_summaries_run ON skill_summaries (run_id, created_at DESC);
  CREATE INDEX skill_summaries_skill ON skill_summaries (skill, created_at DESC);`,
]
