import type { InterviewType, LeadOrigin } from "@/generated/prisma/client"

export const DETAILS_EDITOR_HELP =
  "Raccourcis : « # » un titre, « - » une liste, « > » une citation, « / » le menu des blocs."

// Titres seuls, séparés d'une ligne vide : le propriétaire remplit le corps depuis l'éditeur.
export const COMPANY_DETAILS_TEMPLATE = `# 🏢 À propos

# 📊 Chiffres clés

# 🌐 Activités

# 🤝 Contexte de la relation

# 🔗 Liens
`

const LEAD_OUTBOUND_DETAILS_TEMPLATE = `# 🎯 Contexte

# 💡 Hypothèse / Angle

- **Hypothèse de besoin** :
- **Angle de pitch** :
- **Objectif du contact** :
`

const LEAD_INBOUND_DETAILS_TEMPLATE = `# 🎯 Contexte
`

const LEAD_DETAILS_TEMPLATES: Record<LeadOrigin, string> = {
  INBOUND: LEAD_INBOUND_DETAILS_TEMPLATE,
  OUTBOUND: LEAD_OUTBOUND_DETAILS_TEMPLATE,
}

export function leadDetailsTemplate(origin: LeadOrigin | null): string {
  return origin === null ? "" : LEAD_DETAILS_TEMPLATES[origin]
}

// L'éditeur peut réécrire les espaces du gabarit dès son affichage : la comparaison les ignore.
function sameText(a: string, b: string): boolean {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim()
}

// Un texte saisi n'est jamais écrasé : seul un Détails resté vide ou au gabarit précédent suit le changement.
export function detailsAfterTemplateChange(
  details: string,
  previousTemplate: string,
  nextTemplate: string,
): string {
  const untouched = details.trim() === "" || sameText(details, previousTemplate)
  return untouched ? nextTemplate : details
}

export function detailsAfterOriginChange(
  details: string,
  previousOrigin: LeadOrigin | null,
  nextOrigin: LeadOrigin | null,
): string {
  return detailsAfterTemplateChange(
    details,
    leadDetailsTemplate(previousOrigin),
    leadDetailsTemplate(nextOrigin),
  )
}

// Poste, entreprise, types, rencontre, LinkedIn, email, échanges et notes ont leurs champs.
export const CONTACT_DETAILS_TEMPLATE = `# 💼 Profil

# 🤝 Relation
`

// Le rôle contact prime : un lead promu garde son texte, un gabarit intact cède la place.
export function detailsAfterContactPromotion(details: string | null, origin: LeadOrigin): string {
  return detailsAfterTemplateChange(
    details ?? "",
    leadDetailsTemplate(origin),
    CONTACT_DETAILS_TEMPLATE,
  )
}

// Secteur et taille vivent sur l'entreprise, TJM/lieu/rythme sur l'opportunité : il ne reste ici que le texte.
export const OPPORTUNITY_DETAILS_TEMPLATE = `# 🎯 Contexte

# 👤 Profil recherché

# 🛠️ Contenu technique
`

// Bilan personnel d'un engagement, tout contrat : titres seuls, le propriétaire écrit sous chacun.
export const ENGAGEMENT_DETAILS_TEMPLATE = `# 👥 Rôle et équipe

# 🛠️ Technique

# 💬 Ressenti

# 💰 Rémunération

# 🚪 Départ

# 🎙️ Pitch

# 📝 Notes libres
`

// Réduits à l'échange : opportunité et package vivent sur l'opportunité, culture d'entreprise dans son Détails.
const INTERVIEW_FIRST_CONTACT_TEMPLATE = `# 📋 Contexte du contact

# 🚩 Red flags

# ✅ Green flags

# ➡️ Suite
`

const INTERVIEW_SECTIONS: readonly string[] = [
  "# 🎯 Objectifs\n\n- [ ] ",
  "# 💪 Préparation ciblée",
  "# 🗒️ Déroulé",
  "# 🎯 Évaluation",
  "# 🚩 Red flags",
  "# ✅ Green flags",
  "# 🎬 Pourquoi et conditions",
  "# ➡️ Suite",
]

function sectionsTemplate(sections: readonly string[]): string {
  return `${sections.join("\n\n")}\n`
}

const INTERVIEW_TEMPLATE = sectionsTemplate(INTERVIEW_SECTIONS)
// L'exercice technique se prépare : il suit la préparation ciblée.
const TECHNICAL_INTERVIEW_TEMPLATE = sectionsTemplate(
  INTERVIEW_SECTIONS.toSpliced(2, 0, "# 💻 Exercice technique"),
)

const INTERVIEW_TEMPLATES: Record<InterviewType, string> = {
  PREMIER_CONTACT: INTERVIEW_FIRST_CONTACT_TEMPLATE,
  RECRUTEUR_RH: INTERVIEW_TEMPLATE,
  MANAGER_EQUIPE: INTERVIEW_TEMPLATE,
  NEGOCIATION: INTERVIEW_TEMPLATE,
  TECHNIQUE: TECHNICAL_INTERVIEW_TEMPLATE,
}

export function interviewDetailsTemplate(type: InterviewType | null): string {
  return type === null ? "" : INTERVIEW_TEMPLATES[type]
}
