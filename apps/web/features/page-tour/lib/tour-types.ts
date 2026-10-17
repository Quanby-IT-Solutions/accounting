export type TourTarget =
	| { kind: "heading"; name?: string }
	| { kind: "button"; name: string }
	| { kind: "link"; name: string }
	| { kind: "field"; name: string }
	| { kind: "selector"; selector: string }
	| { kind: "records" }
	| { kind: "tabs" }
	| { kind: "filters" }
	| { kind: "content" }
	| { kind: "navigation" }
	| { kind: "connection" }

export type PageTourStep = {
	id: string
	title: string
	content: string
	bullets?: string[]
	target?: TourTarget
}

export type PageTourDefinition = {
	id: string
	title: string
	description: string
	steps: PageTourStep[]
}
