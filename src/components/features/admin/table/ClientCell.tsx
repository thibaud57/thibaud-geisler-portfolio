import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { viaLabelOf } from "@/lib/missions/mission-view"

interface Props {
  name: string
  logoFilename: string | null
  // L'entreprise par laquelle passe la mission, absente en direct.
  via: string | null
}

/** Client d'une mission dans une liste : logo, nom et « via » l'intermédiaire dessous. */
export function ClientCell({ name, logoFilename, via }: Props) {
  return (
    <TitleCell
      title={name}
      subtitle={viaLabelOf(via)}
      leading={<CompanyLogoTile logoFilename={logoFilename} />}
    />
  )
}
