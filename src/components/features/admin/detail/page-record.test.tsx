import { act, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/admin/missions/c-1" } }))
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }))

import { PageRecordProvider, usePageRecord, usePublishPageRecord } from "./page-record"

const wrapper = ({ children }: { children: ReactNode }) => (
  <PageRecordProvider>{children}</PageRecordProvider>
)

const setup = () =>
  renderHook(() => ({ publisher: usePublishPageRecord(), records: usePageRecord() }), { wrapper })

beforeEach(() => {
  pathname.current = "/admin/missions/c-1"
})

describe("PageRecordProvider", () => {
  it("exposes the page record and the detail record together", () => {
    const { result } = setup()

    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    expect(result.current.records).toEqual({
      page: { id: "m-1", entity: "mission" },
      detail: { id: "w-1", entity: "workstream" },
    })
  })

  it("keeps a detail record published before the page record of the same page", () => {
    const { result } = setup()

    act(() => {
      result.current.publisher.publish("w-1", "workstream")
      result.current.publisher.publishPage("m-1", "mission")
    })

    expect(result.current.records.detail).toEqual({ id: "w-1", entity: "workstream" })
  })

  it("forgets the detail record when the page shows another mission", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    act(() => {
      result.current.publisher.publishPage("m-2", "mission")
    })

    expect(result.current.records).toEqual({ page: { id: "m-2", entity: "mission" }, detail: null })
  })

  it("keeps the detail record when the same page record is published again", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
    })

    expect(result.current.records.detail).toEqual({ id: "w-1", entity: "workstream" })
  })

  it("replaces the detail record when another one opens", () => {
    const { result } = setup()

    act(() => {
      result.current.publisher.publish("p-1")
      result.current.publisher.publish("p-2")
    })

    expect(result.current.records).toEqual({ page: null, detail: { id: "p-2", entity: null } })
  })

  it("forgets a detail record whose row is gone", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    act(() => {
      result.current.publisher.forget("w-1")
    })

    expect(result.current.records).toEqual({ page: { id: "m-1", entity: "mission" }, detail: null })
  })

  it("only forgets the detail it is told to forget", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publish("w-2", "workstream")
    })

    act(() => {
      result.current.publisher.forget("w-1")
    })

    expect(result.current.records.detail).toEqual({ id: "w-2", entity: "workstream" })
  })

  it("forgets both records when the page changes", () => {
    const { result, rerender } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    pathname.current = "/admin/leads"
    rerender()

    expect(result.current.records).toEqual({ page: null, detail: null })
  })
})
