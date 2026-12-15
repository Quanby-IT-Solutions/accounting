import { BadRequestException, Injectable, InternalServerErrorException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { isoTimestamp } from "@/common/dates/database-timestamp"
import { assertPlatformAdministrator } from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ReleaseInput = V1Inputs["releaseLog"]["create"]
type ListInput = V1Inputs["releaseLog"]["list"]
type ReleaseEntry = V1Outputs["releaseLog"]["list"]["entries"][number]
type ReleaseRow = Omit<ReleaseEntry, "createdAt" | "deployedAt"> & {
	createdAt: Date | string
	deployedAt: Date | string
}

const PAGE_SIZE = 50

@Injectable()
export class ReleaseLogService {
	private readonly db = createDBClient()

	async list(actorId: string, input: ListInput) {
		await assertPlatformAdministrator(actorId)
		const before = input.beforeId ? sql`WHERE id < ${input.beforeId}::bigint` : sql``
		const { rows } = await this.db.execute<ReleaseRow>(sql`
			SELECT id::text, version, build_commit AS "buildCommit", classification, approver,
				deployed_at AS "deployedAt", notes, created_by AS "createdBy", created_at AS "createdAt",
				material_review AS "materialReview"
			FROM public.release_log
			${before}
			ORDER BY id DESC LIMIT ${PAGE_SIZE + 1}
		`)
		const entries = rows.slice(0, PAGE_SIZE).map(row => ({
			...row,
			createdAt: isoTimestamp(row.createdAt),
			deployedAt: isoTimestamp(row.deployedAt),
		}))
		return { entries, nextCursor: rows.length > PAGE_SIZE ? entries.at(-1)!.id : null }
	}

	async create(actorId: string, input: ReleaseInput) {
		const actor = await assertPlatformAdministrator(actorId)
		if (Date.parse(input.deployedAt) > Date.now()) {
			throw new BadRequestException("Enter the date and time the release was deployed.")
		}

		let reviewJson: string | null = null
		if (input.classification === "material") {
			const review = input.materialReview
			if (Date.parse(review.approvedAt) > Date.parse(input.deployedAt)) {
				throw new BadRequestException("The material change must be approved before deployment.")
			}
			reviewJson = JSON.stringify({
				...review,
				impacts: [...review.impacts].sort(),
				approvedAt: new Date(review.approvedAt).toISOString(),
			})
		}

		return this.db.transaction(async transaction => {
			// Serialize the duplicate check with the insert. Retrying the same
			// recorded facts after a lost response returns the original record.
			await transaction.execute(sql`
				SELECT pg_advisory_xact_lock(hashtextextended('quanby-release-log', 0))
			`)
			const { version, buildCommit, classification, approver, deployedAt, notes } = input
			const { rows: existing } = await transaction.execute<{ id: string }>(sql`
				SELECT id::text FROM public.release_log
				WHERE version = ${version} AND build_commit = ${buildCommit}
					AND classification = ${classification} AND approver = ${approver}
					AND deployed_at = ${deployedAt}::timestamptz AND notes = ${notes}
					AND material_review IS NOT DISTINCT FROM ${reviewJson}::jsonb
				ORDER BY id LIMIT 1
			`)
			if (existing[0]) return existing[0]

			const { rows } = await transaction.execute<{ id: string }>(sql`
				INSERT INTO public.release_log
					(version, build_commit, classification, approver, deployed_at, notes, created_by, material_review)
				VALUES (${version}, ${buildCommit}, ${classification}, ${approver},
					${deployedAt}::timestamptz, ${notes}, ${actor.id}, ${reviewJson}::jsonb)
				RETURNING id::text
			`)
			if (!rows[0]) throw new InternalServerErrorException("The release could not be recorded.")
			return rows[0]
		})
	}
}
