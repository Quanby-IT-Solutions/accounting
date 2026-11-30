import { notFound } from "next/navigation"

import { statutorySalesBookBySlug } from "@/features/statutory-sales-books/statutory-books"
import { StatutorySalesBookPage } from "@/features/statutory-sales-books/statutory-sales-book-page"

export default async function StatutorySalesBookRoute({
	params,
}: {
	params: Promise<{ book: string }>
}) {
	const { book: slug } = await params
	const book = statutorySalesBookBySlug(slug)
	if (!book) notFound()
	return (
		<StatutorySalesBookPage
			book={book.book}
			title={book.title}
			description={book.description}
			idLabel={book.idLabel}
		/>
	)
}
