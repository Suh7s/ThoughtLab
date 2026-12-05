# THOUGHTLAB — Authoritative Project Specification
> **Don't memorize physics. Discover it.**

This document is the single source of truth for product scope, scientific conventions, Gemini integration, security controls, Cloud Run deployment, and multi-agent file ownership.

---

## 1. Product Vision & Core Workflow

ThoughtLab is a multimodal, simulation-aware AI physics laboratory that builds physical intuition through curiosity, experimentation, visualization, and mathematical reasoning. The AI tutor shares authoritative physical state with a deterministic physics engine throughout exploration.

### Canonical 8-Step Discovery Loop
1. **Ask**: Learner asks a physics question via text or push-to-talk voice.
2. **Configure**: Gemini interprets intent and selects/configures a supported experiment (or transparently answers conceptually when outside supported simulation models).
3. **Compute**: Deterministic TypeScript physics engine computes authoritative kinematics, forces, vectors, and summary metrics.
4. **Visualize**: Interactive scientific canvas renders motion, force/velocity/acceleration vectors, governing equations, and quantitative readouts.
5. **Manipulate**: Learner modifies physical parameters via controls or natural language.
6. **Update Immediately**: Client-side deterministic engine updates playback and vectors instantaneously.
7. **Explain State Change**: Once a parameter change is committed (debounced/released), backend recomputes authoritative state and Gemini explains the physical consequence comparing previous vs. new state.
8. **Explore Deeper**: Learner asks arbitrary contextual follow-ups and receives grounded written and optional spoken explanations.

---

## 2. Scope & Strict Priority Tiers

Complete **P0** end-to-end and verify before starting **P1**. Never fabricate simulations or pretend unsupported physics is simulated.

### P0 — Complete Vertical Slice (Required First)
- **Experiments**:
  1. `projectile_motion`: 2D launch from initial height $y_0 \ge 0$, launch speed $v_0$, launch angle $\theta \in [-90^\circ, 90^\circ]$, gravity $g > 0$, mass $m > 0$ (uniform gravity without air drag; explicit assumption shown so mass-independence of kinematics vs. mass-dependence of gravitational force $\vec{F}_g = m\vec{g}$ and kinetic/potential energy is discoverable).
  2. `comparative_free_fall`: Two simultaneous bodies A and B dropped/projected vertically ($x_A, x_B$ separated horizontally for visual clarity) with independent masses $m_A, m_B$, initial heights $y_{0A}, y_{0B}$, initial vertical velocities $v_{0yA}, v_{0yB}$, shared gravity $g$, and optional linear/quadratic air-resistance toggle (`vacuum` vs. `uniform_drag` with drag coefficient & cross-section) or vacuum comparison so learners discover Galileo's equivalence vs. drag effects.
- **Gemini Intelligence**:
  - Real Gemini-powered experiment creation & parameter updates via validated structured actions.
  - Arbitrary natural-language physics questions (simulated when supported; transparent theoretical explanation when unsupported).
  - Automatic explanation of committed parameter changes (previous vs. new authoritative state).
  - Contextual follow-up questions with bounded history across text and voice.
- **Interactive Scientific Workspace**:
  - Play / pause / scrub / step / playback-rate / reset controls.
  - Accurate scaled vectors with consistent color coding: Force ($\vec{F}$), Velocity ($\vec{v}$), Acceleration ($\vec{a}$).
  - Governing symbolic equations alongside live SI quantitative measurements.
  - Explicit physical assumptions & model boundary badges.
- **Multimodal I/O**:
  - Push-to-talk browser audio capture (`MediaRecorder`) sent in a single multimodal Gemini inference turn, returning recognized transcript + tutor response + validated action.
  - Written answers + optional spoken answers (Gemini TTS when available or browser `speechSynthesis` fallback) with **Mute**, **Stop**, and **Replay** controls.
- **Production Readiness**:
  - Single-origin Express + Vite production build, `/healthz`, strict security hardening, multi-stage non-root `Dockerfile`, Cloud Run ready.

