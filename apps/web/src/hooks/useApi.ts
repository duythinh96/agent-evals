import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api.ts'

/** GET một endpoint; `intervalMs` để tự làm mới (ví dụ khi có job đang chạy). */
export function useApi<T>(path: string | null, intervalMs?: number) {
  const [data, setData] = useState<T | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const pathRef = useRef(path)
  pathRef.current = path

  const reload = useCallback(async () => {
    if (!pathRef.current) return
    setLoading(true)
    try {
      setData(await api<T>(pathRef.current))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setData(undefined)
    void reload()
  }, [path, reload])

  useEffect(() => {
    if (!intervalMs || !path) return
    const t = setInterval(() => void reload(), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs, path, reload])

  return { data, error, loading, reload, setData }
}
