import { assertNever } from "@/lib/assert-never"
import { maxSizeMb } from "@/lib/accepted-files"
import { MAX_ASSET_BYTES } from "@/lib/asset-keys"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import type { MissionFileError } from "@/server/missions/storage"

// Un champ fichier laissé vide arrive en `File` sans nom ni octet : ce n'est pas un fichier choisi.
export function chosenFile(formData: FormData): File | null {
  const file = formData.get("file")
  return file instanceof File && (file.size > 0 || file.name !== "") ? file : null
}

export function missionFileErrorText(error: MissionFileError): string {
  switch (error.code) {
    case "file_empty":
      return "Le fichier est vide"
    case "file_too_large":
      return `Le fichier dépasse ${maxSizeMb(MAX_ASSET_BYTES)} Mo`
    case "file_type_not_allowed":
      return `Formats acceptés : ${MISSION_DOCUMENT_EXTENSIONS.map((extension) => extension.toUpperCase()).join(", ")}`
    case "file_type_mismatch":
      return "Le type du fichier ne correspond pas à son extension"
    default:
      return assertNever(error)
  }
}