### P1 — Competitive Improvements (Only After P0 Verified)
- `inclined_plane`: Block on ramp angle $\alpha$, static friction $\mu_s$, kinetic friction $\mu_k$, gravity $g$, mass $m$, initial speed along ramp $v_0$.
- Dedicated Free-Body Diagram (FBD) view & orthogonal vector decomposition ($F_{\parallel}, F_{\perp}$ or $v_x, v_y$).
- Before-and-after trajectory/measurement overlay comparison.
- Synchronized scientific plots ($y(t)$, $v_y(t)$, energy bar/curve).
- Prediction prompts ("What happens to flight time if mass doubles?") & clickable suggested experiments.
- Responsive tablet/desktop layout polish.

### P2 — Stretch Features (Only After P1 Verified)
- `elastic_inelastic_collision_1d`: 1D two-cart collisions with restitution $e \in [0, 1]$.
- `spring_mass_oscillator`: Hooke's law $F = -kx - cv$ damped harmonic oscillator.
- Optional Gemini Live API continuous voice mode.

---

## 3. Architecture & Verified SDK Surface

### Single-Repository Stack
- **Frontend (`src/client/`)**: React 19, TypeScript, Vite 6, deterministic local simulation loop + SVG/Canvas scientific viewport.
- **Shared Core (`src/shared/`)**: Pure TypeScript + `zod` schemas, SI constants, coordinate conventions, deterministic physics models, measurement calculators, and API contracts. Zero Node-only or DOM-only imports.
- **Backend (`src/server/`)**: Node.js (>=20), Express 5, `@google/genai@1.52.0`. Serves `/healthz`, `/api/*`, and in production static `dist/client` from one origin.
- **Forbidden**: No databases, user accounts, auth walls, external vector stores, microservices, or unapproved third-party AI/speech APIs.

### Verified `@google/genai@1.52.0` Usage
- **Initialization** (server-side only):
  ```ts
  import { GoogleGenAI, Type, Modality, createPartFromBase64 } from '@google/genai';
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  ```
- **Model Configuration**:
  - Read `GEMINI_MODEL` from env (default: `gemini-2.5-flash`).
  - Read `GEMINI_TTS_MODEL` from env (default: `gemini-2.5-flash-preview-tts`).
  - Only event-approved Gemini-family models may be used.
- **Multimodal + Structured Output**:
  - Call `ai.models.generateContent({ model, contents, config })`.
  - Audio input uses `createPartFromBase64(base64Audio, mimeType)` alongside the structured context prompt in a single `generateContent` request.
  - Enforce structured tutor output via `responseMimeType: 'application/json'` and `responseSchema` (using `Type.OBJECT`, `Type.STRING`, `Type.NUMBER`, `Type.BOOLEAN`, `Type.ARRAY`).
  - Pass `abortSignal` and `maxOutputTokens` on every request; record `response.usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`) in structured server metrics/logs (never log audio payloads or secrets).
- **Optional Speech Output**:
  - Server endpoint `/api/tutor/speech` (or inline option) may synthesize speech via `GEMINI_TTS_MODEL` with `config: { responseModalities: [Modality.AUDIO], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } }`, returning audio bytes/base64, while client also supports explicit browser `window.speechSynthesis` fallback when Gemini TTS is disabled or unavailable.

---

## 4. Scientific Conventions & Trust Model

1. **SI Units Everywhere Internally**:
   - Length: meters ($\text{m}$)
   - Time: seconds ($\text{s}$)
   - Mass: kilograms ($\text{kg}$)
   - Velocity: meters per second ($\text{m/s}$)
   - Acceleration / Gravity: meters per second squared ($\text{m/s}^2$, $g > 0$ scalar magnitude, e.g. $9.81\text{ m/s}^2$)
   - Angle: degrees ($\text{deg}$) in user-facing config schemas for clarity, converted explicitly to radians ($\text{rad}$) in trig helpers
   - Force: newtons ($\text{N}$)
   - Energy: joules ($\text{J}$)
