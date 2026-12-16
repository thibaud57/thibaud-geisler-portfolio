import { describe, expect, it } from "vitest"

import { servingHeadersOf } from "./file-serving"

describe("servingHeadersOf", () => {
  it("serves an inline type without disposition when no file name is given", () => {
    const headers = servingHeadersOf("pdf")

    expect(headers).toEqual({
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
    })
  })

  it("forces the download of a type the browser must not render", () => {
    const headers = servingHeadersOf("docx")

    expect(headers["Content-Disposition"]).toBe("attachment")
  })

  it("names the file in the disposition when a file name is given", () => {
    const headers = servingHeadersOf("pdf", "contrat.pdf")

    expect(headers["Content-Disposition"]).toBe("inline; filename*=UTF-8''contrat.pdf")
  })

  it("forces the disposition when the route serves the type otherwise than the catalog", () => {
    const headers = servingHeadersOf("pdf", "cra.pdf", "attachment")

    expect(headers["Content-Disposition"]).toBe("attachment; filename*=UTF-8''cra.pdf")
  })
})
