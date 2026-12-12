"use client"

import { useRef, useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type Exercise = V1Inputs["operationsReport"]["recordExercise"]
const exerciseTypes = {
	"continuity": "Business continuity",
	"backup": "Backup",
	"failover": "Failover",
	"recovery": "Recovery",
	"incident-response": "Incident response",
} satisfies Record<Exercise["exerciseType"], string>
const results = {
	pass: "Pass",
	partial: "Partial",
	fail: "Fail",
} satisfies Record<Exercise["result"], string>
const referencePattern = "[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}"
const selectClass = "bg-background border-input h-9 w-full rounded-md border px-2 text-sm"

export function ContinuityExerciseForm({
	companyId,
	latestDate,
}: {
	companyId: string
	latestDate: string
}) {
	const exercise = useMutation({
		...orpc.operationsReport.recordExercise.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const request = useRef<{ facts: string; id: string }>(undefined)
	const submitting = useRef(false)
	const [savedId, setSavedId] = useState<number>()

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (submitting.current) return
		const form = event.currentTarget
		const fields = new FormData(form)
		const details = {
			companyId,
			exerciseType: String(fields.get("exerciseType")) as Exercise["exerciseType"],
			performedOn: String(fields.get("performedOn")),
			result: String(fields.get("result")) as Exercise["result"],
			planVersion: String(fields.get("planVersion")).trim(),
			evidenceReference: String(fields.get("evidenceReference")).trim(),
		}
		const facts = JSON.stringify(details)
		if (request.current?.facts !== facts) request.current = { facts, id: crypto.randomUUID() }

		submitting.current = true
		setSavedId(undefined)
		try {
			const { id } = await exercise.mutateAsync({ ...details, requestId: request.current.id })
			form.reset()
			request.current = undefined
			setSavedId(id)
		} catch {
			// Keep the filled form and request ID so a lost acknowledgment can be retried.
		} finally {
			submitting.current = false
		}
	}

	return (
		<details className="rounded-xl border p-4 sm:p-5">
			<summary className="cursor-pointer font-semibold">Record a continuity exercise</summary>
			<p className="text-muted-foreground mt-2 text-sm">
				Save the outcome of a completed exercise to the company audit history.
			</p>
			<form onSubmit={submit} className="mt-4 space-y-4">
				<fieldset disabled={exercise.isPending} className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor="continuity-type">Exercise type</Label>
						<select
							id="continuity-type"
							name="exerciseType"
							defaultValue=""
							required
							className={selectClass}
						>
							<option value="" disabled>
								Choose an exercise type
							</option>
							{Object.entries(exerciseTypes).map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
					</div>
					<div className="space-y-2">
						<Label htmlFor="continuity-date">Completed on (Philippine time)</Label>
						<Input id="continuity-date" name="performedOn" type="date" max={latestDate} required />
					</div>
					<div className="space-y-2">
						<Label htmlFor="continuity-result">Result</Label>
						<select
							id="continuity-result"
							name="result"
							defaultValue=""
							required
							className={selectClass}
						>
							<option value="" disabled>
								Choose a result
							</option>
							{Object.entries(results).map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
					</div>
					<div className="space-y-2">
						<Label htmlFor="continuity-plan">Plan version code</Label>
						<Input
							id="continuity-plan"
							name="planVersion"
							maxLength={64}
							pattern={referencePattern}
							required
						/>
					</div>
					<div className="space-y-2 sm:col-span-2">
						<Label htmlFor="continuity-evidence">Internal evidence reference</Label>
						<Input
							id="continuity-evidence"
							name="evidenceReference"
							maxLength={64}
							pattern={referencePattern}
							aria-describedby="continuity-reference-help"
							required
						/>
						<p id="continuity-reference-help" className="text-muted-foreground text-sm">
							Use the internal exercise report code. Codes can contain letters, numbers, periods,
							hyphens and underscores.
						</p>
					</div>
				</fieldset>
				<Button type="submit" disabled={exercise.isPending}>
					{exercise.isPending ? "Saving exercise…" : "Save exercise record"}
				</Button>
				{exercise.error ? (
					<p role="alert" className="text-destructive text-sm">
						{getApiErrorMessage(exercise.error, "The exercise could not be recorded. Try again.")}
					</p>
				) : null}
				{savedId ? (
					<p role="status" className="text-sm">
						Exercise record {savedId} saved.
					</p>
				) : null}
			</form>
		</details>
	)
}
