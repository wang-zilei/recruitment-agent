/** 文件作用：跨端数据契约，定义网页、服务端和插件共享的结构与校验规则。 */
import { z } from 'zod'

const text = z.string().max(12000).default('')
export const regionSchema = z.object({ province: text, city: text, district: text })
const baseRecord = { id: z.string(), start: text, end: text }
export const educationSchema = z.object({ ...baseRecord, school: text, college: text, schoolLocation: regionSchema, level: text, academicDegree: text, degree: text, major: text, majorCategory: text, tutorName: text, studyMode: text, isHighestDegree: text, gpa: text, ranking: text, classRanking: text, majorRanking: text, studyLength: text, schoolType: text, courses: text, researchDirection: text })
export const experienceSchema = z.object({ ...baseRecord, organization: text, department: text, industry: text, location: text, role: text, description: text, achievements: text })
export const projectSchema = z.object({ ...baseRecord, name: text, role: text, description: text, responsibilities: text, achievements: text, url: text })
export const paperSchema = z.object({ id: z.string(), title: text, authorOrder: text, publishedAt: text, venue: text, details: text })
export const patentSchema = z.object({ id: z.string(), type: text, name: text, registrationNumber: text, registrationDate: text, inventorOrder: text, summary: text })
export const certificateSchema = z.object({ id: z.string(), type: text, name: text, number: text, issuer: text, issuedAt: text, validUntil: text, description: text })
export const languageSchema = z.object({ id: z.string(), name: text, proficiency: text, certificate: text, certificateDate: text, score: text })
export const portfolioSchema = z.object({ id: z.string(), name: text, url: text, fileName: text, fileType: text, fileSize: z.number().nonnegative().default(0) })
export const awardSchema = z.object({ id: z.string(), type: text, name: text, date: text, level: text, description: text })
export const profileSchema = z.object({
  basic: z.object({ fullName: text, gender: text, phone: text, email: text, idNumber: text, birthDate: text, maritalStatus: text, height: text, weight: text, nativePlace: regionSchema, currentLocation: regionSchema, ethnicity: text, politicalStatus: text, targetPosition: text, currentAddress: text, idType: text, nationality: text, wechat: text, skills: text, hobbies: text, emergencyContact: text, emergencyPhone: text, emergencyRelationship: text }),
  education: z.array(educationSchema).max(30), work: z.array(experienceSchema).max(30), internships: z.array(experienceSchema).max(30), projects: z.array(projectSchema).max(30),
  papers: z.array(paperSchema).max(30), patents: z.array(patentSchema).max(30).default([]), certificates: z.array(certificateSchema).max(30).default([]),
  languages: z.array(languageSchema).max(30), portfolio: z.array(portfolioSchema).max(30), awards: z.array(awardSchema).max(30), selfEvaluation: text,
})
export type Profile = z.infer<typeof profileSchema>
export type RegionValue = z.infer<typeof regionSchema>
export type Education = z.infer<typeof educationSchema>
export type Experience = z.infer<typeof experienceSchema>
export type Project = z.infer<typeof projectSchema>
export type Paper = z.infer<typeof paperSchema>
export type Patent = z.infer<typeof patentSchema>
export type Certificate = z.infer<typeof certificateSchema>
export type Language = z.infer<typeof languageSchema>
export type PortfolioItem = z.infer<typeof portfolioSchema>
export type Award = z.infer<typeof awardSchema>
export const repeatableKeys = ['education', 'work', 'internships', 'projects', 'papers', 'patents', 'certificates', 'languages', 'portfolio', 'awards'] as const
export type RepeatableKey = typeof repeatableKeys[number]
export const resumeSchema = z.object({ id: z.string(), name: z.string().min(1).max(100), profile: profileSchema, updatedAt: z.string(), revision: z.number().int().nonnegative().default(1) })
export type Resume = z.infer<typeof resumeSchema>

