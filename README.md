# ThoughtLab

[![CI](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml/badge.svg)](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml)
[![Deploy to Cloud Run](https://github.com/Suh7s/ThoughtLab/actions/workflows/deploy.yml/badge.svg)](https://github.com/Suh7s/ThoughtLab/actions/workflows/deploy.yml)

**Don't memorize physics. Discover it.**

- **Live Public URL (Cloud Run — `asia-southeast1`)**: https://thoughtlab-6lzyed4kcq-as.a.run.app

ThoughtLab is a multimodal, simulation-aware AI physics laboratory built for real physical intuition. Learners ask open-ended physics questions by text or push-to-talk voice, Gemini configures a deterministic classical-mechanics experiment, and an interactive scientific workstation visualizes motion, vectors, governing equations, graphs, and grounded explanations in SI units.

---

## Core Capabilities

- **Deterministic SI Physics Engine (`src/shared/physics/`)**
  - **Projectile Motion**: Analytical 2D kinematics under uniform gravity ($x = x_0 + v_{x0}t$, $y = y_0 + v_{y0}t - \tfrac{1}{2}gt^2$, $v_x = v_{x0}$, $v_y = v_{y0} - gt$, $\vec{F}_g = m\vec{g}$), explicit `groundHeightM` potential energy reference ($U = mg(y - y_{\text{ground}})$), multi-projectile comparison, and optional quadratic air drag via adaptive RK4 + bisection ground/apex refinement.
  - **Comparative Free Fall**: Simultaneous multi-object drop comparing Galilean vacuum equivalence against aerodynamic drag.
  - **Friction Ramp (`inclined_plane`)**: Release-from-rest ramp mechanics distinguishing static friction hold ($\tan\theta \le \mu_s$) from kinetic sliding ($a = g(\sin\theta - \mu_k\cos\theta)$) with normal force $N$, weight $F_g$, and friction vectors.
  - **Authoritative Trust Model**: Both browser and server execute the exact same pure TypeScript physics module. Every numerical claim from Gemini is grounded against server-recomputed measurements.
- **Grounded Multimodal Gemini Tutor (`src/server/`)**
  - Official `@google/genai` SDK (`gemini-3.5-flash-lite` + `gemini-2.5-flash-preview-tts`).
  - Strict Zod-validated 7-action schema (`CREATE_EXPERIMENT`, `UPDATE_EXPERIMENT`, `EXPLAIN`, `SET_VISUALIZATION`, `SEEK_TIME`, `CLARIFY`, `UNSUPPORTED_SIMULATION`).
  - Two-step authoritative physics grounding on newly created/modified experiments, single-call explanations for manual parameter changes and follow-ups, and transparent conceptual-only answers for physics outside implemented simulation models.
  - Push-to-talk voice input (`/api/tutor/voice`) and optional spoken answers (`/api/tutor/speech` WAV synthesis with browser `speechSynthesis` fallback).
- **Scientific Workstation UI (`src/client/`)**
  - Three-column desktop workbench (Parameters | Dominant Interactive Canvas | Contextual Gemini Tutor) + top multimodal Question Composer + bottom SI Telemetry, Governing Equations, and synchronized plots (`y(t)`, `v_y(t)`, `|v|(t)`, `E(t)`), adapting into a 4-tab layout on mobile.
  - Independent per-quantity vector scaling (`px/(m/s)`, `px/(m/s²)`, `px/N`) with semantic color + line-style differentiation, non-overlapping label placement, and toggleable schematic Free-Body Diagram (FBD).
- **Security & Cloud Run Architecture**
  - Single-origin Express + Vite static bundle, non-root multi-stage `Dockerfile`, server-side Secret Manager credentials, per-IP rate limiting, concurrency caps, strict MIME/size bounds, and zero secret or raw audio retention.
  - For public uptime checks, use [`GET /api/health`](https://thoughtlab-6lzyed4kcq-as.a.run.app/api/health). It returns HTTP 200 with `{"status":"ok"}`. The container also serves `/healthz`. On the public Cloud Run URL, include the trailing slash when using that route: [`GET /healthz/`](https://thoughtlab-6lzyed4kcq-as.a.run.app/healthz/).

---

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY and GEMINI_MODEL to .env (never commit .env)
npm run dev
```

Visit `http://localhost:8080`.

## Verification Commands

```bash
npm run typecheck
npm test
npm run build
npm run smoke -- --url http://127.0.0.1:8080
```

## CI/CD Pipelines

- **GitHub Actions CI (`.github/workflows/ci.yml`)**: Runs on every push and pull request to `main` across three jobs:
  1. `verify`: `npm ci`, strict `typecheck`, full `vitest` suite (physics, backend, client), production `build`, and live HTTP smoke test against compiled `dist/server/server/index.js`.
  2. `security`: Checks tracked files for accidental `.env` or Google API key leaks, verifies non-root multi-stage `Dockerfile`, and audits production runtime dependencies.
  3. `container`: Builds the multi-stage Docker image via Buildx (with GHA layer caching), boots the container, confirms non-root `uid != 0`, and runs `scripts/smoke-check.mjs` against the live container.
- **GitHub Actions CD (`.github/workflows/deploy.yml`)**: Runs pre-deploy gates and deploys to Cloud Run (`asia-southeast1`) with Secret Manager bindings and live post-deploy HTTPS smoke verification once GitHub-to-GCP Workload Identity Federation variables (`GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`) or `GCP_SA_KEY` are configured.
- **Google Cloud Build CD (`cloudbuild.yaml`)**: Native keyless GCP pipeline (`verify` → SHA-tagged `docker build` → Artifact Registry `push` → Cloud Run `deploy` → live HTTPS `smoke-verify`) ready to attach directly to a Cloud Build GitHub trigger.

## Cloud Run Deployment (`asia-southeast1`)

```bash
gcloud run deploy thoughtlab \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_MODEL=gemini-3.5-flash-lite,GEMINI_TTS_MODEL=gemini-2.5-flash-preview-tts \
  --set-secrets GEMINI_API_KEY=thoughtlab-gemini-api-key:latest
```
