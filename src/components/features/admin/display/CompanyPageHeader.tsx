import type { ReactNode } from "react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import {
  RecordHeading,
  RecordPageHeader,
} from "@/components/features/admin/display/RecordPageHeader"
import { Badge } from "@/components/ui/badge"

interface HeadingProps {
  company: { name: string; logoFilename: string | null }
  subtitle: ReactNode
  via: string | null
}

interface Props extends HeadingProps {
  actions: ReactNode
}

const headingOf = ({ company, subtitle, via }: HeadingProps) => ({
  leading: <CompanyLogoTile logoFilename={company.logoFilename} size="lg" />,
  title: company.name,
  badges: via === null ? null : <Badge variant="secondary">{via}</Badge>,
  subtitle,
})

export function CompanyHeading(props: HeadingProps) {
  return <RecordHeading {...headingOf(props)} />
}

export function CompanyPageHeader({ actions, ...heading }: Props) {
  return <RecordPageHeader {...headingOf(heading)} actions={actions} />
}
