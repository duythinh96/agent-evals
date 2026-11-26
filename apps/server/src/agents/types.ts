import type { AgentCli } from '@agent-evals/contracts'

export interface AgentEvent {
  kind: 'text' | 'tool' | 'info' | 'error'
  text: string
}

export interface AgentRunOptions {
  cwd: string
  prompt: string
  systemPrompt?: string
  /** `write`: được tạo/sửa tệp trong cwd. `read`: chỉ đọc, trả lời bằng text/JSON. */
  mode: 'write' | 'read'
  /** JSON Schema cho output cuối (Claude `--json-schema`, Codex `--output-schema`). */
  outputSchema?: object
  timeoutMs: number
  signal?: AbortSignal
  onEvent?: (e: AgentEvent) => void
  /** Ghi stdout thô của CLI (JSONL) để xem lại. */
  rawLogFile?: string
}

export interface AgentRunResult {
  ok: boolean
  exitCode: number | null
  finalText: string
  /** Output có cấu trúc nếu CLI trả về (Claude structured_output). */
  structured?: unknown
  error?: string
  timedOut: boolean
  aborted: boolean
}

export interface AgentCliAdapter {
  name: AgentCli
  run(opts: AgentRunOptions): Promise<AgentRunResult>
}

/** Rút gọn một dòng để hiển thị tiến độ. */
export const short = (s: string, n = 160) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n)}…` : one
}
