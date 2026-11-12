import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
export class Store {
  db: DatabaseSync;
  constructor(public root: string) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(join(root, "app.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(kind,id))",
    );
    for (const r of this.list<any>("runs"))
      if (["queued", "running", "grading"].includes(r.status)) {
        r.status = "interrupted";
        r.error = "Service đã khởi động lại; trial không tự chạy lại";
        this.put("runs", r.id, r);
      }
  }
  put(kind: string, id: string, payload: unknown) {
    this.db
      .prepare(
        "INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload",
      )
      .run(kind, id, JSON.stringify(payload), Date.now());
  }
  get<T>(kind: string, id: string): T {
    const r = this.db
      .prepare("SELECT payload FROM records WHERE kind=? AND id=?")
      .get(kind, id) as any;
    if (!r) throw Error("Không tìm thấy dữ liệu");
    return JSON.parse(r.payload);
  }
  list<T>(kind: string): T[] {
    return this.db
      .prepare("SELECT payload FROM records WHERE kind=? ORDER BY created DESC")
      .all(kind)
      .map((r: any) => JSON.parse(r.payload));
  }
  delete(kind: string, id: string) {
    this.db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
  }
  close() {
    this.db.close();
  }
}