export const controlTypes = ['text', 'textarea', 'select', 'search_select', 'radio', 'checkbox', 'date', 'month', 'date_range', 'cascade', 'popup', 'file', 'captcha', 'consent', 'readonly'] as const
export const optionSchema = z.object({ id: z.string(), label: z.string().max(300), value: z.string().max(300), path: z.array(z.string()).optional() })
export type PageOption = z.infer<typeof optionSchema>
export const fieldSnapshotSchema = z.object({
  fieldId: z.string(), sectionId: z.string().default('basic'), recordIndex: z.number().int().nonnegative().default(0), label: z.string().max(300),
  controlType: z.enum(controlTypes), placeholder: text, name: text, ariaLabel: text, required: z.boolean().default(false), currentValue: text,
  options: z.array(optionSchema).max(500).default([]), editable: z.boolean().default(true), framePath: z.array(z.number()).default([]), domPath: z.string().optional(), sensitive: z.boolean().default(false),
  adapterId: z.enum(['dayee-dictionary', 'phoenix', 'feishu', 'sd', 'sd-date', 'ant', 'element', 'next']).optional(),
  semanticRole: z.literal('record_gate').optional(),
})
export type FieldSnapshot = z.infer<typeof fieldSnapshotSchema>
export const sectionSchema = z.object({ sectionId: z.string(), label: z.string(), canonicalGroup: z.string().nullable().default(null) })
export const repeatableGroupSchema = z.object({ groupId: z.string(), sectionId: z.string(), label: z.string(), canonicalGroup: z.enum(repeatableKeys), recordCount: z.number().int().nonnegative(), addButtonId: z.string().nullable().default(null), records: z.array(z.object({ recordIndex: z.number().int().nonnegative(), gateFieldId: z.string().nullable(), gateState: z.enum(['yes', 'no', 'unset']), detailFieldIds: z.array(z.string()) })).max(30).optional() })
export const pageSnapshotSchema = z.object({
  snapshotVersion: z.literal(1), capturedAt: z.string(), page: z.object({ url: z.string().max(2000), title: z.string().max(300), hostname: z.string().max(300), platform: z.enum(['beisen', 'feishu', 'moka', 'dayee', 'generic']).optional() }),
  sections: z.array(sectionSchema).max(100), fields: z.array(fieldSnapshotSchema).max(1000), repeatableGroups: z.array(repeatableGroupSchema).max(100),
  iframes: z.array(z.object({ framePath: z.array(z.number()), accessible: z.boolean(), reason: z.string().optional() })).default([]),
})
export type PageSnapshot = z.infer<typeof pageSnapshotSchema>
export const platformIds = ['beisen', 'feishu', 'moka', 'dayee', 'generic'] as const
export type PlatformId = typeof platformIds[number]
export const fieldModelSchema = z.object({ fieldId: z.string(), canonicalPath: z.string().nullable(), recordIndex: z.number().int().nonnegative(), confidence: z.number().min(0).max(1), controlType: z.enum(controlTypes), required: z.boolean(), optionSource: z.enum(['page', 'none']).default('none'), reason: z.string().optional() })
export const pageModelSchema = z.object({ status: z.literal('page_analyzed'), pageType: z.literal('application_form'), fields: z.array(fieldModelSchema), sections: z.array(sectionSchema), repeatableGroups: z.array(repeatableGroupSchema), needsPopupDecision: z.boolean().default(false) })
export type PageModel = z.infer<typeof pageModelSchema>
export const profileContextSchema = z.object({ resumeId: z.string(), profile: profileSchema, paths: z.array(z.string()).optional() })
export type ProfileContext = z.infer<typeof profileContextSchema>
export const actionTypes = ['set_text', 'select_option', 'set_date', 'set_date_range', 'choose_radio', 'choose_checkbox', 'open_popup', 'select_popup_option', 'add_record', 'read_field'] as const
export const fillActionSchema = z.object({
  actionId: z.string(), fieldId: z.string(), type: z.enum(actionTypes), value: z.union([z.string().max(12000), z.array(z.string().max(300))]),
  source: z.object({ type: z.enum(['profile', 'derived', 'model', 'rule']), path: z.string().optional(), inputPaths: z.array(z.string()).optional(), recordIds: z.array(z.string()).optional() }), confidence: z.number().min(0).max(1), expected: z.object({ text: z.string() }).optional(),
  groupId: z.string().optional(), recordIndex: z.number().int().nonnegative().optional(),
  purpose: z.literal('record_gate').optional(), waitFor: z.enum(['record_details', 'record_count']).optional(), afterRecordIndex: z.number().int().min(-1).optional(),
  selectionContext: z.object({ educationLevel: z.string().max(100) }).optional(),
}).strict()
export type FillAction = z.infer<typeof fillActionSchema>
export const fillPlanSchema = z.object({ status: z.literal('values_ready'), actions: z.array(fillActionSchema).max(2000), manualFields: z.array(z.object({ fieldId: z.string(), reason: z.string() })), modelMode: z.enum(['rules', 'mock', 'configured']).default('rules'), recordTasks: z.array(z.object({ groupId: z.string(), canonicalGroup: z.enum(repeatableKeys), targetCount: z.number().int().min(0).max(30) })).max(100).optional() })
export type FillPlan = z.infer<typeof fillPlanSchema>
export const fieldResultSchema = z.object({ actionId: z.string(), fieldId: z.string(), status: z.enum(['filled', 'failed', 'skipped', 'manual']), reason: z.string().optional(), verified: z.boolean(), label: z.string().optional() })
export type FieldResult = z.infer<typeof fieldResultSchema>
export const summarySchema = z.object({ filled: z.number().int().nonnegative(), failed: z.number().int().nonnegative(), manual: z.number().int().nonnegative(), skipped: z.number().int().nonnegative() })
export type FillSummary = z.infer<typeof summarySchema>
export const sessionStatuses = ['created', 'page_analyzed', 'values_ready', 'client_filling', 'closed', 'analysis_failed', 'answer_failed', 'client_timeout'] as const
export const sessionSchema = z.object({
  sessionId: z.string(), status: z.enum(sessionStatuses), installId: z.string(), resumeId: z.string().optional(), company: z.string(), position: z.string(), hostname: z.string(), pageUrl: z.string(),
  extensionVersion: z.string().max(100).optional(), runtimeVersion: z.string().max(100).optional(), platform: z.enum(platformIds).optional(), parser: z.string().max(100).optional(),
  createdAt: z.string(), updatedAt: z.string(), expiresAt: z.string(), summary: summarySchema.optional(), results: z.array(fieldResultSchema).optional(),
  events: z.array(z.object({ status: z.enum(sessionStatuses), at: z.string(), message: z.string() })), error: z.string().optional(),
})
export type AgentSession = z.infer<typeof sessionSchema>
export const clientPlanSchema = z.object({
  runtimeVersion: z.string().min(1).max(100), platform: z.enum(platformIds), parser: z.string().min(1).max(100),
  actions: z.array(z.object({ actionId: z.string().min(1).max(500), fieldId: z.string().min(1).max(500), type: z.enum(actionTypes) }).strict()).max(2000),
  manualFieldIds: z.array(z.string().min(1).max(500)).max(1000),
}).strict()
export type ClientPlan = z.infer<typeof clientPlanSchema>
export const extensionContextSchema = z.object({ workspaceId: z.string().min(1), resumes: z.array(resumeSchema), activeResumeId: z.string().nullable() }).strict()
export type ExtensionContext = z.infer<typeof extensionContextSchema>