2. **Coordinate System**:
   - Right-handed 2D Cartesian world frame: $+x$ horizontal right ($\text{m}$), $+y$ vertical up ($\text{m}$), ground plane at $y = 0$.
   - Canvas renderer maps world $(x, y)$ to screen $(u, v)$ via explicit viewport transform (`v` inverted so $+y$ points up on screen).
3. **Single Source of Physical Truth**:
   - Pure deterministic functions in `src/shared/physics/` compute instantaneous `ObjectKinematicsState`, `PhysicalVector[]`, `GoverningEquation[]`, and `ExperimentMeasurementSummary`.
   - Never execute model-generated code, `eval`, `new Function`, or model-written math expressions.
   - **Authoritative Recomputation Rule**: On every `/api/tutor/turn` request, the server validates client config with Zod, applies any Gemini-proposed structured action through strict parameter clamping/validation, **recomputes** authoritative `ExperimentMeasurementSummary` on the server, and grounds numerical claims on server-computed measurements. If Gemini creates/modifies an experiment whose numbers need authoritative grounding, compute the deterministic result before finalizing numerical claims (either via deterministic post-action two-step or server-grounded numbers injected/verified).

---

## 5. Gemini Context, State-Change & Stale-Request Discipline

- **Compact Context Envelope**: Send current `ExperimentConfig`, `previousCommittedConfig` (if any), `selectedObjectId`, `simulationTimeSec`, `assumptions`, server-recomputed `ExperimentMeasurementSummary`, and bounded conversation history (max 10 turns, truncated per message).
- **Never Send**: Full trajectory arrays, raw animation frames, DOM state, or unbounded chat logs.
- **Slider / Control Discipline**:
  - Dragging a slider updates local simulation at 60fps immediately with **zero** network calls.
  - Only when a parameter edit is **committed** (`onPointerUp` / `onKeyUp` / Enter / explicit commit debounce >= 600ms and meaningful delta) does the client increment `revision`, cancel any superseded in-flight explanation (`AbortController`), and request a state-change explanation.
  - Responses carry `requestId` and `experimentRevision`; the UI discards any response whose `experimentRevision` is older than the active committed revision.

---

## 6. Design System — Modern Scientific Workstation

- **Layout Architecture**:
  - **First Screen = Actual Workstation** (never a marketing landing page).
  - **Desktop**: Compact product header -> prominent top natural-language Question Composer (with integrated microphone states `idle`/`listening`/`processing`/`speaking`/`error`, cancel/stop/mute/replay, and starter curiosity pills) -> 3-column workbench (`230–270px` left Parameter Panel + large central dominant Simulation Canvas + `300–360px` right Contextual Gemini Tutor) -> Bottom Scientific Analysis Region (measurements with before/after deltas, governing equations, and synchronized graphs).
  - **Responsive / Mobile**: Collapsible panels or workspace tabs (`Stage`, `Parameters`, `Tutor`, `Analysis`) preserving full canvas legibility.
- **Palette & Semantic Vector Visuals (Color + Line Style)**:
  - Main Background: Deep Graphite `#0C1017`
  - Panels: `#121923` (Elevated: `#182230`)
  - Scientific Canvas: `#0A111C`
  - Borders: Muted Slate `rgba(148, 163, 184, 0.18)`
  - Primary Accent: Restrained Electric Cobalt `#3B82F6`
  - Typography: Primary near-white `#F4F7FB`, Secondary accessible cool gray `#9AA6B8`, tabular numerals (`font-variant-numeric: tabular-nums`).
  - **Gravity & Force Vectors ($\vec{F}_g, \vec{F}_{\text{net}}, \vec{F}_d$)**: Coral/Red `#F87171` / `#FB7185` (distinct force arrowhead + semantic label)
  - **Velocity Vectors ($\vec{v}, v_x, v_y$)**: Green `#22C55E` / `#34D399` (solid $\vec{v}$ + dashed orthogonal components)
  - **Acceleration Vectors ($\vec{a}$)**: Distinct Purple `#A855F7` / `#C084FC` (distinct dash-dot/accented shaft + label)
  - **Active Trajectory**: Electric Blue `#3B82F6`; **Reference / Before Trajectory**: Muted Gray Dashed `#64748B`
