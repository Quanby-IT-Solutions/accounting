import { Card, CardContent, CardHeader } from "@/core/components/ui/card"
import { Skeleton } from "@/core/components/ui/skeleton"
import { cn } from "@/core/lib/utils"
import loginStyles from "@/features/auth/login/components/login-form.module.css"

import { AuthPageShell } from "./auth-page-shell"
import styles from "./auth-page-shell.module.css"

export function AuthPageSkeleton({ mode = "login" }: { mode?: "login" | "register" }) {
	const label = mode === "register" ? "Loading registration" : "Loading sign in"
	const formStyles = mode === "login" ? loginStyles : styles
	return (
		<>
			<span className="sr-only" role="status">
				{label}
			</span>
			<div aria-busy="true" data-loading-layout={`auth-${mode}`}>
				<AuthPageShell
					label={label}
					mode={mode}
					artwork={
						<div
							className={cn(styles.heroStage, "grid w-full place-items-center")}
							aria-hidden="true"
						>
							<Skeleton className="aspect-square w-[var(--plate-size)] max-w-full rounded-[26%]" />
						</div>
					}
				>
					<div className={formStyles.form} aria-hidden="true">
						<div className={formStyles.formHeader}>
							<Skeleton className="h-9 w-4/5 max-w-full" />
							<Skeleton className="mt-3 h-4 w-full" />
						</div>
						{mode === "login" ? <Skeleton className="mb-6 h-12 w-full rounded-xl" /> : null}
						<div className="space-y-5">
							{Array.from({ length: mode === "register" ? 3 : 2 }, (_, index) => (
								<div key={index} className="space-y-2">
									<div className="flex justify-between gap-4">
										<Skeleton className="h-3 w-24" />
										{mode === "login" && index === 1 ? <Skeleton className="h-3 w-24" /> : null}
									</div>
									<Skeleton
										className={cn(
											"h-[3.125rem] w-full",
											mode === "login" ? "rounded-xl" : "rounded-full"
										)}
									/>
								</div>
							))}
							{mode === "register" ? <Skeleton className="h-3 w-44" /> : null}
							<Skeleton
								className={cn(
									"h-[3.125rem] w-full",
									mode === "login" ? "rounded-xl" : "rounded-full"
								)}
							/>
						</div>
						<Skeleton className="mx-auto mt-6 h-4 w-4/5" />
						<Skeleton className="mx-auto mt-5 h-3 w-3/4" />
					</div>
				</AuthPageShell>
			</div>
		</>
	)
}

export function PasswordPageSkeleton({ forced = false }: { forced?: boolean }) {
	return (
		<>
			<span className="sr-only" role="status">
				Loading password form
			</span>
			<div
				className={forced ? "w-full max-w-lg" : "w-full max-w-sm md:max-w-md"}
				aria-busy="true"
				data-loading-layout={forced ? "password-change" : "password-reset"}
			>
				<Card
					className="border-border/70 bg-card/80 w-full shadow-2xl backdrop-blur-2xl"
					aria-hidden="true"
				>
					<CardHeader className="space-y-3">
						<Skeleton className="h-5 w-52 max-w-full" />
						<Skeleton className="h-4 w-full" />
					</CardHeader>
					<CardContent className="space-y-4">
						{forced ? <Skeleton className="h-20 w-full rounded-lg" /> : null}
						{Array.from({ length: 3 }, (_, index) => (
							<div key={index} className="space-y-2">
								<Skeleton className="h-4 w-28" />
								<Skeleton className="h-8 w-full rounded-lg" />
							</div>
						))}
						<div className="flex flex-wrap gap-2">
							<Skeleton className="h-8 w-36" />
							<Skeleton className="h-8 w-24" />
						</div>
					</CardContent>
				</Card>
			</div>
		</>
	)
}

export function SessionPageSkeleton() {
	return (
		<>
			<span className="sr-only" role="status">
				Loading session details
			</span>
			<Card aria-busy="true" data-loading-layout="session">
				<CardHeader>
					<Skeleton className="h-5 w-20" />
				</CardHeader>
				<CardContent className="grid grid-cols-2 gap-4" aria-hidden="true">
					{[0, 1].map(index => (
						<div key={index} className="space-y-3">
							<Skeleton className="h-4 w-28 max-w-full" />
							<Skeleton className="h-32 w-full" />
						</div>
					))}
				</CardContent>
			</Card>
		</>
	)
}
