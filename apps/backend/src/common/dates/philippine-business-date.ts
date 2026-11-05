import { BadRequestException } from "@nestjs/common"

const MANILA_OFFSET = 8 * 60 * 60 * 1000
export function philippineDateOnly(value: Date) {
	return new Date(value.getTime() + MANILA_OFFSET).toISOString().slice(0, 10)
}

/** Source records provide a calendar day, never an invented time of receipt. */
export function parsePhilippineBusinessDate(
	value: string,
	label = "Date",
	now = new Date(),
	allowFuture = false
) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
		throw new BadRequestException(`${label} must be a valid YYYY-MM-DD business date.`)
	const parsed = new Date(`${value}T00:00:00+08:00`)
	if (!Number.isFinite(parsed.getTime()) || philippineDateOnly(parsed) !== value)
		throw new BadRequestException(`${label} must be an actual calendar date.`)
	if (!allowFuture && value > philippineDateOnly(now))
		throw new BadRequestException(`${label} cannot be in the future.`)
	return parsed
}
