/** Defines one logical resume surface that may span several repeated section forms. */
export type GenericFormScope = readonly HTMLFormElement[]

/** True when two route probes still point at the exact same ordered form nodes. */
export function sameGenericFormScope(left: GenericFormScope, right: GenericFormScope): boolean {
  return left.length === right.length && left.every((form, index) => form === right[index])
}

function stableClassSignature(element: Element | null): string {
  if (!element) return ''
  const tokens = Array.from(element.classList || [])
    .filter(token => !/^(?:active|checked|disabled|dragging|focus|hover|selected|has-|is-)/i.test(token))
    .sort()
  return `${element.tagName.toLowerCase()}${tokens.length ? `.${tokens.join('.')}` : ''}`
}

function commonAncestor(forms: readonly HTMLFormElement[]): HTMLElement | null {
  let candidate = forms[0]?.parentElement
  while (candidate) {
    if (forms.every(form => candidate!.contains(form))) return candidate
    candidate = candidate.parentElement
  }
  return null
}

/**
 * Accepts multiple `<form>` nodes only when they are structurally identical sections
 * under one non-document container, as used by Element Plus/Ant Design resume pages.
 */
export function genericFormScope(forms: readonly HTMLFormElement[]): GenericFormScope | undefined {
  if (!forms.length) return
  if (forms.length === 1) return forms
  if (forms.length > 20 || forms.some(form => !form.parentElement)) return
  if (forms.some(form => !form.querySelector('input,textarea,select,[role="combobox"]'))) return
  const formSignature = stableClassSignature(forms[0])
  const wrapperSignature = stableClassSignature(forms[0].parentElement)
  if (!formSignature || !wrapperSignature) return
  if (forms.some(form => stableClassSignature(form) !== formSignature || stableClassSignature(form.parentElement) !== wrapperSignature)) return
  if (forms.some((form, index) => forms.some((other, otherIndex) => index !== otherIndex && (form.contains(other) || other.contains(form))))) return
  const root = commonAncestor(forms)
  if (!root || /^(HTML|BODY)$/i.test(root.tagName)) return
  return forms
}
