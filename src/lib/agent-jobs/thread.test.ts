import type { RunEvent, RunQuestion } from "@/lib/agent-os/run-events"
import { formatShortDateTime } from "@/lib/date-time"

import { parseProposal, reduceThread, type ThreadEntry } from "./thread"

const AT = "2026-11-30T10:00:00.000Z"
const NO_QUOTA = { quotaResetsAt: null }

const entry = (runId: string, event: RunEvent): ThreadEntry => ({ runId, event })

const status = (
  runId: string,
  value: Extract<RunEvent, { type: "status" }>["status"],
  failureReason: string | null = null,
) => entry(runId, { type: "status", status: value, failureReason, at: AT })

const text = (runId: string, value: string) => entry(runId, { type: "text", text: value, at: AT })

const tool = (
  runId: string,
  callId: string,
  phase: "started" | "finished",
  at: string,
  isError: boolean | null = null,
) => entry(runId, { type: "tool", callId, name: "mcp__crm__crm_search", phase, isError, at })

const question = (runId: string, ...questions: RunQuestion[]) =>
  entry(runId, { type: "question", questions, at: AT })

const choice = (
  header: string,
  labels: readonly string[],
  text = "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur",
): RunQuestion => ({
  question: text,
  header,
  options: labels.map((label) => ({ label, description: "" })),
  multiSelect: false,
})

const proposalWithDetail = (detail: string): RunQuestion => ({
  question: "Créer Acme ?",
  header: "Proposition",
  options: [
    { label: "Accepter", description: detail },
    { label: "Refuser", description: "" },
  ],
  multiSelect: false,
})

const proposalKey = (title: string) => `${title}\n- Entreprise Acme : secteur`

const waitingProposal = (runId: string, title: string) =>
  question(runId, choice("Proposition", ["Accepter", "Refuser"], proposalKey(title)))

const answer = (runId: string, answers: Extract<RunEvent, { type: "answer" }>["answers"]) =>
  entry(runId, { type: "answer", answers, at: AT })

const decision = (runId: string, approvalId: string, value: "approve" | "deny") =>
  entry(runId, { type: "decision", approvalId, decision: value, at: AT })

const approval = (runId: string, approvalId: string) =>
  entry(runId, {
    type: "approval",
    approvalId,
    toolName: "WebFetch",
    arguments: "https://example.com/team",
    decisionReason: null,
    blockedPath: null,
    at: AT,
  })

const proposalOutcomes = (thread: ReturnType<typeof reduceThread>) =>
  thread.items.flatMap((item) => (item.kind === "proposal" ? [item.outcome] : []))

const approvalOutcomes = (thread: ReturnType<typeof reduceThread>) =>
  thread.items.flatMap((item) => (item.kind === "approval" ? [item.outcome] : []))

const PROPOSAL_TEXT = "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur, taille"

