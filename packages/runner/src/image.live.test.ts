import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultRunnerConfig } from './defaults.ts'
import { Docker } from './docker.ts'
import { buildImage, readImageMeta } from './image.ts'
import { verifyConfig } from './verify.ts'

// Cần Docker và mạng (npm, GitHub). Build lần đầu mất vài phút.
describe('pi-runner image (live)', () => {
  it('builds the default image with Pi and pi-ext, then verifies it', async () => {
    const docker = new Docker()
    const cfg = defaultRunnerConfig()
    const res = await buildImage(docker, cfg, { onLine: (l) => process.env.VERBOSE && console.log(l) })
    expect(res.error).toBeUndefined()
    expect(res.ok).toBe(true)
    const meta = await readImageMeta(docker, res.tag)
    expect(meta.piVersion).toBe(cfg.piVersion)
    expect(JSON.stringify(meta.packages)).toContain('tomsej/pi-ext')
    const v = await verifyConfig(docker, cfg, { piConfigDir: mkdtempSync(join(tmpdir(), 'cfg-')) })
    expect(v.steps.map((s) => `${s.name}:${s.ok}`)).toEqual(['Docker daemon:true', 'Image:true', 'pi --version:true', 'pi list (package đã cài):true'])
    expect(v.steps[3]!.output).toContain('pi-ext')
  })
})
