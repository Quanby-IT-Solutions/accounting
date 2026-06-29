export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return (
		<div className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_18%_18%,rgba(204,8,128,0.10),transparent_28%),radial-gradient(circle_at_82%_18%,rgba(0,22,122,0.10),transparent_30%),linear-gradient(135deg,#ffffff_0%,#f8f9fd_54%,#fff7fc_100%)] px-4 py-10">
			<div className="relative z-10 flex w-full items-center justify-center">{children}</div>
		</div>
	)
}
