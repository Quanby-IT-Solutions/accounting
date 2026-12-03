import { createReadStream } from "node:fs"

/** Values are PostgreSQL input text, decoded once from COPY text escaping. */
export type DumpTable = { columns: string[]; rows: (string | null)[][] }
export type DumpTableInventory = { columns: string[]; rowCount: number }

export class PgDumpCopyError extends Error {
	constructor(
		public readonly code: string,
		public readonly line: number,
		public readonly table?: string
	) {
		super(`${code} at backup line ${line}${table ? ` (${table})` : ""}`)
		this.name = "PgDumpCopyError"
	}
}

const IDENTIFIER = '(?:"(?:[^"\\r\\n]|"")+"|[A-Za-z_][A-Za-z_0-9$]*)'
const COPY_HEADER = new RegExp(
	`^COPY\\s+(${IDENTIFIER})\\s*\\.\\s*(${IDENTIFIER})\\s*\\((.*)\\)\\s+FROM\\s+stdin;\\s*$`,
	"i"
)
const COLUMN = new RegExp(`^\\s*(${IDENTIFIER})\\s*(,|$)`)
const decoder = new TextDecoder("utf-8", { fatal: true })
const controlEscapes: Record<string, number> = { b: 8, f: 12, n: 10, r: 13, t: 9, v: 11 }

function identifier(value: string) {
	return value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value.toLowerCase()
}

function parseHeader(line: string, lineNumber: number) {
	const match = COPY_HEADER.exec(line)
	if (!match) throw new PgDumpCopyError("UNSUPPORTED_COPY_HEADER", lineNumber)
	const schema = identifier(match[1]!),
		table = identifier(match[2]!)
	if (schema.includes("\0") || table.includes("\0"))
		throw new PgDumpCopyError("INVALID_COPY_IDENTIFIER", lineNumber)
	let remaining = match[3]!
	const columns: string[] = []
	while (remaining.length) {
		const column = COLUMN.exec(remaining)
		if (!column) throw new PgDumpCopyError("INVALID_COPY_COLUMNS", lineNumber, table)
		columns.push(identifier(column[1]!))
		remaining = remaining.slice(column[0].length)
		if (column[2] === "," && !remaining.trim())
			throw new PgDumpCopyError("INVALID_COPY_COLUMNS", lineNumber, table)
	}
	if (
		!columns.length ||
		columns.some(value => value.includes("\0")) ||
		new Set(columns).size !== columns.length
	)
		throw new PgDumpCopyError("INVALID_COPY_COLUMNS", lineNumber, table)
	return { schema, table, columns }
}

/** Decode byte escapes before UTF-8 so \303\251 becomes one é, rather than two Latin-1 characters. */
function decodeField(value: string, line: number, table: string): string | null {
	if (value === "\\N") return null
	if (!value.includes("\\")) {
		if (value.includes("\0")) throw new PgDumpCopyError("INVALID_COPY_TEXT", line, table)
		return value
	}
	const pieces: Buffer[] = []
	let start = 0
	for (let index = 0; index < value.length; index++) {
		if (value[index] !== "\\") continue
		if (index > start) pieces.push(Buffer.from(value.slice(start, index)))
		const escaped = value[++index]
		if (escaped === undefined) throw new PgDumpCopyError("TRUNCATED_COPY_ESCAPE", line, table)
		if (Object.hasOwn(controlEscapes, escaped)) pieces.push(Buffer.from([controlEscapes[escaped]!]))
		else if (/[0-7]/.test(escaped)) {
			const octal = /^[0-7]{1,3}/.exec(value.slice(index))![0]
			const byte = Number.parseInt(octal, 8)
			if (byte > 255) throw new PgDumpCopyError("INVALID_COPY_BYTE", line, table)
			pieces.push(Buffer.from([byte]))
			index += octal.length - 1
		} else if (escaped === "x" && /^[0-9a-f]/i.test(value[index + 1] ?? "")) {
			const hex = /^[0-9a-f]{1,2}/i.exec(value.slice(index + 1))![0]
			pieces.push(Buffer.from([Number.parseInt(hex, 16)]))
			index += hex.length
		} else {
			const character = String.fromCodePoint(value.codePointAt(index)!)
			pieces.push(Buffer.from(character))
			index += character.length - 1
		}
		start = index + 1
	}
	if (start < value.length) pieces.push(Buffer.from(value.slice(start)))
	let result: string
	try {
		result = decoder.decode(Buffer.concat(pieces))
	} catch {
		throw new PgDumpCopyError("INVALID_COPY_UTF8", line, table)
	}
	if (result.includes("\0")) throw new PgDumpCopyError("INVALID_COPY_TEXT", line, table)
	return result
}

function splitFields(line: string, lineNumber: number, table: string) {
	const fields: string[] = []
	let start = 0
	for (let index = 0; index < line.length; index++) {
		if (line[index] === "\\") {
			// COPY FROM also accepts a backslash followed by a literal delimiter.
			if (++index === line.length)
				throw new PgDumpCopyError("TRUNCATED_COPY_ESCAPE", lineNumber, table)
		} else if (line[index] === "\t") {
			fields.push(line.slice(start, index))
			start = index + 1
		}
	}
	fields.push(line.slice(start))
	return fields
}

