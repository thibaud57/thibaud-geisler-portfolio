"use client"

import { ChatPrompt } from "./ChatPrompt"
import type { ToastText } from "./ThreadContentItem"
import { answerWithText } from "./ThreadItems"

interface Props {
  placeholder: string
  runId: string
  question: string
  done: ToastText
  onConflict: () => void
}

export function AnswerPrompt({ placeholder, runId, question, done, onConflict }: Props) {
  return (
    <ChatPrompt
      placeholder={placeholder}
      attachments={null}
      onSend={(text) => answerWithText({ runId, question, text }, done, onConflict)}
    />
  )
}
