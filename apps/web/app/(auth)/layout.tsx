export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return (
		<div className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-4 py-10">
			<div className="absolute inset-0 bg-grid-pattern opacity-[0.06] dark:opacity-[0.1]" />
			<div className="absolute top-[-12rem] left-[-8rem] h-96 w-96 rounded-full bg-orange-500/10 blur-3xl" />
			<div className="absolute right-[-10rem] bottom-[-14rem] h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-3xl" />
			<div className="relative z-10 flex w-full max-w-5xl flex-col items-center gap-6">
				{children}
			</div>
		</div>
	)
}
