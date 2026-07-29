export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return <div className="min-h-svh bg-[var(--auth-background)]">{children}</div>
}
