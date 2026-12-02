import type { RunnerConfig } from '@agent-evals/contracts'

export const PI_PACKAGE = '@earendil-works/pi-coding-agent'
export const PI_EXT_SOURCE = 'git:github.com/tomsej/pi-ext'
/** Commit pi-ext đang cài trên máy dev lúc lập plan (2026-11-26); ghim để image tái lập được. */
export const PI_EXT_COMMIT = 'e132c44b3b06f88f7fcfb67b80c91698d8c1814f'

export function defaultRunnerConfig(piVersion = '1.6.1'): RunnerConfig {
  return {
    piVersion,
    baseImage: 'node:24-bookworm-slim',
    aptPackages: ['bash', 'ca-certificates', 'git', 'ripgrep', 'procps'],
    installCommands: [`npm install -g --ignore-scripts ${PI_PACKAGE}@${piVersion}`, `pi install ${PI_EXT_SOURCE}@${PI_EXT_COMMIT}`],
    piArgs: [],
    concurrency: 1,
    rateLimitSec: 10,
    transientRetries: 5,
    timeoutSec: 600,
    rewriteLocalhost: true,
    memory: '2g',
    cpus: '2',
    defaultBudget: { maxDurationSec: 300, maxToolCalls: 30 },
    retention: { tmpDays: 7, jobDays: 3, containerMaxAgeMin: 120 },
  }
}
