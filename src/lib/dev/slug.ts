import { slugOf } from "@/lib/slug"

const DEV_SLUG_MAX_LENGTH = 100

export const devSlugOf = (text: string): string => slugOf(text, DEV_SLUG_MAX_LENGTH)
