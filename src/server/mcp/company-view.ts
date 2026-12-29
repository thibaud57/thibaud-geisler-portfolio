import "server-only"

import type { CompanyRef } from "@/server/queries/company-ref"

export const companyView = ({ id, name }: CompanyRef) => ({ id, name })