- **Anti-Patterns**: Avoid heavy blur, excessive glow, glassmorphism, overly rounded generic chatbot cards, gradient-heavy AI aesthetics, or distorting physical vector angles.

---

## 7. Security & Operational Guardrails

- **Secrets**: `GEMINI_API_KEY` stays strictly on the server. Never expose in Vite `VITE_*` vars, API responses, error payloads, Git commits, or agent logs.
- **Validation**: Every HTTP input and every Gemini JSON output must pass strict Zod validation (`Number.isFinite`, physical min/max bounds, string length caps, MIME allowlist `audio/webm`, `audio/mp4`, `audio/ogg`, `audio/wav`).
- **Bounds & Rate Limits**:
  - JSON body limit: `256kb` for text endpoints, `6mb` max for `/api/tutor/voice` (max ~25s push-to-talk audio clip).
  - Per-IP sliding-window rate limiter + global in-flight Gemini concurrency cap (e.g. max 8 concurrent upstream calls, 30 req/min per IP).
  - Bounded `maxOutputTokens` (e.g. `1024`) and upstream request timeout (`25s`).
- **Privacy & Safe Rendering**:
  - Never write microphone audio to disk or persistent storage; process in memory and discard immediately.
  - Render tutor text safely through React text nodes (no `dangerouslySetInnerHTML` on untrusted model output).
  - Global Express error middleware strips stack traces and internal details (`{ error: { code, message, requestId } }`).
- **Deployment & Cloud Approval Gate**:
  - Explicit user approval is required before creating cloud resources, modifying IAM/billing, publishing repos, or running `gcloud run deploy`.
  - Production binds `0.0.0.0:${PORT || 8080}`, runs non-root (`USER node`), exposes `GET /healthz` -> `200 {"status":"ok"}`, targets `asia-southeast1` with Secret Manager when approved.

---

## 8. Swarm Ownership Boundaries (Exclusive File Locks)

At most **3 parallel implementation workers** + **1 read-only/test verifier**. Shared contracts in `src/shared/contracts.ts` are locked by the coordinator before parallel work begins; workers must request coordinator merges rather than conflicting on shared files.

| Role | Exclusive Write Scope | Responsibility |
| :--- | :--- | :--- |
| **Coordinator** | `PROJECT_SPEC.md`, `GEMINI.md`, `AGENTS.md`, `STATUS.md`, `package.json`, `Dockerfile`, `src/shared/contracts.ts`, `src/shared/index.ts` | Architecture, contract changes, integration merges, git checkpoints, deployment gate |
| **Worker 1 — Physics & Shared Engine (`physics-engine`)** | `src/shared/physics/**`, `src/shared/validation/**`, `tests/physics/**` | Deterministic P0/P1 physics models (`projectile_motion`, `comparative_free_fall`, later `inclined_plane`), kinematics/vectors/equations/summaries, parameter bounds & Zod validators, deterministic unit tests |
| **Worker 2 — Backend & Gemini Tutor (`backend-gemini`)** | `src/server/**`, `tests/server/**` | Express routes (`/api/tutor/turn`, `/api/tutor/voice`, `/api/tutor/speech`, `/api/capabilities`), `@google/genai` multimodal + structured action pipeline, authoritative server recomputation, rate limiting, concurrency bounds, server integration tests |
| **Worker 3 — Scientific Workspace UI (`frontend-lab`)** | `src/client/**`, `index.html`, `tests/client/**` | Scientific canvas/SVG renderer, vector overlays, playback timeline, parameter controls with commit-debounce + stale-revision guard, push-to-talk `MediaRecorder`, spoken-answer player (mute/stop/replay), equations/telemetry panels |
| **Verifier (`qa-verifier`)** | Read-only across repo (may write `tests/e2e/**` only if assigned) | Runs `npm run typecheck`, `npm test`, `npm run build`, `/healthz` & API boundary checks, security audit (secret exposure, finite bounds, XSS, non-root Dockerfile), reports explicit `PASS` / `FAIL` / `UNVERIFIED` |
