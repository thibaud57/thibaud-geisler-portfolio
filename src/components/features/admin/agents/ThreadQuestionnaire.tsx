"use client"

import { useState, useTransition, type SubmitEvent } from "react"

import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire"
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item"
import type { AnswerIn } from "@/generated/agent-os/types.gen"
import type { RunQuestion } from "@/lib/agent-os/run-events"

type Answers = AnswerIn["answers"]

interface Props {
  questions: readonly RunQuestion[]
  /** Faux : la question n'attend plus de réponse, elle reste lisible sans ses choix. */
  pending: boolean
  onAnswer: (answers: Answers) => Promise<boolean>
}

// Une réponse libre n'est pas une option : le contrat la porte en texte, les options en libellés
const answerOf = (question: RunQuestion, values: readonly string[]): Answers[string] =>
  values.every((value) => question.options.some((option) => option.label === value))
    ? { kind: "choice", labels: [...values] }
    : { kind: "text", text: values.join(", ") }

/** Question à choix de l'agent : répond par ses choix ou son texte libre, la clé d'une réponse est le texte de la question. */
export function ThreadQuestionnaire({ questions, pending, onAnswer }: Props) {
  const [answered, setAnswered] = useState<ReadonlyMap<string, string> | null>(null)
  const [busy, startTransition] = useTransition()

  if (!pending || answered !== null) {
    return (
      <>
        {questions.map((question) => (
          <Item key={question.question} variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>{question.question}</ItemTitle>
              {answered?.has(question.question) ? (
                <ItemDescription>{answered.get(question.question)}</ItemDescription>
              ) : null}
            </ItemContent>
          </Item>
        ))}
      </>
    )
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Lu avant la transition : `currentTarget` n'existe plus après le premier `await`
    const form = new FormData(event.currentTarget)
    const given = questions.map(
      (question) =>
        [
          question,
          form.getAll(question.question).filter((value) => typeof value === "string"),
        ] as const,
    )

    startTransition(async () => {
      const answers = Object.fromEntries(
        given.map(([question, values]) => [question.question, answerOf(question, values)]),
      )
      if (await onAnswer(answers)) {
        setAnswered(
          new Map(given.map(([question, values]) => [question.question, values.join(", ")])),
        )
      }
    })
  }

  return (
    <Questionnaire
      items={questions.map((question) => ({ name: question.question, required: true }))}
      onSubmit={submit}
    >
      {questions.length > 1 ? (
        <QuestionnaireProgress
          render={(props, { current, total }) => {
            const text = `Question ${current} sur ${total}`
            // Le primitif pose role="progressbar" et un texte anglais : le nom et la valeur se disent en français
            return (
              <div {...props} aria-label="Progression" aria-valuetext={text}>
                {text}
              </div>
            )
          }}
        />
      ) : null}
      {questions.map((question) => (
        <QuestionnaireItem
          key={question.question}
          name={question.question}
          multiple={question.multiSelect}
          required
        >
          <QuestionnaireTitle>{question.question}</QuestionnaireTitle>
          <QuestionnaireChoices>
            {question.options.map((option) => (
              <QuestionnaireChoice key={option.label} value={option.label}>
                {option.label}
                {option.description === "" ? null : (
                  <QuestionnaireChoiceDescription>
                    {option.description}
                  </QuestionnaireChoiceDescription>
                )}
              </QuestionnaireChoice>
            ))}
            <QuestionnaireInput />
          </QuestionnaireChoices>
          <QuestionnaireError>Choisissez une réponse pour continuer</QuestionnaireError>
        </QuestionnaireItem>
      ))}
      <QuestionnaireActions>
        <QuestionnairePrevious size="sm">Précédent</QuestionnairePrevious>
        <QuestionnaireNext size="sm">Suivant</QuestionnaireNext>
        <QuestionnaireSubmit size="sm" disabled={busy}>
          Répondre
        </QuestionnaireSubmit>
      </QuestionnaireActions>
    </Questionnaire>
  )
}
