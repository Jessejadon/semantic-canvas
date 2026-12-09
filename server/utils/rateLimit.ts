/** In memory only: IPs are never stored. */
export function createRateLimit(max: number, windowMs: number) {
  const recent = new Map<string, number[]>()
  return function limited(ip: string): boolean {
    const now = Date.now()
    const times = (recent.get(ip) ?? []).filter(t => now - t < windowMs)
    if (times.length >= max) {
      recent.set(ip, times)
      return true
    }
    times.push(now)
    recent.set(ip, times)
    if (recent.size > 1000) {
      for (const [key, list] of recent) if (list.every(t => now - t >= windowMs)) recent.delete(key)
    }
    return false
  }
}
