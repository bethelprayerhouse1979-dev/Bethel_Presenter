# 08 — Electron and Application Integration

## 1. Architecture boundary

Expected responsibility separation:
- Electron main: OS integration, window lifecycle, privileged operations.
- Preload: narrow, typed, explicitly exposed bridge.
- Renderer: React UI and presentation state.
- Existing service layer: application operations, OBS, output, data, persistence.

Claude must inspect the actual project and map these boundaries. Do not assume a standard directory layout.

## 2. Security rules

- Keep `nodeIntegration` disabled unless the existing architecture has a documented and justified exception.
- Keep `contextIsolation` enabled.
- Use a narrow preload API.
- Validate and constrain IPC payloads in the main process.
- Never expose raw `ipcRenderer` to the renderer.
- Do not put credentials, API keys or secrets in renderer code.
- Do not load untrusted remote scripts into the privileged application window.
- Use a restrictive Content Security Policy appropriate to the existing build.
- Avoid `shell.openExternal` on arbitrary unvalidated URLs.
- Do not add filesystem access to dashboard components.

If the existing app differs, document the current state and propose a separate security remediation rather than silently changing it as part of a visual redesign.

## 3. Typed bridge

Prefer existing typed preload methods. If new methods are genuinely required:
- define a narrow method,
- define request and response types,
- validate input in main,
- handle errors explicitly,
- document the method,
- avoid exposing generic channel invocation.

Never invent names such as `window.electron.startOutput()` until the repository proves they exist or a reviewed change creates them.

## 4. State management

- Reuse the current state manager.
- Do not create parallel global state.
- Separate transient UI state from authoritative service state.
- Derive status labels from real service state.
- Avoid duplicating server/service data in multiple components.

## 5. Persistence

Theme and user preferences should use the existing persistence method. Do not introduce localStorage, a new database, or a new config file without checking the current architecture and requirements.

## 6. Performance

- Keep card artwork optimised.
- Avoid loading every high-resolution asset eagerly if not visible.
- Avoid unnecessary rerenders from global state.
- Use stable component keys.
- Avoid excessive animation.
- Respect reduced-motion preference.
- Keep the initial dashboard responsive while background services initialise.

## 7. Build and packaging

Before changes:
- identify package manager and lock file,
- record baseline build and test commands,
- inspect electron-vite configuration,
- inspect packaging configuration,
- confirm asset paths work in development and packaged builds.

After changes:
- run typecheck,
- lint,
- unit tests,
- renderer build,
- Electron package/build as available.

Do not modify build configuration unless required and approved.
