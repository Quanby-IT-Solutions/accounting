import Image from "next/image"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { LoginForm } from "@/features/auth/login/components/login-form"
import { LoginVisualPanel } from "@/features/auth/login/components/login-visual-panel"

export default async function LoginPage() {
	const session = await getSession()
	const isLoggedIn = !!session

	if (isLoggedIn) redirect("/dashboard")

	return (
		<div className="mx-auto w-full max-w-[980px]">
			<div className="overflow-hidden border border-[#204888]/10 bg-white shadow-[0_24px_80px_rgba(32,72,136,0.16)]">
				<div className="grid min-h-[520px] lg:grid-cols-[1fr_1fr]">
					<section className="relative flex items-center justify-center bg-white px-7 py-14 sm:px-10">
						<div className="absolute top-6 left-6 flex items-center gap-2 text-xs font-bold text-[#204888]">
							<Image
								src="/QAS.jpeg"
								alt="QAS accounting logo"
								width={28}
								height={28}
								className="rounded-lg bg-white object-contain ring-1 ring-[#204888]/15"
								priority
							/>
							<span>QAcctg</span>
						</div>
						<LoginForm className="w-full max-w-sm" />
					</section>
					<LoginVisualPanel />
				</div>
			</div>
		</div>
	)
}
