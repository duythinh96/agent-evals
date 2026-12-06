import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { unzipSync } from 'fflate'
import { slug } from '@agent-evals/contracts'
import { HttpError } from '../http.ts'
import { parseFrontmatter } from './frontmatter.ts'

export const MAX_SKILL_BYTES = 20 * 1024 * 1024
export const MAX_SKILL_FILES = 2000
const IGNORED = /(^|\/)(__MACOSX|\.DS_Store|\.git)(\/|$)/

export interface SkillFile {
  path: string
  data: Uint8Array
}

export interface SkillSummary {
  name: string
  description: string
  hash: string
  files: number
  bytes: number
  warnings: string[]
  updatedAt: string
}

export interface SkillDetail extends SkillSummary {
  content: string
  fileList: { path: string; size: number }[]
}

/** Chuẩn hóa đường dẫn tương đối; từ chối tuyệt đối, `..`, ký tự lạ. */
export function safeRelPath(p: string): string {
  const norm = posix.normalize(p.replace(/\\/g, '/')).replace(/^\.\//, '')
  if (!norm || norm.startsWith('/') || norm === '..' || norm.startsWith('../') || norm.includes('/../') || /[\0]/.test(norm) || /^[A-Za-z]:/.test(norm)) {
    throw new HttpError(400, `Đường dẫn không hợp lệ: ${p}`)
  }
  return norm
}

/** Bỏ thư mục gốc chung (khi upload cả thư mục hoặc zip có thư mục bọc ngoài). */
function stripCommonRoot(files: SkillFile[]): SkillFile[] {
  if (files.some((f) => f.path === 'SKILL.md')) return files
  // Chỉ bỏ lớp bọc khi mọi tệp thật sự nằm dưới cùng một thư mục.
  if (!files.every((f) => f.path.includes('/'))) return files
  const tops = new Set(files.map((f) => f.path.split('/')[0]))
  if (tops.size !== 1) return files
  const top = [...tops][0]!
  return files.map((f) => ({ ...f, path: f.path.slice(top.length + 1) })).filter((f) => f.path)
}

/** Đọc central directory để tìm entry symlink (Unix mode 0120000) mà fflate không lộ ra. */
function zipHasSymlink(buf: Uint8Array): boolean {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return false
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const madeBy = dv.getUint16(p + 4, true) >> 8
    const mode = dv.getUint32(p + 38, true) >>> 16
    if (madeBy === 3 && (mode & 0xf000) === 0xa000) return true
    p += 46 + dv.getUint16(p + 28, true) + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true)
  }
  return false
}

export function unzipSkill(buf: Uint8Array): SkillFile[] {
  if (zipHasSymlink(buf)) throw new HttpError(400, 'Zip chứa symlink, không được phép')
  let entries: Record<string, Uint8Array>
  let count = 0
  let total = 0
  try {
    // filter chạy trước khi giải nén từng entry: chặn zip bomb theo số entry và tổng dung lượng khai báo.
    entries = unzipSync(buf, {
      filter(file) {
        if (file.name.endsWith('/')) return false
        if (++count > MAX_SKILL_FILES) throw new HttpError(413, `Quá nhiều tệp (> ${MAX_SKILL_FILES})`)
        total += file.originalSize
        if (total > MAX_SKILL_BYTES) throw new HttpError(413, 'Skill giải nén quá lớn (> 20 MB)')
        return true
      },
    })
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(400, `Không giải nén được zip: ${(e as Error).message}`)
  }
  return Object.entries(entries)
    .filter(([p]) => !p.endsWith('/'))
    .map(([path, data]) => ({ path, data }))
}

