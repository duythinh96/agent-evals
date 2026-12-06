import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Docker, IMAGE_REPO, LABEL_CREATED, LABEL_RUN } from './docker.ts'

export interface JanitorOptions {
  runsTmpDir: string
  jobsTmpDir: string
  /** Run/job đang chạy: không đụng container hay thư mục tạm của chúng. */
  activeIds: Set<string>
  tmpDays: number
  jobDays: number
  containerMaxAgeMin: number
  /** Xóa image runner không phải tag hiện tại. */
  removeImagesExcept?: string
  now?: number
}

export interface JanitorReport {
  containers: number
  tmpDirs: number
  images: number
}

function oldDirs(dir: string, maxAgeMs: number, now: number, keep: Set<string>): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !keep.has(e.name))
    .filter((e) => now - statSync(join(dir, e.name)).mtimeMs > maxAgeMs)
    .map((e) => join(dir, e.name))
}

/**
 * Dọn phần thừa: container agent-evals không thuộc run đang chạy hoặc quá tuổi, thư mục .tmp quá hạn,
 * (tùy chọn) image runner cũ. Dữ liệu report trong SQLite không bị đụng tới.
 */
export async function cleanup(docker: Docker, o: JanitorOptions): Promise<JanitorReport> {
  const now = o.now ?? Date.now()
  const report: JanitorReport = { containers: 0, tmpDirs: 0, images: 0 }

  const containers = await docker.listByLabel(LABEL_RUN).catch(() => [])
  for (const c of containers) {
    const runId = c.labels[LABEL_RUN] ?? ''
    const created = Number(c.labels[LABEL_CREATED] ?? 0)
    const tooOld = now - created > o.containerMaxAgeMin * 60_000
    if (!o.activeIds.has(runId) || tooOld) {
      if (await docker.rm(c.id)) report.containers++
    }
  }

  const day = 24 * 3600_000
  for (const d of [...oldDirs(o.runsTmpDir, o.tmpDays * day, now, o.activeIds), ...oldDirs(o.jobsTmpDir, o.jobDays * day, now, o.activeIds)]) {
    rmSync(d, { recursive: true, force: true })
    report.tmpDirs++
  }

  if (o.removeImagesExcept) {
    for (const tag of await docker.listImages(IMAGE_REPO).catch(() => [])) {
      if (tag !== o.removeImagesExcept) {
        // Image đang được dùng bị Docker từ chối: bỏ qua, không đếm, xử lý tiếp tag còn lại.
        if (await docker.removeImage(tag).catch(() => false)) report.images++
      }
    }
  }
  return report
}
