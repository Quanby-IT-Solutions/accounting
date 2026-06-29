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
			<div className="bg-card overflow-hidden border shadow-2xl">
				<div className="grid min-h-[520px] lg:grid-cols-[1fr_1fr]">
					<section className="bg-card relative flex items-center justify-center px-7 py-14 sm:px-10">
						<div className="text-card-foreground absolute top-6 left-6 flex items-center gap-2 text-xs font-bold">
							<Image
								src="/qaccounting.png"
								alt=""
								width={20}
								height={20}
								className="rounded-md object-contain"
								priority
							/>
							<span>Quanby</span>
						</div>
						<LoginForm className="w-full max-w-sm" />
					</section>
					<LoginVisualPanel />
				</div>
			</div>
		</div>
	)
}