export function walkFiles(dir: string, base = ''): { path: string; size: number }[] {
  const out: { path: string; size: number }[] = []
  for (const e of readdirSync(join(dir, base), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? `${base}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...walkFiles(dir, rel))
    else if (e.isFile()) out.push({ path: rel, size: statSync(join(dir, rel)).size })
  }
  return out
}

/** Hash nội dung skill: đổi khi bất kỳ tệp nào đổi; dùng để cache bước process và so phiên bản trong report. */
export function hashDir(dir: string): string {
  const h = createHash('sha256')
  for (const f of walkFiles(dir)) {
    h.update(f.path).update('\0').update(readFileSync(join(dir, f.path))).update('\0')
  }
  return h.digest('hex').slice(0, 16)
}

function validateManifest(skillMd: string): { name: string; description: string; warnings: string[] } {
  const fm = parseFrontmatter(skillMd)
  if (!fm) throw new HttpError(400, 'SKILL.md thiếu front matter (--- name/description ---)')
  const name = fm.data.name ?? ''
  if (!slug.safeParse(name).success) throw new HttpError(400, `name "${name}" không hợp lệ: chỉ dùng a-z, 0-9, dấu gạch ngang`)
  const description = fm.data.description ?? ''
  if (!description) throw new HttpError(400, 'SKILL.md thiếu description (Pi sẽ không nạp skill)')
  const warnings: string[] = []
  if (fm.data['disable-model-invocation'] === 'true') warnings.push('disable-model-invocation: true — model không tự gọi được skill, trigger tự động sẽ luôn trượt')
  if (description.length < 40) warnings.push('description ngắn: model khó biết khi nào cần dùng skill')
  return { name, description, warnings }
}

export class SkillService {
  constructor(private skillsDir: string) {}

  dir(name: string): string {
    if (!slug.safeParse(name).success) throw new HttpError(400, `Tên skill không hợp lệ: ${name}`)
    return join(this.skillsDir, name)
  }

  exists(name: string): boolean {
    return existsSync(join(this.dir(name), 'SKILL.md'))
  }

  list(): SkillSummary[] {
    if (!existsSync(this.skillsDir)) return []
    return readdirSync(this.skillsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && existsSync(join(this.skillsDir, e.name, 'SKILL.md')))
      .map((e) => this.summary(e.name))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  summary(name: string): SkillSummary {
    const dir = this.dir(name)
    if (!existsSync(join(dir, 'SKILL.md'))) throw new HttpError(404, `Không có skill ${name}`)
    const md = readFileSync(join(dir, 'SKILL.md'), 'utf8')
    let description = ''
    let warnings: string[] = []
    try {
      const v = validateManifest(md)
      description = v.description
      warnings = v.warnings
    } catch (e) {
      warnings = [(e as Error).message]
    }
    const files = walkFiles(dir)
    return {
      name,
      description,
      hash: hashDir(dir),
      files: files.length,
      bytes: files.reduce((a, f) => a + f.size, 0),
      warnings,
      updatedAt: statSync(join(dir, 'SKILL.md')).mtime.toISOString(),
    }
  }

  detail(name: string): SkillDetail {
    const s = this.summary(name)
    const dir = this.dir(name)
    const fileList = walkFiles(dir).sort((a, b) => (a.path === 'SKILL.md' ? -1 : b.path === 'SKILL.md' ? 1 : 0))
    return { ...s, content: readFileSync(join(dir, 'SKILL.md'), 'utf8'), fileList }
  }

  readFile(name: string, rel: string): string {
    const p = join(this.dir(name), safeRelPath(rel))
    if (!existsSync(p) || !statSync(p).isFile()) throw new HttpError(404, 'Không có tệp')
    if (statSync(p).size > 512 * 1024) throw new HttpError(413, 'Tệp quá lớn để xem')
    return readFileSync(p, 'utf8')
  }

  /** Ghi vào thư mục tạm rồi rename để không bao giờ có skill dở dang. */
  install(input: SkillFile[], opts: { overwrite: boolean }): SkillSummary {
    let files = input.filter((f) => !IGNORED.test(f.path)).map((f) => ({ ...f, path: safeRelPath(f.path) }))
    files = stripCommonRoot(files)
    if (files.length === 0) throw new HttpError(400, 'Không có tệp nào')
    const seenPaths = new Set<string>()
    for (const f of files) {
      if (seenPaths.has(f.path)) throw new HttpError(400, `Tệp trùng đường dẫn: ${f.path}`)
      seenPaths.add(f.path)
    }
    if (files.length > MAX_SKILL_FILES) throw new HttpError(413, `Quá nhiều tệp (> ${MAX_SKILL_FILES})`)
    const total = files.reduce((a, f) => a + f.data.byteLength, 0)
    if (total > MAX_SKILL_BYTES) throw new HttpError(413, `Skill quá lớn (${(total / 1e6).toFixed(1)} MB > 20 MB)`)
    const manifest = files.find((f) => f.path === 'SKILL.md')
    if (!manifest) throw new HttpError(400, 'Không thấy SKILL.md ở gốc skill (hoặc trong một thư mục bọc ngoài duy nhất)')
    const { name } = validateManifest(Buffer.from(manifest.data).toString('utf8'))

    const target = this.dir(name)
    if (existsSync(target) && !opts.overwrite) throw new HttpError(409, `Skill "${name}" đã tồn tại`, { name })
    mkdirSync(this.skillsDir, { recursive: true })
    const staging = join(this.skillsDir, `.upload-${randomUUID()}`)
    const backup = join(this.skillsDir, `.backup-${randomUUID()}`)
    let backedUp = false
    try {
      for (const f of files) {
        const p = join(staging, f.path)
        mkdirSync(dirname(p), { recursive: true })
        writeFileSync(p, f.data)
      }
      // Giữ bản cũ ở thư mục backup đến khi bản mới đã vào chỗ; lỗi thì khôi phục.
      if (existsSync(target)) {
        renameSync(target, backup)
        backedUp = true
      }
      renameSync(staging, target)
    } catch (e) {
      if (backedUp && !existsSync(target)) renameSync(backup, target)
      backedUp = false
      throw e
    } finally {
      rmSync(staging, { recursive: true, force: true })
      if (backedUp) rmSync(backup, { recursive: true, force: true })
    }
    return this.summary(name)
  }

  remove(name: string): void {
    const dir = this.dir(name)
    if (!existsSync(dir)) throw new HttpError(404, `Không có skill ${name}`)
    rmSync(dir, { recursive: true, force: true })
  }
}
