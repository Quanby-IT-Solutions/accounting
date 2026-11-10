"use client"

import { useEffect, useRef, useState } from "react"

import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

type Input = V1Inputs["birForms"]["prefill"]
type Result = V1Outputs["birForms"]["prefill"]

export function useFwtAutoFill<T extends object>(
	request: (input: Input) => Promise<Result>,
	setForm: (form: T) => void
) {
	const revision = useRef(0)
	const [state, setState] = useState({ active: false, loading: false, issues: [] as string[] })
	useEffect(
		() => () => {
			revision.current++
		},
		[]
	)
	function reset() {
		revision.current++
		setState({ active: false, loading: false, issues: [] })
	}
	async function load(blank: T, input: () => Input) {
		const current = ++revision.current
		setForm(blank)
		setState({ active: true, loading: true, issues: [] })
		try {
			const result = await request({ ...input(), autoFillPreview: true })
			if (current !== revision.current) return
			setForm({
				...blank,
				...result.formData,
				autoFillPreview: true,
				filingDetailsConfirmed: false,
			} as T)
			const issues = Array.isArray(result.formData.autoFillIssues)
				? result.formData.autoFillIssues.map(String)
				: result.reason
					? [result.reason]
					: []
			setState({ active: true, loading: false, issues })
		} catch (error) {
			if (current !== revision.current) return
			setState({
				active: true,
				loading: false,
				issues: [
					error instanceof Error
						? error.message
						: "Automatic fill failed. Retry loading the Books data.",
				],
			})
		}
	}
	return { ...state, load, reset }
}