describe("reduceThread", () => {
  it("turns a two-option Proposition question into a proposal card", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], PROPOSAL_TEXT)),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toContainEqual({
      kind: "proposal",
      question: PROPOSAL_TEXT,
      title: "Écrire la fiche d'Acme ?",
      lines: ["Entreprise Acme : secteur, taille"],
      outcome: null,
    })
    expect(thread.pending).toEqual({ kind: "question", question: PROPOSAL_TEXT })
  })

  it.each([
    [
      "groups a finished tool call into a done step labelled and timed",
      [
        tool("run-1", "call-1", "started", "2026-11-30T10:00:00.000Z"),
        tool("run-1", "call-1", "finished", "2026-11-30T10:00:02.000Z", false),
      ],
      "done",
      2000,
    ],
    [
      "keeps a started tool call running without duration",
      [tool("run-1", "call-1", "started", AT)],
      "running",
      null,
    ],
    [
      "marks a tool call finished with an error as an error step",
      [
        tool("run-1", "call-1", "started", "2026-11-30T10:00:00.000Z"),
        tool("run-1", "call-1", "finished", "2026-11-30T10:00:01.000Z", true),
      ],
      "error",
      1000,
    ],
  ])("%s", (_label, entries, state, durationMs) => {
    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "steps",
        steps: [
          {
            callId: "call-1",
            toolName: "mcp__crm__crm_search",
            label: "Recherche dans le CRM",
            state,
            durationMs,
          },
        ],
      },
    ])
  })

  it("groups consecutive tool calls into one steps item", () => {
    const entries = [
      tool("run-1", "call-1", "started", AT),
      tool("run-1", "call-2", "started", AT),
      tool("run-1", "call-1", "finished", AT, false),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toHaveLength(1)
    expect(thread.items[0]).toMatchObject({
      kind: "steps",
      steps: [
        { callId: "call-1", state: "done" },
        { callId: "call-2", state: "running" },
      ],
    })
  })

  it("joins consecutive streamed texts into a single text item", () => {
    const entries = [
      text("run-1", "Je vérifie"),
      text("run-1", " la date"),
      text("run-1", " du site."),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([{ kind: "text", markdown: "Je vérifie la date du site." }])
  })

  it("opens a new text item after a tool between two texts", () => {
    const entries = [
      text("run-1", "Avant"),
      tool("run-1", "call-1", "started", AT),
      text("run-1", "Après"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["text", "steps", "text"])
  })

  it("keeps a proposal card when the options come as Refuser then Accepter", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Refuser", "Accepter"], PROPOSAL_TEXT)),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toContain("proposal")
  })

  it("keeps a proposal card with a title only when no line starts with a dash", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], "Écrire la fiche d'Acme ?")),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toContainEqual({
      kind: "proposal",
      question: "Écrire la fiche d'Acme ?",
      title: "Écrire la fiche d'Acme ?",
      lines: [],
      outcome: null,
    })
  })

  it("shows the detail carried by the Accepter option as a message above the proposal card", () => {
    const detail = "- Entreprise : créer « Acme »\n- Lead : créer « Jane Doe »"
    const entries = [status("run-1", "waiting"), question("run-1", proposalWithDetail(detail))]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.slice(0, 2)).toEqual([
      { kind: "text", markdown: detail },
      {
        kind: "proposal",
        question: "Créer Acme ?",
        title: "Créer Acme ?",
        lines: [],
        outcome: null,
      },
    ])
  })

  it("leaves out an Accepter description that lists no write", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", proposalWithDetail("Écrire la fiche dans l'app")),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).not.toContain("text")
  })

  it("turns a Proposition header with three options into a questionnaire", () => {
    const questions = [choice("Proposition", ["Accepter", "Refuser", "Plus tard"])]

    const thread = reduceThread(
      [status("run-1", "waiting"), question("run-1", ...questions)],
      NO_QUOTA,
    )

    expect(thread.items).toContainEqual({ kind: "questionnaire", questions })
    expect(thread.pending).toEqual({ kind: "question", question: questions[0]?.question })
  })

  it("turns two questions of one event into a questionnaire", () => {
    const questions = [
      choice("Société", ["Acme Paris", "Acme Lyon"], "Laquelle ?"),
      choice("Motivation", ["Haute", "Basse"], "Comment te sens-tu ?"),
    ]

    const thread = reduceThread(
      [status("run-1", "waiting"), question("run-1", ...questions)],
      NO_QUOTA,
    )

    expect(thread.items).toContainEqual({ kind: "questionnaire", questions })
    expect(thread.pending).toEqual({ kind: "questionnaire" })
  })

  it("shows an approval card with the telegram marker and an approval pending under waiting", () => {
    const entries = [
      status("run-1", "waiting"),
      entry("run-1", {
        type: "approval",
        approvalId: "approval-1",
        toolName: "WebFetch",
        arguments: "https://example.com/team",
        decisionReason: "Domaine hors liste",
        blockedPath: null,
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "approval",
        approvalId: "approval-1",
        toolName: "WebFetch",
        arguments: "https://example.com/team",
        reason: "Domaine hors liste",
        outcome: null,
      },
      { kind: "telegram" },
    ])
    expect(thread.pending).toEqual({ kind: "approval", approvalId: "approval-1" })
  })

  it("closes the prompt on an approval when waiting comes without a question", () => {
    const entries = [
      status("run-1", "waiting"),
      entry("run-1", {
        type: "approval",
        approvalId: "approval-2",
        toolName: "WebFetch",
        arguments: "https://example.com",
        decisionReason: null,
        blockedPath: null,
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending.kind).toBe("approval")
  })

  it("marks a proposal replaced when a typed answer precedes a new proposal", () => {
    const entries = [
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: {
          kind: "text",
          text: "le secteur est la fintech",
        },
      }),
      waitingProposal("run-1", "Écrire la fiche d'Acme ? (fintech)"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual(["Remplacée", null])
  })

  it("marks a proposal replaced as soon as a typed answer arrives, before any new proposal", () => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "text", text: "plus tard" },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual(["Remplacée"])
    expect(thread.pending).toEqual({ kind: "none" })
  })

  it.each([
    ["Accepter", "Acceptée"],
    ["Refuser", "Refusée"],
  ] as const)("turns the chosen label %s into the outcome %s", (label, outcome) => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "choice", labels: [label] },
      }),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual([outcome])
  })

  it("decides only the proposal the answer is keyed to", () => {
    const entries = [
      waitingProposal("run-1", "Première fiche ?"),
      answer("run-1", {
        [proposalKey("Première fiche ?")]: { kind: "choice", labels: ["Refuser"] },
      }),
      waitingProposal("run-1", "Seconde fiche ?"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual(["Refusée", null])
  })

  it("closes the pending question once it is answered, before the run moves on", () => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "choice", labels: ["Accepter"] },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
    expect(thread.items).not.toContainEqual({ kind: "telegram" })
  })

  it("keeps a questionnaire as is when its answer is replayed", () => {
    const questions = [choice("Société", ["Acme", "Globex"], "Quelle société ?")]
    const entries = [
      status("run-1", "waiting"),
      question("run-1", ...questions),
      answer("run-1", { "Quelle société ?": { kind: "choice", labels: ["Acme"] } }),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([{ kind: "questionnaire", questions }])
    expect(thread.pending).toEqual({ kind: "none" })
  })

  it.each([
    ["approve", "Autorisé"],
    ["deny", "Refusé"],
  ] as const)("turns a %s decision into the approval outcome %s", (value, outcome) => {
    const entries = [
      status("run-1", "waiting"),
      approval("run-1", "approval-1"),
      decision("run-1", "approval-1", value),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual([outcome])
  })

  it("attaches a decision to the approval of the same approvalId only", () => {
    const entries = [
      approval("run-1", "approval-1"),
      approval("run-1", "approval-2"),
      decision("run-1", "approval-1", "deny"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual(["Refusé", null])
  })

  it("ignores a decision whose approvalId matches no approval", () => {
    const entries = [
      status("run-1", "waiting"),
      approval("run-1", "approval-1"),
      decision("run-1", "approval-unknown", "approve"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual([null])
    expect(thread.pending).toEqual({ kind: "approval", approvalId: "approval-1" })
  })

  it("lists a created entity", () => {
    const entries = [
      entry("run-1", {
        type: "entity",
        entity: "company",
        id: "company-1",
        action: "updated",
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "entity", entity: "company", id: "company-1", action: "updated" },
    ])
  })

  it("lists a deleted entity", () => {
    const entries = [
      entry("run-1", {
        type: "entity",
        entity: "workstream-task",
        id: "task-1",
        action: "deleted",
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "entity", entity: "workstream-task", id: "task-1", action: "deleted" },
    ])
  })

  it("ends the thread without adding content on the end event", () => {
    const entries = [text("run-1", "Fini"), entry("run-1", { type: "end" })]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([{ kind: "text", markdown: "Fini" }])
  })

  it("adds a queued status line that the running status removes", () => {
    const queued = reduceThread([status("run-1", "queued")], NO_QUOTA)
    const running = reduceThread([status("run-1", "queued"), status("run-1", "running")], NO_QUOTA)

    expect(queued.items).toEqual([
      {
        kind: "status",
        status: "queued",
        text: "En file : il démarre dès qu'une session se libère",
      },
    ])
    expect(running.items).toEqual([])
    expect(running.status).toBe("running")
  })

  it("writes the quota reset date in the failed status line", () => {
    const resetsAt = new Date("2026-11-30T13:30:00.000Z")

    const thread = reduceThread([status("run-1", "failed", "quota_exhausted")], {
      quotaResetsAt: resetsAt,
    })

    expect(thread.items).toEqual([
      {
        kind: "status",
        status: "failed",
        text: `Échec · quota atteint, reprise possible le ${formatShortDateTime(resetsAt)} · son bouton en lance un nouveau`,
      },
    ])
  })

  it("adds an interrupted status line", () => {
    const thread = reduceThread([status("run-1", "interrupted")], NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "status",
        status: "interrupted",
        text: "Arrêté depuis l'admin · son bouton en lance un nouveau",
      },
    ])
  })

  it("offers a follow-up when the run is done", () => {
    const thread = reduceThread(
      [text("run-1", "Fiche complétée"), status("run-1", "done")],
      NO_QUOTA,
    )

    expect(thread.pending).toEqual({ kind: "follow-up" })
    expect(thread.status).toBe("done")
  })

  it("has no pending input while the run is running", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], PROPOSAL_TEXT)),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
    expect(thread.items.some((item) => item.kind === "telegram")).toBe(false)
  })

  it("inserts a follow-up item between the entries of two runs", () => {
    const entries = [text("run-1", "Premier"), status("run-1", "done"), text("run-2", "Second")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["text", "follow-up", "text"])
  })

  it("starts from a null status and no pending input on an empty thread", () => {
    const thread = reduceThread([], NO_QUOTA)

    expect(thread).toEqual({ items: [], status: null, pending: { kind: "none" } })
  })
})

describe("parseProposal", () => {
  it("splits the title and the write lines of a proposal", () => {
    const proposal = choice(
      "Proposition",
      ["Accepter", "Refuser"],
      "Titre ?\n- Ligne un\n- Ligne deux",
    )

    expect(parseProposal(proposal)).toEqual({ title: "Titre ?", lines: ["Ligne un", "Ligne deux"] })
  })

  it("returns null for another header", () => {
    const other = choice("Société", ["Accepter", "Refuser"])

    expect(parseProposal(other)).toBeNull()
  })
})
