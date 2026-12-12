# ThoughtLab

[![CI](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml/badge.svg)](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml)
[![Deploy to Cloud Run](https://github.com/Suh7s/ThoughtLab/actions/workflows/deploy.yml/badge.svg)](https://github.com/Suh7s/ThoughtLab/actions/workflows/deploy.yml)

**Don't memorize physics. Discover it.**

**[Open the public lab](https://suh7s.github.io/ThoughtLab/)**

The public edition runs in your browser without sign-in. Try the **Friction ramp** and choose **Challenge** to predict whether the block will slip. Change the learning level beside the logo to explore at your own pace.

- The three core experiments include original and current comparisons, vector layers and linked equations. **More labs** opens 25 additional interactive simulations. Try “open pendulum” or “run cart collision” in the question box.
- Drag on the simulation or adjust its controls, then play, pause, step or scrub. **Set as original** saves a reference for the active session. Physical clocks have units. A percentage marks an illustrative sequence such as ray tracing.
- **Show plot** reveals the associated parameter graph. **CSV** exports that graph, and **Run CSV** exports measurements across the playback timeline. **Copy link** shares the current inputs and playhead.
- **Notebook** saves observations on this device. Export your notes before clearing browser data. **Share** creates a link containing the setup, original comparison, learning level and optional assignment. Keep personal details out of shared text.
- **Measure** compares local video points or CSV readings with the simulation. **Research** exports time series, trial sweeps, equations, JSON and a Jupyter notebook. These are educational models. Validate assumptions and measurements independently before relying on the results.
- The public guide recognises a limited set of commands such as “Mars”, “Moon” and “ramp 35 degrees”. Gemini conversations, language preferences and microphone questions require the server edition with a valid key.

To reproduce the Pages build, run `npm run build:pages`. Publish only `dist/pages/` and an empty `.nojekyll` to the dedicated `gh-pages` branch. The Pages site runs independently of the Cloud Run workflow.

## Server edition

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
  - The Express server supports `/api/health` and `/healthz`. The static Pages edition has no API endpoints.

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
