import { describe, expect, it } from "vitest"

import { mailtoHref, safeExternalUrl, telHref } from "./url"

describe("safeExternalUrl", () => {
  it.each(["https://example.com/demo", "http://example.com"])("lets %s through", (url) => {
    const result = safeExternalUrl(url)

    expect(result).toBe(url)
  })

  it.each([
    "javascript:alert(document.cookie)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
  ])("rejects the unsafe scheme in %s", (url) => {
    const result = safeExternalUrl(url)

    expect(result).toBeNull()
  })

  it.each([null, undefined, "", "not-a-url"])("rejects the invalid input %j", (url) => {
    const result = safeExternalUrl(url)

    expect(result).toBeNull()
  })
})

describe("telHref", () => {
  it.each([
    ["06 12 34 56 78", "tel:0612345678"],
    ["+33 6.12.34.56.78", "tel:+33612345678"],
    ["(0)1-23-45-67-89", "tel:0123456789"],
    ["+33 (0)6 12 34 56 78", "tel:+33612345678"],
  ])("dials %s as %s", (phone, expected) => {
    const href = telHref(phone)

    expect(href).toBe(expected)
  })

  it.each([
    ["a value without any digit", "à demander"],
    ["two numbers", "+33 1 99 00 00 01 / 01 99 00 00 02"],
    ["a number followed by an extension", "01 99 00 00 01 poste 123"],
  ])("refuses %s", (_label, phone) => {
    const href = telHref(phone)

    expect(href).toBeNull()
  })
})

describe("mailtoHref", () => {
  it("links a plain address", () => {
    const href = mailtoHref("jane.doe@example.com")

    expect(href).toBe("mailto:jane.doe@example.com")
  })

  it.each(["jane@example.com?cc=x@example.com", "jane doe@example.com", "à demander"])(
    "refuses %s",
    (email) => {
      const href = mailtoHref(email)

      expect(href).toBeNull()
    },
  )
})
