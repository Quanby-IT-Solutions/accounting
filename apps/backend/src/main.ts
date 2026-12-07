import "dotenv/config"
import "reflect-metadata"
// AUTH-4: must run before anything calls getAuth(); a no-op unless LOG_FORMAT=json.
import "@/config/auth-log-hooks"

import { bootstrap } from "@/bootstrap"

void bootstrap()
