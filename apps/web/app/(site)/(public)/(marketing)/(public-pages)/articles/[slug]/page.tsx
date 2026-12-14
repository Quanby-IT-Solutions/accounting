import { notFound } from "next/navigation"

import { ArticlePage } from "@/features/landing/components/marketing-knowledge"
import { findMarketingArticle, marketingArticles } from "@/features/landing/lib/marketing-knowledge"
import { marketingMetadata } from "@/features/landing/lib/marketing-metadata"

export function generateStaticParams() {
	return marketingArticles.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: PageProps<"/articles/[slug]">) {
	const { slug } = await params
	const article = findMarketingArticle(slug)
	if (!article) notFound()

	return marketingMetadata(
		`/articles/${slug}`,
		`${article.title} · Help Center | invoices.ph`,
		article.description
	)
}

export default async function Article({ params }: PageProps<"/articles/[slug]">) {
	const { slug } = await params
	const article = findMarketingArticle(slug)
	if (!article) notFound()

	return <ArticlePage article={article} />
}
