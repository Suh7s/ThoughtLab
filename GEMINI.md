# GEMINI.md — ThoughtLab Agent Instructions

Read these files first before making changes:
1. `PROJECT_SPEC.md` — Authoritative specification, physics conventions, `@google/genai@1.52.0` API surface, design system, security rules, and file ownership table.
2. `STATUS.md` — Current milestone status, verified checks (`PASS`/`FAIL`/`UNVERIFIED`), active blockers, and next task.
3. `src/shared/contracts.ts` — Canonical TypeScript interfaces and Zod schemas shared by client and server.

## Non-Negotiable Guardrails
- **Respect Exclusive Ownership**: Only edit files inside your assigned ownership boundary (see Section 8 of `PROJECT_SPEC.md`). Do not edit `src/shared/contracts.ts` or `package.json` unless you are the coordinator or explicitly instructed.
- **Deterministic Physics Only**: All motion, vectors, equations, and numbers must come from trusted TypeScript functions in `src/shared/physics/`. Never execute model-generated code or fabricate unsupported physics simulations.
- **Verified SDK Only**: Use `@google/genai` (`GoogleGenAI`, `ai.models.generateContent`, `Type`, `Modality`, `createPartFromBase64`) on the server only. Read `GEMINI_API_KEY` and `GEMINI_MODEL` server-side.
- **Security First**: Never print, log, or commit `GEMINI_API_KEY`, `.env` files, or raw microphone audio. Validate all external/model inputs with Zod and `Number.isFinite`. Require explicit user approval before any cloud deployment, IAM, or billing command.
- **Token & Context Efficiency**: Do not scan `node_modules/` or `dist/`. Read only files relevant to your task. Never weaken tests to pass builds.
