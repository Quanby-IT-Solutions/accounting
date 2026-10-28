"use client"

import { useId, useRef, useState } from "react"
import { useInView } from "framer-motion"

import styles from "./accounting-flow-art.module.css"

type PanelLightProps = {
	x: number
	y: number
	width: number
	height: number
	id: string
}

function PanelHalo({ id, ...geometry }: PanelLightProps) {
	return (
		<g className={styles.haloPulse}>
			<rect {...geometry} className={styles.haloBloom} filter={`url(#${id}-halo)`} />
			<rect {...geometry} className={styles.haloNear} />
		</g>
	)
}

function PanelRim({ id, ...geometry }: PanelLightProps) {
	return (
		<>
			<rect {...geometry} className={styles.panelRim} stroke={`url(#${id}-lit-edge)`} />
			<rect {...geometry} pathLength="1" className={styles.edgeBeam} />
		</>
	)
}

function PanelSurface({
	id,
	kind,
	...geometry
}: PanelLightProps & { kind: "bir" | "ledger" | "invoice" }) {
	return (
		<>
			<PanelHalo id={id} {...geometry} />
			<g filter={`url(#${id}-${kind === "invoice" ? "front-shadow" : "shadow"})`}>
				<rect
					{...geometry}
					y={geometry.y + 3}
					className={`${styles.panelShape} ${styles[`${kind}Depth`]}`}
				/>
				<rect {...geometry} className={styles.panelShape} fill={`url(#${id}-${kind}-face)`} />
			</g>
			<g clipPath={`url(#${id}-${kind}-clip)`}>
				<rect {...geometry} fill={`url(#${id}-sheen)`} />
			</g>
			<PanelRim id={id} {...geometry} />
		</>
	)
}

