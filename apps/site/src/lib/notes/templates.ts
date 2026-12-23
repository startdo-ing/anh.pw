import {
  type CustomMetaScalar,
  type CustomPropertyType,
  type MemoStructuredMetadata,
  sanitizeCustomMetadata,
} from "./metadata"

export type PropertyRole = "status" | "money" | "lifecycle" | "identity"

export const CUSTOM_PROPERTY_TYPES: readonly CustomPropertyType[] = [
  "text",
  "number",
  "boolean",
  "date",
  "select",
  "currency",
  "url",
]

export const PROPERTY_ROLES: readonly PropertyRole[] = ["status", "money", "lifecycle", "identity"]

export interface TemplateProperty {
  key: string
  label?: string
  type: CustomPropertyType
  default?: CustomMetaScalar
  options?: string[]
  role?: PropertyRole
}

export interface NoteTemplate {
  id: string
  name: string
  description: string
  properties: TemplateProperty[]
  starterBody: string
  tags: string[]
}

export interface NoteTemplateInput {
  name: string
  description?: string
  properties?: unknown
  starterBody?: string
  tags?: unknown
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const PROPERTY_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,47}$/

export function isCustomPropertyType(value: unknown): value is CustomPropertyType {
  return typeof value === "string" && (CUSTOM_PROPERTY_TYPES as readonly string[]).includes(value)
}

export function isPropertyRole(value: unknown): value is PropertyRole {
  return typeof value === "string" && (PROPERTY_ROLES as readonly string[]).includes(value)
}

export function sanitizePropertyKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const key = raw.trim()
  if (!PROPERTY_KEY_RE.test(key)) return null
  return key
}

function sanitizeScalarForType(
  type: CustomPropertyType,
  raw: unknown,
): CustomMetaScalar | undefined {
  if (raw === null || raw === undefined || raw === "") return raw === null ? null : undefined
  if (type === "boolean") {
    if (typeof raw === "boolean") return raw
    if (raw === "true" || raw === "yes" || raw === "1") return true
    if (raw === "false" || raw === "no" || raw === "0") return false
    return undefined
  }
  if (type === "number" || type === "currency") {
    const n = typeof raw === "number" ? raw : Number(String(raw).trim())
    return Number.isFinite(n) ? n : undefined
  }
  const text = String(raw).trim()
  if (!text) return undefined
  if (type === "date") return DATE_ONLY_RE.test(text) ? text : undefined
  if (type === "url") {
    try {
      const url = new URL(text)
      if (url.protocol === "http:" || url.protocol === "https:") return text
    } catch {
      return undefined
    }
    return undefined
  }
  return text
}

export function sanitizeTemplateProperties(raw: unknown): TemplateProperty[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: TemplateProperty[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const key = sanitizePropertyKey(rec.key)
    if (!key || seen.has(key)) continue
    const type = isCustomPropertyType(rec.type) ? rec.type : "text"
    const property: TemplateProperty = { key, type }
    if (typeof rec.label === "string" && rec.label.trim()) property.label = rec.label.trim()
    if (isPropertyRole(rec.role)) property.role = rec.role
    if (type === "select" && Array.isArray(rec.options)) {
      const options = rec.options
        .filter((opt): opt is string => typeof opt === "string")
        .map((opt) => opt.trim())
        .filter(Boolean)
      if (options.length > 0) property.options = Array.from(new Set(options))
    }
    const fallback = sanitizeScalarForType(type, rec.default)
    if (fallback !== undefined) property.default = fallback
    seen.add(key)
    out.push(property)
  }
  return out
}

export function sanitizeTemplateTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const tags = raw
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.replace(/^#/, "").trim())
    .filter(Boolean)
  return Array.from(new Set(tags))
}

export function sanitizeNoteTemplateInput(input: NoteTemplateInput): {
  name: string
  description: string
  properties: TemplateProperty[]
  starterBody: string
  tags: string[]
} {
  const name = input.name.trim()
  if (!name) throw new Error("Template name cannot be empty.")
  return {
    name,
    description: typeof input.description === "string" ? input.description.trim() : "",
    properties: sanitizeTemplateProperties(input.properties),
    starterBody: typeof input.starterBody === "string" ? input.starterBody : "",
    tags: sanitizeTemplateTags(input.tags),
  }
}

