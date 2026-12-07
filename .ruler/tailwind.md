---
description: Tailwind CSS size utility preference (web frontend only)
globs: ["apps/web/**/*.tsx", "apps/web/**/*.jsx"]
alwaysApply: false
---

# Tailwind CSS Size Utility Guidelines

**Scope:** `apps/web/` only (Tailwind CSS v4 via `@tailwindcss/postcss`, shadcn/ui). The backend and OCR worker do not use Tailwind.

> Accounting: some existing components still use `h-4 w-4` pairs, and some components use CSS modules (`*.module.css`). Apply this rule to lines you write or edit; do not sweep existing files (no forced churn) and do not convert CSS modules.

## Rule: Use `size-*` for Square Dimensions

**Guideline 1:** Use `size-*` instead of separate `w-*` and `h-*` when width and height are the same.

```tsx
// ✅ GOOD
<div className="size-4" />

// ❌ BAD
<div className="w-4 h-4" />
```

**Guideline 2:** Use separate `w-*` and `h-*` only when the values differ.

```tsx
// ✅ GOOD
<div className="w-full h-screen" />
```

**Guideline 3:** This applies to responsive variants too.

```tsx
// ✅ GOOD
<div className="size-4 md:size-6" />

// ❌ BAD
<div className="w-4 h-4 md:w-6 md:h-6" />
```

## Common Use Cases

| Element          | Preferred                      | Avoid                  |
| ---------------- | ------------------------------ | ---------------------- |
| Icons            | `size-4`, `size-5`, `size-6`   | `w-4 h-4`, `w-5 h-5`   |
| Avatars          | `size-8`, `size-10`, `size-12` | `w-8 h-8`, `w-10 h-10` |
| Buttons (square) | `size-9`, `size-10`            | `w-9 h-9`, `w-10 h-10` |
| Loaders          | `size-4`, `size-6`             | `w-4 h-4`, `w-6 h-6`   |
