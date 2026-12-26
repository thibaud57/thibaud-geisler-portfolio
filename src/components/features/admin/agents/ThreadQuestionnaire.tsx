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
import { choicesOf } from "@/lib/agent-jobs/thread"
import type { RunQuestion } from "@/lib/agent-os/run-events"

type Answers = AnswerIn["answers"]

interface Props {
  questions: readonly RunQuestion[]
  /** Choix que porte le fil, par texte de question. */
  answers?: Readonly<Record<string, string>> | null
  /** Faux : la question n'attend plus de réponse, elle reste lisible avec les choix donnés. */
  pending: boolean
  onAnswer: (answers: Answers) => Promise<boolean>
}

// Une réponse libre n'est pas une option : le contrat la porte en texte, les options en libellés
const answerOf = (question: RunQuestion, values: readonly string[]): Answers[string] =>
  values.every((value) => question.options.some((option) => option.label === value))
    ? { kind: "choice", labels: [...values] }
    : { kind: "text", text: values.join(", ") }

/** La clé d'une réponse est le texte de la question. */
export function ThreadQuestionnaire({ questions, answers = null, pending, onAnswer }: Props) {
  // Tient lieu des choix du fil entre le clic et l'arrivée de son événement
  const [answered, setAnswered] = useState<{
    readonly choices: Readonly<Record<string, string>> | null
  } | null>(null)
  const [busy, startTransition] = useTransition()

  if (!pending || answered !== null) {
    const choices = answers ?? answered?.choices
    return (
      <>
        {questions.map((question) => (
          <Item key={question.question} variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>{question.question}</ItemTitle>
              {choices?.[question.question] === undefined ? null : (
                <ItemDescription>{choices[question.question]}</ItemDescription>
              )}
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
      const sent = Object.fromEntries(
        given.map(([question, values]) => [question.question, answerOf(question, values)]),
      )
      // Un texte libre n'est pas un choix : le fil le montre en bulle
      if (await onAnswer(sent)) setAnswered({ choices: choicesOf(questions, sent) })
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
