// `<feature>/<NN>-<slug>` : le nom des fichiers de `docs/superpowers/`.
export const SUBPROJECT_REF_PATTERN =
  /^(?<featureSlug>[a-z0-9]+(?:-[a-z0-9]+)*)\/(?<number>[0-9]{2})-(?<slug>[a-z0-9]+(?:-[a-z0-9]+)*)$/

export interface SubprojectRef {
  readonly featureSlug: string
  readonly number: string
  readonly slug: string
  readonly specPath: string
  readonly planPath: string
}

/** La référence d'une carte, depuis les trois champs par lesquels agent-os désigne une spec. */
export const subprojectRefOf = (spec: {
  readonly feature_slug: string
  readonly subproject: string
  readonly slug: string
}): string => `${spec.feature_slug}/${spec.subproject}-${spec.slug}`

/** `ref` est déjà validée à la saisie : une autre forme est une erreur. */
export function parseSubprojectRef(ref: string): SubprojectRef {
  const { featureSlug, number, slug } = SUBPROJECT_REF_PATTERN.exec(ref)?.groups ?? {}
  if (!featureSlug || !number || !slug) throw new Error(`Invalid sub-project reference: ${ref}`)

  return {
    featureSlug,
    number,
    slug,
    specPath: `docs/superpowers/specs/${ref}-design.md`,
    planPath: `docs/superpowers/plans/${ref}.md`,
  }
}
