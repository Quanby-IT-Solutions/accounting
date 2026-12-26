"use client"

import { useEffect, useRef, useState } from "react"
import type { Route } from "next"
import Image from "next/image"
import Link from "next/link"
import { ArrowDown01Icon, Cancel01Icon, Chat01Icon, GlobeIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { marketingArticles } from "../lib/marketing-knowledge"
import styles from "./marketing-assistant.module.css"
import { OfficialSupportLink, openOfficialSupport } from "./marketing-support-handoff"

const topics = [
	{
		terms: /document|papel|form 2303|valid id|upload|requirements/i,
		slug: "documents-needed-e-invoicing-onboarding",
	},
	{
		terms: /deadline|when|date|covered|kailan|sino/i,
		slug: "who-must-comply-e-invoicing-deadline",
	},
	{
		terms: /verified|incomplete|after|status|approved/i,
		slug: "after-your-onboarding-is-verified",
	},
	{
		terms: /onboarding|start|application|register|sign up|magsimula/i,
		slug: "how-invoices-ph-onboarding-works",
	},
	{ terms: /penalt|fine|multa/i, slug: "e-invoicing-penalties-start-early" },
	{ terms: /pti|certifi|permit/i, slug: "pti-vs-eis-certification" },
	{ terms: /valid invoice|paper|pdf|format|qr/i, slug: "what-counts-as-a-valid-e-invoice" },
	{ terms: /e-invoic|electronic invoic|eis|bir/i, slug: "what-is-bir-e-invoicing" },
]

const introduction =
	"Hi, I'm Assistant, your virtual assistant. Ask me a question and I'll answer from this help center."
type Language = "auto" | "en" | "fil"
type AssistantRoute = Route<`/articles/${string}` | "/resources">
type ChatMessage = {
	id: number
	role: "visitor" | "assistant"
	text: string
	route?: AssistantRoute
	label?: string
}

function answerQuestion(question: string, language: Language): Omit<ChatMessage, "id"> {
	const useFilipino =
		language === "fil" ||
		(language === "auto" && /\b(ano|paano|kailan|sino|magkano|ba|ko|po)\b/i.test(question))
	const reply = (english: string, filipino: string, route: AssistantRoute, label: string) => ({
		role: "assistant" as const,
		text: useFilipino ? filipino : english,
		route,
		label,
	})
	if (/ticket|reference number|tracking/i.test(question)) {
		return reply(
			"Use the reference number and email address from your confirmation to track a ticket.",
			"Gamitin ang reference number at email address mula sa kumpirmasyon para masubaybayan ang ticket.",
			"/track",
			"Track a ticket"
		)
	}
	if (/resource|industry|industries|sector|guide by|executive guide|gabay/i.test(question)) {
		return reply(
			"Our Resource Guide explains BIR e-invoicing by industry. Under RMC No. 123-2026, covered taxpayers have until April 30, 2027 to prepare and comply, and newly covered taxpayers must start issuing e-invoices on May 1, 2027.",
			"Ipinapaliwanag ng aming Resource Guide ang BIR e-invoicing ayon sa industriya. Ayon sa RMC No. 123-2026, hanggang April 30, 2027 ang mga sakop na taxpayer para maghanda, at magsisimula ang mga bagong sakop na taxpayer sa pag-isyu ng e-invoice sa May 1, 2027.",
			"/resources",
			"Open the Resource Guide"
		)
	}
	if (/pricing|cost|how much|price|magkano/i.test(question)) {
		return reply(
			"Onboarding is free. For a quote on invoicing, contact the team about your business and invoicing setup.",
			"Libre ang onboarding. Makipag-ugnayan sa team para sa presyo ng invoicing para sa iyong negosyo.",
			"/pricing",
			"Pricing"
		)
	}
	const topic = topics.find(entry => entry.terms.test(question))
	const article = marketingArticles.find(entry => entry.slug === topic?.slug)
	if (article) {
		return reply(
			"The Help Center has a guide on this topic.",
			"May gabay tungkol dito sa Help Center.",
			`/articles/${article.slug}`,
			article.title
		)
	}
	return reply(
		"Try the Help Center articles, or choose Talk to an agent for personal help.",
		"Tingnan ang mga artikulo sa Help Center o piliin ang Talk to an agent para sa tulong.",
		"/help",
		"Open the Help Center"
	)
}

function BrandMark() {
	return (
		<Image src="/brand/invoices-ph-assistant-icon.svg" alt="" width={28} height={28} unoptimized />
	)
}

export function MarketingAssistant() {
	const [open, setOpen] = useState(false)
	const [handoff, setHandoff] = useState(false)
	const [showConversation, setShowConversation] = useState(false)
	const [language, setLanguage] = useState<Language>("auto")
	const [draft, setDraft] = useState("")
	const [messages, setMessages] = useState<ChatMessage[]>([])
	const toggle = useRef<HTMLButtonElement>(null)
	const input = useRef<HTMLTextAreaElement>(null)
	const handoffInput = useRef<HTMLTextAreaElement>(null)
	const conversation = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (new URLSearchParams(window.location.search).get("chat") === "open") setOpen(true)
	}, [])

	useEffect(() => {
		if (open) (handoff ? handoffInput : input).current?.focus()
	}, [open, handoff])

	useEffect(() => {
		const log = conversation.current
		if (log) log.scrollTop = log.scrollHeight
	}, [open, handoff, showConversation, messages])

	function close() {
		setOpen(false)
		toggle.current?.focus()
	}

	function newChat() {
		setMessages([])
		setDraft("")
		setHandoff(false)
		setShowConversation(false)
		input.current?.focus()
	}

	return (
		<div className={styles.assistant}>
			{open && (
				<section
					id="marketing-assistant-panel"
					className={styles.panel}
					aria-label="Assistant"
					onKeyDown={event => {
						if (event.key === "Escape") close()
					}}
				>
					<header className={styles.header}>
						<div className={styles.headerTitle}>
							<BrandMark />
							<div>
								<strong>Assistant</strong>
								<span>Help center</span>
							</div>
						</div>
						<div className={styles.headerControls}>
							<label className={styles.language}>
								<HugeiconsIcon icon={GlobeIcon} className="size-4" aria-hidden />
								<select
									value={language}
									aria-label="Assistant language"
									onChange={event => setLanguage(event.currentTarget.value as Language)}
								>
									<option value="auto">Auto</option>
									<option value="en">English</option>
									<option value="fil">Filipino</option>
								</select>
								<HugeiconsIcon icon={ArrowDown01Icon} className="size-3" aria-hidden />
							</label>
							<button type="button" aria-label="Close chat Assistant" onClick={close}>
								<HugeiconsIcon icon={Cancel01Icon} className="size-5" aria-hidden />
							</button>
						</div>
					</header>
					<div className={styles.toolbar}>
						<button type="button" onClick={newChat} aria-label="Start a new chat">
							New chat
						</button>
					</div>
					{(!handoff || showConversation) && (
						<div
							className={styles.conversation}
							ref={conversation}
							role="log"
							aria-label="Assistant conversation"
						>
							<p className={styles.bubble}>{introduction}</p>
							{messages.map(message => (
								<div
									key={message.id}
									className={styles.bubble}
									data-visitor={message.role === "visitor"}
								>
									<p>{message.text}</p>
									{message.route && (
										<Link className="marketing-link" href={message.route} onClick={close}>
											{message.label}
										</Link>
									)}
								</div>
							))}
						</div>
					)}
					<div className={styles.composer} data-handoff={handoff}>
						<p className={styles.notice}>
							Assistant is an automated assistant. Answers are not legal, tax or financial advice.
						</p>
						<p className={styles.notice}>
							By chatting you agree to our{" "}
							<Link href="/privacy-policy" className="marketing-link" onClick={close}>
								Privacy notice
							</Link>
						</p>
						{handoff ? (
							<form
								className={styles.handoffForm}
								onSubmit={event => {
									event.preventDefault()
									openOfficialSupport("contact")
								}}
							>
								<button
									className={styles.textButton}
									type="button"
									onClick={() => setShowConversation(value => !value)}
									aria-expanded={showConversation}
								>
									{showConversation ? "Hide Assistant conversation" : "View Assistant conversation"}
								</button>
								<p className={styles.notice}>
									<OfficialSupportLink className="marketing-link" destination="contact">
										Open the live support form
									</OfficialSupportLink>{" "}
									to send your question to an agent.
								</p>
								<label>
									Your question
									<textarea
										placeholder="Type your question"
										ref={handoffInput}
										defaultValue={
											draft || messages.findLast(message => message.role === "visitor")?.text
										}
									/>
								</label>
								<label>
									Your email
									<input type="email" placeholder="you@example.com" autoComplete="email" />
									<small>Enter your email on the live form so an agent can reply.</small>
								</label>
								<div className={styles.handoffActions}>
									<button type="submit" className="marketing-button">
										Connect me
									</button>
									<button
										type="button"
										className="marketing-button marketing-button-outline"
										onClick={() => setHandoff(false)}
									>
										Cancel
									</button>
								</div>
							</form>
						) : (
							<>
								<form
									className={styles.sendForm}
									onSubmit={event => {
										event.preventDefault()
										const question = draft.trim()
										if (!question) return
										const response = answerQuestion(question, language)
										setMessages(current => [
											...current,
											{ id: current.length, role: "visitor", text: question },
											{ id: current.length + 1, ...response },
										])
										setDraft("")
										input.current?.focus()
									}}
								>
									<textarea
										aria-label="Ask a question"
										placeholder="Ask a question"
										ref={input}
										value={draft}
										onChange={event => setDraft(event.currentTarget.value)}
										rows={2}
										maxLength={1000}
									/>
									<button type="submit" className="marketing-button" disabled={!draft.trim()}>
										Send
									</button>
								</form>
								<button
									type="button"
									className={`marketing-button marketing-button-outline ${styles.agentButton}`}
									onClick={() => setHandoff(true)}
								>
									Talk to an agent
								</button>
							</>
						)}
					</div>
				</section>
			)}
			<button
				type="button"
				className={styles.launcher}
				ref={toggle}
				aria-label={open ? "Close chat" : "Ask Assistant"}
				aria-expanded={open}
				aria-controls={open ? "marketing-assistant-panel" : undefined}
				onClick={() => (open ? close() : setOpen(true))}
			>
				<HugeiconsIcon icon={open ? Cancel01Icon : Chat01Icon} className="size-5" aria-hidden />
				<span className={styles.launcherLabel}>{open ? "Close chat" : "Ask Assistant"}</span>
			</button>
		</div>
	)
}
