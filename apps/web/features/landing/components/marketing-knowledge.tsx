import Link from "next/link"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	articleAudiences,
	findMarketingArticle,
	helpCenterArticles,
	searchMarketingArticles,
	type MarketingArticle,
} from "@/features/landing/lib/marketing-knowledge"

import styles from "./marketing-knowledge.module.css"

const helpLinks = [
	{ href: "/onboarding", label: "Track your application" },
	{ href: "/track", label: "Track a ticket" },
	{ href: "/contact", label: "Contact support" },
	{ href: "/search", label: "Browse articles" },
	{ href: "/faq", label: "Frequently asked questions" },
	{ href: "/resources", label: "Resource Guide: e-invoicing by industry" },
] as const

function ArticleSearch({
	id,
	query = "",
	audience,
	status,
}: {
	id: string
	query?: string
	audience?: string
	status?: string
}) {
	return (
		<form role="search" className="space-y-4" action="/search" method="get">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-end">
				<div className="min-w-0 flex-1">
					<label className="block text-sm leading-none font-medium" htmlFor={id}>
						Search articles
					</label>
					<input
						id={id}
						type="search"
						placeholder="Try invoice, payment, billing, or account"
						className={styles.field}
						name="q"
						defaultValue={query}
					/>
				</div>
				<button className={styles.button} type="submit">
					Search
				</button>
			</div>
			{audience !== undefined && (
				<div className="sm:max-w-sm">
					<label className="block text-sm leading-none font-medium" htmlFor={`${id}-audience`}>
						Audience
					</label>
					<select
						className={styles.select}
						id={`${id}-audience`}
						name="audience"
						defaultValue={audience}
					>
						{articleAudiences.map(({ label, value }) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
					<input type="hidden" name="status" value={status ?? ""} />
				</div>
			)}
		</form>
	)
}

function ArticleList({ articles }: { articles: readonly MarketingArticle[] }) {
	return (
		<ul className={styles.articleList}>
			{articles.map(article => (
				<li key={article.slug}>
					<article className="p-5 sm:p-6">
						<p className="text-sm">{article.category}</p>
						<h3 className="mt-3 text-2xl font-semibold">
							<Link className={styles.articleLink} href={`/articles/${article.slug}`}>
								{article.title}
							</Link>
						</h3>
						<p className="mt-2 max-w-3xl leading-7">{article.description}</p>
						<p className="mt-3 text-sm">Clients</p>
					</article>
				</li>
			))}
		</ul>
	)
}

export function HelpPage() {
	return (
		<>
			<section className={styles.helpHero}>
				<div className={styles.container}>
					<div className="pt-10 pb-14 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20">
						<p className={`${styles.eyebrow} tracking-[0.16em]`}>invoices.ph Help Center</p>
						<h1 className={`${styles.pageTitle} mt-3 max-w-xl font-bold`}>How can we help?</h1>
						<p className="mt-5 max-w-xl text-lg leading-8">
							Search the help center, ask Assistant (available 24/7), or contact our support team.
						</p>
						<div className="mt-8 max-w-xl">
							<ArticleSearch id="home-q" />
						</div>
					</div>
				</div>
			</section>
			<section className={styles.section}>
				<div className={styles.container}>
					<div
						className={`${styles.onboardingCallout} flex flex-col items-start justify-between gap-5 px-6 py-7 sm:px-8 md:flex-row md:items-center`}
					>
						<div>
							<p className={`${styles.eyebrow} tracking-[0.12em]`}>BIR E-INVOICING</p>
							<h2 className={`${styles.heading} mt-2 text-2xl sm:text-3xl`}>
								Get your business ready for e-invoicing
							</h2>
							<p className="mt-2 max-w-2xl leading-7">
								Create an account to submit your business information, upload BIR documents, and
								track the review.
							</p>
						</div>
						<div className="flex shrink-0 flex-col items-start gap-2 md:items-center">
							<Link className={styles.button} href="/register">
								Create an account
							</Link>
							<p className={`${styles.eyebrow} inline-flex items-center gap-1.5`}>
								<HugeiconsIcon icon={Calendar03Icon} className="size-4" aria-hidden="true" />
								BIR deadline: Apr 30, 2027
							</p>
						</div>
					</div>
				</div>
			</section>
			<section className={styles.section}>
				<div className={styles.container}>
					<h2 className={`${styles.heading} text-2xl`}>Check a request</h2>
					<ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{helpLinks.map(({ href, label }) => (
							<li key={href}>
								<Link className={styles.requestLink} href={href}>
									{label}
								</Link>
							</li>
						))}
					</ul>
				</div>
			</section>
			<section className="py-12 sm:py-16">
				<div className={styles.container}>
					<h2 className={`${styles.heading} mb-6 text-3xl`}>Help articles</h2>
					<ArticleList articles={helpCenterArticles} />
				</div>
			</section>
			<section className="py-12 sm:py-16">
				<div className={styles.container}>
					<div
						className={`${styles.finalCallout} flex flex-col items-start justify-between gap-5 md:flex-row md:items-center`}
					>
						<div>
							<h2 className="text-2xl font-bold sm:text-3xl">Still need help?</h2>
							<p className="mt-2 leading-7">
								Send us a message and our team will get back to you as soon as possible.
							</p>
						</div>
						<Link href="/contact" className={`${styles.button} ${styles.lightButton}`}>
							Contact us
						</Link>
					</div>
				</div>
			</section>
		</>
	)
}

export function SearchPage({
	query = "",
	audience,
	status,
}: {
	query?: string
	audience?: string
	status?: string
}) {
	const selectedAudience =
		articleAudiences.find(option => option.value === audience)?.value ?? "all"
	const results = searchMarketingArticles(query, selectedAudience)

	return (
		<>
			<header className={styles.searchHeader}>
				<div className={`${styles.container} py-10 sm:py-14`}>
					<p className={`${styles.eyebrow} tracking-wide uppercase`}>Articles</p>
					<h1 className={`${styles.pageTitle} mt-2 max-w-3xl font-semibold`}>
						Search the knowledge base
					</h1>
					<p className={`${styles.muted} mt-4 max-w-2xl text-lg leading-8`}>
						Search answers and video guides.
					</p>
					<div className="mt-8">
						<ArticleSearch
							id="search-q"
							query={query}
							audience={selectedAudience}
							status={status}
						/>
					</div>
				</div>
			</header>
			<section className="py-10 sm:py-12">
				<div className={styles.container}>
					<h2
						className={`${styles.muted} mt-10 mb-4 text-sm font-semibold tracking-wide uppercase`}
					>
						Results<span className="sr-only">, </span>
						<span className="ml-2 normal-case">
							{results.length} {results.length === 1 ? "article" : "articles"}
						</span>
					</h2>
					{results.length ? (
						<ArticleList articles={results} />
					) : (
						<div className={`${styles.asideCard} ${styles.muted}`}>
							<p>No articles found. Try a different search or change the audience filter.</p>
						</div>
					)}
				</div>
			</section>
		</>
	)
}

function InlineContent({ value }: { value: string }) {
	return value.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/gu).map((part, index) => {
		if (part.startsWith("**") && part.endsWith("**")) {
			return <strong key={index}>{part.slice(2, -2)}</strong>
		}
		if (part.startsWith("`") && part.endsWith("`")) {
			return <code key={index}>{part.slice(1, -1)}</code>
		}

		const link = /^\[([^\]]+)\]\(([^)]+)\)$/u.exec(part)
		if (!link) return part

		const [, label, href] = link
		if (!label || !href) return part

		return href === "/onboarding" || href === "/register" || href === "/resources" ? (
			<Link href={href} key={index}>
				{label}
			</Link>
		) : (
			<a href={href} target="_blank" rel="noreferrer" key={index}>
				{label}
			</a>
		)
	})
}

