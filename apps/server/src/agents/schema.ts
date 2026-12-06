type Schema = Record<string, unknown>

const isObj = (v: unknown): v is Schema => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Bỏ `$schema` (Claude `--json-schema` không nhận khóa draft 2020-12). */
export function forClaude(schema: object): object {
  const { $schema: _drop, ...rest } = schema as Schema
  return rest
}

/**
 * Chuyển sang dạng strict của OpenAI structured output (Codex `--output-schema`):
 * mọi object có `additionalProperties: false`, mọi khóa đều `required`, khóa vốn tùy chọn thành `anyOf [x, null]`;
 * bỏ các từ khóa không hỗ trợ (`default`, `$schema`).
 */
export function forCodex(schema: object): object {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (!isObj(node)) return node
    const out: Schema = {}
    for (const [k, v] of Object.entries(node)) {
      if (k === 'default' || k === '$schema') continue
      out[k] = walk(v)
    }
    if (out.type === 'object' && isObj(out.properties)) {
      const required = new Set(Array.isArray(out.required) ? (out.required as string[]) : [])
      const props: Schema = {}
      for (const [k, v] of Object.entries(out.properties)) props[k] = required.has(k) ? v : { anyOf: [v, { type: 'null' }] }
      out.properties = props
      out.required = Object.keys(props)
      out.additionalProperties = false
    }
    return out
  }
  return walk(schema) as object
}

/** Bỏ khóa có giá trị null (CLI strict trả null cho trường tùy chọn) trước khi parse bằng zod. */
export function stripNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripNulls)
  if (!isObj(v)) return v
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, stripNulls(x)]))
}