function readTypeMap(raw: unknown): Record<string, CustomPropertyType> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, CustomPropertyType> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isCustomPropertyType(value)) out[key] = value
  }
  return out
}

function readRoleMap(raw: unknown): Record<string, PropertyRole> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, PropertyRole> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isPropertyRole(value)) out[key] = value
  }
  return out
}

function readOptionsMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue
    const options = value
      .filter((opt): opt is string => typeof opt === "string")
      .map((opt) => opt.trim())
      .filter(Boolean)
    if (options.length > 0) out[key] = Array.from(new Set(options))
  }
  return out
}

export function applyTemplateToMetadata(
  existingRaw: unknown,
  template: Pick<NoteTemplate, "properties" | "tags">,
  mode: "create" | "move",
): MemoStructuredMetadata {
  const existing =
    existingRaw && typeof existingRaw === "object" && !Array.isArray(existingRaw)
      ? ({ ...(existingRaw as Record<string, unknown>) } as MemoStructuredMetadata)
      : {}

  const custom = { ...(sanitizeCustomMetadata(existing.custom) ?? {}) }
  const customTypes = readTypeMap(existing.customTypes)
  const customRoles = readRoleMap(existing.customRoles)
  const customOptions = readOptionsMap(existing.customOptions)

  for (const property of template.properties) {
    const hasValue = Object.hasOwn(custom, property.key)
    if (!hasValue) {
      if (property.default !== undefined) {
        custom[property.key] = property.default
      } else if (mode === "create") {
        custom[property.key] = property.type === "boolean" ? false : null
      } else {
        custom[property.key] = property.type === "boolean" ? false : null
      }
    }
    customTypes[property.key] = property.type
    if (property.role) customRoles[property.key] = property.role
    if (property.options && property.options.length > 0)
      customOptions[property.key] = property.options
  }

  const tags = Array.from(new Set([...(existing.tags ?? []), ...template.tags]))

  return {
    ...existing,
    tags: tags.length > 0 ? tags : existing.tags,
    custom,
    customTypes,
    customRoles: Object.keys(customRoles).length > 0 ? customRoles : existing.customRoles,
    customOptions: Object.keys(customOptions).length > 0 ? customOptions : existing.customOptions,
  }
}

export function applyTemplateStarterBody(content: string, starterBody: string): string {
  if (content.trim()) return content
  return starterBody
}

export const STARTER_TEMPLATE_RECIPES: Array<Omit<NoteTemplate, "id">> = [
  {
    name: "Subscription",
    description: "Recurring digital services with cost and renewal date.",
    starterBody: "",
    tags: ["subscription"],
    properties: [
      { key: "vendor", type: "text", role: "identity" },
      {
        key: "status",
        type: "select",
        role: "status",
        options: ["active", "paused", "cancelled"],
        default: "active",
      },
      { key: "cost", type: "currency", role: "money" },
      {
        key: "cycle",
        type: "select",
        options: ["monthly", "yearly", "weekly"],
        default: "monthly",
      },
      { key: "renewsOn", type: "date", role: "lifecycle" },
      { key: "url", type: "url" },
    ],
  },
  {
    name: "Device",
    description: "Physical machines such as PCs, laptops, and phones.",
    starterBody: "",
    tags: ["device"],
    properties: [
      { key: "kind", type: "select", options: ["pc", "laptop", "phone", "tablet", "other"] },
      { key: "vendor", type: "text", role: "identity" },
      { key: "model", type: "text" },
      { key: "serial", type: "text" },
      { key: "purchasedOn", type: "date" },
      { key: "warrantyUntil", type: "date", role: "lifecycle" },
      {
        key: "status",
        type: "select",
        role: "status",
        options: ["in_use", "spare", "repair", "retired"],
        default: "in_use",
      },
    ],
  },
  {
    name: "Software",
    description: "Purchased or licensed software.",
    starterBody: "",
    tags: ["software"],
    properties: [
      { key: "vendor", type: "text", role: "identity" },
      { key: "license", type: "text" },
      { key: "cost", type: "currency", role: "money" },
      { key: "purchasedOn", type: "date" },
      { key: "expiresOn", type: "date", role: "lifecycle" },
      {
        key: "status",
        type: "select",
        role: "status",
        options: ["active", "expired", "cancelled"],
        default: "active",
      },
      { key: "url", type: "url" },
    ],
  },
]
