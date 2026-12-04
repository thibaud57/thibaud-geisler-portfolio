import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { RUN_1 } from "@/testing/agent-os-fixtures"

import { useRunEvents } from "./use-run-events"

// Le navigateur pilote `readyState` : une source fermée par un statut HTTP refusé ne reprend jamais.
class FakeEventSource {
  static readonly CLOSED = 2
  static instances: FakeEventSource[] = []

  readyState = 0
  private readonly listeners = new Map<string, (event: Event) => void>()

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.set(type, listener)
  }

  close() {
    this.readyState = FakeEventSource.CLOSED
  }

  emit(type: "open" | "error") {
    this.listeners.get(type)?.(new Event(type))
  }
}

const RUN_IDS = [RUN_1] as const

const renderEvents = () => renderHook(() => useRunEvents(RUN_IDS))
const source = () => {
  const [first] = FakeEventSource.instances
  if (first === undefined) throw new Error("aucun EventSource ouvert")
  return first
}

beforeEach(() => {
  FakeEventSource.instances = []
  vi.stubGlobal("EventSource", FakeEventSource)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("useRunEvents", () => {
  it("fails after three drops without any reconnection", () => {
    const { result } = renderEvents()

    act(() => {
      source().emit("error")
      source().emit("error")
      source().emit("error")
    })

    expect(result.current.failed).toBe(true)
  })

  it("keeps following when every drop is followed by a successful reconnection", () => {
    const { result } = renderEvents()

    act(() => {
      for (let drop = 0; drop < 5; drop += 1) {
        source().emit("error")
        source().emit("error")
        source().emit("open")
      }
    })

    expect(result.current.failed).toBe(false)
  })

  it("fails at once when the relay refuses the request", () => {
    const { result } = renderEvents()

    act(() => {
      source().readyState = FakeEventSource.CLOSED
      source().emit("error")
    })

    expect(result.current.failed).toBe(true)
  })
})
