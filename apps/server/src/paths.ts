import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Gốc repo: apps/server/src → ../../.. */
export const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

export interface AppPaths {
  dataDir: string
  tmpDir: string
  dbFile: string
  piConfigDir: string
  skillsDir: string
  testsuitesDir: string
  jobsTmpDir: string
  runsTmpDir: string
  webDist: string
}

/** Nơi duy nhất tính đường dẫn dữ liệu. Đường dẫn tương đối tính từ gốc repo. */
export function resolvePaths(env: NodeJS.ProcessEnv = process.env): AppPaths {
  const dataDir = resolve(REPO_ROOT, env.AGENT_EVALS_DATA_DIR ?? './data')
  const tmpDir = resolve(REPO_ROOT, env.AGENT_EVALS_TMP_DIR ?? './.tmp')
  return {
    dataDir,
    tmpDir,
    dbFile: join(dataDir, 'app.db'),
    piConfigDir: join(dataDir, 'config', 'pi'),
    skillsDir: join(dataDir, 'skills'),
    testsuitesDir: join(dataDir, 'testsuites'),
    jobsTmpDir: join(tmpDir, 'jobs'),
    runsTmpDir: join(tmpDir, 'runs'),
    webDist: join(REPO_ROOT, 'apps', 'web', 'dist'),
  }
}

export function ensureDirs(paths: AppPaths): void {
  for (const dir of [paths.dataDir, paths.tmpDir, paths.piConfigDir, paths.skillsDir, paths.testsuitesDir, paths.jobsTmpDir, paths.runsTmpDir]) {
    mkdirSync(dir, { recursive: true })
  }
}
