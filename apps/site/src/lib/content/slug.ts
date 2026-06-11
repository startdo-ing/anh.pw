export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
}

export function uniqueSlug(base: string, existing: Set<string>): string {
  const normalized = slugify(base) || "item"
  if (!existing.has(normalized)) {
    return normalized
  }

  let counter = 2
  while (existing.has(`${normalized}-${counter}`)) {
    counter++
  }
  return `${normalized}-${counter}`
}
