import type { Docker, ImageMeta, TrialRun, TrialSpec } from '@agent-evals/runner'
import type { AgentRegistry } from './agents/index.ts'
import type { Db } from './db/open.ts'
import type { JobManager } from './jobs/jobManager.ts'
import type { AppPaths } from './paths.ts'
import type { ClaudeEvalPort } from './services/claudeEval.ts'

/** Phụ thuộc dùng chung cho route và service; test tạo bản riêng với thư mục tạm và Docker giả. */
export interface AppContext {
  paths: AppPaths
  db: Db
  jobs: JobManager
  docker: Docker
  /** Adapter Claude Code / Codex CLI; test thay bằng bản giả. */
  agents: AgentRegistry
  /** Cổng ra `claude plugin eval` (nguồn đánh giá thứ hai); test thay bằng bản giả. */
  claudeEval: ClaudeEvalPort
  /** Chạy một trial; test thay bằng bản giả. */
  runTrial: (docker: Docker, spec: TrialSpec) => Promise<TrialRun>
  /** Hàm ngủ có thể hủy; test thay bằng bản không chờ. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  imageMeta: (docker: Docker, tag: string) => Promise<ImageMeta>
  /** runId đang chạy: janitor không đụng container/thư mục tạm của chúng. */
  activeRuns: Set<string>
  /** Thư mục cấu hình Pi trên máy (mặc định ~/.pi/agent), dùng cho "Nhập từ host". */
  hostPiDir: string
}
