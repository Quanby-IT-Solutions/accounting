export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return (
		<div className="bg-background relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-4 py-10">
			<div className="relative z-10 flex w-full items-center justify-center">{children}</div>
		</div>
	)
}
