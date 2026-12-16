/** HTTP helper: every third-party fetch gets a hard timeout. */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 15_000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}
