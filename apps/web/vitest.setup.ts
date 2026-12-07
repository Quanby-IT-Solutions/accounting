import "@testing-library/jest-dom/vitest"

// Stub public env values so @t3-oss/env-nextjs validation passes in tests.
// eslint-disable-next-line no-restricted-properties
process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3001"
// eslint-disable-next-line no-restricted-properties
process.env.NEXT_PUBLIC_API_BASE_URL ??= "http://localhost:3000/api"
// eslint-disable-next-line no-restricted-properties
process.env.NEXT_PUBLIC_API_VERSION ??= "v1"
