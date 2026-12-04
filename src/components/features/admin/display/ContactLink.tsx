import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import { mailtoHref, telHref } from "@/lib/url"

// Vert : le lien sort de l'admin.
function contactLine(href: string | null, text: string) {
  return (
    <TruncateTooltip className="block w-full">
      {href ? (
        <a href={href} className={STANDALONE_LINK_CLASS}>
          {text}
        </a>
      ) : (
        text
      )}
    </TruncateTooltip>
  )
}

export function emailLine(email: string | null) {
  return email ? contactLine(mailtoHref(email), email) : null
}

// Une saisie qui n'est pas un numéro seul (« à demander », deux numéros) reste en texte simple.
export function phoneLine(phone: string | null) {
  return phone ? contactLine(telHref(phone), phone) : null
}
