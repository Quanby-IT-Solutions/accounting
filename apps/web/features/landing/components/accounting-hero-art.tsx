"use client"

import { useId } from "react"

import styles from "./accounting-hero-art.module.css"

function ArtDefinitions({ id }: { id: string }) {
	return (
		<defs>
			<linearGradient id={`${id}-blue`} x1="0" y1="0" x2="1" y2="1">
				<stop stopColor="var(--primary)" stopOpacity="0.94" />
				<stop offset="0.48" stopColor="var(--brand-navy)" stopOpacity="0.96" />
				<stop offset="1" stopColor="var(--brand-navy)" stopOpacity="0.8" />
			</linearGradient>
			<linearGradient id={`${id}-navy`} x1="0" y1="0" x2="1" y2="1">
				<stop stopColor="var(--brand-navy)" stopOpacity="0.94" />
				<stop offset="1" stopColor="var(--primary)" stopOpacity="0.7" />
			</linearGradient>
			<linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
				<stop stopColor="#fff" stopOpacity="0.65" />
				<stop offset="0.44" stopColor="var(--primary)" stopOpacity="0.42" />
				<stop offset="1" stopColor="#fff" stopOpacity="0.08" />
			</linearGradient>
			<radialGradient id={`${id}-glow`}>
				<stop stopColor="var(--primary)" stopOpacity="0.2" />
				<stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
			</radialGradient>
			<filter id={`${id}-shadow`} x="-40%" y="-40%" width="180%" height="190%">
				<feDropShadow
					dx="0"
					dy="12"
					stdDeviation="10"
					floodColor="var(--brand-navy)"
					floodOpacity="0.18"
				/>
			</filter>
		</defs>
	)
}

/** Connected POS and invoice glyphs; decorative motion graphics, not a product screen. */
export function PosHeroArt() {
	const id = useId()
	return (
		<div className={styles.art}>
			<svg className={styles.graphic} viewBox="0 0 320 390" fill="none" aria-hidden="true">
				<ArtDefinitions id={id} />
				<ellipse cx="155" cy="206" rx="159" ry="167" fill={`url(#${id}-glow)`} />
				<g className={styles.connectors}>
					<path
						className={styles.route}
						d="M123 137V94a18 18 0 0 1 18-18h59M177 215h55a18 18 0 0 1 18 18v47M84 248v61a20 20 0 0 0 20 20h80"
					/>
					<circle cx="123" cy="95" r="4" />
					<circle cx="250" cy="252" r="4" />
					<circle cx="129" cy="329" r="3" />
				</g>
				<g className={styles.smallNode} filter={`url(#${id}-shadow)`}>
					<g transform="rotate(11 233 100)">
						<rect
							x="181"
							y="37"
							width="104"
							height="126"
							rx="24"
							fill={`url(#${id}-navy)`}
							stroke={`url(#${id}-edge)`}
						/>
						<g className={styles.glyph}>
							<path d="M217 65h23l10 10v39l-7-4-7 4-7-4-7 4-7-4V67a2 2 0 0 1 2-2Z" />
							<path d="M239 65v11h11M224 85h17M224 94h17M224 103h10" />
						</g>
						<text x="233" y="139" textAnchor="middle" className={styles.smallLabel}>
							INVOICES
						</text>
					</g>
				</g>
				<g className={styles.mainNode} filter={`url(#${id}-shadow)`}>
					<g transform="rotate(-9 132 201)">
						<rect
							x="40"
							y="118"
							width="184"
							height="166"
							rx="31"
							fill={`url(#${id}-blue)`}
							stroke={`url(#${id}-edge)`}
							strokeWidth="1.2"
						/>
						<rect
							x="52"
							y="130"
							width="160"
							height="142"
							rx="23"
							stroke="#fff"
							strokeOpacity="0.09"
						/>
						<g className={`${styles.glyph} ${styles.mainGlyph}`}>
							<rect x="92" y="153" width="80" height="52" rx="7" />
							<path d="M117 205v16m30-16v16M106 222h52M104 167h20M104 178h12" />
							<path d="m144 170 8 8 13-15" />
						</g>
						<text x="64" y="256" className={styles.largeLabel}>
							POS
						</text>
						<circle cx="197" cy="250" r="4" fill="var(--brand-gold)" />
					</g>
				</g>
				<g className={styles.accentNode} filter={`url(#${id}-shadow)`}>
					<g transform="rotate(9 238 298)">
						<rect
							x="192"
							y="261"
							width="92"
							height="75"
							rx="21"
							fill={`url(#${id}-navy)`}
							stroke={`url(#${id}-edge)`}
						/>
						<g className={`${styles.glyph} ${styles.goldGlyph}`}>
							<ellipse cx="233" cy="286" rx="14" ry="6" />
							<path d="M219 286v9c0 3 6 6 14 6 4 0 8-.8 11-2M219 295v9c0 3 6 6 14 6" />
							<path d="M245 294c7 0 12 3 12 6s-5 6-12 6-12-3-12-6 5-6 12-6Zm-12 6v8c0 3 5 6 12 6s12-3 12-6v-8" />
						</g>
					</g>
				</g>
				<g className={styles.caption}>
					<circle cx="57" cy="338" r="3" fill="var(--primary)" />
					<text x="68" y="342">
						Sales &amp; collections
					</text>
				</g>
			</svg>
		</div>
	)
}

