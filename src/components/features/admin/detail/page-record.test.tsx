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
  renderHook(() => ({ publisher: usePublishPageRecord(), record: usePageRecord() }), { wrapper })

beforeEach(() => {
  pathname.current = "/admin/missions/c-1"
})

describe("PageRecordProvider", () => {
  it("prefers the detail record over the page record", () => {
    const { result } = setup()

    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    expect(result.current.record).toEqual({ id: "w-1", entity: "workstream" })
  })

  it("falls back to the page record once the detail is closed", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
      result.current.publisher.publish("w-1", "workstream")
    })

    act(() => {
      result.current.publisher.clear("w-1")
    })

    expect(result.current.record).toEqual({ id: "m-1", entity: "mission" })
  })

  it("keeps the detail record of a CRM list after it is closed", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publish("p-1")
    })

    act(() => {
      result.current.publisher.clear("p-1")
    })

    expect(result.current.record).toEqual({ id: "p-1", entity: null })
  })

  it("forgets a detail record whose row is gone, even without a page record", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publish("p-1")
    })

    act(() => {
      result.current.publisher.forget("p-1")
    })

    expect(result.current.record).toBeNull()
  })

  it("replaces the kept detail record when another one opens", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publish("p-1")
      result.current.publisher.clear("p-1")
      result.current.publisher.publish("p-2")
    })

    expect(result.current.record).toEqual({ id: "p-2", entity: null })
  })

  it("only forgets the detail it is told to forget", () => {
    const { result } = setup()
    act(() => {
      result.current.publisher.publish("w-2", "workstream")
    })

    act(() => {
      result.current.publisher.clear("w-1")
    })

    expect(result.current.record).toEqual({ id: "w-2", entity: "workstream" })
  })

  it("forgets both records when the page changes", () => {
    const { result, rerender } = setup()
    act(() => {
      result.current.publisher.publishPage("m-1", "mission")
    })

    pathname.current = "/admin/leads"
    rerender()

    expect(result.current.record).toBeNull()
  })
})