export const diagnosticLogSchema = z.object({
  id: z.string(), at: z.string(), sessionId: z.string().nullable(), hostname: z.string().max(300), pageUrl: z.string().max(2000), pageTitle: z.string().max(300),
  phase: z.enum(['detect', 'capture', 'analyze', 'plan', 'fill', 'readback', 'transport']), level: z.enum(['info', 'warning', 'error']), code: z.string().max(120), message: z.string().max(500),
  adapter: z.string().max(100).optional(), parser: z.string().max(100).optional(), counts: z.object({ controls: z.number().int().nonnegative().optional(), fields: z.number().int().nonnegative().optional(), mapped: z.number().int().nonnegative().optional(), manual: z.number().int().nonnegative().optional(), filled: z.number().int().nonnegative().optional(), failed: z.number().int().nonnegative().optional(), skipped: z.number().int().nonnegative().optional() }).default({}), details: z.array(z.object({ field: z.string().max(300), status: z.string().max(80), reason: z.string().max(240).optional(), recordIndex: z.number().int().nonnegative().optional(), section: z.string().max(300).optional(), controlType: z.enum(controlTypes).optional(), placeholder: z.string().max(300).optional(), name: z.string().max(300).optional() })).max(200).default([]),
}).strict()
export type DiagnosticLog = z.infer<typeof diagnosticLogSchema>
export const workspaceSchema = z.object({ resumes: z.array(resumeSchema), activeResumeId: z.string().nullable(), sessions: z.array(sessionSchema), diagnostics: z.array(diagnosticLogSchema).default([]) })
export type Workspace = z.infer<typeof workspaceSchema>


export function jsonSchemas() {
  return Object.fromEntries(Object.entries({ Profile: profileSchema, ProfileContext: profileContextSchema, PageSnapshot: pageSnapshotSchema, PageModel: pageModelSchema, FillPlan: fillPlanSchema, AgentSession: sessionSchema }).map(([name, schema]) => [name, z.toJSONSchema(schema)]))
}
