import { z } from "zod"

export const webhookActionSchema = z.object({ action: z.string() })

export const followedPullRequestActionSchema = z.enum(["opened", "reopened", "closed"])

const refSchema = z.string().min(1)
const repoSchema = z.object({ full_name: z.string().min(1) })

export const pullRequestEventSchema = z.object({
  action: followedPullRequestActionSchema,
  pull_request: z.object({
    number: z.int().positive(),
    html_url: z.url({ protocol: /^https$/ }),
    merged: z.boolean(),
    updated_at: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
    // `null` pour un fork supprimé depuis.
    head: z.object({ ref: refSchema, repo: repoSchema.nullable() }),
    base: z.object({ ref: refSchema, repo: repoSchema }),
  }),
})
