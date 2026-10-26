import { useId, type CSSProperties, type ReactNode } from "react"

import styles from "./capability-artwork.module.css"

export type CapabilityArtworkKind =
	"records" | "payments" | "books" | "statements" | "setup" | "team"

function Paper({
	x,
	y,
	width,
	height,
	dark = false,
}: {
	x: number
	y: number
	width: number
	height: number
	dark?: boolean
}) {
	return (
		<g>
			<rect className={styles.paperEdge} x={x} y={y + 4} width={width} height={height} rx="6" />
			<rect
				className={dark ? styles.navyPaper : styles.paper}
				x={x}
				y={y}
				width={width}
				height={height}
				rx="6"
			/>
			<path className={styles.paperHighlight} d={`M${x + 7} ${y + 1}h${width - 14}`} />
		</g>
	)
}

function Lines({
	x,
	y,
	width,
	count = 3,
	gap = 13,
}: {
	x: number
	y: number
	width: number
	count?: number
	gap?: number
}) {
	return (
		<g className={styles.rule}>
			{Array.from({ length: count }, (_, index) => (
				<path key={index} d={`M${x} ${y + index * gap}h${width}`} />
			))}
		</g>
	)
}

function DocumentHeading({ x, y, children }: { x: number; y: number; children: ReactNode }) {
	return (
		<>
			<path className={styles.accent} d={`M${x} ${y - 17}h19`} />
			<text className={styles.title} x={x} y={y}>
				{children}
			</text>
		</>
	)
}

function RecordsArtwork() {
	return (
		<>
			<g className={styles.rearLayer} transform="rotate(7 324 127)">
				<Paper x={250} y={31} width={153} height={193} />
				<DocumentHeading x={268} y={75}>
					Purchase invoice
				</DocumentHeading>
				<text className={styles.micro} x={268} y={96}>
					SUPPLIER DETAILS
				</text>
				<Lines x={268} y={108} width={116} count={2} />
				<path className={styles.rule} d="M268 143h116m-116 24h116m-116 24h116m-42-48v48" />
				<path className={styles.accent} d="M341 208h43" />
			</g>
			<g className={styles.frontLayer} transform="rotate(-5 188 137)">
				<Paper x={79} y={43} width={208} height={187} dark />
				<g className={styles.onNavy}>
					<DocumentHeading x={101} y={87}>
						Sales invoice
					</DocumentHeading>
					<text className={styles.micro} x={101} y={109}>
						CUSTOMER DETAILS
					</text>
					<Lines x={101} y={121} width={162} count={2} />
					<path className={styles.rule} d="M101 153h162m-162 24h162m-162 24h162m-45-48v48" />
					<path className={styles.detailLine} d="M111 165h70m55 0h17m-142 24h48m77 0h17" />
				</g>
			</g>
		</>
	)
}

function PaymentsArtwork() {
	return (
		<>
			<path
				className={styles.orbit}
				d="M77 133c0-65 59-98 148-92s157 41 162 94-48 92-148 87S77 188 77 133Z"
			/>
			<g className={styles.rearLayer} transform="rotate(5 333 129)">
				<Paper x={277} y={43} width={132} height={177} />
				<DocumentHeading x={294} y={84}>
					Payment record
				</DocumentHeading>
				<text className={styles.micro} x={294} y={107}>
					REFERENCE
				</text>
				<Lines x={294} y={120} width={96} count={3} gap={14} />
				<path className={styles.rule} d="M294 176h96m-96 22h59" />
			</g>
			<g className={styles.frontLayer} transform="rotate(-4 151 139)">
				<Paper x={72} y={67} width={151} height={153} />
				<DocumentHeading x={91} y={108}>
					Invoice
				</DocumentHeading>
				<Lines x={91} y={126} width={110} count={3} />
				<path className={styles.rule} d="M91 176h110" />
				<text className={styles.micro} x={91} y={197}>
					PAYMENT REFERENCE
				</text>
			</g>
			<g className={styles.linkLayer}>
				<path className={styles.connector} d="M204 151h70m-6-5 6 5-6 5" />
				<circle className={styles.linkGlow} cx="240" cy="151" r="32" />
				<circle className={styles.linkBadge} cx="240" cy="151" r="23" />
				<path
					className={styles.linkIcon}
					d="m237 146-3 3a5 5 0 0 0 7 7l3-3m-1-7 3-3a5 5 0 0 0-7-7l-3 3m0 14 8-8"
				/>
			</g>
		</>
	)
}

