'use client'

import { useEffect, useState } from 'react'

export function DevDiagnostics() {
  const [AgentationComponent, setAgentationComponent] = useState<React.ComponentType | null>(null)

  useEffect(() => {
    let active = true
    void import('agentation').then((mod) => {
      if (active) setAgentationComponent(() => mod.Agentation)
    })
    return () => {
      active = false
    }
  }, [])

  return AgentationComponent ? <AgentationComponent /> : null
}
