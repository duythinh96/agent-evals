import { cpSync, createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { GeneratedPrompt, RunnerConfig, TestCase, TrialStatus } from '@agent-evals/contracts'
import { CONTAINER_AGENT_DIR, readEnvJson, stageAgentDir } from './agentDir.ts'
import { Docker, LABEL_CREATED, LABEL_RUN, LABEL_TRIAL } from './docker.ts'
import { tailLines } from './proc.ts'

export interface TrialSpec {
  runId: string
  trialId: string
  image: string
  imagePackages: unknown[]
  cfg: RunnerConfig
  piConfigDir: string
  skillName: string
  skillDir: string
  suiteDir: string
  testCase: TestCase
  prompt: GeneratedPrompt
  /** .tmp/runs/<runId>/<trialId>/ */
  outDir: string
  signal?: AbortSignal
  onLog?: (line: string) => void
}

/** Kết quả check chạy trong container, theo vị trí trong `expect.success` (khớp `ExternalCheck` của evaluator). */
export interface ContainerCheck {
  index: number
  ok: boolean
  detail: string
}

export interface TrialRun {
  status: TrialStatus
  error?: string
  exitCode: number | null
  wallMs: number
  eventsPath: string
  stderrPath: string
  checks: ContainerCheck[]
}

const CHECK_TIMEOUT_MS = 120_000

/** Cờ `--thinking` từ cấu hình; bỏ qua nếu `piArgs` đã tự đặt cờ này. */
export function piThinkingArgs(cfg: RunnerConfig): string[] {
  return cfg.thinking && !cfg.piArgs.includes('--thinking') ? ['--thinking', cfg.thinking] : []
}

/** Lệnh `pi` cho một trial. Prompt đi sau `--` nên không bị hiểu thành cờ. */
export function piCommand(cfg: RunnerConfig, prompt: string): string[] {
  return ['pi', '-p', '--mode', 'json', '--no-session', ...(cfg.model ? ['--model', cfg.model] : []), ...piThinkingArgs(cfg), ...cfg.piArgs, '--', prompt]
}

function safeJoin(base: string, rel: string): string {
  if (rel.startsWith('/') || rel.split('/').includes('..')) throw new Error(`Đường dẫn không hợp lệ: ${rel}`)
  return `${base}/${rel}`
}

/** Chạy các check cần container (file_exists, file_contains, command) trong /workspace. */
export async function runContainerChecks(docker: Docker, id: string, tc: TestCase, env: Record<string, string>): Promise<ContainerCheck[]> {
  const out: ContainerCheck[] = []
  for (const [index, c] of tc.expect.success.entries()) {
    try {
      if (c.type === 'file_exists') {
        const r = await docker.execIn(id, ['test', '-e', safeJoin('/workspace', c.path)], { timeoutMs: CHECK_TIMEOUT_MS })
        out.push({ index, ok: r.code === 0, detail: r.code === 0 ? '' : `Không có ${c.path}` })
      } else if (c.type === 'file_contains') {
        const r = await docker.execIn(id, ['head', '-c', '2000000', safeJoin('/workspace', c.path)], { timeoutMs: CHECK_TIMEOUT_MS })
        const ok = r.code === 0 && new RegExp(c.pattern).test(r.stdout)
        out.push({ index, ok, detail: r.code !== 0 ? `Không đọc được ${c.path}` : ok ? '' : 'Nội dung không khớp' })
      } else if (c.type === 'command') {
        const r = await docker.execIn(id, ['sh', '-c', c.run], { workdir: '/workspace', env, timeoutMs: CHECK_TIMEOUT_MS })
        const ok = r.code === c.expectExit
        out.push({ index, ok, detail: ok ? '' : `exit ${r.code} (mong đợi ${c.expectExit})${r.timedOut ? ' — hết thời gian' : ''}\n${tailLines(`${r.stdout}\n${r.stderr}`, 20)}` })
      }
    } catch (e) {
      out.push({ index, ok: false, detail: (e as Error).message })
    }
  }
  return out
}

/** Dựng workspace: bản sao workspace của case + tệp ghi đè của prompt (edge_input). */
function stageWorkspace(spec: TrialSpec, dest: string): void {
  mkdirSync(dest, { recursive: true })
  const src = join(spec.suiteDir, spec.testCase.workspace)
  if (existsSync(src)) cpSync(src, dest, { recursive: true })
  for (const f of spec.prompt.workspaceOverride ?? []) {
    const p = join(dest, f.path)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, f.content)
  }
}

/**
 * Một trial = một container mới: copy cấu hình Pi + skill + workspace + checks, chạy `pi -p --mode json`,
 * stream stdout ra events.jsonl, chạy check, copy workspace ra để xem lại, luôn xóa container.
 */
