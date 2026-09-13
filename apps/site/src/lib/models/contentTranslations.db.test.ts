import { describe, expect, it } from "bun:test"
import {
  createContent,
  deleteContent,
  deleteTranslation,
  getTranslation,
  listTranslations,
  updateContent,
  upsertTranslation,
} from "./content"

describe("Content translations model (db)", () => {
  it("supports multilingual metadata and translation CRUD", async () => {
    const slug = `test-multilingual-${Date.now()}`
    const item = await createContent({
      type: "article",
      slug,
      title: "Bài viết gốc Tiếng Việt",
      summary: "Tóm tắt tiếng Việt",
      body: "Nội dung bài viết",
      primaryLanguage: "vi",
      allowedLanguages: ["vi", "en"],
      languageFallbacks: { zh: "en" },
    })

    expect(item.primaryLanguage).toBe("vi")
    expect(item.allowedLanguages).toEqual(["vi", "en"])
    expect(item.languageFallbacks).toEqual({ zh: "en" })

    // Add English translation
    const enTrans = await upsertTranslation({
      contentItemId: item.id,
      locale: "en",
      title: "Original Article in English",
      summary: "English summary",
      body: "Full article content in English",
      seoTitle: "English SEO Title",
      seoDescription: "English SEO Description",
    })

    expect(enTrans.locale).toBe("en")
    expect(enTrans.title).toBe("Original Article in English")

    // List translations
    const list = await listTranslations(item.id)
    expect(list.length).toBe(1)
    expect(list[0].locale).toBe("en")

    // Get translation
    const fetched = await getTranslation(item.id, "en")
    expect(fetched?.title).toBe("Original Article in English")

    // Update translation
    const updatedEn = await upsertTranslation({
      contentItemId: item.id,
      locale: "en",
      title: "Updated English Title",
      body: "Updated English Body",
    })
    expect(updatedEn.title).toBe("Updated English Title")

    // Delete translation
    await deleteTranslation(item.id, "en")
    const afterDelete = await getTranslation(item.id, "en")
    expect(afterDelete).toBeNull()

    // Update item fallbacks
    const updatedItem = await updateContent(item.id, {
      languageFallbacks: { zh: "vi" },
    })
    expect(updatedItem?.languageFallbacks).toEqual({ zh: "vi" })

    // Clean up
    await deleteContent(item.id)
  })
})
