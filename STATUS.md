# ThoughtLab release status

Updated 2026-12-14

## Public edition

[Open ThoughtLab](https://suh7s.github.io/ThoughtLab/) · [Guided labs](https://suh7s.github.io/ThoughtLab/#guided) · [Pages release ac4c3d1](https://github.com/Suh7s/ThoughtLab/commit/ac4c3d19ba4b0e3caf6a0e4df30e03cea093c8b5)

Each of the 28 simulations has a guided investigation with a prediction, an observation, a measurable challenge and an explanation. Try [two throws](https://suh7s.github.io/ThoughtLab/#guided=two-throws) or [the friction threshold](https://suh7s.github.io/ThoughtLab/#guided=first-slip). Each lesson includes a blank printable worksheet and a completed lab report. Results are stored in the browser when available. Links to lessons omit learner responses.

In the motion labs, drag along a path or open **Moments** to inspect the current state. Compare the original and current values, including the impact speed in free fall. The phone layout keeps a small live comparison visible while you change inputs. The 25 additional simulations preserve both setups in new comparison links and still accept older links.

The public site runs on GitHub Pages. The local guide handles supported questions and commands without API calls. **Lab guide** and **Tutor settings** offer optional English explanations with Gemini Nano on compatible Chrome devices. The model can require a large download. The local guide remains available during setup and when the model cannot answer.

The old temporary Cloud Run deployment is no longer available. The optional Express edition supports hosted Gemini calls with a server-side key. Its health routes are separate from the static site.

## Verification

| Check | Result |
| --- | --- |
| TypeScript, client and server | PASS |
| 196 automated tests across 14 suites | PASS |
| Production client and server build | PASS |
| Static Pages build and credential exclusion check | PASS |
| Production Express HTTP smoke tests without a key | PASS |
| All 28 lessons, numeric goals, hints, reports, review and progress reset in Chrome | PASS |
| Print preview of a blank worksheet and completed report | PASS |
| Desktop and touch playback, path scrubbing, peak, zoom, vectors, friction and mobile preview | PASS |
| Motion commands including Mars and Moon, all 25 library simulations and the local tutor | PASS |
| Share and restore a comparison in a fresh browser, legacy links and blocked local storage | PASS |
| Local video points, CSV, JSON, LaTeX and notebook exports | PASS |
| Automated accessibility checks on 16 Chrome screens and interaction states | PASS |
| Browser Prompt API test double for setup, inputs, success, failure, cancellation and opt-out | PASS |
| Real Gemini Nano generation | UNVERIFIED — Chrome 159 reported `LanguageModel.availability()` as `unavailable` in the test profiles. |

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
