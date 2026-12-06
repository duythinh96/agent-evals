import { spawn } from 'node:child_process'

export interface ProcOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
  input?: string | Buffer
  timeoutMs?: number
  signal?: AbortSignal
  /** Nhận stdout theo từng dòng (tách LF). */
  onStdoutLine?: (line: string) => void
  onStderrLine?: (line: string) => void
  /** Ghi stdout thô (ví dụ ra tệp events.jsonl); khi có, stdout không giữ trong bộ nhớ. */
  onStdoutChunk?: (chunk: Buffer) => void
  maxBuffer?: number
}

export interface ProcResult {
  code: number | null
  signal: NodeJS.Signals | null
  stdout: string
  stderr: string
  timedOut: boolean
  aborted: boolean
}

const DEFAULT_MAX = 4 * 1024 * 1024

function lineSplitter(cb: (line: string) => void) {
  let buf = ''
  return {
    push(chunk: string) {
      buf += chunk
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        cb(buf.slice(0, i).replace(/\r$/, ''))
        buf = buf.slice(i + 1)
      }
    },
    end() {
      if (buf) cb(buf)
      buf = ''
    },
  }
}

/** Chạy process không qua shell, giữ đuôi output có giới hạn, hỗ trợ timeout và hủy. */
export function runProcess(cmd: string, args: string[], opts: ProcOptions = {}): Promise<ProcResult> {
  return new Promise((resolve) => {
    const max = opts.maxBuffer ?? DEFAULT_MAX
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let aborted = false
    const outLines = opts.onStdoutLine ? lineSplitter(opts.onStdoutLine) : null
    const errLines = opts.onStderrLine ? lineSplitter(opts.onStderrLine) : null

    child.stdout.on('data', (b: Buffer) => {
      if (opts.onStdoutChunk) opts.onStdoutChunk(b)
      else stdout = (stdout + b.toString('utf8')).slice(-max)
      outLines?.push(b.toString('utf8'))
    })
    child.stderr.on('data', (b: Buffer) => {
      stderr = (stderr + b.toString('utf8')).slice(-max)
      errLines?.push(b.toString('utf8'))
    })

    const kill = () => {
      child.kill('SIGTERM')
      setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 5000).unref()
    }
    const timer = opts.timeoutMs ? setTimeout(() => ((timedOut = true), kill()), opts.timeoutMs) : null
    const onAbort = () => ((aborted = true), kill())
    if (opts.signal?.aborted) onAbort()
    opts.signal?.addEventListener('abort', onAbort, { once: true })

    child.on('error', (e) => {
      stderr += `\n${e.message}`
    })
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      outLines?.end()
      errLines?.end()
      resolve({ code, signal, stdout, stderr, timedOut, aborted })
    })
    if (opts.input !== undefined) child.stdin.end(opts.input)
    else child.stdin.end()
  })
}

/** Đuôi n dòng của một chuỗi log. */
export function tailLines(text: string, n: number): string {
  const lines = text.trimEnd().split('\n')
  return lines.slice(-n).join('\n')
}
