import type { BeneficiaryIdType } from "@repo/contracts/receipt-template"
import type {
	StatutoryBenefitVerification,
	StatutoryCategoryCode,
} from "@repo/contracts/statutory-benefits"

export function emptyStatutoryBenefitVerification(): StatutoryBenefitVerification {
	return {
		identityVerified: false,
		personalUseVerified: false,
		evidenceReference: "",
		scPwd20DocumentsVerified: false,
		bnpc: {
			bookletVerified: false,
			requirementsVerified: false,
			remainingWeeklyAmount: "",
			lpgLastPurchaseDate: "",
			lpgNoPreviousPurchase: false,
			keroseneRemainingLitres: "",
		},
		soloParent: { annualIncome: "", childBirthDate: "", bookletVerified: false },
		naac: { bookletVerified: false, equipmentEndorsementVerified: false },
		mov: { entitlementVerified: false, dependentEligibilityVerified: false },
	}
}

/** Copy only editable evidence, never server verification attribution. */
export function editableStatutoryBenefitVerification(
	value?: StatutoryBenefitVerification | null
): StatutoryBenefitVerification {
	const defaults = emptyStatutoryBenefitVerification()
	if (!value) return defaults
	return {
		identityVerified: value.identityVerified === true,
		personalUseVerified: value.personalUseVerified === true,
		evidenceReference: value.evidenceReference ?? "",
		scPwd20DocumentsVerified: value.scPwd20DocumentsVerified === true,
		bnpc: {
			...defaults.bnpc!,
			...(value.bnpc
				? {
						bookletVerified: value.bnpc.bookletVerified === true,
						requirementsVerified: value.bnpc.requirementsVerified === true,
						remainingWeeklyAmount: value.bnpc.remainingWeeklyAmount,
						lpgLastPurchaseDate: value.bnpc.lpgLastPurchaseDate ?? "",
						lpgNoPreviousPurchase: value.bnpc.lpgNoPreviousPurchase === true,
						keroseneRemainingLitres: value.bnpc.keroseneRemainingLitres ?? "",
					}
				: {}),
		},
		soloParent: {
			...defaults.soloParent!,
			...(value.soloParent
				? {
						annualIncome: value.soloParent.annualIncome,
						childBirthDate: value.soloParent.childBirthDate,
						bookletVerified: value.soloParent.bookletVerified === true,
					}
				: {}),
		},
		naac: {
			bookletVerified: value.naac?.bookletVerified === true,
			equipmentEndorsementVerified: value.naac?.equipmentEndorsementVerified === true,
		},
		mov: {
			entitlementVerified: value.mov?.entitlementVerified === true,
			dependentEligibilityVerified: value.mov?.dependentEligibilityVerified === true,
		},
	}
}

export function statutoryBenefitVerificationPayload(
	value: StatutoryBenefitVerification,
	beneficiaryType: BeneficiaryIdType | "",
	categories: readonly StatutoryCategoryCode[]
): StatutoryBenefitVerification {
	return {
		identityVerified: value.identityVerified,
		personalUseVerified: value.personalUseVerified,
		evidenceReference: value.evidenceReference.trim(),
		...(["senior_citizen", "pwd"].includes(beneficiaryType)
			? {
					scPwd20DocumentsVerified: value.scPwd20DocumentsVerified === true,
					...(categories.some(code => code.startsWith("bnpc_")) && value.bnpc
						? {
								bnpc: {
									bookletVerified: value.bnpc.bookletVerified,
									requirementsVerified: value.bnpc.requirementsVerified,
									remainingWeeklyAmount: value.bnpc.remainingWeeklyAmount.trim(),
									...(categories.includes("bnpc_lpg_5")
										? {
												lpgNoPreviousPurchase: value.bnpc.lpgNoPreviousPurchase === true,
												lpgLastPurchaseDate: value.bnpc.lpgNoPreviousPurchase
													? null
													: value.bnpc.lpgLastPurchaseDate?.trim() || null,
											}
										: {}),
									...(categories.includes("bnpc_kerosene_5")
										? { keroseneRemainingLitres: value.bnpc.keroseneRemainingLitres?.trim() || "" }
										: {}),
								},
							}
						: {}),
				}
			: {}),
		...(beneficiaryType === "solo_parent" &&
		categories.includes("solo_parent_child_goods_10") &&
		value.soloParent
			? {
					soloParent: {
						annualIncome: value.soloParent.annualIncome.trim(),
						childBirthDate: value.soloParent.childBirthDate.trim(),
						bookletVerified: value.soloParent.bookletVerified,
					},
				}
			: {}),
		...(beneficiaryType === "national_athlete_coach" &&
		categories.some(code => code === "naac_20" || code === "naac_sports_equipment_20") &&
		value.naac
			? {
					naac: {
						bookletVerified: value.naac.bookletVerified,
						...(categories.includes("naac_sports_equipment_20")
							? { equipmentEndorsementVerified: value.naac.equipmentEndorsementVerified === true }
							: {}),
					},
				}
			: {}),
		...(["medal_of_valor_awardee", "medal_of_valor_dependent"].includes(beneficiaryType) &&
		categories.includes("mov_20") &&
		value.mov
			? {
					mov: {
						entitlementVerified: value.mov.entitlementVerified,
						...(beneficiaryType === "medal_of_valor_dependent"
							? { dependentEligibilityVerified: value.mov.dependentEligibilityVerified === true }
							: {}),
					},
				}
			: {}),
	}
}
