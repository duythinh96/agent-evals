import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runnerConfig } from '@agent-evals/contracts'
import { defaultRunnerConfig } from './defaults.ts'
import { imageTag, renderDockerfile } from './image.ts'
import { rewriteLocalhostUrls, stageAgentDir } from './agentDir.ts'
import { Docker } from './docker.ts'
import { verifyConfig } from './verify.ts'
import { runProcess } from './proc.ts'
import type { ProcResult } from './proc.ts'

const ok = (stdout = ''): ProcResult => ({ code: 0, signal: null, stdout, stderr: '', timedOut: false, aborted: false })

describe('image', () => {
  const cfg = defaultRunnerConfig()

  it('default config is valid', () => {
    expect(runnerConfig.safeParse(cfg).success).toBe(true)
  })

  it('renders one RUN per install command', () => {
    const df = renderDockerfile({ ...cfg, installCommands: ['echo a', 'echo b\necho c'] })
    expect(df).toContain('FROM node:24-bookworm-slim')
    expect(df).toContain('RUN echo a\n')
    expect(df).toContain('RUN echo b \\\n    echo c')
    expect(df).toContain('apt-get install -y --no-install-recommends bash ca-certificates git ripgrep procps')
    expect(df).not.toContain('{{')
  })

  it('tag changes only with build inputs', () => {
    const a = imageTag(cfg)
    expect(a).toMatch(/^agent-evals\/pi-runner:[0-9a-f]{12}$/)
    expect(imageTag({ ...cfg, model: 'x/y', timeoutSec: 5 })).toBe(a)
    expect(imageTag({ ...cfg, installCommands: [...cfg.installCommands, 'echo 1'] })).not.toBe(a)
  })
})

describe('agent dir', () => {
  it('rewrites localhost URLs only', () => {
    expect(rewriteLocalhostUrls({ a: { baseUrl: 'http://localhost:40004/v1', other: 'localhost' }, b: ['https://127.0.0.1/x', 'http://example.com'] })).toEqual({
      a: { baseUrl: 'http://host.docker.internal:40004/v1', other: 'localhost' },
      b: ['https://host.docker.internal/x', 'http://example.com'],
    })
  })

  it('merges image packages into user settings and copies auth', () => {
    const cfgDir = mkdtempSync(join(tmpdir(), 'cfg-'))
    writeFileSync(join(cfgDir, 'settings.json'), JSON.stringify({ defaultModel: 'm', packages: ['npm:not-installed'] }))
    writeFileSync(join(cfgDir, 'models.json'), JSON.stringify({ providers: { p: { baseUrl: 'http://localhost:1/v1' } } }))
    writeFileSync(join(cfgDir, 'auth.json'), '{}')
    const dir = stageAgentDir({ piConfigDir: cfgDir, outDir: mkdtempSync(join(tmpdir(), 'out-')), imagePackages: ['git:x'], rewriteLocalhost: true })
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toEqual({ defaultModel: 'm', packages: ['git:x'] })
    expect(readFileSync(join(dir, 'models.json'), 'utf8')).toContain('host.docker.internal:1')
    expect(existsSync(join(dir, 'auth.json'))).toBe(true)
  })
})

describe('Docker wrapper', () => {
  it('builds create args with labels and limits, no shell', async () => {
    const calls: string[][] = []
    const d = new Docker(async (args) => (calls.push(args), ok('abc123\n')))
    const id = await d.create({ image: 'img:1', labels: { 'agent-evals.run': 'r1' }, memory: '2g', cpus: '2', addHost: true })
    expect(id).toBe('abc123')
    expect(calls[0]).toEqual(['create', '--label', 'agent-evals.run=r1', '--memory', '2g', '--cpus', '2', '--add-host', 'host.docker.internal:host-gateway', '-w', '/workspace', 'img:1', 'sleep', 'infinity'])
  })

  it('passes exec env as -e and keeps the prompt as one argument', async () => {
    const calls: string[][] = []
    const d = new Docker(async (args) => (calls.push(args), ok()))
    await d.execIn('c1', ['pi', '-p', '--', '$(rm -rf /); echo hi'], { env: { K: 'v' }, workdir: '/workspace' })
    expect(calls[0]).toEqual(['exec', '-i', '-w', '/workspace', '-e', 'K=v', 'c1', 'pi', '-p', '--', '$(rm -rf /); echo hi'])
  })

  it('parses containers by label', async () => {
    const d = new Docker(async () => ok('id1\texited\tagent-evals.run=r1,agent-evals.created=5\n'))
    expect(await d.listByLabel('agent-evals.run')).toEqual([{ id: 'id1', state: 'exited', labels: { 'agent-evals.run': 'r1', 'agent-evals.created': '5' } }])
  })

  it('throws with stderr tail on failure', async () => {
    const d = new Docker(async () => ({ ...ok(), code: 1, stderr: 'boom' }))
    await expect(d.start('x')).rejects.toThrow(/boom/)
  })
})

describe('runProcess', () => {
  it('captures output, lines and timeouts', async () => {
    const lines: string[] = []
    const r = await runProcess(process.execPath, ['-e', 'console.log("a\\nb"); console.error("e")'], { onStdoutLine: (l) => lines.push(l) })
    expect(r.code).toBe(0)
    expect(lines).toEqual(['a', 'b'])
    expect(r.stderr.trim()).toBe('e')
    const t = await runProcess(process.execPath, ['-e', 'setTimeout(()=>{}, 10000)'], { timeoutMs: 100 })
    expect(t.timedOut).toBe(true)
  })
})

describe('verify config', () => {
  const cfg = defaultRunnerConfig()

  it('fails when pi list succeeds without pi-ext', async () => {
    const docker = new Docker(async (args) => {
      if (args[0] === 'run') return ok('1.6.1\n@@@\n{"packages":[]}')
      if (args[0] === 'create') return ok('verify-container')
      if (args.at(-1) === 'list') return ok('No packages installed')
      return ok('1.6.1')
    })
    const dir = mkdtempSync(join(tmpdir(), 'verify-test-'))
    try {
      const result = await verifyConfig(docker, { ...cfg, installCommands: ['echo missing-package'] }, { piConfigDir: dir })
      expect(result.steps.find((step) => step.command === 'pi list')).toMatchObject({ ok: false })
      expect(result.ok).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('lists the configured model without sending a prompt', async () => {
    const calls: string[][] = []
    const docker = new Docker(async (args) => {
      calls.push(args)
      if (args[0] === 'run') return ok('1.6.1\n@@@\n{"packages":["git:github.com/tomsej/pi-ext"]}')
      if (args[0] === 'create') return ok('verify-container')
      if (args.at(-1) === 'list') return ok('git:github.com/tomsej/pi-ext')
      if (args.includes('--list-models')) return ok('test-provider test-model')
      return ok('1.6.1')
    })
    const dir = mkdtempSync(join(tmpdir(), 'verify-test-'))
    try {
      writeFileSync(join(dir, 'settings.json'), JSON.stringify({ defaultModel: 'test-model' }))
      await verifyConfig(docker, cfg, { piConfigDir: dir })
      const piCalls = calls.filter((args) => args[0] === 'exec')
      expect(piCalls.some((args) => args.slice(-3).join(' ') === 'pi --list-models test-model')).toBe(true)
      expect(piCalls.some((args) => args.includes('-p'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
