# ThoughtLab release status

Updated 2026-12-13

## Public edition

[Open ThoughtLab](https://suh7s.github.io/ThoughtLab/) · GitHub Pages · branch `gh-pages` · release `eb05405`

The three core experiments and 25 additional simulations run in the browser. **More labs** opens a searchable gallery with topic filters. **Browse** pauses the simulation and preserves its setup and playhead until another lab is selected. **Lab guide**, **Advanced settings** and **Measurements, equations & graphs** open on demand. The static site uses the offline guide by default. **Lab guide** and **Tutor settings** offer optional English explanations with Gemini Nano on compatible Chrome devices. Select **Turn on** or **Download & use** to opt in for the current page session. The first download may require several GB. The local guide stays available during setup and handles unavailable models and failed requests. Commands and numeric results always come from the local lab. The Pages tutor requires no server, key or paid AI service. Each library simulation has its own **Lab guide**.

Try “Moon”, “What happens at the apex?”, “turn on air drag”, “ramp 35 degrees”, “static friction 0.9”, “show vectors” or “open pendulum”.

The previous temporary Cloud Run deployment is no longer available. The Express edition retains the Gemini integrations and requires a server-side key and a configured host.

| Check | Result |
| --- | --- |
| TypeScript | PASS |
| Automated tests (154) | PASS |
| Production client and server build | PASS |
| Static Pages build | PASS |
| Chrome playback, input limits, motion, responsive layout for all 25 library scenes | PASS |
| Chrome gallery, topic filters, saved playhead and workspace widths from 320 to 1440 px | PASS |
| Local named experiments, new and legacy links, time-series CSV | PASS |
| Chrome offline answers and controls across all 28 experiments | PASS |
| Browser Prompt API test double for setup, progress, grounded inputs, replies, failure fallback, cancellation and opt-out | PASS |
| Real Gemini Nano generation | UNVERIFIED — Chrome 159 reported `LanguageModel.availability()` as `unavailable` in the test profiles. |
| Local production HTTP smoke checks | PASS |
| Public Chrome checks at desktop, tablet and phone widths | PASS |
| Public ramp friction, Mars, Moon and prediction checks | PASS |
| Graph models, sweeps, notebook, links and file exports | PASS |
| Public local video point capture and setup import | PASS |

## Previous server release (archived)

Last updated: 2026-12-05 15:10 SGT (RELEASE COMPLETE — Publicly Deployed on Cloud Run)

### Previous deployment
- **Service**: `thoughtlab` (GCP Project: `justbuildlah26sin-6586`, Region: `asia-southeast1`)
- **Public HTTPS URL**: `https://thoughtlab-6lzyed4kcq-as.a.run.app`
- **Secret Manager**: `thoughtlab-gemini-api-key:latest` (`roles/secretmanager.secretAccessor` bound strictly to Cloud Run service account)
- **Runtime Models**: `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_TTS_MODEL=gemini-2.5-flash-preview-tts`

### Previous verification matrix
- **Typecheck (`npm run typecheck`)**: **PASS**
- **Automated Tests (`npm test` — 49/49 across physics, server, client)**: **PASS**
- **Production Build (`npm run build`)**: **PASS**
- **Headless Chrome Multi-Viewport Audit (`1440x900`, `1280x800`, `390x844`)**: **PASS**
- **Live Gemini Text E2E (unseen Mars projectile, parameter change, apex follow-up, unsupported quantum tunneling)**: **PASS**
- **Live Gemini TTS (`POST /api/tutor/speech` WAV) & Multimodal Voice (`POST /api/tutor/voice`)**: **PASS**
- **Live Public Cloud Run HTTPS Verification (`GET /`, `GET /api/health`, `GET /api/capabilities`, `POST /api/tutor/turn`, security headers & CSP)**: **PASS**
- **Repository Hygiene (`.env` gitignored, zero secrets or build artifacts committed)**: **PASS**
