import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { ThreadQuestionnaire } from "./ThreadQuestionnaire"

const QUESTION = "Quel canal prévenir d'abord ?"
const QUESTIONS = [
  {
    question: QUESTION,
    header: "Canal",
    multiSelect: false,
    options: [
      { label: "E-mail", description: "" },
      { label: "Telegram", description: "" },
    ],
  },
]

describe("ThreadQuestionnaire", () => {
  it("shows under an answered question the choices the thread carries", () => {
    render(
      <ThreadQuestionnaire
        questions={QUESTIONS}
        answers={{ [QUESTION]: "Telegram" }}
        pending={false}
        onAnswer={vi.fn()}
      />,
    )

    expect(screen.getByText("Telegram")).toBeTruthy()
  })

  it("never repeats a typed answer under its question, the thread showing it as a bubble", async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn().mockResolvedValue(true)
    render(<ThreadQuestionnaire questions={QUESTIONS} answers={null} pending onAnswer={onAnswer} />)

    await user.type(screen.getByRole("textbox"), "Un résumé hebdomadaire")
    await user.click(screen.getByRole("button", { name: "Répondre" }))

    await vi.waitFor(() => {
      expect(screen.queryByRole("textbox")).toBeNull()
    })
    expect(screen.queryByText("Un résumé hebdomadaire")).toBeNull()
  })
})
