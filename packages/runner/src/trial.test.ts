import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { testCase } from '@agent-evals/contracts'
import { defaultRunnerConfig } from './defaults.ts'
import { Docker, type DockerExec } from './docker.ts'
import type { ProcResult } from './proc.ts'
import { piCommand, runTrial, type TrialSpec } from './trial.ts'
import { cleanup } from './janitor.ts'

const res = (p: Partial<ProcResult> = {}): ProcResult => ({ code: 0, signal: null, stdout: '', stderr: '', timedOut: false, aborted: false, ...p })

function fakeDocker(handler: (args: string[]) => Partial<ProcResult> | undefined) {
  const calls: string[][] = []
  const exec: DockerExec = async (args, opts) => {
    calls.push(args)
    const r = handler(args) ?? {}
    if (r.stdout && opts?.onStdoutChunk) {
      opts.onStdoutChunk(Buffer.from(r.stdout))
      return res({ ...r, stdout: '' })
    }
    return res(r)
  }
  return { docker: new Docker(exec), calls }
}

function spec(over: Partial<TrialSpec> = {}): TrialSpec {
  const root = mkdtempSync(join(tmpdir(), 'trial-'))
  const suiteDir = join(root, 'suite')
  mkdirSync(join(suiteDir, 'workspace'), { recursive: true })
  mkdirSync(join(suiteDir, 'checks'), { recursive: true })
  writeFileSync(join(suiteDir, 'workspace', 'data.csv'), 'a,b\n1,2\n')
  const skillDir = join(root, 'skill')
  mkdirSync(skillDir)
  writeFileSync(join(skillDir, 'SKILL.md'), '---\nname: s\n---')
  const cfgDir = join(root, 'cfg')
  mkdirSync(cfgDir)
  writeFileSync(join(cfgDir, 'env.json'), '{"API_KEY":"k"}')
  return {
    runId: 'r1', trialId: 't1', image: 'img:1', imagePackages: [], cfg: { ...defaultRunnerConfig(), model: 'p/m' }, piConfigDir: cfgDir,
    skillName: 's', skillDir, suiteDir,
    testCase: testCase.parse({
      schemaVersion: 1, skill: 's', case: 'c', prompt: 'p', limits: { timeoutSec: 5 },
      expect: { success: [{ type: 'file_exists', path: 'out.md' }, { type: 'output_matches', pattern: 'x' }, { type: 'command', run: 'sh /eval/checks/v.sh', expectExit: 0 }, { type: 'file_contains', path: 'out.md', pattern: 'Rows: 1' }] },
    }),
    prompt: { id: 'p1', category: 'edge_input', text: 'do it; rm -rf /', expectTrigger: 'must', workspaceOverride: [{ path: 'data.csv', content: '' }] },
    outDir: join(root, 'out'),
    ...over,
  }
}

const isPi = (a: string[]) => a[0] === 'exec' && a.includes('pi') && a.includes('--mode')

describe('piCommand', () => {
  it('puts the prompt after -- with model and extra args', () => {
    expect(piCommand({ ...defaultRunnerConfig(), model: 'p/m', piArgs: ['--thinking', 'low'] }, '-x')).toEqual(['pi', '-p', '--mode', 'json', '--no-session', '--model', 'p/m', '--thinking', 'low', '--', '-x'])
    expect(piCommand({ ...defaultRunnerConfig(), thinking: 'off' }, 'x')).toEqual(['pi', '-p', '--mode', 'json', '--no-session', '--thinking', 'off', '--', 'x'])
    // piArgs tự đặt --thinking thì không thêm lần nữa.
    expect(piCommand({ ...defaultRunnerConfig(), thinking: 'off', piArgs: ['--thinking', 'low'] }, 'x').filter((a) => a === '--thinking')).toHaveLength(1)
  })
})

