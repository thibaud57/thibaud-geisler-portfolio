import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { RunEvent } from "@/lib/agent-os/run-events"
import { RUN_1, RUN_2 } from "@/testing/agent-os-fixtures"
import { text, THREAD_AT } from "@/testing/thread-entries"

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

  send(event: RunEvent) {
    this.listeners.get(event.type)?.(new MessageEvent(event.type, { data: JSON.stringify(event) }))
  }
}

const RUN_IDS = [RUN_1] as const

const renderEvents = () => renderHook(() => useRunEvents(RUN_IDS))
const source = (index = 0) => {
  const opened = FakeEventSource.instances[index]
  if (opened === undefined) throw new Error("aucun EventSource ouvert")
  return opened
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

  it("folds the blocks of one message into one entry", () => {
    const { result } = renderEvents()

    act(() => {
      source().send(text(RUN_1, "Je lis ", true).event)
      source().send(text(RUN_1, "la fiche ").event)
      source().send(text(RUN_1, "d'Acme.").event)
    })

    expect(result.current.entries).toEqual([text(RUN_1, "Je lis la fiche d'Acme.", true)])
  })

  it("keeps a new message, a step and another run apart", () => {
    const runIds = [RUN_1, RUN_2] as const
    const { result } = renderHook(() => useRunEvents(runIds))
    const step: RunEvent = {
      type: "tool",
      callId: "c1",
      name: "WebFetch",
      phase: "started",
      isError: null,
      at: THREAD_AT,
    }

    act(() => {
      source().send(text(RUN_1, "Un", true).event)
      source().send(text(RUN_1, "Deux", true).event)
      source().send(step)
      source().send(text(RUN_1, "Trois").event)
      source().send({ type: "end" })
      source(1).send(text(RUN_2, "Quatre").event)
    })

    expect(result.current.entries).toEqual([
      text(RUN_1, "Un", true),
      text(RUN_1, "Deux", true),
      { runId: RUN_1, event: step },
      text(RUN_1, "Trois"),
      { runId: RUN_1, event: { type: "end" } },
      text(RUN_2, "Quatre"),
    ])
  })
})
