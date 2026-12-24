import { renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import type { CitedRecord, RecordRef } from "@/lib/schemas/record-labels"

import { useRecordLabels } from "./use-record-labels"

const company = (id: string): RecordRef => ({ entity: "company", id })

const requestedRefs = (url: string): string[] =>
  new URL(url, "http://test.invalid").searchParams.getAll("ref")

// Chaque référence demandée revient nommée par sa clé
function stubRecordLabels() {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      Response.json({
        labels: Object.fromEntries(requestedRefs(url).map((ref) => [ref, { label: ref }])),
      }),
    ),
  )
  vi.stubGlobal("fetch", fetchMock)
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  return fetchMock
}

const requestsOf = (fetchMock: ReturnType<typeof stubRecordLabels>): string[][] =>
  fetchMock.mock.calls.map(([url]) => requestedRefs(url))

const renderLabels = (refs: CitedRecord[]) =>
  renderHook((props: CitedRecord[]) => useRecordLabels(props), { initialProps: refs })

const notFound = (url: string): Promise<Response> =>
  Promise.resolve(
    Response.json({ labels: Object.fromEntries(requestedRefs(url).map((ref) => [ref, null])) }),
  )

const writtenCompany = (id: string, writtenBy: string): CitedRecord => ({
  ...company(id),
  writtenBy,
})

describe("useRecordLabels", () => {
  it("asks for the references of a render in one request", async () => {
    const fetchMock = stubRecordLabels()

    const { result } = renderLabels([company("1"), company("2"), company("1")])

    await waitFor(() => {
      expect(result.current(company("2"))).toEqual({ label: "company:2" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1", "company:2"]])
  })

  it("splits a long replay into batches of fifty", async () => {
    const fetchMock = stubRecordLabels()
    const refs = Array.from({ length: 120 }, (_, index) => company(String(index)))

    const { result } = renderLabels(refs)

    await waitFor(() => {
      expect(result.current(company("119"))).toEqual({ label: "company:119" })
    })
    expect(requestsOf(fetchMock).map((refs) => refs.length)).toEqual([50, 50, 20])
  })

  it("leaves out the references the route would refuse", async () => {
    const fetchMock = stubRecordLabels()

    const { result } = renderLabels([company(""), { entity: "", id: "2" }, company("1")])

    await waitFor(() => {
      expect(result.current(company("1"))).toEqual({ label: "company:1" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1"]])
  })

  it("keeps a reference holding a line break in one piece", async () => {
    const fetchMock = stubRecordLabels()

    const { result } = renderLabels([company("1\n2")])

    await waitFor(() => {
      expect(result.current(company("1\n2"))).toEqual({ label: "company:1\n2" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1\n2"]])
  })

  it("does not ask again for a known reference", async () => {
    const fetchMock = stubRecordLabels()
    const { result, rerender } = renderLabels([company("1")])

    rerender([company("1"), company("2")])

    await waitFor(() => {
      expect(result.current(company("2"))).toEqual({ label: "company:2" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1"], ["company:2"]])
  })

  it("leaves the label undefined without asking again when the request fails", async () => {
    const fetchMock = stubRecordLabels()
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    const { result, rerender } = renderLabels([company("1")])
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce()
    })

    rerender([company("1")])

    expect(result.current(company("1"))).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("asks a failed reference again along with a new one", async () => {
    const fetchMock = stubRecordLabels()
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    const { result, rerender } = renderLabels([company("1")])
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce()
    })

    rerender([company("1"), company("2")])

    await waitFor(() => {
      expect(result.current(company("1"))).toEqual({ label: "company:1" })
    })
  })

  it("reads a record not found again once a step writes it", async () => {
    const fetchMock = stubRecordLabels()
    fetchMock.mockImplementationOnce(notFound)
    const { result, rerender } = renderLabels([company("1")])
    await waitFor(() => {
      expect(result.current(company("1"))).toBeNull()
    })

    rerender([company("1"), writtenCompany("1", "call-2")])

    await waitFor(() => {
      expect(result.current(company("1"))).toEqual({ label: "company:1" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1"], ["company:1"]])
  })

  it("reads it again when the write lands during the first read", async () => {
    const fetchMock = stubRecordLabels()
    const first = Promise.withResolvers<Response>()
    fetchMock.mockReturnValueOnce(first.promise)
    const { result, rerender } = renderLabels([company("1")])
    rerender([writtenCompany("1", "call-2")])

    first.resolve(await notFound("?ref=company%3A1"))

    await waitFor(() => {
      expect(result.current(company("1"))).toEqual({ label: "company:1" })
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("reads a record still not found once per write", async () => {
    const fetchMock = stubRecordLabels()
    fetchMock.mockImplementationOnce(notFound).mockImplementationOnce(notFound)
    const written = [writtenCompany("1", "call-2")]
    const { result, rerender } = renderLabels([company("1")])
    await waitFor(() => {
      expect(result.current(company("1"))).toBeNull()
    })
    rerender(written)
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    rerender([...written, company("2")])

    await waitFor(() => {
      expect(result.current(company("2"))).toEqual({ label: "company:2" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1"], ["company:1"], ["company:2"]])
  })

  it.each<{ title: string; answer: typeof notFound | null }>([
    { title: "keeps the name already read for a record written later", answer: null },
    { title: "reads once a record whose write is known from the start", answer: notFound },
  ])("$title", async ({ answer }) => {
    const fetchMock = stubRecordLabels()
    if (answer !== null) fetchMock.mockImplementationOnce(answer)
    const cited = answer === null ? company("1") : writtenCompany("1", "call-1")
    const { result, rerender } = renderLabels([cited])
    await waitFor(() => {
      expect(result.current(company("1"))).not.toBeUndefined()
    })

    rerender([writtenCompany("1", "call-1"), company("2")])

    await waitFor(() => {
      expect(result.current(company("2"))).toEqual({ label: "company:2" })
    })
    expect(requestsOf(fetchMock)).toEqual([["company:1"], ["company:2"]])
  })
})
