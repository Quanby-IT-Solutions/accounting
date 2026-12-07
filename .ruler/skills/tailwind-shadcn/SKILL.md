---
name: tailwind-shadcn
description: Tailwind CSS v4 and shadcn/ui component patterns for accounting's apps/web. Use when styling components, adding shadcn UI components, configuring themes, or working with apps/web/ styling. Triggers on tasks involving CSS, classNames, dark mode, component library, Toaster, ThemeProvider, or responsive design.
frameworks:
  - tailwindcss
  - shadcn-ui
languages:
  - typescript
  - tsx
  - css
category: frontend
updated: 2026-12-07
---

# Tailwind CSS v4 + shadcn/ui Skill

## Quick Reference

**When to Use**: Styling components, adding shadcn UI elements, configuring themes, or any CSS work in `apps/web/`

**Scope**: Only applies to `apps/web/` — the backend and OCR worker do not use Tailwind

**Versions**: Tailwind CSS 4.3 (`catalog:`, PostCSS plugin `@tailwindcss/postcss`), shadcn/ui with `apps/web/components.json`

**Style**: `components.json` sets `"style": "base-nova"`, `"baseColor": "zinc"` — components are built on **`@base-ui/react`**, not Radix. Do not assume Radix primitives/props. `core/styles/globals.css` starts with `@import "tailwindcss";` and defines the theme in `:root` / `.dark` variables plus `@theme inline`, including accounting's brand (`--brand-navy`, `--brand-red`, `--brand-gold`), workspace surfaces (`--workspace-*`) and type scale (`--type-*`).

> Accounting: no UI changes (copy, colours, layout, error pages) in a template port without product sign-off (PRD non-goals, D20, D21). Some existing components use CSS modules (`*.module.css`, for example `workspace-shell.module.css`); keep them, don't convert them.

## Setup

### PostCSS Config

```javascript
// apps/web/postcss.config.mjs
const config = {
	plugins: {
		"@tailwindcss/postcss": {},
	},
}

export default config
```

### Global Styles Import

```tsx
// apps/web/app/layout.tsx
import "@/core/styles/globals.css"
```

### Theme Provider

```tsx
// Uses next-themes for dark mode
import { ThemeProvider } from "@/core/context/theme-provider"

<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
  {children}
</ThemeProvider>
```

## Component Locations

| Type | Location | Import |
|------|----------|--------|
| shadcn base | `core/components/ui/` | `@/core/components/ui/button` |
| Shared components | `core/components/` | `@/core/components/page-header` |
| Feature components | `features/[name]/components/` | `@/features/dashboard/components/invoice-dashboard` |

### Adding a shadcn Component

```bash
cd apps/web
pnpm dlx shadcn@latest add accordion   # Adds core/components/ui/accordion.tsx (not present yet)
```

Run it from `apps/web/`. Components are configured via `apps/web/components.json` (aliases `@/core/components`, `@/core/components/ui`, `@/core/lib/utils`, `@/core/hooks`). Adding a component is a dependency and UI change: do it only when the ticket asks, and never overwrite an existing `core/components/ui/*` file, several are customised.

## Tailwind Utility Rules

### Use `size-*` for Square Dimensions

```tsx
// ✅ GOOD — equal width and height
<div className="size-4" />
<div className="size-6" />
<Avatar className="size-10" />
<Loader className="size-4" />

// ❌ BAD — redundant when equal
<div className="w-4 h-4" />
<div className="w-6 h-6" />
```

> Accounting: apply this to lines you write or edit. Some existing components still use `h-4 w-4`; don't sweep them (no forced churn, `.ruler/tailwind.md`).

Only use separate `w-*` and `h-*` when dimensions differ:

```tsx
// ✅ GOOD — different dimensions
<div className="w-full h-screen" />
<div className="w-64 h-48" />
```

### Responsive `size-*`

