/** Collects required-ness evidence from one control and its owned region, failing closed on conflict. */
export type RequirednessEvidence = { polarity: 'required' | 'optional'; source: string; authority: string; subject: string }
export type Requiredness = { required: boolean; source: string; conflict: boolean; evidence: RequirednessEvidence[] }

/** Marker glyphs and words that sites use instead of the required attribute. */
const MARKER_GLYPHS = ['*', '✱', '＊', '⁎', '❋', '✳', '※', '†', '❗']
const REQUIRED_WORDS = ['required', 'mandatory', '必填', '必须', '必須', 'obligatoire', 'obligatorio', 'pflichtfeld', 'erforderlich']
const OPTIONAL_WORDS = ['optional', '选填', '任意', 'facultatif', 'opcional']
const REQUIRED_ATTRIBUTE_CLASS = /^(?:required|is[-_]?required|mandatory|is[-_]?mandatory|required[-_](?:field|label)|(?:field|label)[-_]required)$/i
const REQUIRED_ATTRIBUTE_SUFFIX = /--(?:is-)?required$/i
const REQUIRED_ATTRIBUTE_BEM = /^(?:_required_[a-z0-9]+(?:_[a-z0-9]+)*|[a-z][a-z0-9-]*_required__[a-z0-9]+)$/i
const OPTIONAL_ATTRIBUTE_CLASS = /^(?:optional|is[-_]?optional|not[-_]?required|non[-_]?required|(?:field|label)[-_]optional|optional[-_](?:field|label))$/i
const OPTIONAL_ATTRIBUTE_BEM = /^(?:_optional_[a-z0-9]+(?:_[a-z0-9]+)*|[a-z][a-z0-9-]*_optional__[a-z0-9]+)$/i
const NOT_REQUIRED_CLASS = /(?:^|[-_])(?:not|non)[-_]required(?:$|[-_])/i

/** Authority order decides which source is reported when several agree; it never overrides a conflict. */
const AUTHORITY_ORDER = ['exact_control', 'exact_owner', 'question_container', 'owned_prompt', 'adapter']
const SOURCE_ORDER = ['native_required', 'aria_required', 'data_required', 'data_is_required', 'data_mandatory', 'mandatory_attr', 'is_required_attr', 'owner_class', 'container_class', 'prompt_text', 'prompt_class', 'prompt_badge', 'platform_schema']

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function classPolarity(value: string): 'required' | 'optional' | 'conflict' | null {
  let required = false
  let optional = false
  for (const token of value.split(/\s+/).filter(Boolean)) {
    if (OPTIONAL_ATTRIBUTE_CLASS.test(token) || OPTIONAL_ATTRIBUTE_BEM.test(token) || NOT_REQUIRED_CLASS.test(token)) optional = true
    else if (REQUIRED_ATTRIBUTE_CLASS.test(token) || REQUIRED_ATTRIBUTE_SUFFIX.test(token) || REQUIRED_ATTRIBUTE_BEM.test(token)) required = true
  }
  return required && optional ? 'conflict' : required ? 'required' : optional ? 'optional' : null
}

/** Reads one boolean-ish attribute, treating "false"/"0"/"optional" as an explicit optional signal. */
function attributePolarity(element: Element, name: string): boolean | null {
  const raw = element.getAttribute(name)
  if (raw === null) return null
  const value = raw.trim().toLowerCase()
  if (value === '' || value === 'true' || value === 'required' || value === '1') return true
  if (value === 'false' || value === 'optional' || value === '0') return false
  return null
}

/** Detects required markers at either edge of a label, allowing a trailing qualifier such as "(必填)". */
function textPolarity(value: string): 'required' | 'optional' | 'conflict' | null {
  const text = value.trim()
  if (!text) return null
  const glyphs = MARKER_GLYPHS.map(glyph => glyph.replace(/[\\\]^-]/g, '\\$&')).join('')
  const words = [...REQUIRED_WORDS, ...OPTIONAL_WORDS].join('|')
  const qualifier = `(?:\\(\\s*(?:${words})\\s*\\)|（\\s*(?:${words})\\s*）)`
  // A marker may lead the text, trail it, or trail it after a parenthesised qualifier.
  const required = new RegExp(`^[\\s]*[${glyphs}]|^[\\s]*(?:${REQUIRED_WORDS.join('|')})[\\s:：]*$|[${glyphs}]\\s*${qualifier}?\\s*[.:：\\-]*$|${qualifier}\\s*[.:：\\-]*$`, 'iu').test(text)
  const optional = new RegExp(`^[\\s]*(?:${OPTIONAL_WORDS.join('|')})[\\s:：]*$|(?:\\(\\s*(?:${OPTIONAL_WORDS.join('|')})\\s*\\)|（\\s*(?:${OPTIONAL_WORDS.join('|')})\\s*）)\\s*[.:：\\-]*$`, 'iu').test(text)
  return required && optional ? 'conflict' : required ? 'required' : optional ? 'optional' : null
}

