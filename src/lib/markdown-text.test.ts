import { describe, expect, it } from "vitest"

import { markdownTextFor, markdownTextOf } from "./markdown-text"

describe("markdownTextOf", () => {
  it("reads the entities and escapes written by the admin editor", () => {
    const line = "Accès &amp; droits : foo\\_bar &lt;recette&gt; &#233;t&#xE9;"

    const text = markdownTextOf(line)

    expect(text).toBe("Accès & droits : foo_bar <recette> été")
  })
})

describe("markdownTextFor", () => {
  it("writes plain text the way the admin editor stores it", () => {
    const text = "Accès & droits : foo_bar <recette> *important*"

    const markdown = markdownTextFor(text)

    expect(markdown).toBe("Accès &amp; droits : foo\\_bar &lt;recette&gt; \\*important\\*")
    expect(markdownTextOf(markdown)).toBe(text)
  })
})
