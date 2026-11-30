import { createHash } from "node:crypto"

function crc32(buffer: Buffer) {
	let crc = 0xffffffff
	for (const byte of buffer) {
		crc ^= byte
		for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
	}
	return (crc ^ 0xffffffff) >>> 0
}

function u16(value: number) {
	const buffer = Buffer.alloc(2)
	buffer.writeUInt16LE(value)
	return buffer
}

function u32(value: number) {
	const buffer = Buffer.alloc(4)
	buffer.writeUInt32LE(value >>> 0)
	return buffer
}

/** Uncompressed ZIP. Each entry is stored exactly, with a CRC-32. */
export function zipStored(files: { name: string; body: string | Buffer }[]) {
	const locals: Buffer[] = []
	const centrals: Buffer[] = []
	let offset = 0
	for (const file of files) {
		const name = Buffer.from(file.name)
		const body = Buffer.isBuffer(file.body) ? file.body : Buffer.from(file.body)
		const local = Buffer.concat([
			u32(0x04034b50),
			u16(20),
			u16(0),
			u16(0),
			u16(0),
			u16(0),
			u32(crc32(body)),
			u32(body.length),
			u32(body.length),
			u16(name.length),
			u16(0),
			name,
			body,
		])
		const central = Buffer.concat([
			u32(0x02014b50),
			u16(20),
			u16(20),
			u16(0),
			u16(0),
			u16(0),
			u16(0),
			u32(crc32(body)),
			u32(body.length),
			u32(body.length),
			u16(name.length),
			u16(0),
			u16(0),
			u16(0),
			u16(0),
			u32(0),
			u32(offset),
			name,
		])
		locals.push(local)
		centrals.push(central)
		offset += local.length
	}
	const central = Buffer.concat(centrals)
	const end = Buffer.concat([
		u32(0x06054b50),
		u16(0),
		u16(0),
		u16(files.length),
		u16(files.length),
		u32(central.length),
		u32(offset),
		u16(0),
	])
	return Buffer.concat([...locals, central, end])
}

export function sha256(value: Buffer | string) {
	return createHash("sha256").update(value).digest("hex")
}
