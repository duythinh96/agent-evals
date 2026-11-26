// In bản tóm tắt Markdown của một tệp CSV đơn giản (không hỗ trợ dấu phẩy trong ngoặc kép).
import { readFileSync } from 'node:fs'

const [header, ...rows] = readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).map((l) => l.split(','))
const out = ['# CSV summary', '', `Rows: ${rows.length}`, `Columns: ${header.join(', ')}`, '']
header.forEach((col, i) => {
  const nums = rows.map((r) => Number(r[i])).filter((n) => Number.isFinite(n))
  if (nums.length === rows.length && nums.length > 0) {
    const sum = nums.reduce((a, b) => a + b, 0)
    out.push(`- ${col}: min ${Math.min(...nums)}, max ${Math.max(...nums)}, mean ${(sum / nums.length).toFixed(2)}`)
  }
})
console.log(out.join('\n'))
