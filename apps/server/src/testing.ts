import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Docker, runTrial, type DockerExec, type ImageMeta, type TrialRun, type TrialSpec } from '@agent-evals/runner'
import type { AgentCliAdapter, AgentRegistry, AgentRunOptions, AgentRunResult } from './agents/index.ts'
import type { AppContext } from './context.ts'
import { openDb } from './db/open.ts'
import { JobManager } from './jobs/jobManager.ts'
import { ensureDirs, resolvePaths } from './paths.ts'
import type { ClaudeEvalPort } from './services/claudeEval.ts'

export const fakeDockerOk: DockerExec = async () => ({ code: 0, signal: null, stdout: '', stderr: '', timedOut: false, aborted: false })

/** Context cô lập cho test: thư mục tạm + SQLite trong bộ nhớ + Docker giả. */
/** Agent giả: chạy `behave` (ghi tệp vào cwd…) rồi trả kết quả. */
export function fakeAgent(name: 'claude' | 'codex', behave: (o: AgentRunOptions, call: number) => Partial<AgentRunResult> | void): AgentCliAdapter {
  let call = 0
  return {
    name,
    async run(o) {
      const r = behave(o, call++) ?? {}
      return { ok: true, exitCode: 0, finalText: '', timedOut: false, aborted: false, ...r }
    },
  }
}

export function createTestContext(opts: { dockerExec?: DockerExec; agents?: Partial<AgentRegistry>; runTrial?: (d: Docker, s: TrialSpec) => Promise<TrialRun>; claudeEval?: Partial<ClaudeEvalPort> } = {}): AppContext & { root: string } {
  const root = mkdtempSync(join(tmpdir(), 'agent-evals-test-'))
  const paths = resolvePaths({ AGENT_EVALS_DATA_DIR: join(root, 'data'), AGENT_EVALS_TMP_DIR: join(root, 'tmp') })
  ensureDirs(paths)
  const db = openDb(':memory:')
  return { root, paths, db, jobs: new JobManager(db, paths.jobsTmpDir), docker: new Docker(opts.dockerExec ?? fakeDockerOk), claudeEval: { supported: async () => true, run: async () => ({ code: 0, stderr: '', timedOut: false, aborted: false }), ...opts.claudeEval }, agents: { claude: fakeAgent('claude', () => {}), codex: fakeAgent('codex', () => {}), ...opts.agents }, hostPiDir: join(root, 'host-pi'), activeRuns: new Set(), runTrial: opts.runTrial ?? runTrial, imageMeta: async (): Promise<ImageMeta> => ({ piVersion: '1.6.1', packages: [] }) }
}
