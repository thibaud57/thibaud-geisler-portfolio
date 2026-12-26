import { useEffect, useState } from "react"

import type { RepoProgress } from "@/lib/dev/project-facts"
import type { DevProjectId } from "@/lib/ids"

/** Des promesses venues du serveur, un dépôt illisible y étant une réponse. */
export type RepoProgressReads = ReadonlyMap<DevProjectId, Promise<RepoProgress>>

/**
 * Les réponses des dépôts, chacune à son arrivée. Un état plutôt qu'un `use()` par cellule : la table trie sur ces
 * valeurs. Une actualisation de la page garde les précédentes jusqu'aux nouvelles.
 */
export function useRepoProgress(reads: RepoProgressReads): ReadonlyMap<DevProjectId, RepoProgress> {
  const [answers, setAnswers] = useState<ReadonlyMap<DevProjectId, RepoProgress>>(new Map())

  useEffect(() => {
    let ignore = false
    for (const [id, read] of reads) {
      const receive = (answer: RepoProgress) => {
        if (!ignore) setAnswers((previous) => new Map(previous).set(id, answer))
      }
      // Un rejet est une erreur imprévue, tracée côté serveur, ou un flux coupé : la ligne ne reste pas en attente.
      void read.then(receive, () => {
        receive({ kind: "unavailable" })
      })
    }
    return () => {
      ignore = true
    }
  }, [reads])

  return answers
}
