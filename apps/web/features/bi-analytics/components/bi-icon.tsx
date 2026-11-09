import type { CSSProperties } from "react"

const paths = {
	add: "M12 5v14M5 12h14",
	refresh: "M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.6-2L20 8M4 16l2.3 3A7 7 0 0 0 18 17",
	chart: "M4 20V10m7 10V4m7 16v-7M2 22h20",
	settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
	expand: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
	collapse: "M3 8h5V3m13 5h-5V3M8 21v-5H3m13 5v-5h5",
	print: "M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6zM17 11h1",
	download: "M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5",
	arrow: "m8 5 7 7-7 7",
	check: "m5 12 4 4L19 6",
	info: "M12 10v7m0-10v.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
} as const

export function BiIcon({
	name,
	className,
	style,
}: {
	name: keyof typeof paths | "grip" | "more"
	className?: string
	style?: CSSProperties
}) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			style={style}
		>
			{name === "grip" ? (
				[7, 12, 17].flatMap(y =>
					[9, 15].map(x => <circle key={`${x}:${y}`} cx={x} cy={y} r=".8" />)
				)
			) : name === "more" ? (
				[5, 12, 19].map(x => <circle key={x} cx={x} cy="12" r="1" />)
			) : (
				<path d={paths[name]} />
			)}
		</svg>
	)
}
