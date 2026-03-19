"use client";

import Link from "next/link";
import Image from "next/image";

export function Footer() {
  const scrollTo = (id: string) => {
    if (typeof window !== "undefined") {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <footer className="bg-foreground text-background/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-3 mb-4">
              <div className="relative w-8 h-8 shrink-0">
                <Image
                  src="/pcic.png"
                  alt="PCIC Logo"
                  fill
                  className="object-contain"
                />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-bold text-sm tracking-tight text-background">
                  PCIC
                </span>
                <span className="text-[10px] text-background/50 tracking-wide">
                  Inventory Management
                </span>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-background/60">
              Property and Supply Management System — a centralized platform by
              the Philippine Crop Insurance Corporation.
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-background mb-4 text-sm uppercase tracking-wider">
              Quick Links
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  onClick={() => scrollTo("features")}
                  className="hover:text-primary transition-colors"
                >
                  Features
                </button>
              </li>
              <li>
                <button
                  onClick={() => scrollTo("reports")}
                  className="hover:text-primary transition-colors"
                >
                  Reports
                </button>
              </li>
              <li>
                <Link
                  href="/auth/login"
                  className="hover:text-primary transition-colors"
                >
                  Sign In
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-background mb-4 text-sm uppercase tracking-wider">
              Compliance
            </h4>
            <ul className="space-y-2 text-sm text-background/60">
              <li>COA Circular 2022-004</li>
              <li>GAM Volume II</li>
              <li>Government Accounting Manual</li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-background mb-4 text-sm uppercase tracking-wider">
              PCIC
            </h4>
            <p className="text-sm text-background/60 leading-relaxed">
              Philippine Crop Insurance Corporation
              <br />
              Insuring Filipino Farmers & Fisherfolk
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-background/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-background/40">
          <span>© {new Date().getFullYear()} PCIC. All rights reserved.</span>
          <span>PSMS v1.0.0</span>
        </div>
      </div>
    </footer>
  );
}