```tsx
// ✅ GOOD
<div className="size-4 md:size-6 lg:size-8" />

// ❌ BAD
<div className="w-4 h-4 md:w-6 md:h-6 lg:w-8 lg:h-8" />
```

## Common shadcn/ui Patterns

### Card with Header and Content

```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Button } from "@/core/components/ui/button"

export function InvoiceTotalCard({ label, amount, onOpen }: { label: string; amount: string; onOpen: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{label}</CardTitle>
      </CardHeader>
      <CardContent>
        {/* amount is a decimal string from the API; display it, never parse it for totals (P05) */}
        <p className="text-2xl font-semibold tabular-nums">{amount}</p>
        <Button onClick={onOpen}>View invoices</Button>
      </CardContent>
    </Card>
  )
}
```

### Form with TanStack Form + shadcn

`@tanstack/react-form` is used by the auth forms (`features/auth/login/components/login-form.tsx`). Disable the submit button while a write is pending (P08).

```tsx
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Button } from "@/core/components/ui/button"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/core/components/ui/select"

// Field pattern with validation
<form.Field name="customerName">
  {(field) => (
    <div className="space-y-2">
      <Label htmlFor={field.name}>Customer name</Label>
      <Input
        id={field.name}
        value={field.state.value}
        onChange={(e) => field.handleChange(e.target.value)}
        onBlur={field.handleBlur}
      />
      {field.state.meta.errors?.length > 0 && (
        <p className="text-sm text-destructive">{field.state.meta.errors[0]}</p>
      )}
    </div>
  )}
</form.Field>
```

### Toast Notifications

```tsx
// Setup in root layout
import { Toaster } from "@/core/components/ui/sonner"
<Toaster richColors closeButton />

// Usage in components
import { toast } from "sonner"
toast.success("Customer saved.")
toast.error("The customer could not be saved.")
```

Mutations already toast through the `MutationCache` in `services/tanstack-query/query-client.ts` (`mutation-toast.ts`); set `meta: { toast: { ... } }` on the mutation instead of adding a second toast.

```tsx
```

### Sidebar Navigation

```tsx
// The app sidebar is core/components/sidebar/app-sidebar.tsx; entries follow page grants
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem
} from "@/core/components/ui/sidebar"
```

## Class Variance Authority (CVA)

For component variants:

```tsx
import { cva, type VariantProps } from "class-variance-authority"

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md text-sm font-medium",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        destructive: "bg-destructive text-destructive-foreground",
        outline: "border border-input bg-background",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)
```

## Icon Library

Icons come from two packages: the **data** icons from `@hugeicons/core-free-icons`, rendered through the **`HugeiconsIcon`** component from `@hugeicons/react`. There is no direct `<Home01Icon/>` component export — importing an icon component from `@hugeicons/react` does not work here.

```tsx
// ✅ GOOD — icon data + renderer component
import { Invoice01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

<HugeiconsIcon icon={Invoice01Icon} className="size-4" />
<HugeiconsIcon icon={Invoice01Icon} strokeWidth={2} />

// ❌ BAD — this API does not exist in this repo
import { Home01Icon } from "@hugeicons/react"
<Home01Icon className="size-4" />
```

See `core/components/sidebar/nav-main.tsx` for real usage.

Dependencies: `@hugeicons/core-free-icons` (icon data) + `@hugeicons/react` (`HugeiconsIcon`). `components.json` sets `"iconLibrary": "hugeicons"`.

## Key Rules

1. **`size-*` over `w-* h-*`** when dimensions are equal
2. shadcn components live in `core/components/ui/`
3. Use `className` prop for styling (no inline styles); existing CSS modules stay
4. Use `cn()` utility for conditional classes: `cn("base", condition && "active")`
5. Use CSS variables for theme colors: `bg-primary`, `text-destructive`, `text-muted-foreground`, and accounting's `--brand-*` / `--workspace-*` tokens
7. Render money from decimal strings (P05) and business dates in Asia/Manila (P06)
6. Always mark interactive components with `"use client"` directive
