"use client"

import { Sparkles } from "lucide-react"

import { useAssistant } from "@/components/features/admin/agents/AgentPanelProvider"
import { Button } from "@/components/ui/button"

export function AssistantButton() {
  const { isOpen, toggle } = useAssistant()

  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label="Assistant"
      aria-pressed={isOpen}
      onClick={toggle}
    >
      <Sparkles className="size-5" />
    </Button>
  )
}
