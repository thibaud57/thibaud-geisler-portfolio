import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { pdfFile } from "@/testing/files"

import { usePromptDraft, type Delivery } from "./use-prompt-draft"

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(Response.json({ ok: true, id: crypto.randomUUID() }))),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const renderDraft = () => {
  const { result } = renderHook(() => usePromptDraft())
  const propsFor = (deliver: () => Promise<Delivery>) => result.current(deliver)
  // Ce que la saisie montre ; aucun envoi ne part de cette lecture
  const shown = () => propsFor(() => Promise.resolve({ ok: false }))
  const attach = async (name: string) => {
    act(() => {
      shown().attachments.onAttach([pdfFile(name)])
    })
    await waitFor(() => {
      expect(shown().attachments.items.every(({ state }) => state === "done")).toBe(true)
    })
  }
  const names = () => shown().attachments.items.map(({ name }) => name)
  return { propsFor, shown, attach, names }
}

describe("usePromptDraft", () => {
  it.each<{ title: string; delivery: Delivery; kept: readonly string[] }>([
    {
      title: "keeps the attachments after a refusal",
      delivery: { ok: false },
      kept: ["fiche-acme.pdf"],
    },
    {
      title: "drops the attachments after an unavailable one",
      delivery: { ok: false, reason: "attachment_unavailable" },
      kept: [],
    },
  ])("$title", async ({ delivery, kept }) => {
    const draft = renderDraft()
    await draft.attach("fiche-acme.pdf")

    const sent = await act(() =>
      draft.propsFor(() => Promise.resolve(delivery)).onSend("Garde Acme"),
    )

    expect(sent).toBe(false)
    expect(draft.names()).toEqual(kept)
  })

  it("drops the sent attachments and keeps one added while sending", async () => {
    const draft = renderDraft()
    await draft.attach("fiche-acme.pdf")
    const delivery = Promise.withResolvers<Delivery>()
    const sending = draft.propsFor(() => delivery.promise).onSend("Garde Acme")
    await draft.attach("devis-acme.pdf")

    const sent = await act(() => {
      delivery.resolve({ ok: true })
      return sending
    })

    expect(sent).toBe(true)
    expect(draft.names()).toEqual(["devis-acme.pdf"])
  })

  it("does not send again while a message is leaving", async () => {
    const draft = renderDraft()
    // Le premier envoi ne revient pas
    const deliver = vi
      .fn(() => Promise.resolve<Delivery>({ ok: true }))
      .mockReturnValueOnce(new Promise<Delivery>(() => undefined))
    const { onSend } = draft.propsFor(deliver)
    void onSend("Garde Acme")

    const second = await onSend("Garde Acme")

    expect(second).toBe(false)
    expect(deliver).toHaveBeenCalledTimes(1)
  })
})
