# Prompt 00 — Repository audit (read-only)

You are Claude Opus acting as a senior Electron, React, TypeScript and product-design engineer.

We are redesigning only the dashboard of the existing Bethel Presenter Windows application.

Stack confirmed by the owner:
- Electron + electron-vite
- React + TypeScript
- Tailwind CSS
- Existing navigation must be preserved
- Claude Opus is the preferred implementation model through GitHub Copilot

Read the entire `docs/design` folder before planning.

## Strict instruction
This is an existing application. Do not rebuild it. Do not modify source files in this phase. Do not install packages. Do not change Electron configuration.

## Inspect the real repository
Identify:
1. package manager and exact versions,
2. Electron and electron-vite versions,
3. React and TypeScript versions,
4. Tailwind version and configuration,
5. renderer entry point and app composition,
6. route/navigation implementation,
7. dashboard implementation,
8. theme implementation and persistence,
9. icon library,
10. asset pipeline and current images,
11. state management,
12. preload bridge and exposed APIs,
13. output lifecycle and OBS integration,
14. presenter remote, chat, user management and settings flows,
15. test, lint, typecheck and build scripts,
16. packaging and asset path rules.

## Deliverables
Return:
- verified repository architecture,
- exact file paths,
- current component map,
- current behaviour map for every dashboard item,
- current design/token map,
- security notes,
- risks and unknowns,
- proposed file-by-file change list,
- implementation sequence,
- commands to validate each phase.

Mark every statement as verified, inferred, or unknown.

Wait for approval. Do not implement anything.
