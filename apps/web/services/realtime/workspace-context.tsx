"use client"

import { createContext, useContext } from "react"

export const RealtimeWorkspaceContext = createContext<{
	userId: string
	companyId: string | null
} | null>(null)
export function useRealtimeWorkspace() {
	return useContext(RealtimeWorkspaceContext)
}
