import { installAbortSignalCompatibility } from "./core/lib/abort-signal-compat"

// Next.js runs this synchronous entry before hydration and client-side navigation.
installAbortSignalCompatibility()