export async function runTrial(docker: Docker, spec: TrialSpec): Promise<TrialRun> {
  const state: { id: string | null } = { id: null }
  const stage = join(spec.outDir, 'stage')
  let result: TrialRun
  try {
    result = await runTrialInner(docker, spec, state, stage)
  } finally {
    // Xóa staging độc lập với kết quả Docker để không bỏ sót khi `docker rm` ném lỗi.
    rmSync(stage, { recursive: true, force: true })
  }
  if (state.id) {
    let removed = false
    let rmError = ''
    try {
      removed = await docker.rm(state.id)
    } catch (e) {
      rmError = (e as Error).message
    }
    if (!removed) {
      const note = `Không xóa được container ${state.id}${rmError ? `: ${rmError}` : ''}`
      // Container còn tồn tại: không báo ok, janitor sẽ dọn sau.
      result = { ...result, status: result.status === 'ok' ? 'error' : result.status, error: result.error ? `${result.error}; ${note}` : note }
    }
  }
  return result
}

async function runTrialInner(docker: Docker, spec: TrialSpec, state: { id: string | null }, stage: string): Promise<TrialRun> {
  const log = spec.onLog ?? (() => {})
  mkdirSync(spec.outDir, { recursive: true })
  const eventsPath = join(spec.outDir, 'events.jsonl')
  const stderrPath = join(spec.outDir, 'stderr.log')
  const env = readEnvJson(spec.piConfigDir)
  let id: string | null = null
  const started = Date.now()
  const base = { eventsPath, stderrPath, checks: [] as ContainerCheck[] }

  try {
    const agentDir = stageAgentDir({ piConfigDir: spec.piConfigDir, outDir: stage, imagePackages: spec.imagePackages, rewriteLocalhost: spec.cfg.rewriteLocalhost })
    cpSync(spec.skillDir, join(agentDir, 'skills', spec.skillName), { recursive: true })
    const ws = join(stage, 'workspace')
    stageWorkspace(spec, ws)

    id = state.id = await docker.create({
      image: spec.image,
      labels: { [LABEL_RUN]: spec.runId, [LABEL_TRIAL]: spec.trialId, [LABEL_CREATED]: String(Date.now()) },
      memory: spec.cfg.memory,
      cpus: spec.cfg.cpus,
      addHost: spec.cfg.rewriteLocalhost,
    })
    await docker.cp(id, `${agentDir}/.`, CONTAINER_AGENT_DIR)
    await docker.cp(id, `${ws}/.`, '/workspace')
    const checksDir = join(spec.suiteDir, 'checks')
    if (existsSync(checksDir)) await docker.cp(id, `${checksDir}/.`, '/eval/checks')
    await docker.start(id)
    // Commit workspace ban đầu để sau đó xem agent đã đổi gì.
    await docker.execIn(id, ['sh', '-c', 'git init -q && git add -A && git -c user.email=eval@agent-evals -c user.name=eval commit -qm init --allow-empty'], { workdir: '/workspace', timeoutMs: 60_000 })
    rmSync(stage, { recursive: true, force: true })

    if (spec.signal?.aborted) return { ...base, status: 'cancelled', exitCode: null, wallMs: 0 }
    log(`pi -p --mode json … (${spec.prompt.category})`)
    const events = createWriteStream(eventsPath)
    const runStart = Date.now()
    const r = await docker.execIn(id, piCommand(spec.cfg, spec.prompt.text), {
      workdir: '/workspace',
      env,
      timeoutMs: (spec.testCase.limits.timeoutSec ?? spec.cfg.timeoutSec) * 1000,
      signal: spec.signal,
      onStdoutChunk: (b) => events.write(b),
    })
    await new Promise<void>((resolve) => events.end(resolve))
    const wallMs = Date.now() - runStart
    writeFileSync(stderrPath, r.stderr)

    if (r.aborted) return { ...base, status: 'cancelled', exitCode: r.code, wallMs }
    // Hủy `docker exec` phía host không dừng process trong container: diệt pi trước khi chạy check.
    if (r.timedOut) await docker.execIn(id, ['pkill', '-KILL', '-f', 'bin/pi'], { timeoutMs: 10_000 })

    const checks = await runContainerChecks(docker, id, spec.testCase, env)
    const status = await docker.execIn(id, ['sh', '-c', 'git status --porcelain && echo "---" && git diff --stat'], { workdir: '/workspace', timeoutMs: 30_000 })
    writeFileSync(join(spec.outDir, 'workspace-changes.txt'), status.stdout)
    await docker.cpOut(id, '/workspace', join(spec.outDir, 'workspace'))

    if (r.timedOut) return { ...base, checks, status: 'timeout', error: `Quá ${spec.testCase.limits.timeoutSec}s`, exitCode: r.code, wallMs }
    if (r.code !== 0) return { ...base, checks, status: 'error', error: `pi exit ${r.code}: ${tailLines(r.stderr, 8)}`, exitCode: r.code, wallMs }
    return { ...base, checks, status: 'ok', exitCode: 0, wallMs }
  } catch (e) {
    return { ...base, status: 'error', error: `Lỗi hạ tầng: ${(e as Error).message}`, exitCode: null, wallMs: Date.now() - started }
  }
}
