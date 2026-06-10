"use client"

import { createContext, useContext, type ReactNode } from "react"

const SetupOnboardingContext = createContext(false)

export function SetupOnboardingProvider({
	active,
	children,
}: {
	active: boolean
	children: ReactNode
}) {
	return (
		<SetupOnboardingContext.Provider value={active}>{children}</SetupOnboardingContext.Provider>
	)
}

export function useSetupOnboardingMode() {
	return useContext(SetupOnboardingContext)
}
