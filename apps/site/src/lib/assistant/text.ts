/** Text clean-up shared by the assistant's inputs. Pure and browser-safe. */

/**
 * Replaces control characters with a space. With `keepLineBreaks`, tabs and
 * line breaks survive (a multi-line message); otherwise they go too (a title).
 */
export function stripControlChars(text: string, keepLineBreaks = false): string {
  let out = ""
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 32 && code !== 127) out += char
    else if (keepLineBreaks && (code === 9 || code === 10 || code === 13)) out += char
    else out += " "
  }
  return out
}

/** One line: control characters and runs of whitespace become single spaces. */
export function singleLine(text: string, max: number): string {
  return stripControlChars(text).replace(/\s+/g, " ").trim().slice(0, max)
}
