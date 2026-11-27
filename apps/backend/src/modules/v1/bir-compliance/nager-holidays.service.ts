import { Injectable, Logger } from "@nestjs/common"
import { Cron } from "@nestjs/schedule"
import { ConfigService } from "@nestjs/config"
import { and, eq } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import { nagerHolidaysCache } from "@repo/db/schema"
import { backgroundJobsEnabled } from "@/common/scheduling/background-jobs"

const FRESHNESS_MS = 30 * 24 * 60 * 60 * 1000

type CachedYear = {
	dates: string[]
	fetchedAt: Date
}

@Injectable()
export class NagerHolidaysService {
	private readonly log = new Logger("NagerHolidaysService")
	private readonly db: DBClient | null = this.createDbSafely()
	private readonly memory = new Map<string, CachedYear>()
	private backfillStarted = false

	private createDbSafely(): DBClient | null {
		try {
			return createDBClient()
		} catch (error) {
			this.log.warn(`Nager holiday DB cache unavailable: ${String(error)}`)
			return null
		}
	}

	constructor(private readonly config: ConfigService) {}

	private baseUrl(): string {
		return (
			this.config.get<string>("NAGER_HOLIDAYS_BASE_URL") ??
			"https://nagerholidays.com/api/v4"
		).replace(/\/+$/, "")
	}

	private country(): string {
		return this.config.get<string>("NAGER_HOLIDAYS_COUNTRY") ?? "PH"
	}

	private timeoutMs(): number {
		const raw = this.config.get<string>("NAGER_HOLIDAYS_TIMEOUT_MS")
		const parsed = raw ? Number(raw) : 5000
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000
	}

	private cacheKey(year: number): string {
		return `${this.country()}:${year}`
	}

	async getHolidayDates(years: number[]): Promise<string[] | null> {
		this.ensureBackfill()
		const uniqueYears = [...new Set(years.filter(y => Number.isFinite(y)))]
		if (uniqueYears.length === 0) return []

		const results: string[] = []
		for (const year of uniqueYears) {
			const resolved = await this.resolveYear(year)
			if (resolved === null) return null
			results.push(...resolved)
		}
		return results
	}

	private async resolveYear(year: number): Promise<string[] | null> {
		const key = this.cacheKey(year)
		const memoryHit = this.memory.get(key)
		if (memoryHit && Date.now() - memoryHit.fetchedAt.getTime() < FRESHNESS_MS) {
			return memoryHit.dates
		}

		const dbHit = await this.readDb(year)
		if (dbHit && Date.now() - dbHit.fetchedAt.getTime() < FRESHNESS_MS) {
			this.memory.set(key, dbHit)
			return dbHit.dates
		}

		const fetched = await this.fetchYear(year)
		if (fetched !== null) {
			const cached: CachedYear = { dates: fetched, fetchedAt: new Date() }
			this.memory.set(key, cached)
			await this.writeDb(year, fetched, cached.fetchedAt)
			return fetched
		}

		if (dbHit) {
			this.memory.set(key, dbHit)
			return dbHit.dates
		}
		if (memoryHit) return memoryHit.dates
		return null
	}

	private async readDb(year: number): Promise<CachedYear | null> {
		if (!this.db) return null
		try {
			const [row] = await this.db
				.select({
					dates: nagerHolidaysCache.dates,
					fetchedAt: nagerHolidaysCache.fetchedAt,
				})
				.from(nagerHolidaysCache)
				.where(
					and(
						eq(nagerHolidaysCache.country, this.country()),
						eq(nagerHolidaysCache.year, year),
					),
				)
				.limit(1)
			if (!row || !Array.isArray(row.dates)) return null
			return { dates: row.dates, fetchedAt: row.fetchedAt ?? new Date(0) }
		} catch (error) {
			this.log.warn(`Nager holiday cache read failed for ${year}: ${String(error)}`)
			return null
		}
	}

	private async writeDb(
		year: number,
		dates: string[],
		fetchedAt: Date,
	): Promise<void> {
		if (!this.db) return
		try {
			await this.db
				.insert(nagerHolidaysCache)
				.values({
					country: this.country(),
					year,
					dates,
					fetchedAt,
					updatedAt: fetchedAt,
				})
				.onConflictDoUpdate({
					target: [nagerHolidaysCache.country, nagerHolidaysCache.year],
					set: {
						dates,
						fetchedAt,
						updatedAt: fetchedAt,
					},
				})
		} catch (error) {
			this.log.warn(`Nager holiday cache write failed for ${year}: ${String(error)}`)
		}
	}

	private async fetchYear(year: number): Promise<string[] | null> {
		const url = `${this.baseUrl()}/Holidays/${this.country()}/${year}`
		const controller = new AbortController()
		const timer = setTimeout(() => controller.abort(), this.timeoutMs())
		try {
			const response = await fetch(url, { signal: controller.signal })
			if (!response.ok) {
				this.log.warn(
					`Nager holidays request failed for ${year}: HTTP ${response.status}`,
				)
				return null
			}
			const data = (await response.json()) as Array<{ date?: string }>
			if (!Array.isArray(data)) return null
			const dates = data
				.map(item => (typeof item?.date === "string" ? item.date : null))
				.filter((d): d is string => Boolean(d))
			return dates
		} catch (error) {
			this.log.warn(`Nager holidays request failed for ${year}: ${String(error)}`)
			return null
		} finally {
			clearTimeout(timer)
		}
	}

	private currentYearManila(): number {
		// Asia/Manila is UTC+8; derive the calendar year without depending on TZ env.
		return new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
	}

	private ensureBackfill(): void {
		if (this.backfillStarted || !this.db) return
		this.backfillStarted = true
		void this.refreshCachedYears().catch(err =>
			this.log.warn(`Nager holiday backfill failed: ${String(err)}`),
		)
	}

	@Cron("0 3 1 * *", { name: "nager-holidays-refresh", timeZone: "Asia/Manila" })
	async refreshCachedYears(): Promise<void> {
		if (!backgroundJobsEnabled() || !this.db) return
		try {
			const currentYear = this.currentYearManila()
			// Keep a small window around the current year so past (delayed) filings
			// and the upcoming year are cached proactively, not just on first use.
			const targetYears = [currentYear - 1, currentYear, currentYear + 1]
			const rows = await this.db
				.select({ year: nagerHolidaysCache.year })
				.from(nagerHolidaysCache)
				.where(eq(nagerHolidaysCache.country, this.country()))
			const cached = new Set(rows.map(r => r.year))
			const toProcess = new Set([...cached, ...targetYears])
			for (const year of toProcess) {
				const dates = await this.fetchYear(year)
				if (dates === null) continue
				const now = new Date()
				this.memory.set(this.cacheKey(year), { dates, fetchedAt: now })
				await this.writeDb(year, dates, now)
			}
		} catch (error) {
			this.log.warn(`Nager holiday monthly refresh failed: ${String(error)}`)
		}
	}
}