function BooksArtwork() {
	return (
		<>
			<g className={styles.rearLayer} transform="rotate(4 250 145)">
				<rect className={styles.bookCover} x="79" y="55" width="326" height="167" rx="8" />
				<path className={styles.bookSpine} d="M240 57v162" />
			</g>
			<g className={styles.frontLayer} transform="rotate(-4 240 137)">
				<Paper x={74} y={44} width={332} height={174} />
				<path className={styles.fold} d="M240 45v172" />
				<DocumentHeading x={94} y={85}>
					General ledger
				</DocumentHeading>
				<text className={styles.micro} x={94} y={109}>
					ACCOUNT
				</text>
				<text className={styles.micro} x={272} y={109}>
					DEBIT
				</text>
				<text className={styles.micro} x={343} y={109}>
					CREDIT
				</text>
				<path
					className={styles.rule}
					d="M91 119h298m-298 25h298m-298 25h298m-298 25h298M259 119v75m65-75v75"
				/>
				<path
					className={styles.detailLine}
					d="M97 132h78m101 0h25m41 0h25M97 157h105m74 0h25m41 0h25M97 182h65m114 0h25m41 0h25"
				/>
				<rect className={styles.bookTab} x="405" y="84" width="13" height="35" rx="2" />
				<rect className={styles.bookTabSoft} x="405" y="126" width="13" height="35" rx="2" />
			</g>
		</>
	)
}

function StatementsArtwork() {
	return (
		<>
			<g className={styles.rearLayer} transform="rotate(-11 147 143)">
				<Paper x={84} y={47} width={136} height={179} />
				<DocumentHeading x={101} y={86}>
					Income statement
				</DocumentHeading>
				<Lines x={101} y={111} width={102} count={5} gap={18} />
			</g>
			<g className={styles.rearLayer} transform="rotate(10 337 141)">
				<Paper x={267} y={48} width={136} height={178} />
				<DocumentHeading x={284} y={88}>
					Cash flow
				</DocumentHeading>
				<Lines x={284} y={113} width={102} count={5} gap={18} />
			</g>
			<g className={styles.frontLayer}>
				<Paper x={164} y={28} width={155} height={204} />
				<path className={styles.reportBand} d="M171 29h141" />
				<DocumentHeading x={184} y={74}>
					Balance sheet
				</DocumentHeading>
				<text className={styles.micro} x={184} y={99}>
					ASSETS
				</text>
				<Lines x={184} y={111} width={115} count={2} />
				<text className={styles.micro} x={184} y={151}>
					LIABILITIES
				</text>
				<Lines x={184} y={163} width={115} count={2} />
				<text className={styles.micro} x={184} y={202}>
					EQUITY
				</text>
				<path className={styles.accent} d="M184 214h115" />
			</g>
		</>
	)
}

function SetupArtwork() {
	return (
		<>
			<path
				className={styles.orbit}
				d="M58 173c-7-61 50-115 143-123s190 29 214 88-39 100-135 93S65 232 58 173Z"
			/>
			<g className={styles.rearLayer} transform="rotate(-5 155 140)">
				<Paper x={80} y={43} width={165} height={183} dark />
				<g className={styles.onNavy}>
					<DocumentHeading x={100} y={85}>
						Chart of accounts
					</DocumentHeading>
					<text className={styles.micro} x={100} y={110}>
						COMPANY RECORDS
					</text>
					<Lines x={100} y={128} width={124} count={5} gap={15} />
					<path className={styles.detailLine} d="M110 130v57m0-42h16m-16 15h16m-16 15h16" />
				</g>
			</g>
			<g className={styles.frontLayer}>
				<path className={styles.connector} d="M238 132h30m0-55v110m0-110h20m-20 55h20m-20 55h20" />
				{["Assets", "Liabilities", "Equity"].map((label, index) => (
					<g key={label}>
						<Paper x={289} y={56 + index * 55} width={112} height={42} />
						<path className={styles.accent} d={`M303 ${77 + index * 55}h9`} />
						<text className={styles.nodeLabel} x={321} y={81 + index * 55}>
							{label}
						</text>
					</g>
				))}
			</g>
		</>
	)
}