describe('runTrial', () => {
  it('runs pi, streams events, runs checks and always removes the container', async () => {
    let stagedCsv: string | null = null
    const { docker, calls } = fakeDocker((a) => {
      if (a[0] === 'create') return { stdout: 'cid\n' }
      if (a[0] === 'cp' && a[2] === 'cid:/workspace') stagedCsv = readFileSync(join(a[1]!.replace(/\/\.$/, ''), 'data.csv'), 'utf8')
      if (isPi(a)) return { stdout: '{"type":"agent_settled"}\n' }
      if (a.includes('test')) return { code: 1 }
      if (a.includes('head')) return { stdout: 'Rows: 1' }
      if (a.includes('sh') && a.includes('sh /eval/checks/v.sh')) return { code: 0 }
      return {}
    })
    const s = spec()
    const r = await runTrial(docker, s)
    expect(r.status).toBe('ok')
    expect(readFileSync(r.eventsPath, 'utf8')).toBe('{"type":"agent_settled"}\n')
    expect(r.checks).toEqual([
      { index: 0, ok: false, detail: 'Không có out.md' },
      { index: 2, ok: true, detail: '' },
      { index: 3, ok: true, detail: '' },
    ])
    expect(stagedCsv).toBe('')
    const pi = calls.find(isPi)!
    expect(pi).toContain('API_KEY=k')
    expect(pi.slice(-2)).toEqual(['--', 'do it; rm -rf /'])
    expect(calls.some((a) => a[0] === 'cp' && a[2] === 'cid:/eval/checks')).toBe(true)
    expect(calls.at(-1)).toEqual(['rm', '-f', '-v', 'cid'])
    expect(existsSync(join(s.outDir, 'stage'))).toBe(false)
  })

  it('kills pi inside the container on timeout and still checks', async () => {
    const { docker, calls } = fakeDocker((a) => (a[0] === 'create' ? { stdout: 'cid' } : isPi(a) ? { timedOut: true, code: null } : {}))
    const r = await runTrial(docker, spec())
    expect(r.status).toBe('timeout')
    expect(calls.some((a) => a.includes('pkill'))).toBe(true)
    expect(r.checks.length).toBe(3)
    expect(calls.at(-1)![0]).toBe('rm')
  })

  it('reports pi failures and infra errors', async () => {
    const failing = fakeDocker((a) => (a[0] === 'create' ? { stdout: 'cid' } : isPi(a) ? { code: 1, stderr: 'No API key' } : {}))
    expect(await runTrial(failing.docker, spec())).toMatchObject({ status: 'error', error: expect.stringContaining('No API key') })
    const broken = fakeDocker((a) => (a[0] === 'create' ? { code: 1, stderr: 'no such image' } : {}))
    const r = await runTrial(broken.docker, spec())
    expect(r).toMatchObject({ status: 'error', error: expect.stringContaining('no such image') })
    expect(broken.calls.some((a) => a[0] === 'rm')).toBe(false)
  })

  it('stops on cancel without running checks', async () => {
    const ac = new AbortController()
    const { docker, calls } = fakeDocker((a) => {
      if (a[0] === 'create') return { stdout: 'cid' }
      if (isPi(a)) {
        ac.abort()
        return { aborted: true, code: null }
      }
      return {}
    })
    const r = await runTrial(docker, spec({ signal: ac.signal }))
    expect(r.status).toBe('cancelled')
    expect(calls.some((a) => a.includes('test'))).toBe(false)
    expect(calls.at(-1)![0]).toBe('rm')
  })

  it('removes the container and staging files when copying the workspace fails', async () => {
    const { docker, calls } = fakeDocker((args) => {
      if (args[0] === 'create') return { stdout: 'cid' }
      if (args[0] === 'cp' && args[2] === 'cid:/workspace') {
        return { code: 1, stderr: 'workspace copy failed' }
      }
    })
    const s = spec()
    try {
      const result = await runTrial(docker, s)

      expect(result).toMatchObject({ status: 'error', error: expect.stringContaining('workspace copy failed') })
      expect(calls.some(isPi)).toBe(false)
      expect(calls.at(-1)).toEqual(['rm', '-f', '-v', 'cid'])
      expect(existsSync(join(s.outDir, 'stage'))).toBe(false)
    } finally {
      rmSync(dirname(s.outDir), { recursive: true, force: true })
    }
  })
})

describe('janitor', () => {
  it('counts only images that Docker successfully removes', async () => {
    const { docker } = fakeDocker((args) => {
      if (args[0] === 'image' && args[1] === 'ls') {
        return { stdout: 'agent-evals/pi-runner:current\nagent-evals/pi-runner:in-use\nagent-evals/pi-runner:unused\n' }
      }
      if (args[0] === 'image' && args[1] === 'rm' && args[2] === 'agent-evals/pi-runner:in-use') {
        return { code: 1, stderr: 'image is in use' }
      }
    })
    const root = mkdtempSync(join(tmpdir(), 'janitor-images-'))
    try {
      const report = await cleanup(docker, {
        runsTmpDir: join(root, 'runs'),
        jobsTmpDir: join(root, 'jobs'),
        activeIds: new Set(),
        tmpDays: 7,
        jobDays: 3,
        containerMaxAgeMin: 120,
        removeImagesExcept: 'agent-evals/pi-runner:current',
      })

      expect(report.images).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('removes stale containers, old tmp dirs and old images only', async () => {
    const now = Date.now()
    const { docker, calls } = fakeDocker((a) => {
      if (a[0] === 'ps') return { stdout: `a\trunning\tagent-evals.run=active,agent-evals.created=${now}\nb\texited\tagent-evals.run=gone,agent-evals.created=${now}\nc\trunning\tagent-evals.run=active,agent-evals.created=${now - 5 * 3600_000}\n` }
      if (a[0] === 'image' && a[1] === 'ls') return { stdout: 'agent-evals/pi-runner:new\nagent-evals/pi-runner:old\n' }
      return {}
    })
    const root = mkdtempSync(join(tmpdir(), 'jan-'))
    const runs = join(root, 'runs')
    const jobs = join(root, 'jobs')
    for (const d of [join(runs, 'old'), join(runs, 'fresh'), join(runs, 'active'), join(jobs, 'oldjob')]) mkdirSync(d, { recursive: true })
    const past = (now - 10 * 24 * 3600_000) / 1000
    for (const d of [join(runs, 'old'), join(runs, 'active'), join(jobs, 'oldjob')]) utimesSync(d, past, past)
    const r = await cleanup(docker, { runsTmpDir: runs, jobsTmpDir: jobs, activeIds: new Set(['active']), tmpDays: 7, jobDays: 3, containerMaxAgeMin: 120, removeImagesExcept: 'agent-evals/pi-runner:new', now })
    expect(r).toEqual({ containers: 2, tmpDirs: 2, images: 1 })
    expect(calls.filter((a) => a[0] === 'rm').map((a) => a.at(-1))).toEqual(['b', 'c'])
    expect(existsSync(join(runs, 'fresh'))).toBe(true)
    expect(existsSync(join(runs, 'active'))).toBe(true)
    expect(calls.some((a) => a[0] === 'image' && a[1] === 'rm' && a[2] === 'agent-evals/pi-runner:old')).toBe(true)
  })
})
