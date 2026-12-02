import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensureDirs, REPO_ROOT, resolvePaths } from './paths.ts'

describe('resolvePaths', () => {
  it('keeps the default data directory when only the temp directory is overridden', () => {
    const paths = resolvePaths({ AGENT_EVALS_TMP_DIR: './review-tmp' })

    expect(paths.dbFile).toBe(join(REPO_ROOT, 'data', 'app.db'))
    expect(paths.jobsTmpDir).toBe(join(REPO_ROOT, 'review-tmp', 'jobs'))
  })

  it('uses repository-relative defaults and overrides', () => {
    expect(resolvePaths({})).toMatchObject({
      dataDir: join(REPO_ROOT, 'data'),
      tmpDir: join(REPO_ROOT, '.tmp'),
    })
    expect(resolvePaths({
      AGENT_EVALS_DATA_DIR: './custom-data',
      AGENT_EVALS_TMP_DIR: './custom-tmp',
    })).toMatchObject({
      dbFile: join(REPO_ROOT, 'custom-data', 'app.db'),
      runsTmpDir: join(REPO_ROOT, 'custom-tmp', 'runs'),
    })
  })
})

describe('ensureDirs', () => {
  it('creates runtime directories under absolute overrides and tolerates repeated calls', () => {
    const temp = mkdtempSync(join(tmpdir(), 'agent-evals-paths-'))
    try {
      const paths = resolvePaths({
        AGENT_EVALS_DATA_DIR: join(temp, 'data'),
        AGENT_EVALS_TMP_DIR: join(temp, 'tmp'),
      })
      ensureDirs(paths)
      ensureDirs(paths)
      for (const dir of ['data/config/pi', 'data/skills', 'data/testsuites', 'tmp/jobs', 'tmp/runs']) {
        expect(statSync(join(temp, dir)).isDirectory()).toBe(true)
      }
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  })
})
