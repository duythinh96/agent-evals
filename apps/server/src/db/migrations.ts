/**
 * Migration đánh số tăng dần. Chỉ thêm vào cuối, không sửa migration đã phát hành:
 * index + 1 là `user_version` sau khi chạy.
 */
export const MIGRATIONS: string[] = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
]
