import { readFile } from "node:fs/promises"
import path from "node:path"

import { NextResponse } from "next/server"

const FILES = [
	{ id: "tech-specs", name: "tech-specs.txt", absolutePath: path.resolve(process.cwd(), "../../tech-specs.txt") },
	{
		id: "user-stories-available",
		name: "user-stories-available.txt",
		absolutePath: path.resolve(process.cwd(), "../../user-stories-available.txt"),
	},
	{
		id: "user-stories-new",
		name: "user-stories-new.txt",
		absolutePath: path.resolve(process.cwd(), "../../user-stories-new.txt"),
	},
]

function buildExcerpt(content: string, query: string) {
	const lower = content.toLowerCase()
	const matchIndex = lower.indexOf(query.toLowerCase())
	if (matchIndex < 0) return content.slice(0, 120).replace(/\s+/g, " ").trim()

	const start = Math.max(0, matchIndex - 60)
	const end = Math.min(content.length, matchIndex + query.length + 80)
	return content.slice(start, end).replace(/\s+/g, " ").trim()
}

export async function GET(request: Request) {
	const { searchParams } = new URL(request.url)
	const query = searchParams.get("q")?.trim() ?? ""
	const fileName = searchParams.get("name")?.trim()

	if (fileName) {
		const file = FILES.find(candidate => candidate.name === fileName)
		if (!file) {
			return new NextResponse("File not found", { status: 404 })
		}

		try {
			const content = await readFile(file.absolutePath, "utf-8")
			return new NextResponse(content, {
				status: 200,
				headers: { "Content-Type": "text/plain; charset=utf-8" },
			})
		} catch {
			return new NextResponse("File not available", { status: 404 })
		}
	}

	if (query.length < 2) {
		return NextResponse.json({ items: [] as Array<Record<string, string>> })
	}

	const items: Array<{ id: string; name: string; excerpt: string; url: string }> = []

	for (const file of FILES) {
		try {
			const content = await readFile(file.absolutePath, "utf-8")
			if (!content.toLowerCase().includes(query.toLowerCase())) continue
			items.push({
				id: file.id,
				name: file.name,
				excerpt: buildExcerpt(content, query),
				url: `/api/search/files?name=${encodeURIComponent(file.name)}`,
			})
		} catch {
			// ignore missing file
		}
	}

	return NextResponse.json({ items })
}
