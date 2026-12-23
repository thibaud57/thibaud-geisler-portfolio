// Teinte d'un glyphe d'état (docs/DESIGN.md § Composants, Badges) : une catégorie ou un niveau n'en a pas.
export type Tone = "muted" | "info" | "success" | "primary" | "warning" | "destructive"

export const TONE_TEXT_CLASS: Record<Tone, string> = {
  muted: "text-muted-foreground",
  info: "text-info",
  success: "text-success",
  primary: "text-primary",
  warning: "text-warning",
  destructive: "text-destructive",
}
