import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AppContext } from './context.ts'
import { openDb } from './db/open.ts'
import { ensureDirs, resolvePaths } from './paths.ts'

/** Context cô lập cho test: thư mục tạm + SQLite trong bộ nhớ. */
export function createTestContext(): AppContext {
  const root = mkdtempSync(join(tmpdir(), 'agent-evals-test-'))
  const paths = resolvePaths({ AGENT_EVALS_DATA_DIR: join(root, 'data'), AGENT_EVALS_TMP_DIR: join(root, 'tmp') })
  ensureDirs(paths)
  return { paths, db: openDb(':memory:') }
}
