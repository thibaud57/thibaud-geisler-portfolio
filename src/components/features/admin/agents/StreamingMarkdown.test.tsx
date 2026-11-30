import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { StreamingMarkdown } from "./StreamingMarkdown"

describe("StreamingMarkdown", () => {
  it("renders no image for an inline markdown image, whatever its host", () => {
    const { container } = render(
      <StreamingMarkdown markdown="Voir ![logo](https://evil.example/?d=secret) ici" />,
    )

    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toContain("logo")
    expect(container.innerHTML).not.toContain("evil.example")
  })

  it("renders no image while the markdown image is still streaming", () => {
    const { container } = render(
      <StreamingMarkdown markdown="Voir ![logo](https://evil.example/?d=sec" />,
    )

    expect(container.querySelector("img")).toBeNull()
  })

  it("keeps an external link with a safe rel", () => {
    const { container } = render(
      <StreamingMarkdown markdown="[Acme](https://acme.example/about)" />,
    )

    expect(container.querySelector("a")?.getAttribute("rel")).toBe("noopener noreferrer")
  })
})
