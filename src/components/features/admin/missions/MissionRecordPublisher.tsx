"use client"

import { useEffect } from "react"

import { usePublishPageRecord } from "@/components/features/admin/detail/page-record"

// Sans rendu : publie la mission de la page comme fiche lue par l'assistant (`MissionSelect` n'existe que pour plusieurs missions).
export function MissionRecordPublisher({ opportunityId }: { opportunityId: string }) {
  const pageRecord = usePublishPageRecord()

  useEffect(() => {
    pageRecord.publishPage(opportunityId, "mission")
  }, [opportunityId, pageRecord])

  return null
}