/** A document-led illustration of sales flowing into accounting and BIR preparation. */
export function AccountingFlowArt() {
	const id = useId()
	const artRef = useRef<HTMLDivElement>(null)
	const inView = useInView(artRef, { amount: 0.1 })
	const [paused, setPaused] = useState(false)
	return (
		<div ref={artRef} className={styles.art} data-motion={paused || !inView ? "paused" : "running"}>
			<svg
				className={styles.graphic}
				viewBox="0 0 620 580"
				fill="none"
				aria-hidden="true"
				focusable="false"
			>
				<defs>
					<clipPath id={`${id}-bir-clip`}>
						<rect x="335" y="30" width="252" height="288" className={styles.panelShape} />
					</clipPath>
					<clipPath id={`${id}-ledger-clip`}>
						<rect x="22" y="286" width="324" height="262" className={styles.panelShape} />
					</clipPath>
					<clipPath id={`${id}-invoice-clip`}>
						<rect x="188" y="182" width="340" height="356" className={styles.panelShape} />
					</clipPath>
					<linearGradient id={`${id}-lit-edge`} x1="0" y1="0" x2="1" y2="1">
						<stop stopColor="#fff" stopOpacity="0.84" />
						<stop offset="0.28" stopColor="#d2edff" stopOpacity="0.72" />
						<stop offset="0.6" stopColor="var(--primary)" stopOpacity="0.28" />
						<stop offset="1" stopColor="var(--primary)" stopOpacity="0.56" />
					</linearGradient>
					<filter
						id={`${id}-halo`}
						x="-30%"
						y="-30%"
						width="160%"
						height="160%"
						colorInterpolationFilters="sRGB"
					>
						<feGaussianBlur stdDeviation="6" />
					</filter>
					<radialGradient id={`${id}-glow`}>
						<stop stopColor="var(--primary)" stopOpacity="0.15" />
						<stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
					</radialGradient>
					<linearGradient id={`${id}-ledger-face`} x1="0" y1="0" x2="0.8" y2="1">
						<stop stopColor="var(--brand-navy)" />
						<stop offset="0.45" stopColor="var(--brand-navy)" />
						<stop offset="1" stopColor="var(--flow-ledger-shade)" />
					</linearGradient>
					<linearGradient id={`${id}-bir-face`} x1="0" y1="0" x2="0.8" y2="1">
						<stop stopColor="var(--flow-bir-highlight)" />
						<stop offset="0.5" stopColor="var(--flow-bir-surface)" />
						<stop offset="1" stopColor="var(--flow-bir-shade)" />
					</linearGradient>
					<linearGradient id={`${id}-invoice-face`} x1="0" y1="0" x2="0.7" y2="1">
						<stop stopColor="#fff" />
						<stop offset="0.56" stopColor="#fff" />
						<stop offset="1" stopColor="#f4f8fc" />
					</linearGradient>
					<linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="0.95" y2="1">
						<stop stopColor="#fff" stopOpacity="0.16" />
						<stop offset="0.3" stopColor="#fff" stopOpacity="0" />
						<stop offset="0.54" stopColor="#fff" stopOpacity="0.035" />
						<stop offset="0.76" stopColor="#fff" stopOpacity="0" />
					</linearGradient>
					<filter id={`${id}-shadow`} x="-30%" y="-25%" width="170%" height="180%">
						<feDropShadow
							dx="0"
							dy="2"
							stdDeviation="1.5"
							floodColor="#0b2340"
							floodOpacity="0.14"
						/>
						<feDropShadow
							dx="0"
							dy="14"
							stdDeviation="16"
							floodColor="var(--brand-navy)"
							floodOpacity="0.14"
						/>
					</filter>
					<filter id={`${id}-front-shadow`} x="-30%" y="-25%" width="170%" height="180%">
						<feDropShadow
							dx="0"
							dy="2"
							stdDeviation="1.3"
							floodColor="#0b2340"
							floodOpacity="0.14"
						/>
						<feDropShadow
							dx="0"
							dy="18"
							stdDeviation="16"
							floodColor="#102c4b"
							floodOpacity="0.18"
						/>
					</filter>
				</defs>

				<ellipse cx="330" cy="302" rx="286" ry="265" fill={`url(#${id}-glow)`} />
				<g className={styles.architecture}>
					<path d="M68 204V134a23 23 0 0 1 23-23h158M275 70h-54a18 18 0 0 0-18 18v48M543 379h26a19 19 0 0 0 19-19v-84M77 455v86h82" />
					<circle cx="68" cy="170" r="4" />
					<circle cx="203" cy="104" r="3" />
					<circle cx="588" cy="309" r="4" />
					<path d="M105 62h10m-5-5v10M560 447h10m-5-5v10" />
				</g>
				<path
					className={styles.lightTrace}
					pathLength="1"
					d="M68 204V134a23 23 0 0 1 23-23h158M543 379h26a19 19 0 0 0 19-19v-84"
				/>

				<g className={styles.birLayer}>
					<g className={styles.birFloat}>
						<g transform="rotate(3 461 174)">
							<PanelSurface id={id} kind="bir" x={335} y={30} width={252} height={288} />
							<g clipPath={`url(#${id}-bir-clip)`}>
								<rect x="335" y="30" width="252" height="35" className={styles.birTop} />
							</g>
							<text x="356" y="54" className={styles.birTitle}>
								BIR FORMS
							</text>
							<text x="356" y="84" className={styles.birSubtitle}>
								Prepare. Review. Export.
							</text>
							<path
								d="M355 96h211M355 125h211M355 154h211M355 183h211"
								className={styles.birRule}
							/>
							<text x="356" y="115" className={styles.formNumber}>
								2550Q
							</text>
							<text x="416" y="115" className={styles.formDescription}>
								Quarterly VAT return
							</text>
							<text x="356" y="144" className={styles.formNumber}>
								1701Q
							</text>
							<text x="416" y="144" className={styles.formDescription}>
								Quarterly income tax
							</text>
							<text x="356" y="173" className={styles.formNumber}>
								0605
							</text>
							<text x="416" y="173" className={styles.formDescription}>
								Payment form
							</text>
							<path d="M356 208h177M356 222h191M356 236h152" className={styles.birPlaceholder} />
						</g>
					</g>
				</g>
				<g className={styles.ledgerLayer}>
					<g className={styles.ledgerFloat}>
						<g transform="rotate(-3 183 416)">
							<PanelSurface id={id} kind="ledger" x={22} y={286} width={324} height={262} />
							<text x="42" y="316" className={styles.ledgerTitle}>
								GENERAL LEDGER
							</text>
							<text x="42" y="337" className={styles.ledgerSubtitle}>
								Accounting books
							</text>
							<path d="M42 351h284" className={styles.ledgerRule} />
							<text x="43" y="371" className={styles.ledgerColumn}>
								DEBIT
							</text>
							<text x="121" y="371" className={styles.ledgerColumn}>
								CREDIT
							</text>
							<path
								d="M42 383h284M42 409h284M42 435h284M42 461h284M42 487h284M42 513h284M108 359v154M187 359v154M263 359v154"
								className={styles.ledgerGrid}
							/>
							<path
								d="M52 397h36M132 423h35M52 449h32M131 475h37M53 500h35"
								className={styles.ledgerEntries}
							/>
						</g>
					</g>
				</g>
				<g className={styles.invoiceLayer}>
					<g className={styles.invoiceFloat}>
						<g transform="rotate(-1.5 360 359)">
							<PanelSurface id={id} kind="invoice" x={188} y={182} width={340} height={356} />
							<g clipPath={`url(#${id}-invoice-clip)`}>
								<rect x="188" y="182" width="340" height="3" fill="var(--primary)" />
							</g>
							<circle cx="221" cy="218" r="12" fill="var(--brand-navy)" />
							<text x="221" y="224" textAnchor="middle" className={styles.brandMark}>
								Q
							</text>
							<text x="242" y="211" className={styles.brandName}>
								<tspan x="242">Quanby Computerized</tspan>
								<tspan x="242" dy="14">
									Accounting System
								</tspan>
							</text>
							<text x="242" y="238" className={styles.brandCaption}>
								Powered by Quanby Solutions Inc.
							</text>
							<text x="210" y="270" className={styles.invoiceTitle}>
								SALES INVOICE
							</text>
							<path d="M210 283h296" className={styles.invoiceRule} />
							<text x="210" y="303" className={styles.fieldLabel}>
								Invoice no.
							</text>
							<path d="M272 303h72" className={styles.fieldLine} />
							<text x="390" y="303" className={styles.fieldLabel}>
								Date
							</text>
							<path d="M421 303h85" className={styles.fieldLine} />
							<text x="210" y="327" className={styles.fieldLabel}>
								Customer
							</text>
							<path d="M272 327h234" className={styles.fieldLine} />
							<rect x="210" y="347" width="296" height="24" fill="#f3f7fb" />
							<text x="219" y="363" className={styles.tableHeader}>
								DESCRIPTION
							</text>
							<text x="415" y="363" className={styles.tableHeader}>
								QTY
							</text>
							<text x="455" y="363" className={styles.tableHeader}>
								AMOUNT
							</text>
							<path
								d="M210 371h296M210 397h296M210 423h296M210 449h296M402 347v102M445 347v102"
								className={styles.tableGrid}
							/>
							<path d="M219 385h104M219 411h129M219 437h78" className={styles.invoiceEntries} />
							<text x="396" y="476" className={styles.totalLabel}>
								TOTAL
							</text>
							<path d="M449 476h57" className={styles.fieldLine} />
							<path d="M210 496h296" className={styles.invoiceRule} />
							<text x="210" y="517" className={styles.footerLabel}>
								Sales &amp; collections
							</text>
							<path d="M481 511h25M481 515h25M481 519h25" className={styles.footerAccent} />
						</g>
					</g>
				</g>
			</svg>
			<button
				type="button"
				className={styles.motionToggle}
				onClick={() => setPaused(value => !value)}
				aria-label={paused ? "Resume hero animation" : "Pause hero animation"}
			>
				<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
					{paused ? <path d="m7 4 9 6-9 6V4Z" /> : <path d="M5 4h3v12H5V4Zm7 0h3v12h-3V4Z" />}
				</svg>
				<span>{paused ? "Resume" : "Pause"}</span>
			</button>
		</div>
	)
}
