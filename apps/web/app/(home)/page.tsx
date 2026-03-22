import {
  LANDING_HERO,
  LANDING_FEATURES,
  LANDING_REPORTS,
  LANDING_STEPS,
} from "./landing-content";
import { Navbar } from "./components/Navbar";
import { LandingHero } from "./components/LandingHero";
import { LandingFeatures } from "./components/LandingFeatures";
import { ReportsShowcase } from "./components/ReportsShowcase";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { CTABanner } from "./components/CTABanner";
import { Footer } from "./components/Footer";
import { getSession } from "@/services/better-auth/auth-server";
import { redirect } from "next/navigation";

export default async function Home() {
  const session = await getSession();

  if (session) {
    redirect("/dashboard");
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
  );
}
