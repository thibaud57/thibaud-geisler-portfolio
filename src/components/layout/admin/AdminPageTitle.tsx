"use client"

import { usePathname } from "next/navigation"

import { adminPageTitleOf } from "@/lib/admin/page-title"

export function AdminPageTitle() {
  const pathname = usePathname()

  return <span className="truncate text-sm font-medium">{adminPageTitleOf(pathname)}</span>
}