function ArticleBody({ article }: { article: MarketingArticle }) {
	return (
		<div className={styles.articleBody}>
			{article.body.map((block, index) => {
				if (typeof block === "string") {
					return (
						<p key={index}>
							<InlineContent value={block} />
						</p>
					)
				}
				if ("heading" in block) return <h2 key={block.heading}>{block.heading}</h2>

				const List = block.ordered ? "ol" : "ul"
				return (
					<List key={index}>
						{block.items.map(item => (
							<li key={item}>
								<InlineContent value={item} />
							</li>
						))}
					</List>
				)
			})}
			{article.sources && (
				<>
					<p>
						<strong>Sources</strong>
					</p>
					<ul>
						{article.sources.map(({ label, url, host }) => (
							<li key={url}>
								{label}:{" "}
								<a href={url} target="_blank" rel="noreferrer">
									{host}
								</a>
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	)
}

export function ArticlePage({ article }: { article: MarketingArticle }) {
	const related = article.related.map(findMarketingArticle).filter(item => item !== undefined)

	return (
		<article className="py-10 sm:py-14">
			<div className={`${styles.container} ${styles.articleGrid}`}>
				<div className="min-w-0">
					<nav className={styles.muted} aria-label="Breadcrumb">
						<ol className="flex flex-wrap items-center gap-2 text-sm">
							<li>
								<Link className={styles.articleLink} href="/">
									Help Center | invoices.ph
								</Link>
							</li>
							<li aria-hidden="true">/</li>
							<li aria-current="page">{article.title}</li>
						</ol>
					</nav>
					<p className={`${styles.muted} mt-6 text-sm`}>{article.category}</p>
					<h1 className={`${styles.articleTitle} mt-3 font-semibold`}>{article.title}</h1>
					<p className={`${styles.muted} mt-4 max-w-3xl text-lg leading-8`}>
						{article.description}
					</p>
					<p className={`${styles.muted} mt-3 text-sm`}>
						Updated <time dateTime="2026-12-08">Dec 8, 2026</time> · Filed under{" "}
						<Link className={styles.textLink} href="/help">
							Clients
						</Link>
					</p>
					<ArticleBody article={article} />
				</div>
				<aside className="space-y-6 lg:sticky lg:top-24 lg:pt-11">
					<section className={styles.asideCard}>
						<h2 className={`${styles.articleTitle} text-xl font-semibold`}>Related articles</h2>
						<ul className="mt-4 space-y-4">
							{related.map(item => (
								<li key={item.slug}>
									<Link
										className={`${styles.articleLink} font-semibold`}
										href={`/articles/${item.slug}`}
									>
										{item.title}
									</Link>
									<p className={`${styles.muted} mt-1 text-sm leading-6`}>{item.description}</p>
								</li>
							))}
						</ul>
					</section>
					<section className={styles.asideCallout}>
						<h2 className="text-2xl font-semibold">Did this answer your question?</h2>
						<p className="mt-2 text-sm leading-6">
							If it did not, send a ticket and include the article title.
						</p>
						<Link className={`${styles.button} ${styles.lightButton} mt-4`} href="/contact">
							Contact support
						</Link>
					</section>
				</aside>
			</div>
		</article>
	)
}
