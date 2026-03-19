/**
 * Depreciation Calculator Utility
 * GAM-compliant straight-line depreciation calculations for inventory batches
 * Requirement 2.10: Automated depreciation of book value and computation of lifespan based on GAM
 */

export type DepreciationScheduleEntry = {
	period: string // YYYY-MM format
	monthNumber: number // 1, 2, 3... from acquisition
	monthlyDepreciation: number
	accumulatedDepreciation: number
	bookValue: number
}

export type DepreciationResult = {
	monthlyRate: number
	totalMonthsElapsed: number
	accumulatedDepreciation: number
	bookValue: number
	remainingMonths: number
	remainingYears: number
	percentDepreciated: number
	isFullyDepreciated: boolean
}

/**
 * Calculate monthly depreciation rate using straight-line method
 * Formula: (Acquisition Cost - Residual Value) / Estimated Useful Life Months
 * 
 * @param unitCost - Original acquisition cost
 * @param residualValue - Salvage value at end of useful life (defaults to 10% of cost per GAM)
 * @param usefulLifeMonths - Estimated useful life in months
 * @returns Monthly depreciation amount
 */
export function calculateMonthlyDepreciation(
	unitCost: number,
	residualValue: number | null,
	usefulLifeMonths: number
): number {
	if (usefulLifeMonths <= 0 || unitCost <= 0) return 0
	
	// Default residual to 10% per GAM standards if not provided
	const salvageValue = residualValue ?? unitCost * 0.1
	const depreciableAmount = unitCost - salvageValue
	
	return depreciableAmount / usefulLifeMonths
}

/**
 * Calculate accumulated depreciation from acquisition date to current date
 * 
 * @param acquisitionDate - Date when asset was acquired
 * @param monthlyRate - Monthly depreciation amount
 * @param maxDepreciable - Maximum depreciable amount (unitCost - residualValue)
 * @returns Total accumulated depreciation to date
 */
export function calculateAccumulatedDepreciation(
	acquisitionDate: Date,
	monthlyRate: number,
	maxDepreciable: number
): number {
	const now = new Date()
	const monthsElapsed = getMonthsElapsed(acquisitionDate, now)
	
	if (monthsElapsed <= 0) return 0
	
	const accumulated = monthsElapsed * monthlyRate
	
	// Cannot exceed maximum depreciable amount
	return Math.min(accumulated, maxDepreciable)
}

/**
 * Calculate current book value
 * Formula: Acquisition Cost - Accumulated Depreciation
 * 
 * @param unitCost - Original acquisition cost
 * @param accumulatedDepreciation - Total depreciation to date
 * @param residualValue - Minimum book value (salvage value)
 * @returns Current book value (never below residual)
 */
export function calculateBookValue(
	unitCost: number,
	accumulatedDepreciation: number,
	residualValue: number | null
): number {
	const salvageValue = residualValue ?? unitCost * 0.1
	const bookValue = unitCost - accumulatedDepreciation
	
	// Book value cannot go below residual value
	return Math.max(bookValue, salvageValue)
}

/**
 * Calculate remaining useful life from acquisition date
 * 
 * @param acquisitionDate - Date when asset was acquired
 * @param usefulLifeMonths - Total estimated useful life in months
 * @returns Remaining months (negative if expired)
 */
export function calculateRemainingLife(
	acquisitionDate: Date,
	usefulLifeMonths: number
): { remainingMonths: number; remainingYears: number; remainingMonthsInYear: number } {
	const now = new Date()
	const monthsElapsed = getMonthsElapsed(acquisitionDate, now)
	const remainingMonths = usefulLifeMonths - monthsElapsed
	
	const remainingYears = Math.floor(Math.abs(remainingMonths) / 12)
	const remainingMonthsInYear = Math.abs(remainingMonths) % 12
	
	return {
		remainingMonths,
		remainingYears: remainingMonths >= 0 ? remainingYears : -remainingYears,
		remainingMonthsInYear,
	}
}

/**
 * Generate full depreciation schedule from acquisition to end of useful life
 * Returns month-by-month breakdown of depreciation, accumulated, and book value
 * 
 * @param unitCost - Original acquisition cost
 * @param residualValue - Salvage value at end of useful life
 * @param usefulLifeMonths - Total estimated useful life in months
 * @param acquisitionDate - Starting date for schedule
 * @returns Array of monthly depreciation entries
 */
