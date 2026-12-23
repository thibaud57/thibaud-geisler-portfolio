import {
  isMarkerItem,
  isPromptItem,
  promptCardKeyOf,
  type MarkerItem,
  type MessageItem,
  type ThreadItem,
} from "./thread"

interface SegmentEntry {
  item: MessageItem
  /** Rang de l'élément dans le fil. */
  index: number
}

export type ThreadSegment =
  | { kind: "marker"; key: string; item: MarkerItem }
  | { kind: "message"; key: string; standalone: boolean; entries: readonly SegmentEntry[] }

const keyOf = (
  segments: readonly ThreadSegment[],
  item: MessageItem,
  standalone: boolean,
): string => {
  if (standalone) return isPromptItem(item) ? promptCardKeyOf(item) : item.kind
  // Un élément détaché apparu au-dessus ne doit pas remonter le message, ce qui rejouerait sa révélation
  const rank = segments.filter(
    (segment) => segment.kind === "message" && !segment.standalone,
  ).length
  return `turn-${rank}`
}

/**
 * Les tours de l'agent se regroupent entre deux marqueurs : un seul message pour ses étapes, son texte et ses cartes.
 * Chaque élément d'un genre de `standaloneKinds` tient dans le sien.
 */
export const segmentsOf = (
  items: readonly ThreadItem[],
  standaloneKinds: readonly MessageItem["kind"][] = [],
): readonly ThreadSegment[] =>
  items.reduce<readonly ThreadSegment[]>((segments, item, index) => {
    if (isMarkerItem(item)) {
      return [...segments, { kind: "marker", key: String(index), item }]
    }

    const standalone = standaloneKinds.includes(item.kind)
    const last = segments.at(-1)
    if (last?.kind === "message" && !last.standalone && !standalone) {
      return [...segments.slice(0, -1), { ...last, entries: [...last.entries, { item, index }] }]
    }

    const key = keyOf(segments, item, standalone)
    return [...segments, { kind: "message", key, standalone, entries: [{ item, index }] }]
  }, [])

/**
 * Clé d'une pièce d'un message. Une demande se distingue par ce qu'elle demande, le reste par son genre et son rang
 * dans ce genre : une liste ou un sous-agent apparu avant un texte ne le remonte pas.
 */
export const contentKeyOf = (
  entries: readonly { item: MessageItem }[],
  position: number,
  item: MessageItem,
  firstTextRank: number,
): string => {
  if (isPromptItem(item)) return promptCardKeyOf(item)

  const rank = entries.slice(0, position).filter((entry) => entry.item.kind === item.kind).length
  return `${item.kind}-${item.kind === "text" ? firstTextRank + rank : rank}`
}
