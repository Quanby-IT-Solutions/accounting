/**
 * GAM Useful Life Standards
 * Philippine Government Accounting Manual (GAM) standard useful life values
 * For automated depreciation calculation per Requirement 2.10
 * 
 * Reference: COA Government Accounting Manual Volume II
 * These values represent typical useful life for government property classification
 */

export type ItemCategory = 'Supplies' | 'Semi-Expendable' | 'PPE'

/**
 * Standard useful life in months by asset category
 * Based on GAM Volume II guidelines for Philippine government agencies
 */
export const GAM_USEFUL_LIFE_MONTHS: Record<string, number | null> = {
	// Supplies: Not depreciable (consumed immediately)
	'Supplies': null,
	'Supplies/Materials': null,
	
	// Semi-Expendable Property: 5 years standard
	'Semi-Expendable': 60, // 5 years
	
	// Property, Plant & Equipment: Varies by sub-category
	'PPE': 84, // 7 years default
	'PPE - Office Equipment': 84, // 7 years
	'PPE - IT Equipment': 60, // 5 years (computers, laptops, peripherals)
	'PPE - Furniture': 120, // 10 years
	'PPE - Vehicles': 60, // 5 years
	'PPE - Buildings': 600, // 50 years
	'PPE - Infrastructure': 480, // 40 years
	'PPE - Machinery': 120, // 10 years
}

/**
 * Default residual value as percentage of acquisition cost
 * GAM standard: 10% salvage value for most PPE
 */
export const GAM_DEFAULT_RESIDUAL_PERCENT = 0.10 // 10%

/**
 * Capitalization threshold for PPE per GAM
 * Below this amount, item is expensed rather than capitalized
 */
export const GAM_CAPITALIZATION_THRESHOLD = 15000 // PHP 15,000

/**
 * Get standard useful life for an item category
 * Returns null if not depreciable (e.g., Supplies)
 * 
 * @param category - Item category (Supplies, Semi-Expendable, PPE)
 * @param subCategory - Optional sub-category for PPE (Office Equipment, IT Equipment, etc.)
 * @returns Useful life in months, or null if not depreciable
 */
export function getStandardUsefulLife(category: string, subCategory?: string): number | null {
	// Check sub-category first (more specific)
	if (subCategory) {
		const key = `${category} - ${subCategory}`
		if (key in GAM_USEFUL_LIFE_MONTHS) {
			return GAM_USEFUL_LIFE_MONTHS[key] ?? null
		}
	}
	
	// Fall back to main category
	return GAM_USEFUL_LIFE_MONTHS[category] ?? null
}

/**
 * Determine if an item is depreciable based on category and cost
 * 
 * @param category - Item category
 * @param unitCost - Acquisition cost per unit
 * @returns True if item should be depreciated
 */
export function isDepreciable(category: string, unitCost: number): boolean {
	// Supplies are never depreciable (consumed)
	if (category === 'Supplies' || category === 'Supplies/Materials') {
		return false
	}
	
	// Semi-Expendable: Always depreciable regardless of cost
	if (category === 'Semi-Expendable') {
		return true
	}
	
	// PPE: Only depreciable if above capitalization threshold
	if (category === 'PPE' || category.startsWith('PPE')) {
		return unitCost >= GAM_CAPITALIZATION_THRESHOLD
	}
	
	return false
}

/**
 * Get depreciation method for category
 * GAM primarily uses straight-line method
 */
export function getDepreciationMethod(category: string): 'Straight Line' | 'Not Depreciable' {
	if (category === 'Supplies' || category === 'Supplies/Materials') {
		return 'Not Depreciable'
	}
	return 'Straight Line'
}

/**
 * Calculate standard residual value
 * 
 * @param unitCost - Acquisition cost
 * @returns Residual value (10% of cost per GAM)
 */
export function calculateStandardResidualValue(unitCost: number): number {
	return unitCost * GAM_DEFAULT_RESIDUAL_PERCENT
}

/**
 * Get category display name for UI
 */
export function getCategoryDisplayName(category: string): string {
	const displayNames: Record<string, string> = {
		'Supplies': 'Supplies / Materials',
		'Supplies/Materials': 'Supplies / Materials',
		'Semi-Expendable': 'Semi-Expendable Property',
		'PPE': 'Property, Plant & Equipment',
	}
	return displayNames[category] || category
}

/**
 * Useful life ranges for validation
 * Warn user if entered value is outside typical range
 */
export const USEFUL_LIFE_RANGES: Record<string, { min: number; max: number; typical: number }> = {
	'Semi-Expendable': { min: 12, max: 120, typical: 60 },
	'PPE - Office Equipment': { min: 36, max: 120, typical: 84 },
	'PPE - IT Equipment': { min: 24, max: 84, typical: 60 },
	'PPE - Furniture': { min: 60, max: 180, typical: 120 },
	'PPE - Vehicles': { min: 36, max: 120, typical: 60 },
}

/**
 * Validate useful life is within acceptable range
 * 
 * @param category - Item category
 * @param usefulLifeMonths - Proposed useful life
 * @returns Validation result with warning if outside typical range
 */
export function validateUsefulLife(
	category: string,
	usefulLifeMonths: number
): { valid: boolean; warning?: string } {
	const range = USEFUL_LIFE_RANGES[category]
	
	if (!range) {
		return { valid: true }
	}
	
	if (usefulLifeMonths < range.min) {
		return {
			valid: false,
			warning: `Useful life is below minimum (${range.min} months) for ${category}`,
		}
	}
	
	if (usefulLifeMonths > range.max) {
		return {
			valid: false,
			warning: `Useful life exceeds maximum (${range.max} months) for ${category}`,
		}
	}
	
	if (usefulLifeMonths < range.typical * 0.5 || usefulLifeMonths > range.typical * 1.5) {
		return {
			valid: true,
			warning: `Useful life differs from typical (${range.typical} months) for ${category}`,
		}
	}
	
	return { valid: true }
}
