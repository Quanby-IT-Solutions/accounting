import type { PoolClient } from "pg"

import { FileInventory, type ReferenceConfiguration } from "./backup-model"

const identifier = (value: string) => `"${value.replace(/"/g, '""')}"`

/** The caller holds one read-only repeatable-read transaction for the whole scan. */
export async function inventoryDatabase(
	client: Pick<PoolClient, "query">,
	config: ReferenceConfiguration
) {
	const inventory = new FileInventory(config)
	const { rows: columns } = await client.query<{ table_name: string; column_name: string }>(`
		SELECT c.table_name,c.column_name FROM information_schema.columns c
		JOIN information_schema.tables t ON t.table_schema=c.table_schema AND t.table_name=c.table_name
		WHERE c.table_schema='public' AND t.table_type='BASE TABLE'
		AND (c.udt_name IN ('text','varchar','bpchar','json','jsonb') OR c.column_name='byte_size')
		AND c.table_name NOT LIKE 'storage_mirror_%'
		ORDER BY c.table_name,c.ordinal_position
	`)
	const tables = new Map<string, string[]>()
	for (const column of columns)
		tables.set(column.table_name, [...(tables.get(column.table_name) ?? []), column.column_name])
	if (tables.has("companies")) {
		const { rows } = await client.query<{ id: string }>(
			"SELECT id FROM public.companies ORDER BY id"
		)
		for (const { id } of rows) {
			if (/^[a-zA-Z0-9_-]{1,100}$/.test(id)) inventory.companyIds.push(id)
			else inventory.issue("UNSUPPORTED_COMPANY_PREFIX", "companies.id", id)
		}
	}
	for (const [table, names] of tables) {
		const objects: string[] = []
		for (let offset = 0; offset < names.length; offset += 30) {
			const pairs = names
				.slice(offset, offset + 30)
				.map(name => `'${name.replace(/'/g, "''")}',to_jsonb(t.${identifier(name)})`)
				.join(",")
			objects.push(`jsonb_build_object(${pairs})`)
		}
		// A server cursor bounds memory and uses the same snapshot as the full dump.
		await client.query(
			`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT ${objects.join(" || ")} AS payload FROM public.${identifier(table)} t`
		)
		try {
			for (;;) {
				const { rows } = await client.query<{ payload: Record<string, unknown> }>(
					"FETCH FORWARD 200 FROM backup_rows"
				)
				for (const row of rows) inventory.row(row.payload, table)
				if (rows.length < 200) break
			}
		} finally {
			await client.query("CLOSE backup_rows")
		}
		inventory.tablesScanned++
	}
	const { rows: mirror } = await client.query<{ present: boolean }>(
		"SELECT to_regclass('public.storage_mirror_current') IS NOT NULL AS present"
	)
	if (mirror[0]?.present) {
		const { rows } = await client.query<{
			logical_key: string
			generation: string
			operation: string
			sha256: string | null
			byte_size: number
		}>(`
			SELECT g.logical_key,g.generation,g.operation,g.sha256,g.byte_size
			FROM public.storage_mirror_current c JOIN public.storage_mirror_generations g ON g.generation=c.generation
			ORDER BY g.logical_key
		`)
		for (const row of rows)
			inventory.add(
				row.logical_key,
				row.operation === "delete" ? "mirror-tombstone" : "mirror-current",
				row.sha256 ?? undefined,
				row.byte_size,
				row.generation
			)
		const { rows: historical } = await client.query<{ count: string }>(`
			SELECT count(*)::text AS count FROM public.storage_mirror_generations g
			WHERE NOT EXISTS (SELECT 1 FROM public.storage_mirror_current c WHERE c.generation=g.generation)
		`)
		inventory.retainedHistoricalGenerations = Number(historical[0]?.count ?? 0)
	}
	return inventory
}

export async function inventoryOwnedCloudObjects(
	inventory: FileInventory,
	list: (
		prefix: string,
		continuationToken?: string
	) => Promise<{ keys: string[]; nextToken?: string }>
) {
	for (const company of inventory.companyIds)
		for (const root of ["companies", "invoices", "documents"]) {
			const prefix = `${root}/${company}/`
			const seen = new Set<string>()
			let token: string | undefined
			try {
				do {
					const page = await list(prefix, token)
					for (const key of page.keys) {
						if (!key.startsWith(prefix)) throw new Error("Unscoped cloud listing")
						inventory.add(key, "owned-cloud-prefix")
						inventory.cloudKeysListed++
					}
					token = page.nextToken
					if (token && seen.has(token)) throw new Error("Repeated cloud page")
					if (token) seen.add(token)
				} while (token)
			} catch {
				inventory.issue("CLOUD_PREFIX_INVENTORY_FAILED", prefix)
			}
		}
}
