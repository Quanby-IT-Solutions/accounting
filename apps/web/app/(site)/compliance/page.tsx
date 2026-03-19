import Link from "next/link"
import { Button } from "@/core/components/ui/button"


export default function UnderDevelopmentPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 text-center relative overflow-hidden">

      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.5' stroke-opacity='0.07'/%3E%3C/svg%3E")`,
          maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
        }}
      />

      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse at center, color-mix(in srgb, rgb(47,198,125) 8%, transparent), transparent 65%)",
        }}
      />

      <div className="relative space-y-6 max-w-md">
        <div className="flex justify-center mb-2">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-primary"
            >
              <path d="M12 2L2 7l10 5 10-5-10-5z" />
              <path d="M2 17l10 5 10-5" />
              <path d="M2 12l10 5 10-5" />
            </svg>
          </div>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 text-primary px-4 py-1.5 text-xs font-medium">
          🚧 Coming Soon
        </span>

        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">
          Under Development
        </h1>

        <p className="text-muted-foreground leading-relaxed">
          This section is currently being built. Check back soon — we&apos;re
          working hard to bring this feature to the PSMS platform.
        </p>

        <div className="flex flex-wrap gap-3 justify-center pt-2">
          <Link href="/">
            <Button size="lg" className="rounded-full px-8">
              Back to Home
            </Button>
          </Link>
          <Link href="/auth/login">
            <Button variant="outline" size="lg" className="rounded-full px-8">
              Sign In
            </Button>
          </Link>
        </div>

        <p className="text-xs text-muted-foreground/60 pt-2">
          PSMS · Philippine Crop Insurance Corporation
        </p>
      </div>
    </main>
  )
}