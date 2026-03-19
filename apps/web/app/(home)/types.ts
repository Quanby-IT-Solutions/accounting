import type { IconSvgElement } from "@hugeicons/react"

export interface LandingHero {
  badge: string
  title: string
  titleHighlight: string
  subtitle: string
  ctaPrimary: string
  ctaSecondary: string
  floatingBadge: string
}

export interface LandingFeature {
  icon: IconSvgElement
  title: string
  desc: string
}

export interface LandingStep {
  num: string
  icon: IconSvgElement
  title: string
  desc: string
}