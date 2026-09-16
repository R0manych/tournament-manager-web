/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `Development` | `Production`. Разбор и значение по умолчанию — `src/lib/env.ts`. */
  readonly VITE_APP_ENV?: string
  /** `true` — публичная витрина только для просмотра. Разбор — `src/lib/demoMode.ts`. */
  readonly VITE_DEMO_MODE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
