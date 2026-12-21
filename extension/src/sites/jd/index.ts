/** 京东校招适配器：统一路由与结果入口，整页写入继续桥接已验证的旧版执行器。 */
import { pageSnapshotSchema, type FillAction, type FillPlan, type FieldSnapshot, type PageSnapshot, type Profile } from '@recruitment/contracts'
import type { ScanRoot } from '../../dom'
import { legacyEngine } from '../../legacy'
import type { SiteAdapter } from '../site-adapter'

const parser = 'jd-dom-v1'

/** 仅在旧版京东适配器当前页面结构可填写时返回执行引擎。 */
function jdEngine(root: ScanRoot) {
  const engine = legacyEngine(root)
  return engine?.kind === 'jd' ? engine : undefined
}

/** 把旧采集记录转成只读 PageSnapshot；值不进入快照，执行仍由整页适配器负责。 */
function captureSnapshot(root: ScanRoot): PageSnapshot {
  const engine = jdEngine(root)
  const document = root.nodeType === 9 ? root as Document : root.ownerDocument!
  if (!engine) throw new Error('jd_structure_unavailable')
  const page = engine.detect()
  if (!page.fillable) throw new Error('jd_structure_unavailable')
  const controlTypeOf = (kind?: string): FieldSnapshot['controlType'] => {
    if (kind === 'textarea') return 'textarea'
    if (kind === 'select' || kind === 'search_select') return 'select'
    if (kind === 'radio') return 'radio'
    if (kind === 'checkbox') return 'checkbox'
    if (kind === 'date' || kind === 'date_range') return 'date'
    if (kind === 'month') return 'month'
    if (kind === 'cascade' || kind === 'cascader') return 'cascade'
    if (kind === 'file') return 'file'
    return 'text'
  }
  const sectionOf = (row: HTMLElement): string => {
    let parent = row.parentElement
    while (parent && parent !== document.body) {
      if (parent.id) return parent.id
      parent = parent.parentElement
    }
    return 'jd'
  }
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[class*="fieldItem"]'))
    .filter(row => !row.querySelector('[class*="fieldItem"]'))
  const fields = rows.map((row, index) => {
    const control = row.querySelector<HTMLElement>('textarea, input, .ant-select, .ant-radio-group, .ant-checkbox-group, .ant-calendar-picker, .ant-picker')
    const kind = control?.tagName === 'TEXTAREA' ? 'textarea'
      : control?.matches('.ant-calendar-picker, .ant-picker') ? 'date'
        : control?.matches('.ant-select') ? 'select'
          : control?.matches('.ant-radio-group') ? 'radio'
            : control?.matches('.ant-checkbox-group') ? 'checkbox'
              : control?.matches('input[type="file"]') ? 'file' : 'text'
    const controlType = controlTypeOf(kind)
    const label = (row.querySelector('label')?.textContent || row.textContent || '')
      .replace(/[:：]\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 300)
    return {
      fieldId: `jd:${sectionOf(row)}:${index}`,
      sectionId: sectionOf(row),
      recordIndex: 0,
      label,
      controlType,
      placeholder: control?.getAttribute('placeholder') || '',
      name: control?.getAttribute('name') || control?.id || '',
      ariaLabel: control?.getAttribute('aria-label') || '',
      required: !!row.querySelector('.ant-form-item-required, [class*="required"]'),
      currentValue: '',
      occupied: false,
      options: [],
      editable: controlType !== 'file' && controlType !== 'captcha',
      framePath: [],
      sensitive: false,
    }
  })
  const sectionIds = [...new Set(fields.map(field => field.sectionId))]
  return pageSnapshotSchema.parse({
    snapshotVersion: 1,
    capturedAt: new Date().toISOString(),
    page: { url: document.URL, hostname: document.location.hostname, title: document.title, platform: 'jd' },
    sections: sectionIds.map(sectionId => ({ sectionId, label: sectionId, canonicalGroup: null })),
    fields,
    repeatableGroups: [],
    iframes: [],
  })
}

/** 京东已通过精确路由进入统一注册表；字段级执行和回读沿用现有专项适配器。 */
export const jdSiteAdapter: SiteAdapter = {
  platform: 'jd',
  parser,
  confirmation: '京东校招：将用已确认的简历资料覆盖对应的可编辑字段，经历按顺序填写。不会删除多余记录、上传文件、保存或提交。是否继续？',
  detect: root => {
    try { return jdEngine(root)?.detect().fillable === true } catch { return false }
  },
  capture: captureSnapshot,
  plan: (): FillPlan => ({ status: 'values_ready', actions: [], manualFields: [], modelMode: 'rules' }),
  execute: async (): Promise<{ status: 'failed'; verified: false; reason: string }> => ({ status: 'failed', verified: false, reason: 'profile_fill_adapter' }),
  verify: (_root: ScanRoot, _action: FillAction) => false,
  fillProfile: async (profile: Profile) => {
    const engine = jdEngine(document)
    if (!engine) throw new Error('jd_structure_unavailable')
    return engine.fill(profile)
  },
}
