import { runProcess, type ProcOptions, type ProcResult } from './proc.ts'

export type DockerExec = (args: string[], opts?: ProcOptions) => Promise<ProcResult>

export const LABEL_RUN = 'agent-evals.run'
export const LABEL_TRIAL = 'agent-evals.trial'
export const LABEL_CREATED = 'agent-evals.created'
export const IMAGE_REPO = 'agent-evals/pi-runner'

export class DockerError extends Error {
  constructor(
    message: string,
    public args: string[],
    public result: ProcResult,
  ) {
    super(message)
  }
}

export interface ContainerInfo {
  id: string
  labels: Record<string, string>
  state: string
}

/** Bọc CLI `docker`; mọi lệnh truyền mảng tham số, không qua shell. `exec` thay được trong test. */
export class Docker {
  constructor(public readonly exec: DockerExec = (args, opts) => runProcess('docker', args, opts)) {}

  async run(args: string[], opts?: ProcOptions): Promise<ProcResult> {
    const r = await this.exec(args, opts)
    if (r.code !== 0 && !r.timedOut && !r.aborted) {
      throw new DockerError(`docker ${args[0]} lỗi (exit ${r.code}): ${r.stderr.trim().split('\n').slice(-5).join(' | ')}`, args, r)
    }
    return r
  }

  async ping(): Promise<{ ok: boolean; version?: string; error?: string }> {
    const r = await this.exec(['version', '--format', '{{.Server.Version}}'], { timeoutMs: 10_000 })
    return r.code === 0 ? { ok: true, version: r.stdout.trim() } : { ok: false, error: r.stderr.trim().split('\n').at(-1) ?? 'docker không phản hồi' }
  }

  async imageExists(tag: string): Promise<boolean> {
    const r = await this.exec(['image', 'inspect', '--format', '{{.Id}}', tag], { timeoutMs: 15_000 })
    return r.code === 0
  }

  async listImages(repo: string): Promise<string[]> {
    const r = await this.run(['image', 'ls', repo, '--format', '{{.Repository}}:{{.Tag}}'])
    return r.stdout.split('\n').map((s) => s.trim()).filter((s) => s && !s.endsWith(':<none>'))
  }

  async removeImage(tag: string): Promise<boolean> {
    const r = await this.exec(['image', 'rm', tag], { timeoutMs: 60_000 })
    return r.code === 0
  }

  async create(args: { image: string; labels: Record<string, string>; memory?: string; cpus?: string; workdir?: string; addHost?: boolean }): Promise<string> {
    const a = ['create']
    for (const [k, v] of Object.entries(args.labels)) a.push('--label', `${k}=${v}`)
    if (args.memory) a.push('--memory', args.memory)
    if (args.cpus) a.push('--cpus', args.cpus)
    if (args.addHost) a.push('--add-host', 'host.docker.internal:host-gateway')
    a.push('-w', args.workdir ?? '/workspace', args.image, 'sleep', 'infinity')
    const r = await this.run(a, { timeoutMs: 60_000 })
    return r.stdout.trim()
  }

  async start(id: string): Promise<void> {
    await this.run(['start', id], { timeoutMs: 60_000 })
  }

  /** Copy thư mục/tệp trên host vào container (đích là thư mục cha phải tồn tại). */
  async cp(id: string, hostPath: string, containerPath: string): Promise<void> {
    await this.run(['cp', hostPath, `${id}:${containerPath}`], { timeoutMs: 120_000 })
  }

  async cpOut(id: string, containerPath: string, hostPath: string): Promise<ProcResult> {
    return this.exec(['cp', `${id}:${containerPath}`, hostPath], { timeoutMs: 120_000 })
  }

  /** `docker exec`; không ném lỗi khi exit khác 0 để người gọi tự xử lý. */
  execIn(id: string, cmd: string[], opts: ProcOptions & { workdir?: string; env?: Record<string, string>; user?: string } = {}): Promise<ProcResult> {
    const a = ['exec', '-i']
    if (opts.workdir) a.push('-w', opts.workdir)
    for (const [k, v] of Object.entries(opts.env ?? {})) a.push('-e', `${k}=${v}`)
    a.push(id, ...cmd)
    const { env: _env, ...procOpts } = opts
    return this.exec(a, procOpts)
  }

  async kill(id: string): Promise<void> {
    await this.exec(['kill', id], { timeoutMs: 30_000 })
  }

  async rm(id: string): Promise<boolean> {
    const r = await this.exec(['rm', '-f', '-v', id], { timeoutMs: 60_000 })
    return r.code === 0
  }

  async listByLabel(label: string): Promise<ContainerInfo[]> {
    const r = await this.run(['ps', '-a', '--filter', `label=${label}`, '--format', '{{.ID}}\t{{.State}}\t{{.Labels}}'])
    return r.stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [id = '', state = '', labels = ''] = line.split('\t')
        const map: Record<string, string> = {}
        for (const kv of labels.split(',')) {
          const i = kv.indexOf('=')
          if (i > 0) map[kv.slice(0, i)] = kv.slice(i + 1)
        }
        return { id, state, labels: map }
      })
  }
}
