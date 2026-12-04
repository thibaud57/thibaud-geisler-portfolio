import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { usePromptAttachments } from "./use-prompt-attachments"

const pdf = (name: string) => new File(["%PDF-1.4"], name, { type: "application/pdf" })
const pdfs = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, index) => pdf(`${prefix}-${index}.pdf`))

const pendingUploads = () => {
  // Dépôts jamais terminés : le test lit l'état des pièces pendant l'envoi
  const fetchMock = vi.fn(() => new Promise<Response>(() => undefined))
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("usePromptAttachments", () => {
  it("refuses the sixth attachment of two quick selections and uploads only the five kept", () => {
    const fetchMock = pendingUploads()
    const { result } = renderHook(() => usePromptAttachments())

    act(() => {
      result.current.onAttach(pdfs(3, "fiche-acme"))
      result.current.onAttach(pdfs(3, "devis-acme"))
    })

    expect(result.current.items.map(({ state }) => state)).toEqual([
      "uploading",
      "uploading",
      "uploading",
      "uploading",
      "uploading",
      "error",
    ])
    expect(result.current.items.at(-1)).toMatchObject({
      name: "devis-acme-2.pdf",
      reason: "5 pièces au plus par message",
    })
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it("keeps the reason of each refused file of a selection", () => {
    pendingUploads()
    const { result } = renderHook(() => usePromptAttachments())

    act(() => {
      result.current.onAttach([pdf("fiche-acme.pdf"), new File(["MZ"], "outil-acme.exe")])
    })

    expect(result.current.items).toEqual([
      expect.objectContaining({ name: "fiche-acme.pdf", state: "uploading" }),
      expect.objectContaining({
        name: "outil-acme.exe",
        state: "error",
        reason: "Format non pris en charge",
      }),
    ])
  })

  it("shows the upload as failed when the network is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    )
    const { result } = renderHook(() => usePromptAttachments())

    act(() => {
      result.current.onAttach([pdf("fiche-acme.pdf")])
    })

    await waitFor(() => {
      expect(result.current.items).toEqual([
        expect.objectContaining({ state: "error", reason: "Envoi impossible, réessayez" }),
      ])
    })
  })
})
