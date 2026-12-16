// Plafond unique d'un fichier déposé dans l'app : admin (assets, pièces et livrables de mission), dépôt des
// agents MCP, pièces jointes de l'assistant. Aligné sur agent-os (ADR-017), lui-même sur la limite de 32 Mo
// d'une requête PDF de Claude. Sans Zod ni import : `next.config.ts` le lit aussi.
export const MAX_FILE_MEBIBYTES = 32
export const BYTES_PER_MEBIBYTE = 1024 * 1024
export const MAX_FILE_BYTES = MAX_FILE_MEBIBYTES * BYTES_PER_MEBIBYTE

// Refus d'un fichier au-delà du plafond, affiché tel quel par l'admin.
export const FILE_TOO_LARGE_MESSAGE = `Fichier trop volumineux (${MAX_FILE_MEBIBYTES} Mo maximum).`

// Marge du multipart (bornes, noms et champs du formulaire) autour du fichier.
export const MULTIPART_OVERHEAD_BYTES = BYTES_PER_MEBIBYTE

// Plafond du corps HTTP brut d'une requête portant un fichier.
export const MAX_REQUEST_BODY_BYTES = MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES
