import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog"

describe("ConfirmDeleteDialog", () => {
  it("keeps the default delete title without the new props", async () => {
    const user = userEvent.setup()
    render(
      <ConfirmDeleteDialog name="Acme" successMessage="Entreprise supprimée" onDelete={vi.fn()} />,
    )

    await user.click(screen.getByRole("button", { name: "Supprimer Acme" }))

    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Supprimer « Acme » ?")
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeEnabled()
  })

  it("uses the given title, confirm and pending labels", async () => {
    const user = userEvent.setup()
    render(
      <ConfirmDeleteDialog
        name="février 2027"
        title="Effacer la déclaration « février 2027 » ?"
        confirmLabel="Effacer"
        pendingLabel="Effacement..."
        successMessage="Déclaration effacée"
        // Sans réponse : le bouton reste dans son état d'attente.
        onDelete={() => new Promise<never>(() => undefined)}
      />,
    )
    await user.click(screen.getByRole("button", { name: "Supprimer février 2027" }))

    await user.click(screen.getByRole("button", { name: "Effacer" }))

    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(
      "Effacer la déclaration « février 2027 » ?",
    )
    expect(screen.getByRole("button", { name: "Effacement..." })).toBeDisabled()
  })
})
