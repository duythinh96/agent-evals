import { LABEL_RUN, cleanup, imageTag, type JanitorReport } from '@agent-evals/runner'
import type { AppContext } from '../context.ts'
import { JobStore } from '../jobs/jobStore.ts'
import { readRunnerConfig } from './piConfig.ts'

export interface CleanupReport extends JanitorReport {
  jobs: number
}

/** Dọn container/tmp/job quá hạn. `removeOldImages` chỉ bật khi người dùng bấm "Dọn ngay". */
export async function runCleanup(ctx: AppContext, opts: { removeOldImages: boolean }): Promise<CleanupReport> {
  const cfg = readRunnerConfig(ctx.paths.piConfigDir)
  const running = ctx.jobs.list({ limit: 200 }).filter((j) => j.status === 'running' || j.status === 'queued')
  const activeIds = new Set([...ctx.activeRuns, ...running.map((j) => j.id)])
  const report = await cleanup(ctx.docker, {
    runsTmpDir: ctx.paths.runsTmpDir,
    jobsTmpDir: ctx.paths.jobsTmpDir,
    activeIds,
    tmpDays: cfg.retention.tmpDays,
    jobDays: cfg.retention.jobDays,
    containerMaxAgeMin: cfg.retention.containerMaxAgeMin,
    ...(opts.removeOldImages ? { removeImagesExcept: imageTag(cfg) } : {}),
  })
  // Bản ghi job `run` giữ lại vì report trỏ tới; chỉ xóa job phụ trợ quá hạn.
  const before = new Date(Date.now() - cfg.retention.jobDays * 24 * 3600_000).toISOString()
  const jobs = new JobStore(ctx.db).deleteFinishedBefore(before, ['run'])
  return { ...report, jobs: jobs.length }
}

/** Janitor nền: chạy khi khởi động và mỗi 10 phút. */
export function startJanitor(ctx: AppContext, intervalMs = 10 * 60_000): () => void {
  const tick = () =>
    void runCleanup(ctx, { removeOldImages: false })
      .then((r) => {
        if (r.containers || r.tmpDirs || r.jobs) console.log(`janitor: xóa ${r.containers} container, ${r.tmpDirs} thư mục tạm, ${r.jobs} job`)
      })
      .catch((e: Error) => console.warn(`janitor lỗi: ${e.message}`))
  tick()
  const t = setInterval(tick, intervalMs)
  t.unref()
  return () => clearInterval(t)
}

/**
 * Dọn ngay khi run kết thúc (thành công, lỗi hoặc hủy): xóa container còn sót của run này.
 * Log và tệp trong .tmp giữ lại cho đến khi janitor dọn theo retention. Không bao giờ ném lỗi.
 */
export async function cleanupRun(ctx: AppContext, runId: string): Promise<number> {
  try {
    const containers = await ctx.docker.listByLabel(LABEL_RUN)
    let removed = 0
    for (const c of containers) if (c.labels[LABEL_RUN] === runId && (await ctx.docker.rm(c.id))) removed++
    return removed
  } catch {
    return 0
  }
}