function pseudoContent(view: Window, element: Element, pseudo: '::before' | '::after'): string {
  try {
    const content = view.getComputedStyle(element, pseudo).getPropertyValue('content').trim()
    if (!content || content === 'none' || content === 'normal' || content === '""' || content === "''") return ''
    return content.replace(/^["']|["']$/g, '').trim()
  } catch { return '' }
}

/**
 * Resolves required-ness for one control. Evidence from the control, its owner and its prompt is
 * merged; any required/optional disagreement reports conflict and fills as not required.
 */
export function resolveRequiredness(element: Element, region: { owner?: Element | null; container?: Element | null; prompt?: Element | null } = {}): Requiredness {
  const view = element.ownerDocument?.defaultView
  const evidence: RequirednessEvidence[] = []
  const seen = new Set<string>()
  const add = (polarity: 'required' | 'optional', source: string, authority: string, subject: string) => {
    const key = `${polarity}|${source}|${authority}|${subject}`
    if (!seen.has(key)) { seen.add(key); evidence.push({ polarity, source, authority, subject }) }
  }
  const addConflict = (source: string, authority: string, subject: string) => { add('required', source, authority, subject); add('optional', source, authority, subject) }

  try { if ((element as HTMLInputElement).required === true) add('required', 'native_required', 'exact_control', 'control') } catch { /* non-form control */ }
  for (const [name, source] of [['required', 'native_required'], ['aria-required', 'aria_required'], ['data-required', 'data_required'], ['data-is-required', 'data_is_required'], ['data-mandatory', 'data_mandatory'], ['mandatory', 'mandatory_attr'], ['isrequired', 'is_required_attr']] as const) {
    const polarity = attributePolarity(element, name)
    if (polarity === true) add('required', source, 'exact_control', 'control')
    else if (polarity === false) add('optional', source, 'exact_control', 'control')
  }
  const ownClass = classPolarity(element.getAttribute('class') ?? '')
  if (ownClass === 'conflict') addConflict('owner_class', 'exact_control', 'control')
  else if (ownClass) add(ownClass, 'owner_class', 'exact_control', 'control')

  for (const [node, authority, subject, source] of [[region.owner, 'exact_owner', 'control_owner', 'owner_class'], [region.container, 'question_container', 'question_container', 'container_class']] as const) {
    if (!node || node === element) continue
    const polarity = classPolarity(node.getAttribute('class') ?? '')
    if (polarity === 'conflict') addConflict(source, authority, subject)
    else if (polarity) add(polarity, source, authority, subject)
  }

  const prompt = region.prompt ?? null
  if (prompt) {
    const polarity = textPolarity(textOf(prompt))
    if (polarity === 'conflict') addConflict('prompt_text', 'owned_prompt', 'prompt')
    else if (polarity) add(polarity, 'prompt_text', 'owned_prompt', 'prompt')
    const promptClass = classPolarity(prompt.getAttribute('class') ?? '')
    if (promptClass === 'conflict') addConflict('prompt_class', 'owned_prompt', 'prompt')
    else if (promptClass) add(promptClass, 'prompt_class', 'owned_prompt', 'prompt')
    if (view) for (const pseudo of ['::before', '::after'] as const) {
      const polarity2 = textPolarity(pseudoContent(view, prompt, pseudo))
      if (polarity2 === 'conflict') addConflict('prompt_badge', 'owned_prompt', pseudo)
      else if (polarity2) add(polarity2, 'prompt_badge', 'owned_prompt', pseudo)
    }
  }
  // Without an owned prompt, a native label is still owned evidence for this control.
  if (!prompt) for (const label of Array.from((element as HTMLInputElement).labels ?? [])) {
    const polarity = textPolarity(textOf(label))
    if (polarity === 'conflict') addConflict('prompt_text', 'owned_prompt', 'label')
    else if (polarity) add(polarity, 'prompt_text', 'owned_prompt', 'label')
  }
  // Custom controls such as button groups carry their own prompt text when no label exists.
  if (!prompt && !evidence.some(item => item.source === 'prompt_text')) {
    const polarity = textPolarity(textOf(element))
    if (polarity === 'conflict') addConflict('prompt_text', 'exact_control', 'control')
    else if (polarity) add(polarity, 'prompt_text', 'exact_control', 'control')
  }

  const required = evidence.filter(item => item.polarity === 'required')
  const optional = evidence.filter(item => item.polarity === 'optional')
  const conflict = required.length > 0 && optional.length > 0
  const rank = (item: RequirednessEvidence) => AUTHORITY_ORDER.indexOf(item.authority) + (SOURCE_ORDER.indexOf(item.source) << 8)
  const source = conflict ? 'conflict' : required.length ? required.slice().sort((left, right) => rank(left) - rank(right))[0].source : optional.length ? 'explicit_optional' : 'not_detected'
  return { required: required.length > 0 && !conflict, source, conflict, evidence }
}
