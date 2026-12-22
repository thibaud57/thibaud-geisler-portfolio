import { ContactsTable } from "@/components/features/admin/contacts/ContactsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { ADMIN_CONTACTS_PATH } from "@/lib/admin/routes"
import { contactSkeletonWidths } from "@/components/features/admin/contacts/contact-table-widths"
import { getCurrentUser } from "@/lib/get-current-user"
import { findAllContactsForAdmin } from "@/server/queries/contacts"

async function ContactsSection() {
  const contacts = await findAllContactsForAdmin()
  return <ContactsTable contacts={contacts} />
}

export default async function AdminContactsPage() {
  await getCurrentUser()

  return (
    <AdminListPage
      title="Contacts"
      subtitle="Le réseau professionnel, hors pipeline commercial."
      create={{ href: `${ADMIN_CONTACTS_PATH}/nouveau`, label: "Nouveau contact" }}
      skeletonWidths={contactSkeletonWidths()}
    >
      <ContactsSection />
    </AdminListPage>
  )
}
