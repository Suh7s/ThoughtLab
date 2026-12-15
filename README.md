# ThoughtLab

**Throw a ball at 30°, then at 60°. Which one lands farther away?**

Make a prediction, watch both flights and try to land on a target 30 metres away. ThoughtLab has 28 interactive physics and math experiments. The public lab is free and runs in your browser. You can start without an account, an API key or an installation.

**[Try the two throws](https://suh7s.github.io/ThoughtLab/#guided=two-throws)**　·　[Watch the 48-second tour](https://suh7s.github.io/ThoughtLab/?tour)　·　[Browse all 28 labs](https://suh7s.github.io/ThoughtLab/#guided)　·　[Open the workbench](https://suh7s.github.io/ThoughtLab/)

[![Two throws at 20 m/s take different paths and land 35.31 metres from the starting point on level ground without air drag.](src/client/showcase/flight.png)](https://suh7s.github.io/ThoughtLab/#guided=two-throws)

The [interactive tour](https://suh7s.github.io/ThoughtLab/?tour) has nine chapters. Select a timestamp to watch or use the arrow beside it to open the experiment. You can also read the transcript or download the captioned video for class. The workbench loads independently of the video.

## Pick a question

| Experiment | What you can try |
| --- | --- |
| [A block on the brink](https://suh7s.github.io/ThoughtLab/#guided=first-slip) | Find the first whole degree where a block slips. Change friction and try again. |
| [The race through air](https://suh7s.github.io/ThoughtLab/#guided=falling-through-air) | Drop two balls of the same size. Change the mass, then take the air away. |
| [Build a three-second swing](https://suh7s.github.io/ThoughtLab/#guided=swing-time) | Tune a pendulum by changing the length of its string. |
| [Make two waves disappear](https://suh7s.github.io/ThoughtLab/#guided=silence) | Shift one wave until the two cancel at the point you measure. |
| [Bend a beam of light](https://suh7s.github.io/ThoughtLab/#guided=bend-light) | Find a material that bends a ray to 20° from the normal. |
| [Two clocks, one trip](https://suh7s.github.io/ThoughtLab/#guided=clocks) | Find a speed where one clock measures twice the interval of the other. |
| [A slope at one point](https://suh7s.github.io/ThoughtLab/#guided=slope) | Move along a parabola until the tangent has a slope of −3. |

Every guided lab starts with a prediction. Watch what changes, adjust one input, then use your measurements to explain the result. **Open full lab** brings your setup and the original into the simulation so you can keep experimenting.

**Teaching a class?** Copy a guided lab link or print a blank **Worksheet**. The link leaves out your answers. After the experiment, students can add their own explanation to a **Lab report** and print it or save it as a PDF. The explanation is cleared when they leave the report. Completed labs and notebook entries stay in the current browser when storage is available.

## Look closer

[![The projectile at its peak, with zero vertical velocity, a horizontal speed of 14.14 m/s, and a downward gravitational acceleration of 9.81 m/s².](src/client/showcase/workbench.png)](https://suh7s.github.io/ThoughtLab/)

In **Projectile**, turn on **Vectors** and choose **Moments → Peak**. The vertical velocity is zero. The horizontal velocity is still there, and gravity still pulls down. Drag along the path or step through time to see what changes on either side of the peak.

- **Compare** the original and current measurements side by side. Try “Moon”, “ramp 35 degrees” or “open pendulum” in the question box.
- **Measure** a trajectory from points in a local video or a CSV file. Compare your observations with the motion model.
- **Research** lets you vary a parameter across trials and export time series, JSON setups, LaTeX equations and a Jupyter notebook. The other 25 simulations offer a parameter plot, CSV data and shareable playback links.
- **Check the assumptions.** The three motion experiments use SI units. The other scenes include schematic illustrations. A percentage on the playback bar indicates an illustrative sequence. Check each model’s scope and validate results independently before using them in research.

## How it works

The [TypeScript physics models](src/shared/physics/) supply measurements to the [interactive workbench](src/client/App.tsx), [guided trials](src/client/lessons/models.ts) and [answer checks](src/client/lessons/investigation.ts). For a throw that starts and ends at the same height without air drag,

$$R = \frac{v_0^2 \sin(2\theta)}{g}.$$

At 20 m/s and 9.81 m/s², the range is 35.31 m at both 30° and 60°. The steeper throw spends longer in the air but covers less horizontal distance each second. Turn on air drag in the workbench to test where this rule breaks down.

The public [lab guide](src/client/state/localGuide.ts) handles supported commands and explanations locally. Compatible Chrome devices can opt in to [Gemini Nano](src/client/state/nano.ts) for English explanations. Chrome may need a large model download. If the model is unavailable or a request fails, the local guide remains usable. The simulation computes the numbers in either case.

## Run locally

[![CI](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml/badge.svg)](https://github.com/Suh7s/ThoughtLab/actions/workflows/ci.yml)

Use Node.js 22 and npm. To reproduce the public edition with a local static server, run the following from the repository root.

```sh
npm ci
npm run build:pages
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/pages
```

Open [the local lab](http://127.0.0.1:4173/#guided). GitHub Pages serves the contents of `dist/pages/` and an empty `.nojekyll` from the `gh-pages` branch.

<details>
<summary>Development and optional server edition</summary>

Run `npm run dev` after `npm ci` and visit [localhost:8080](http://localhost:8080). The [Express server](src/server/) supports Gemini conversations, microphone questions and spoken responses. For hosted model calls, copy `.env.example` to a new `.env` and set `GEMINI_API_KEY` on the server. Hosted API charges may apply. Keep credentials out of the client, the Pages build and Git.

The server recomputes experiment state and validates tutor actions against [shared contracts](src/shared/contracts.ts). The Express edition exposes `/healthz` and `/api/health`. GitHub Pages serves static files only.

```sh
npm run typecheck
npm test
npm run build
npm start
```

With the production server running, use another terminal to run `npm run smoke -- --url http://127.0.0.1:8080`.

[CI](.github/workflows/ci.yml) checks TypeScript, the test suite, production builds, dependencies and HTTP responses from the server and its Docker container. The optional [Cloud Run workflow](.github/workflows/deploy.yml) and [Cloud Build configuration](cloudbuild.yaml) are separate from the public Pages site.

</details>

[Lesson catalog](src/client/lessons/catalog.ts)　·　[Physics tests](tests/physics/)　·　[Client tests](tests/client/)　·　[Release checks](STATUS.md)
