import { devSlugOf } from "./slug"

describe("devSlugOf", () => {
  it.each([
    {
      said: "drops accents and turns any run of other characters into one dash",
      name: "  Écran « Résumé » : l'envoi n°2 ! ",
      expected: "ecran-resume-l-envoi-n-2",
    },
    {
      said: "cuts a slug at 100 characters without a trailing dash",
      name: `${"a".repeat(99)} suite`,
      expected: "a".repeat(99),
    },
    {
      said: "gives an empty slug when no Latin letter nor digit remains",
      name: "??? !",
      expected: "",
    },
  ])("$said", ({ name, expected }) => {
    const slug = devSlugOf(name)

    expect(slug).toBe(expected)
  })
})