function TeamArtwork() {
	return (
		<>
			<path
				className={styles.orbit}
				d="M73 126c0-52 62-91 151-90s160 36 169 92-59 99-150 98S73 182 73 126Z"
			/>
			<g className={styles.frontLayer} transform="rotate(3 291 133)">
				<Paper x={155} y={29} width={251} height={201} />
				<DocumentHeading x={178} y={71}>
					Recorded activity
				</DocumentHeading>
				<text className={styles.micro} x={178} y={99}>
					ACTOR
				</text>
				<text className={styles.micro} x={266} y={99}>
					TIME
				</text>
				<text className={styles.micro} x={327} y={99}>
					SOURCE
				</text>
				<path className={styles.rule} d="M177 111h206m-206 33h206m-206 33h206m-206 33h206" />
				<path
					className={styles.detailLine}
					d="M178 128h57m31 0h31m30 0h49M178 161h43m45 0h31m30 0h49M178 194h57m31 0h31m30 0h49"
				/>
			</g>
			<g className={styles.rearLayer} transform="rotate(-5 117 151)">
				<Paper x={69} y={80} width={98} height={132} dark />
				<circle className={styles.avatarRing} cx="118" cy="120" r="22" />
				<path
					className={styles.person}
					d="M105 133c0-7 5-11 13-11s13 4 13 11m-13-15a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z"
				/>
				<g className={styles.onNavy}>
					<text className={styles.micro} x={88} y={160}>
						TEAM ACCESS
					</text>
					<Lines x={88} y={176} width={60} count={2} gap={12} />
				</g>
			</g>
			<path className={styles.connector} d="M145 177h39m-6-5 6 5-6 5" />
		</>
	)
}

const illustrations = {
	records: RecordsArtwork,
	payments: PaymentsArtwork,
	books: BooksArtwork,
	statements: StatementsArtwork,
	setup: SetupArtwork,
	team: TeamArtwork,
}

export function CapabilityArtwork({ kind }: { kind: CapabilityArtworkKind }) {
	const id = useId().replaceAll(":", "")
	const paperId = `${id}-paper`
	const navyId = `${id}-navy`
	const edgeId = `${id}-edge`
	const shadowId = `${id}-shadow`
	const Illustration = illustrations[kind]
	const materialStyle = {
		"--cap-paper-fill": `url(#${paperId})`,
		"--cap-navy-fill": `url(#${navyId})`,
		"--cap-edge-fill": `url(#${edgeId})`,
		"--cap-paper-shadow": `url(#${shadowId})`,
	} as CSSProperties

	return (
		<div className={styles.artwork} aria-hidden="true" style={materialStyle}>
			<svg className={styles.canvas} viewBox="0 0 480 260" fill="none" focusable="false">
				<defs>
					<linearGradient id={paperId} x1="0.1" y1="0" x2="0.8" y2="1">
						<stop offset="0" stopColor="var(--cap-paper-light)" />
						<stop offset="0.56" stopColor="var(--cap-paper-mid)" />
						<stop offset="1" stopColor="var(--cap-paper-low)" />
					</linearGradient>
					<linearGradient id={navyId} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor="var(--brand-navy)" />
						<stop offset="1" stopColor="color-mix(in oklch, var(--brand-navy) 76%, #061222)" />
					</linearGradient>
					<linearGradient id={edgeId} x1="0" y1="0" x2="0.8" y2="1">
						<stop offset="0" stopColor="var(--cap-edge-light)" />
						<stop offset="1" stopColor="var(--cap-line)" />
					</linearGradient>
					<filter
						id={shadowId}
						x="-25%"
						y="-25%"
						width="160%"
						height="170%"
						colorInterpolationFilters="sRGB"
					>
						<feDropShadow
							dx="0"
							dy="2"
							stdDeviation="1.5"
							floodColor="#07162c"
							floodOpacity="0.06"
						/>
						<feDropShadow
							dx="0"
							dy="12"
							stdDeviation="12"
							floodColor="#07162c"
							floodOpacity="0.1"
						/>
					</filter>
				</defs>
				<ellipse className={styles.ground} cx="242" cy="229" rx="160" ry="12" />
				<g className={styles.scene}>
					<Illustration />
				</g>
			</svg>
		</div>
	)
}
