# ThoughtLab — Status & Verification Tracker

Last updated: 2026-12-05 14:46 SGT (Release Mode — Live E2E Verified, Ready for Cloud Run Deploy)

## Current Milestone
- **P0 Core Product (Physics + Backend + UI + Live Gemini E2E)**: **COMPLETE (PASS)**
- **Public Cloud Run Deployment (`asia-southeast1`)**: **BLOCKED ON `gcloud auth login` + APPROVED GCP PROJECT ID + DEPLOY APPROVAL**

## Verification Matrix
- **Typecheck (`npm run typecheck`)**: **PASS**
- **Automated Tests (`npm test` — 49/49 across physics, server, client)**: **PASS**
- **Production Build (`npm run build` -> `dist/client` + `dist/server`)**: **PASS**
- **Headless Chrome Viewports (`1440x900`, `1280x800`, `390x844`)**: **PASS**
- **Live Gemini Text E2E (`gemini-3.5-flash-lite`)**: **PASS**
  - Unseen Mars projectile question -> `UPDATE_EXPERIMENT` (`g=3.72`, `v0=28`, `theta=35`, `m=3`, exact `F_g=11.16 N`, `t=8.6378 s`, `R=198.12 m`)
  - Parameter change (`35 -> 45 deg`) -> automatic grounded before/after velocity-component & range explanation
  - Contextual apex follow-up -> accurate `vy = 0 m/s`, constant `vx = 19.80 m/s`
  - Unsupported quantum tunneling question -> `UNSUPPORTED_SIMULATION` (`conceptual_only`) preserving active experiment
- **Live Gemini TTS (`POST /api/tutor/speech`, `gemini-2.5-flash-preview-tts`)**: **PASS** (`200`, 351 KB valid `audio/wav`)
- **Live Multimodal Voice Input (`POST /api/tutor/voice`, `gemini-3.5-flash-lite`)**: **PASS** (`200`, accurate transcript + `comparative_free_fall` experiment creation + grounded explanation)
- **Public Cloud Run Deployment & Live HTTPS Test**: **PENDING** (`gcloud` has no authenticated account or active project configured yet)

## Immediate Blocker & Required User Action
1. Authenticate `gcloud` (`gcloud auth login`) and provide the organizer-approved GCP Project ID (and existing Secret Manager secret name if one already exists, e.g. `GEMINI_API_KEY`).
2. Confirm approval to create/bind the Secret Manager secret (if needed) and deploy ThoughtLab to Cloud Run in `asia-southeast1` (`gcloud run deploy thoughtlab --source . --region asia-southeast1 --allow-unauthenticated`).
