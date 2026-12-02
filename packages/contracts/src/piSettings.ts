import { z } from 'zod'
import { budget } from './testCase.ts'

export const PI_THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export const piThinking = z.enum(PI_THINKING_LEVELS)
export type PiThinking = z.infer<typeof piThinking>

/** Các mốc nghỉ giữa test mà người dùng được chọn (giây). */
export const RATE_LIMIT_LEVELS = [10, 20, 30, 60] as const
export const rateLimitSec = z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(60)])
export type RateLimitSec = z.infer<typeof rateLimitSec>

/** data/config/pi/runner.json: cách build image và chạy Pi trong container. */
export const runnerConfig = z.object({
  piVersion: z.string().min(1),
  baseImage: z.string().min(1),
  aptPackages: z.array(z.string().regex(/^[a-z0-9][a-z0-9.+-]*$/, 'Tên gói apt không hợp lệ')),
  /** Mỗi lệnh thành một RUN trong Dockerfile, chạy với HOME=/root. */
  installCommands: z.array(z.string().min(1)),
  /** Tham số thêm cho `pi -p --mode json`, ví dụ ["--thinking","low"]. */
  piArgs: z.array(z.string()),
  /** Mức thinking của Pi (`--thinking`); để trống thì dùng mặc định của model. `off` giúp giảm token và số request. */
  thinking: piThinking.optional(),
  /** provider/model, để trống thì dùng defaultModel trong settings.json. */
  model: z.string().optional(),
  concurrency: z.number().int().min(1).max(8),
  /** Nghỉ (giây) sau mỗi test xong rồi mới chạy test tiếp; cũng là thời gian chờ trước khi thử lại lỗi tạm thời. */
  rateLimitSec: rateLimitSec.default(10),
  /** Số lần thử lại một trial gặp lỗi tạm thời (429, 502, 503) trước khi ghi lỗi hạ tầng. */
  transientRetries: z.number().int().min(0).max(20).default(5),
  timeoutSec: z.number().int().positive(),
  /** Đổi localhost/127.0.0.1 trong models.json thành host.docker.internal để container gọi được proxy trên máy. */
  rewriteLocalhost: z.boolean().default(true),
  memory: z.string().default('2g'),
  cpus: z.string().default('2'),
  defaultBudget: budget,
  retention: z.object({
    tmpDays: z.number().min(0),
    jobDays: z.number().min(0),
    containerMaxAgeMin: z.number().positive(),
  }),
})
export type RunnerConfig = z.infer<typeof runnerConfig>

export const piSettingsJson = z.record(z.string(), z.unknown())
export const envJson = z.record(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'Tên biến môi trường không hợp lệ'), z.string())

/** Payload của trang Settings. Secret chỉ đi một chiều: client gửi lên, server trả về tên/trạng thái. */
export const piConfigView = z.object({
  settings: piSettingsJson,
  models: piSettingsJson.nullable(),
  runner: runnerConfig,
  auth: z.object({ present: z.boolean() }),
  envKeys: z.array(z.string()),
  imageTag: z.string(),
  imageExists: z.boolean().optional(),
})
export type PiConfigView = z.infer<typeof piConfigView>

export const piConfigUpdate = z.object({
  settings: piSettingsJson.optional(),
  models: piSettingsJson.nullable().optional(),
  runner: runnerConfig.optional(),
  /** Nội dung auth.json; null để xóa. */
  auth: z.string().nullable().optional(),
  /** Gộp vào env.json; giá trị "" để xóa biến. */
  env: z.record(z.string(), z.string()).optional(),
})
export type PiConfigUpdate = z.infer<typeof piConfigUpdate>
