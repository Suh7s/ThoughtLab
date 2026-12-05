# ThoughtLab — Status & Verification Tracker

Last updated: 2026-12-05 15:10 SGT (RELEASE COMPLETE — Publicly Deployed on Cloud Run)

## Live Deployment
- **Service**: `thoughtlab` (GCP Project: `justbuildlah26sin-6586`, Region: `asia-southeast1`)
- **Public HTTPS URL**: `https://thoughtlab-6lzyed4kcq-as.a.run.app`
- **Secret Manager**: `thoughtlab-gemini-api-key:latest` (`roles/secretmanager.secretAccessor` bound strictly to Cloud Run service account)
- **Runtime Models**: `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_TTS_MODEL=gemini-2.5-flash-preview-tts`

## Verification Matrix
- **Typecheck (`npm run typecheck`)**: **PASS**
- **Automated Tests (`npm test` — 49/49 across physics, server, client)**: **PASS**
- **Production Build (`npm run build`)**: **PASS**
- **Headless Chrome Multi-Viewport Audit (`1440x900`, `1280x800`, `390x844`)**: **PASS**
- **Live Gemini Text E2E (unseen Mars projectile, parameter change, apex follow-up, unsupported quantum tunneling)**: **PASS**
- **Live Gemini TTS (`POST /api/tutor/speech` WAV) & Multimodal Voice (`POST /api/tutor/voice`)**: **PASS**
- **Live Public Cloud Run HTTPS Verification (`GET /`, `GET /api/health`, `GET /api/capabilities`, `POST /api/tutor/turn`, security headers & CSP)**: **PASS**
- **Repository Hygiene (`.env` gitignored, zero secrets or build artifacts committed)**: **PASS**
