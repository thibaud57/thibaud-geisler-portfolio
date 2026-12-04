import { z } from "zod"

// Contrôlé avant conversion : `z.coerce.number` lirait un en-tête absent comme 0, la borne de taille passerait et
// agent-os recevrait une longueur fausse pour un corps non vide
export const contentLengthSchema = z.string().regex(/^\d+$/).transform(Number)
