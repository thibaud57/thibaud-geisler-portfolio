import { normalizeForSearch } from "@/lib/admin/search"

/** `[a-z0-9]+(?:-[a-z0-9]+)*`, vide quand il ne reste ni lettre latine ni chiffre. */
export const slugOf = (text: string, maxLength: number): string =>
  normalizeForSearch(text)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, maxLength)
    .replace(/^-+|-+$/g, "")
