import { Label } from "@/core/components/ui/label"

export function BirCorporateTaxBasis({
	id,
	mcitApplicable,
	onMcitChange,
	specialTaxBase,
	onSpecialTaxBaseChange,
}: {
	id: string
	mcitApplicable?: "yes" | "no"
	onMcitChange: (value: "yes" | "no") => void
	specialTaxBase?: "net-sales" | "gross-income"
	onSpecialTaxBaseChange?: (value: "net-sales" | "gross-income") => void
}) {
	return (
		<div className="bg-muted/30 grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
			<div className="space-y-2">
				<Label htmlFor={`${id}-mcit-applicable`}>MCIT applies for this tax year</Label>
				<select
					id={`${id}-mcit-applicable`}
					value={mcitApplicable ?? ""}
					onChange={event => onMcitChange(event.target.value as "yes" | "no")}
					className="border-input bg-background text-foreground w-full rounded-md border px-3 py-2 text-sm"
				>
					<option value="" disabled>
						Confirm eligibility
					</option>
					<option value="yes">Yes</option>
					<option value="no">No</option>
				</select>
				<p className="text-muted-foreground text-xs">
					Confirm eligibility from the taxpayer&apos;s commencement and registration records. The
					incorporation date alone does not establish MCIT applicability.
				</p>
			</div>
			{onSpecialTaxBaseChange && (
				<div className="space-y-2">
					<Label htmlFor={`${id}-special-tax-base`}>Special-rate tax base</Label>
					<select
						id={`${id}-special-tax-base`}
						value={specialTaxBase ?? ""}
						onChange={event =>
							onSpecialTaxBaseChange(event.target.value as "net-sales" | "gross-income")
						}
						className="border-input bg-background text-foreground w-full rounded-md border px-3 py-2 text-sm"
					>
						<option value="" disabled>
							Confirm the applicable incentive basis
						</option>
						<option value="net-sales">Net sales / receipts</option>
						<option value="gross-income">Gross income</option>
					</select>
					<p className="text-muted-foreground text-xs">
						Use the tax base specified by the taxpayer&apos;s incentive or registration. Confirm it
						before computing a special-rate liability.
					</p>
				</div>
			)}
		</div>
	)
}
