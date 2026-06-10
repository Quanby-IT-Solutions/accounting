import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"

import { CTABanner } from "./components/CTABanner"
import { Footer } from "./components/Footer"
import { HowItWorksSection } from "./components/HowItWorksSection"
import { LandingFeatures } from "./components/LandingFeatures"
import { LandingHero } from "./components/LandingHero"
import { Navbar } from "./components/Navbar"
import { ReportsShowcase } from "./components/ReportsShowcase"
import { LANDING_FEATURES, LANDING_HERO, LANDING_REPORTS, LANDING_STEPS } from "./landing-content"

export default async function Home() {
	const session = await getSession()

	if (session) {
		redirect("/dashboard")
	}

	return (
		<>
			<Navbar />
			<main>
				<LandingHero hero={LANDING_HERO} />
				<LandingFeatures features={LANDING_FEATURES} />
				<ReportsShowcase reports={LANDING_REPORTS} />
				<HowItWorksSection steps={LANDING_STEPS} />
				<CTABanner />
				<Footer />
			</main>
		</>
	)
}
