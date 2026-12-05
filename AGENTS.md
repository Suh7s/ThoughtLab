# AGENTS.md — Multi-Agent & Swarm Protocol

All agents and verifiers working in this repository MUST follow `PROJECT_SPEC.md` and check `STATUS.md` before starting work.

## Workflow Rules
1. **Topology Cap**: Maximum 3 parallel implementation workers (`physics-engine`, `backend-gemini`, `frontend-lab`) and 1 verifier (`qa-verifier`). Workers must **never** recursively spawn sub-workers.
2. **Contract-First Integration**:
   - Both `src/server/` and `src/client/` import shared types/schemas from `src/shared/index.js` (`src/shared/contracts.ts`).
   - Relative imports inside `src/shared/` and `src/server/` MUST use `.js` extensions (e.g. `import { ... } from '../shared/index.js'`) for native Node ESM compatibility (`NodeNext`).
3. **Exclusive Write Scopes**:
   - `physics-engine`: `src/shared/physics/**`, `src/shared/validation/**`, `tests/physics/**`
   - `backend-gemini`: `src/server/**`, `tests/server/**`
   - `frontend-lab`: `src/client/**`, `index.html`, `tests/client/**`
   - `coordinator`: `PROJECT_SPEC.md`, `GEMINI.md`, `AGENTS.md`, `STATUS.md`, `package.json`, `Dockerfile`, `src/shared/contracts.ts`, `src/shared/index.ts`
4. **Verification Gate**:
   - Run `npm run typecheck`, `npm test`, and `npm run build` before reporting task completion.
   - Report check outcomes strictly as `PASS`, `FAIL`, or `UNVERIFIED` (with exact reason when unverified).
   - After 2–3 failed attempts on an external/environment issue, stop and report the concrete blocker rather than looping.
