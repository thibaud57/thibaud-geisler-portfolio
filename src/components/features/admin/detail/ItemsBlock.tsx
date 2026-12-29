import type { ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { ItemList } from "@/components/features/admin/display/ItemRow"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"

interface Props<T> {
  title: string
  meta?: string
  action: ReactNode
  items: readonly T[]
  // La ligne d'un élément, avec sa clé.
  children: (item: T) => ReactNode
}

/** Les éléments d'une fiche ajoutés par une modale (phases, relevés, documents) ; sans élément, le bloc reste affiché. */
export function ItemsBlock<T>({ title, meta, action, items, children }: Props<T>) {
  return (
    <TitledBlock title={title} meta={meta} action={action} count={1}>
      <div className="min-w-0 text-sm">
        {items.length === 0 ? <EmptyValue /> : <ItemList>{items.map(children)}</ItemList>}
      </div>
    </TitledBlock>
  )
}