/** Ledger and form nodes connect accounting books with BIR form preparation. */
export function BooksHeroArt() {
	const id = useId()
	return (
		<div className={styles.art}>
			<svg className={styles.graphic} viewBox="0 0 320 390" fill="none" aria-hidden="true">
				<ArtDefinitions id={id} />
				<ellipse cx="169" cy="205" rx="153" ry="167" fill={`url(#${id}-glow)`} />
				<g className={styles.connectors}>
					<path
						className={styles.route}
						d="M160 114V74a18 18 0 0 0-18-18H85M192 223v83a18 18 0 0 1-18 18h-49M238 178h30a17 17 0 0 1 17 17v92"
					/>
					<circle cx="118" cy="56" r="3" />
					<circle cx="192" cy="287" r="4" />
					<circle cx="285" cy="232" r="3" />
				</g>
				<g className={styles.accentNode}>
					<rect
						x="46"
						y="32"
						width="47"
						height="47"
						rx="16"
						className={styles.outlineTile}
						transform="rotate(-11 69 55)"
					/>
					<g className={`${styles.glyph} ${styles.goldGlyph}`}>
						<path d="M60 55h18M69 46v18" />
					</g>
				</g>
				<g className={styles.mainNode} filter={`url(#${id}-shadow)`}>
					<g transform="rotate(9 181 165)">
						<rect
							x="90"
							y="80"
							width="184"
							height="173"
							rx="31"
							fill={`url(#${id}-blue)`}
							stroke={`url(#${id}-edge)`}
							strokeWidth="1.2"
						/>
						<rect
							x="102"
							y="92"
							width="160"
							height="149"
							rx="23"
							stroke="#fff"
							strokeOpacity="0.09"
						/>
						<g className={`${styles.glyph} ${styles.mainGlyph}`}>
							<path d="M161 111h31l17 17v62h-55v-72a7 7 0 0 1 7-7Z" />
							<path d="M192 111v17h17M166 145h31M166 157h31M166 169h19" />
							<path d="M145 134v62a7 7 0 0 0 7 7h44" strokeOpacity="0.45" />
						</g>
						<text x="113" y="230" className={styles.largeLabel}>
							BIR FORMS
						</text>
					</g>
				</g>
				<g className={styles.smallNode} filter={`url(#${id}-shadow)`}>
					<g transform="rotate(-10 89 269)">
						<rect
							x="24"
							y="218"
							width="132"
							height="106"
							rx="25"
							fill={`url(#${id}-navy)`}
							stroke={`url(#${id}-edge)`}
						/>
						<g className={styles.glyph}>
							<path d="M60 238h22c5 0 8 2 8 5 0-3 3-5 8-5h22v43H98c-5 0-8 2-8 5 0-3-3-5-8-5H60v-43Z" />
							<path d="M90 243v43M69 249h12M69 258h12M69 267h12M99 249h12M99 258h12M99 267h12" />
						</g>
						<text x="90" y="306" textAnchor="middle" className={styles.smallLabel}>
							BOOKS
						</text>
					</g>
				</g>
				<g className={styles.caption}>
					<circle cx="119" cy="358" r="3" fill="var(--primary)" />
					<text x="130" y="362">
						Prepare. Review. Export.
					</text>
				</g>
			</svg>
		</div>
	)
}
