import type { BeneficiaryIdType } from "@repo/contracts/receipt-template"
import type {
	StatutoryBenefitVerification,
	StatutoryCategoryCode,
} from "@repo/contracts/statutory-benefits"

import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

export function StatutoryBenefitVerificationFields({
	value,
	beneficiaryType,
	categoryCodes,
	onChange,
}: {
	value: StatutoryBenefitVerification
	beneficiaryType: BeneficiaryIdType | ""
	categoryCodes: readonly StatutoryCategoryCode[]
	onChange: (value: StatutoryBenefitVerification) => void
}) {
	const checkbox = (
		id: string,
		label: string,
		checked: boolean | undefined,
		change: (checked: boolean) => void
	) => (
		<label className="flex items-start gap-2 text-sm" key={id}>
			<input
				id={id}
				type="checkbox"
				className="mt-1 size-4"
				checked={checked === true}
				onChange={event => change(event.target.checked)}
			/>
			<span>{label}</span>
		</label>
	)
	const field = (
		id: string,
		label: string,
		current: string | null | undefined,
		change: (value: string) => void,
		type = "text"
	) => (
		<div className="space-y-2" key={id}>
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				value={current ?? ""}
				onChange={event => change(event.target.value)}
			/>
		</div>
	)
	const scPwd = beneficiaryType === "senior_citizen" || beneficiaryType === "pwd"
	return (
		<div className="space-y-4 border-t pt-4" data-testid="statutory-benefit-verification-fields">
			<p className="text-muted-foreground text-xs">
				Confirm the supporting documents and transaction context. Only reviewed eligible items
				receive a benefit. Companion portions must be entered on a separate excluded line.
			</p>
			<div className="space-y-3">
				{checkbox(
					"invoice-benefit-identity-verified",
					"Beneficiary identity and current ID verified",
					value.identityVerified,
					checked => onChange({ ...value, identityVerified: checked })
				)}
				{checkbox(
					"invoice-benefit-personal-use-verified",
					"Personal or exclusive beneficiary use verified",
					value.personalUseVerified,
					checked => onChange({ ...value, personalUseVerified: checked })
				)}
				{field(
					"invoice-benefit-evidence-reference",
					"Verification Evidence / Reference",
					value.evidenceReference,
					evidenceReference => onChange({ ...value, evidenceReference })
				)}
			</div>
			{scPwd && categoryCodes.includes("sc_pwd_20")
				? checkbox(
						"invoice-benefit-sc-pwd-documents",
						"Required SC/PWD documents for the covered goods or services verified",
						value.scPwd20DocumentsVerified,
						checked => onChange({ ...value, scPwd20DocumentsVerified: checked })
					)
				: null}
			{scPwd && categoryCodes.some(code => code.startsWith("bnpc_")) ? (
				<fieldset
					className="space-y-3 rounded-md border p-3"
					data-testid="bnpc-benefit-verification"
					aria-describedby="invoice-benefit-bnpc-policy-help invoice-benefit-bnpc-conditions-help"
				>
					<legend className="px-1 text-sm font-medium">
						SC/PWD basic necessities and prime commodities (BNPC)
					</legend>
					<p id="invoice-benefit-bnpc-policy-help" className="text-muted-foreground text-xs">
						5% discount on the retail price, with no VAT exemption under this benefit. The weekly
						limit is ₱2,500 in eligible purchases and ₱125 in total discount. Unused allowance does
						not carry over to another week.
					</p>
					<p id="invoice-benefit-bnpc-conditions-help" className="text-muted-foreground text-xs">
						Check the required purchase booklet against the SC/PWD ID and verify that the merchant
						is covered. BMBE establishments and CDA-registered cooperatives are excluded. When the
						full ₱2,500 weekly allowance is used, verify at least four kinds of eligible BNPC across
						the purchases recorded in the booklet.
					</p>
					{checkbox(
						"invoice-benefit-bnpc-booklet",
						"Required purchase booklet checked against the SC/PWD ID",
						value.bnpc?.bookletVerified,
						checked => onChange({ ...value, bnpc: { ...value.bnpc!, bookletVerified: checked } })
					)}
					{checkbox(
						"invoice-benefit-bnpc-requirements",
						"Merchant eligibility and applicable purchase conditions verified",
						value.bnpc?.requirementsVerified,
						checked =>
							onChange({ ...value, bnpc: { ...value.bnpc!, requirementsVerified: checked } })
					)}
					{field(
						"invoice-benefit-bnpc-remaining",
						"Verified Remaining Weekly Eligible Purchases (₱)",
						value.bnpc?.remainingWeeklyAmount,
						remainingWeeklyAmount =>
							onChange({ ...value, bnpc: { ...value.bnpc!, remainingWeeklyAmount } }),
						"number"
					)}
					{categoryCodes.includes("bnpc_lpg_5") ? (
						<div className="space-y-3">
							{checkbox(
								"invoice-benefit-lpg-no-previous",
								"No previous household LPG purchase",
								value.bnpc?.lpgNoPreviousPurchase,
								checked =>
									onChange({
										...value,
										bnpc: {
											...value.bnpc!,
											lpgNoPreviousPurchase: checked,
											...(checked ? { lpgLastPurchaseDate: null } : {}),
										},
									})
							)}
							{!value.bnpc?.lpgNoPreviousPurchase
								? field(
										"invoice-benefit-lpg-last-purchase",
										"Last Household LPG Purchase Date",
										value.bnpc?.lpgLastPurchaseDate,
										lpgLastPurchaseDate =>
											onChange({ ...value, bnpc: { ...value.bnpc!, lpgLastPurchaseDate } }),
										"date"
									)
								: null}
						</div>
					) : null}
					{categoryCodes.includes("bnpc_kerosene_5")
						? field(
								"invoice-benefit-kerosene-remaining",
								"Remaining Monthly Kerosene Allowance (litres)",
								value.bnpc?.keroseneRemainingLitres,
								keroseneRemainingLitres =>
									onChange({ ...value, bnpc: { ...value.bnpc!, keroseneRemainingLitres } }),
								"number"
							)
						: null}
				</fieldset>
			) : null}
			{beneficiaryType === "solo_parent" && categoryCodes.includes("solo_parent_child_goods_10") ? (
				<fieldset className="space-y-3 rounded-md border p-3">
					<legend className="px-1 text-sm font-medium">Solo Parent verification</legend>
					{field(
						"invoice-benefit-solo-annual-income",
						"Verified Annual Income",
						value.soloParent?.annualIncome,
						annualIncome =>
							onChange({ ...value, soloParent: { ...value.soloParent!, annualIncome } }),
						"number"
					)}
					{field(
						"invoice-benefit-solo-child-birth-date",
						"Child Date of Birth",
						value.soloParent?.childBirthDate,
						childBirthDate =>
							onChange({ ...value, soloParent: { ...value.soloParent!, childBirthDate } }),
						"date"
					)}
					{checkbox(
						"invoice-benefit-solo-booklet",
						"Solo Parent purchase booklet verified",
						value.soloParent?.bookletVerified,
						checked =>
							onChange({ ...value, soloParent: { ...value.soloParent!, bookletVerified: checked } })
					)}
				</fieldset>
			) : null}
			{beneficiaryType === "national_athlete_coach" &&
			categoryCodes.some(code => code === "naac_20" || code === "naac_sports_equipment_20") ? (
				<fieldset className="space-y-3 rounded-md border p-3">
					<legend className="px-1 text-sm font-medium">
						National athlete / coach verification
					</legend>
					{checkbox(
						"invoice-benefit-naac-booklet",
						"Athlete / coach purchase booklet verified",
						value.naac?.bookletVerified,
						checked => onChange({ ...value, naac: { ...value.naac!, bookletVerified: checked } })
					)}
					{categoryCodes.includes("naac_sports_equipment_20")
						? checkbox(
								"invoice-benefit-naac-equipment",
								"Required National Sports Association equipment endorsement verified",
								value.naac?.equipmentEndorsementVerified,
								checked =>
									onChange({
										...value,
										naac: { ...value.naac!, equipmentEndorsementVerified: checked },
									})
							)
						: null}
				</fieldset>
			) : null}
			{(beneficiaryType === "medal_of_valor_awardee" ||
				beneficiaryType === "medal_of_valor_dependent") &&
			categoryCodes.includes("mov_20") ? (
				<fieldset className="space-y-3 rounded-md border p-3">
					<legend className="px-1 text-sm font-medium">Medal of Valor verification</legend>
					{checkbox(
						"invoice-benefit-mov-entitlement",
						"Medal of Valor entitlement verified",
						value.mov?.entitlementVerified,
						checked => onChange({ ...value, mov: { ...value.mov!, entitlementVerified: checked } })
					)}
					{beneficiaryType === "medal_of_valor_dependent"
						? checkbox(
								"invoice-benefit-mov-dependent",
								"Dependent eligibility verified",
								value.mov?.dependentEligibilityVerified,
								checked =>
									onChange({
										...value,
										mov: { ...value.mov!, dependentEligibilityVerified: checked },
									})
							)
						: null}
				</fieldset>
			) : null}
		</div>
	)
}
