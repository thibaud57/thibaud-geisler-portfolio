import {
  isMarkerItem,
  isPromptItem,
  promptCardKeyOf,
  type MarkerItem,
  type MessageItem,
  type OwnerItem,
  type ThreadItem,
} from "./thread"

interface SegmentEntry {
  item: MessageItem
  /** Rang de l'élément dans le fil. */
  index: number
}

export type ThreadSegment =
  | { kind: "marker"; key: string; item: MarkerItem }
  | { kind: "owner"; key: string; item: OwnerItem }
  | { kind: "message"; key: string; entries: readonly SegmentEntry[] }

const countOf = (segments: readonly ThreadSegment[], kind: ThreadSegment["kind"]): number =>
  segments.filter((segment) => segment.kind === kind).length

/**
 * Les tours de l'agent se regroupent entre deux marqueurs ou tours du propriétaire : un seul message pour ses étapes,
 * son texte et ses cartes.
 */
export const segmentsOf = (items: readonly ThreadItem[]): readonly ThreadSegment[] =>
  items.reduce<readonly ThreadSegment[]>((segments, item, index) => {
    if (isMarkerItem(item)) {
      return [...segments, { kind: "marker", key: String(index), item }]
    }
    // Une ligne d'état ou une image disparue au-dessus ne doit remonter ni la bulle ni le message : clés par rang
    if (item.kind === "owner") {
      return [...segments, { kind: "owner", key: `owner-${countOf(segments, "owner")}`, item }]
    }

    const last = segments.at(-1)
    if (last?.kind === "message") {
      return [...segments.slice(0, -1), { ...last, entries: [...last.entries, { item, index }] }]
    }

    const key = `turn-${countOf(segments, "message")}`
    return [...segments, { kind: "message", key, entries: [{ item, index }] }]
  }, [])

/**
 * Clé d'une pièce d'un message. Une demande se distingue par ce qu'elle demande, le reste par son genre et son rang
 * dans ce genre : une image ou des étapes apparues avant un texte ne le remontent pas.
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
