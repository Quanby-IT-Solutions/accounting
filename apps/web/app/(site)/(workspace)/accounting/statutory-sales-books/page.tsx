import { STATUTORY_SALES_BOOKS } from "@/features/statutory-sales-books/statutory-books"
import { StatutorySalesBookPage } from "@/features/statutory-sales-books/statutory-sales-book-page"

export default function StatutorySalesBooksPage() {
	const book = STATUTORY_SALES_BOOKS[0]
	return (
		<StatutorySalesBookPage
			book={book.book}
			title={book.title}
			description={book.description}
			idLabel={book.idLabel}
		/>
	)
}
