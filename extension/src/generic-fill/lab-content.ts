/** Provides a fixture-only Chrome entry point with no access to workspace data. */
import { emptyProfile } from '@recruitment/profile'
import { GenericFillSession } from './session'

const fixtureUrl = 'http://127.0.0.1:5187/fixtures/generic-fill/application.html'

if (window === window.top && location.href === fixtureUrl) {
  let pending: { id: string; session: GenericFillSession; expiresAt: number } | undefined
  let busy = false
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html') || location.href !== fixtureUrl || !message || typeof message !== 'object' || !('type' in message)) return
    if (message.type === 'GENERIC_LAB_PREVIEW') {
      if (busy) { reply({ error: 'busy' }); return }
      pending?.session.dispose()
      pending = undefined
      const forms = document.querySelectorAll<HTMLFormElement>('form')
      if (forms.length !== 1) { reply({ error: 'ambiguous_form' }); return }
      const profile = emptyProfile()
      Object.assign(profile.basic, { fullName: '示例候选人', email: 'candidate@example.invalid', gender: '女', birthDate: '2001-04-05', wechat: 'fixture-candidate' })
      profile.selfEvaluation = '这是一条用于验证填写与回读的合成资料。'
      const session = new GenericFillSession(forms[0], profile)
      try {
        const rows = session.preview()
        pending = { id: crypto.randomUUID(), session, expiresAt: Date.now() + 60_000 }
        reply({ id: pending.id, rows })
      } catch { session.dispose(); reply({ error: 'preview_failed' }) }
    } else if (message.type === 'GENERIC_LAB_EXECUTE') {
      if (pending && pending.expiresAt < Date.now()) { pending.session.dispose(); pending = undefined }
      if (busy || !pending || !('id' in message) || pending.id !== message.id) { reply({ error: 'stale_preview' }); return }
      const { session } = pending
      pending = undefined
      busy = true
      void session.execute().then(rows => reply({ rows }), () => reply({ error: 'execution_failed' })).finally(() => { busy = false })
      return true
    }
  })
}
