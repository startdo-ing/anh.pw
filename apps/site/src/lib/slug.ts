/** Strip Vietnamese diacritics and slugify a title or raw slug input. */
export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
}

/** Normalize a user-provided slug (trim, lowercase, collapse dashes). */
export function normalizeSlug(input: string): string {
  return slugify(input.trim())
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlugFormat(slug: string): boolean {
  return slug.length > 0 && SLUG_PATTERN.test(slug)
}