export function generateDepreciationSchedule(
	unitCost: number,
	residualValue: number | null,
	usefulLifeMonths: number,
	acquisitionDate: Date
): DepreciationScheduleEntry[] {
	if (usefulLifeMonths <= 0 || unitCost <= 0) return []
	
	const salvageValue = residualValue ?? unitCost * 0.1
	const monthlyRate = calculateMonthlyDepreciation(unitCost, residualValue, usefulLifeMonths)
	const schedule: DepreciationScheduleEntry[] = []
	
	let accumulated = 0
	
	for (let month = 1; month <= usefulLifeMonths; month++) {
		const periodDate = addMonths(acquisitionDate, month - 1)
		const period = formatPeriod(periodDate)
		
		// Last month: adjust to hit exactly residual value
		const isLastMonth = month === usefulLifeMonths
		const thisMonthDep = isLastMonth ? (unitCost - salvageValue - accumulated) : monthlyRate
		
		accumulated += thisMonthDep
		const bookValue = Math.max(unitCost - accumulated, salvageValue)
		
		schedule.push({
			period,
			monthNumber: month,
			monthlyDepreciation: thisMonthDep,
			accumulatedDepreciation: accumulated,
			bookValue,
		})
	}
	
	return schedule
}

/**
 * Calculate complete depreciation result for an asset
 * Combines all calculations into single result object
 */
export function calculateDepreciation(
	unitCost: number,
	acquisitionDate: Date,
	usefulLifeMonths: number,
	residualValue: number | null = null
): DepreciationResult {
	const salvageValue = residualValue ?? unitCost * 0.1
	const monthlyRate = calculateMonthlyDepreciation(unitCost, residualValue, usefulLifeMonths)
	const maxDepreciable = unitCost - salvageValue
	const monthsElapsed = getMonthsElapsed(acquisitionDate, new Date())
	const accumulated = calculateAccumulatedDepreciation(acquisitionDate, monthlyRate, maxDepreciable)
	const bookValue = calculateBookValue(unitCost, accumulated, residualValue)
	const { remainingMonths, remainingYears } = calculateRemainingLife(acquisitionDate, usefulLifeMonths)
	
	return {
		monthlyRate,
		totalMonthsElapsed: Math.max(0, monthsElapsed),
		accumulatedDepreciation: accumulated,
		bookValue,
		remainingMonths,
		remainingYears,
		percentDepreciated: maxDepreciable > 0 ? (accumulated / maxDepreciable) * 100 : 0,
		isFullyDepreciated: accumulated >= maxDepreciable,
	}
}

/**
 * Format remaining life as human-readable string
 * Examples: "3 years 2 months remaining", "Expired 5 months ago"
 */
export function formatRemainingLife(remainingMonths: number): string {
	if (remainingMonths === 0) return "Expiring this month"
	
	const isExpired = remainingMonths < 0
	const absMonths = Math.abs(remainingMonths)
	const years = Math.floor(absMonths / 12)
	const months = absMonths % 12
	
	const parts: string[] = []
	if (years > 0) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`)
	if (months > 0) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`)
	
	const timeStr = parts.join(' ') || '0 months'
	
	return isExpired ? `Expired ${timeStr} ago` : `${timeStr} remaining`
}

/**
 * Get color coding for remaining life display
 * Green: > 12 months, Yellow: 1-12 months, Red: expired
 */
export function getRemainingLifeColor(remainingMonths: number): {
	bg: string
	text: string
	border: string
} {
	if (remainingMonths <= 0) {
		return { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' }
	} else if (remainingMonths <= 12) {
		return { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200' }
	} else {
		return { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200' }
	}
}

// ============================================================================
// Utility functions
// ============================================================================

/**
 * Calculate months elapsed between two dates
 * Uses full month counting (partial months count as full month)
 */
function getMonthsElapsed(startDate: Date, endDate: Date): number {
	const yearsDiff = endDate.getFullYear() - startDate.getFullYear()
	const monthsDiff = endDate.getMonth() - startDate.getMonth()
	return yearsDiff * 12 + monthsDiff
}

/**
 * Add months to a date
 */
function addMonths(date: Date, months: number): Date {
	const result = new Date(date)
	result.setMonth(result.getMonth() + months)
	return result
}

/**
 * Format date as YYYY-MM period string
 */
function formatPeriod(date: Date): string {
	const year = date.getFullYear()
	const month = String(date.getMonth() + 1).padStart(2, '0')
	return `${year}-${month}`
}

/**
 * Format currency for Philippine Peso
 */
export function formatCurrency(value: number): string {
	return new Intl.NumberFormat('en-PH', {
		style: 'currency',
		currency: 'PHP',
		minimumFractionDigits: 2,
	}).format(value)
}
