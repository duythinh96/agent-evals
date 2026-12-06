import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { validateTestCase, type PromptCategory, type TestCase } from '@agent-evals/contracts'
import { HttpError } from '../http.ts'
import { safeRelPath, walkFiles } from './skills.ts'

export interface SuiteSummary {
  id: string
  skill: string | null
  case: string | null
  title: string | null
  prompt: string | null
  valid: boolean
  /** Loại prompt case cho phép (null = mọi loại); UI và run dùng chung quy tắc này. */
  allowedCategories: PromptCategory[] | null
  errors: string[]
  files: number
  updatedAt: string
}

export interface SuiteDetail extends SuiteSummary {
  index: unknown
  testCase: TestCase | null
  fileList: { path: string; size: number }[]
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export class SuiteService {
  constructor(private dirPath: string) {}

  dir(id: string): string {
    if (!ID.test(id)) throw new HttpError(400, `Tên suite không hợp lệ: ${id}`)
    return join(this.dirPath, id)
  }

  load(id: string): { index: unknown; result: ReturnType<typeof validateTestCase> } {
    const p = join(this.dir(id), 'index.json')
    if (!existsSync(p)) throw new HttpError(404, `Không có suite ${id}`)
    let index: unknown
    try {
      index = JSON.parse(readFileSync(p, 'utf8'))
    } catch (e) {
      return { index: null, result: { ok: false, errors: [`index.json không phải JSON: ${(e as Error).message}`] } }
    }
    return { index, result: validateTestCase(index, id) }
  }

  summary(id: string): SuiteSummary {
    const { index, result } = this.load(id)
    const raw = (index ?? {}) as Record<string, unknown>
    const str = (v: unknown) => (typeof v === 'string' ? v : null)
    return {
      id,
      skill: result.ok ? result.value.skill : str(raw.skill),
      case: result.ok ? result.value.case : str(raw.case),
      title: str(raw.title),
      prompt: str(raw.prompt),
      valid: result.ok,
      allowedCategories: result.ok ? (result.value.promptGeneration?.allowedCategories ?? null) : null,
      errors: result.ok ? [] : result.errors,
      files: walkFiles(this.dir(id)).length,
      updatedAt: statSync(join(this.dir(id), 'index.json')).mtime.toISOString(),
    }
  }

  list(skill?: string): SuiteSummary[] {
    if (!existsSync(this.dirPath)) return []
    return readdirSync(this.dirPath, { withFileTypes: true })
      .filter((e) => e.isDirectory() && ID.test(e.name) && existsSync(join(this.dirPath, e.name, 'index.json')))
      .map((e) => this.summary(e.name))
      .filter((s) => !skill || s.skill === skill)
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  detail(id: string): SuiteDetail {
    const s = this.summary(id)
    const { index, result } = this.load(id)
    return { ...s, index, testCase: result.ok ? result.value : null, fileList: walkFiles(this.dir(id)) }
  }

  /** Test case đã validate; ném 422 nếu suite hỏng. */
  testCase(id: string): TestCase {
    const { result } = this.load(id)
    if (!result.ok) throw new HttpError(422, `Suite ${id} không hợp lệ: ${result.errors.join('; ')}`)
    return result.value
  }

  readFile(id: string, rel: string): string {
    const p = join(this.dir(id), safeRelPath(rel))
    if (!existsSync(p) || !statSync(p).isFile()) throw new HttpError(404, 'Không có tệp')
    if (statSync(p).size > 512 * 1024) throw new HttpError(413, 'Tệp quá lớn để xem')
    return readFileSync(p, 'utf8')
  }

  /** Sửa tay index.json; phải hợp lệ và giữ đúng tên thư mục. */
  saveIndex(id: string, json: unknown): SuiteSummary {
    const r = validateTestCase(json, id)
    if (!r.ok) throw new HttpError(400, 'index.json không hợp lệ', r.errors.map((m) => ({ path: '', message: m })))
    mkdirSync(this.dir(id), { recursive: true })
    writeFileSync(join(this.dir(id), 'index.json'), `${JSON.stringify(json, null, 2)}\n`)
    return this.summary(id)
  }

  remove(id: string): void {
    if (!existsSync(this.dir(id))) throw new HttpError(404, `Không có suite ${id}`)
    rmSync(this.dir(id), { recursive: true, force: true })
  }
}
