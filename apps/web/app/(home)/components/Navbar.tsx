"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { motion, useScroll } from "framer-motion"
import { Button } from "@/core/components/ui/button"

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const { scrollY } = useScroll()

  useEffect(() => {
    const unsubscribe = scrollY.on("change", (y) => {
      setScrolled(y > 20)
    })
    return unsubscribe
  }, [scrollY])

  return (
    <motion.header
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled
          ? "bg-background/80 backdrop-blur-md border-b border-border/60"
          : "bg-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Logo + wordmark */}
          <Link href="/" className="flex items-center gap-2.5 group">
            <motion.div
              whileHover={{ scale: 1.05 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative w-8 h-8 shrink-0"
            >
              <Image
                src="/quanby.png"
                alt="Quanby Logo"
                fill
                className="object-contain"
                priority
              />
            </motion.div>
            <div className="flex flex-col leading-tight">
              <span className="font-bold text-sm tracking-tight text-foreground">
                Quanby
              </span>
              <span className="text-[10px] text-muted-foreground tracking-wide">
                POS + Accounting
              </span>
            </div>
          </Link>

          {/* Nav links */}
          <nav className="hidden md:flex items-center gap-6">
            {[
              { label: "Features",     id: "features" },
              { label: "Reports",      id: "reports" },
              { label: "How It Works", id: "how-it-works" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() =>
                  document
                    .getElementById(item.id)
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Sign In */}
          <Link href="/login">
            <Button
              size="sm"
              variant={scrolled ? "default" : "outline"}
              className="rounded-full px-5 transition-all duration-300"
            >
              Sign In
            </Button>
          </Link>

        </div>
      </div>
    </motion.header>
  )
}
