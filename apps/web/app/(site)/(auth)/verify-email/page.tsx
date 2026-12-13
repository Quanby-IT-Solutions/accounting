import { redirect } from "next/navigation"

export default function VerifyEmailPage() {
	redirect("/login?redirect=%2Fonboarding")
}
