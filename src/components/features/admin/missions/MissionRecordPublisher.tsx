"use client"

import { useEffect } from "react"

import { usePublishPageRecord } from "@/components/features/admin/detail/page-record"

// Sans rendu : la page de mission présente une mission, que l'assistant lit comme la fiche de la page (`MissionSelect` ne se rend que pour plusieurs missions).
export function MissionRecordPublisher({ opportunityId }: { opportunityId: string }) {
  const pageRecord = usePublishPageRecord()

  useEffect(() => {
    pageRecord.publishPage(opportunityId, "mission")
  }, [opportunityId, pageRecord])

  return null
}
