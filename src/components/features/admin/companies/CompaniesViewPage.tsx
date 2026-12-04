import { CompaniesTable } from "@/components/features/admin/companies/CompaniesTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { companySkeletonWidths } from "@/components/features/admin/companies/company-table-widths"
import { COMPANY_VIEW_PAGES, type CompanyView } from "@/lib/crm/company-views"
import { findAllCompaniesForAdmin } from "@/server/queries/companies"
import { findCompanyLastRuns } from "@/server/queries/job-runs"

interface Props {
  view: CompanyView
}

async function CompaniesSection({ view }: Props) {
  const now = new Date()
  const [companies, lastRuns] = await Promise.all([
    findAllCompaniesForAdmin(),
    findCompanyLastRuns(now),
  ])
  return <CompaniesTable companies={companies} lastRuns={lastRuns} view={view} />
}

export function CompaniesViewPage({ view }: Props) {
  const { title, subtitle } = COMPANY_VIEW_PAGES[view]

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      create={{ href: `${ADMIN_COMPANIES_PATH}/nouvelle`, label: "Nouvelle entreprise" }}
      skeletonWidths={companySkeletonWidths(view)}
    >
      <CompaniesSection view={view} />
    </AdminListPage>
  )
}
