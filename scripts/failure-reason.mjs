// Raison d'un échec réduite à une ligne : l'objet d'erreur d'un pilote peut porter l'adresse de la base. Un refus sur
// `localhost`, deux adresses essayées, n'a pas de message : son code le dit
/** @param {unknown} error */
export function failureReason(error) {
  if (!(error instanceof Error)) return String(error)
  return error.message || ("code" in error ? String(error.code) : error.name)
}