/** Ignore apparent COPY statements inside SQL comments, literals and function bodies. */
class SqlLexicalState {
	private blockComments = 0
	private quote: "'" | '"' | null = null
	private escapedString = false
	private dollar: string | null = null
	get topLevel() {
		return this.blockComments === 0 && this.quote === null && this.dollar === null
	}
	consume(line: string) {
		for (let index = 0; index < line.length; index++) {
			if (this.dollar !== null) {
				const end = line.indexOf(this.dollar, index)
				if (end < 0) return
				index = end + this.dollar.length - 1
				this.dollar = null
			} else if (this.blockComments) {
				if (line.startsWith("/*", index)) {
					this.blockComments++
					index++
				} else if (line.startsWith("*/", index)) {
					this.blockComments--
					index++
				}
			} else if (this.quote !== null) {
				if (this.quote === "'" && this.escapedString && line[index] === "\\") index++
				else if (line[index] === this.quote) {
					if (line[index + 1] === this.quote) index++
					else this.quote = null
				}
			} else if (line.startsWith("--", index)) return
			else if (line.startsWith("/*", index)) {
				this.blockComments++
				index++
			} else if (line[index] === '"' || line[index] === "'") {
				this.quote = line[index] as "'" | '"'
				this.escapedString =
					this.quote === "'" &&
					/[eE]/.test(line[index - 1] ?? "") &&
					!/[A-Za-z_0-9$]/.test(line[index - 2] ?? "")
			} else if (line[index] === "$" && !/[A-Za-z_0-9$]/.test(line[index - 1] ?? "")) {
				const marker = /^(?:\$\$|\$[A-Za-z_][A-Za-z_0-9]*\$)/.exec(line.slice(index))?.[0]
				if (marker) {
					this.dollar = marker
					index += marker.length - 1
				}
			}
		}
	}
}

async function* utf8Lines(path: string) {
	const stream = createReadStream(path)
	const utf8 = new TextDecoder("utf-8", { fatal: true })
	let buffered = ""
	try {
		for await (const chunk of stream) {
			buffered += utf8.decode(chunk as Buffer, { stream: true })
			let start = 0,
				end: number
			while ((end = buffered.indexOf("\n", start)) !== -1) {
				const line = buffered.slice(start, end)
				yield line.endsWith("\r") ? line.slice(0, -1) : line
				start = end + 1
			}
			buffered = buffered.slice(start)
		}
		buffered += utf8.decode()
		if (buffered.length) yield buffered.endsWith("\r") ? buffered.slice(0, -1) : buffered
	} finally {
		stream.destroy()
	}
}

async function scanDump(
	path: string,
	requestedTables: ReadonlySet<string> | undefined,
	retainRows: boolean
) {
	const tables = new Map<string, DumpTable>()
	const inventory = new Map<string, DumpTableInventory>()
	const seen = new Set<string>()
	const sql = new SqlLexicalState()
	let active: { schema: string; table: string; columns: string[]; selected: boolean } | null = null
	let lineNumber = 0
	for await (const line of utf8Lines(path)) {
		lineNumber++
		if (active !== null) {
			if (line === "\\.") {
				active = null
				continue
			}
			const fields = splitFields(line, lineNumber, active.table)
			if (fields.length !== active.columns.length)
				throw new PgDumpCopyError("COPY_COLUMN_COUNT_MISMATCH", lineNumber, active.table)
			if (active.schema === "public") inventory.get(active.table)!.rowCount++
			if (active.selected && retainRows)
				tables
					.get(active.table)!
					.rows.push(fields.map(field => decodeField(field, lineNumber, active!.table)))
			continue
		}
		if (sql.topLevel && /^COPY\b/i.test(line.trimStart())) {
			const header = parseHeader(line.trimStart(), lineNumber)
			const key = `${header.schema}\0${header.table}`
			if (seen.has(key)) throw new PgDumpCopyError("DUPLICATE_COPY_TABLE", lineNumber, header.table)
			seen.add(key)
			const requested = requestedTables === undefined || requestedTables.has(header.table)
			if (requested && header.schema !== "public")
				throw new PgDumpCopyError("UNSUPPORTED_COPY_SCHEMA", lineNumber, header.table)
			const selected = header.schema === "public" && requested
			active = { ...header, selected }
			if (header.schema === "public")
				inventory.set(header.table, { columns: header.columns, rowCount: 0 })
			if (selected && retainRows) tables.set(header.table, { columns: header.columns, rows: [] })
		} else sql.consume(line)
	}
	if (active !== null) throw new PgDumpCopyError("UNTERMINATED_COPY_DATA", lineNumber, active.table)
	if (!sql.topLevel) throw new PgDumpCopyError("UNTERMINATED_SQL_LITERAL", lineNumber)
	return { tables, inventory }
}

/** Parse canonical pg_dump COPY text only; SQL and psql metacommands are never executed. */
export async function readDumpTables(
	path: string,
	requestedTables?: ReadonlySet<string>
): Promise<Map<string, DumpTable>> {
	return (await scanDump(path, requestedTables, true)).tables
}

/** Scan row counts without retaining sensitive table contents or large PDF byte arrays. */
export async function inspectDumpTables(path: string): Promise<Map<string, DumpTableInventory>> {
	return (await scanDump(path, new Set(), false)).inventory
}
