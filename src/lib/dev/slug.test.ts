import { devSlugOf } from "./slug"

describe("devSlugOf", () => {
  it("drops accents and turns any run of other characters into one dash", () => {
    const slug = devSlugOf("  Écran « Résumé » : l'envoi n°2 ! ")

    expect(slug).toBe("ecran-resume-l-envoi-n-2")
  })

  it("cuts a slug at 100 characters without a trailing dash", () => {
    const slug = devSlugOf(`${"a".repeat(99)} suite`)

    expect(slug).toBe("a".repeat(99))
  })

  it("gives an empty slug when no Latin letter nor digit remains", () => {
    const slug = devSlugOf("??? !")

    expect(slug).toBe("")
  })
})
