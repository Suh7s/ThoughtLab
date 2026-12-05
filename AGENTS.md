# AGENTS.md — Multi-Agent & Swarm Protocol

All agents and verifiers working in this repository MUST follow `PROJECT_SPEC.md` and check `STATUS.md` before starting work.

## Active Swarm Roster & Exclusive Write Scopes
1. **Topology Cap**: Maximum 3 implementation workers (`physics`, `intelligence`, `experience`) and 1 verifier (`verifier`). Workers must **NEVER** spawn subagents or swarm helpers.
2. **Contract-First Integration**:
   - Frozen shared interfaces live in `src/shared/contracts.ts` and are re-exported from `src/shared/index.ts`.
   - Relative imports inside `src/shared/` and `src/server/` MUST use `.js` extensions (e.g. `import { ... } from '../shared/index.js'`) for native Node ESM (`NodeNext`).
3. **Exclusive Write Ownership**:
   - `coordinator`: `PROJECT_SPEC.md`, `GEMINI.md`, `AGENTS.md`, `STATUS.md`, `package.json`, `Dockerfile`, `tsconfig*.json`, `vite.config.ts`, `src/shared/contracts.ts`, `src/shared/index.ts`
   - `physics`: `src/shared/physics/**`, `src/shared/validation/**`, `tests/physics/**`
   - `intelligence`: `src/server/**`, `tests/server/**`
   - `experience`: `src/client/**`, `index.html`, `tests/client/**`
   - `verifier`: Read-only across implementation files; runs tests/builds/targeted verification and reports defects by `@mention` to the responsible author.
4. **Verification Gate**:
   - Run `npm run typecheck`, `npm test`, and `npm run build` before reporting `[done]`.
   - Report check outcomes strictly as `PASS`, `FAIL`, or `UNVERIFIED` (with exact reason when unverified).
   - After 2–3 failed attempts on an external/environment issue, stop and report the concrete blocker to `@coordinator` rather than looping.
