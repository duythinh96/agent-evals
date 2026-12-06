/**
 * Đọc front matter YAML đơn giản của SKILL.md: `key: value`, chuỗi có ngoặc, block `|` / `>`.
 * Đủ cho các trường của Agent Skills (name, description, disable-model-invocation…); không hỗ trợ YAML lồng nhau.
 */
export function parseFrontmatter(text: string): { data: Record<string, string>; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!m) return null
  const data: Record<string, string> = {}
  const lines = m[1]!.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]!)
    if (!kv) continue
    const key = kv[1]!
    let value = kv[2]!.trim()
    if (/^[|>][+-]?$/.test(value)) {
      const folded = value.startsWith('>')
      const block: string[] = []
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]!) || lines[i + 1] === '')) block.push(lines[++i]!.trim())
      value = folded ? block.join(' ').replace(/\s+/g, ' ').trim() : block.join('\n').trim()
    } else if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    data[key] = value
  }
  return { data, body: m[2]! }
}
