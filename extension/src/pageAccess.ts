/** Reuse current-tab access and request only the current origin when it is missing. */
export async function startAuthorizedPage<T>(api: typeof chrome, start: () => Promise<T>): Promise<T> {
  try { return await start() }
  catch (error) { if (!(error instanceof Error) || error.message !== 'page_access_required') throw error }
  const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true })
  let origin: string
  try {
    const url = new URL(tab?.url || '')
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('unsupported_page')
    origin = `${url.origin}/*`
  } catch { throw new Error('current_page_access_unavailable') }
  if (!await api.permissions.contains({ origins: [origin] }) && !await api.permissions.request({ origins: [origin] })) throw new Error('page_permission_denied')
  return start()
}
