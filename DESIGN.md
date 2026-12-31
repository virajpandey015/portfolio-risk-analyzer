# Portfolio Lab interface

These rules cover the native site: the landing page and every workspace view. Shared workspace rules live at the end of `web/workspace-theme.css`; story layouts are in `web/story.css`.

- **Colour:** ground `#050C09`, panel `#0C1A15`, ink `#ECE7DC`, muted ink `#B4C2BA`. Light mode uses paper `#F3EEE2`. Jade marks a gain and coral a loss, always with a sign or label. Neutral chart lines are ink, then gold.
- **Gold:** `#C9A35B` fills one action per view. Give every other button the `quiet` class.
- **Type:** Playfair Display 600 for headings; Inter for everything else, including headings that carry values. Labels are 11px tracked capitals.
- **Shape:** 2px corners, hairlines, no shadows and no gradient boxes.
- **Motion:** 150-200ms, `cubic-bezier(.23,1,.32,1)`, `.97` on press, still under reduced motion. Motion explains a change or confirms a tap. Illustrations play once when they come into view; only the candle backdrop and the ticker loop, and the pause control stops both. Reuse `web/slide.mjs` for movement and `web/roll.mjs` for numbers.
- **Voice:** calm and plain. Label demo results "sample". No emoji.

The sections below describe the separate Python notebook at `/classic/`.

## After-hours notebook

Portfolio Lab now uses a coherent illustrated study, inspired by the sense of place and guide interactions at QuantTrain (https://quanttrain.pages.dev/). Its scenery and character are original; no reference artwork or character was copied.

Warm paper, green ink, brass accents, serif headings, and plain explanations carry through all four pages. The painted study appears on the homepage only; notebook pages open with a plain title and description. An analyst's note (an ink "PL" monogram and a margin note) reads each page's result, suggests a next step, and defines one term. Notes are deterministic and tied to the current analysis, with an explicit disclosure; no live model, chat, or adviser is involved. They can be hidden. The page stamps reflect actual views opened in the browser session and reset with that session.

Motion uses CSS only: slow background movement, a small character breathing movement, lamp glow, fireflies, tea steam, and short page transitions. All decorative motion can be stopped with Scene motion; prefers-reduced-motion disables animations and transitions. Focus mode hides the scene and guide without changing calculations. No remote fonts, scripts, or image services are required at runtime. Streamlit serves the bundled art from static/art.

Artwork was generated with OpenAI's built-in image generation tool, then copied unchanged into this repository. These are AI-assisted illustrations, not manually painted artwork. The finance calculations remain in risk.py and were not changed for this visual update.

Assets:
- static/art/after-hours-study.png

## Scene prompt

Use case: illustration-story. Asset type: original wide illustrated background for a portfolio research app. Create a beautiful hand-painted anime-style background, cinematic wide landscape around 16:9, showing an after-hours analyst's small wooden study overlooking a hillside railway town. A broad open window frames indigo hills, a softly lit railway viaduct in the middle distance, amber town windows, a small observatory dome and a few stars. Foreground on the RIGHT: warm brass desk lamp, stacked notebooks, fountain pen, a ceramic tea cup, leafy plant, and the edge of an old wooden desk. No people. The LEFT half should remain compositionally quiet, darker navy blue wall/window sky, for real UI text overlay; do not draw text. Rich painterly detail, thoughtful environmental storytelling, soft clean anime background linework, warm cream and brass against midnight teal and desaturated blue, an inviting human place to think. Draw physical architecture and objects, not a website screenshot. No charts, graphs, dashboards, numbers, lettering, logos, watermarks, purple neon or glossy futuristic screens. Original scene, not an imitation of any specific existing artwork.

## Guide prompt

Use case: illustration-story. Asset type: original transparent character cutout for a friendly portfolio research notebook interface. Draw one original young adult research assistant character, about 24 years old, half body from waist up, relaxed three-quarter view facing slightly LEFT. Short softly tousled dark chestnut hair, thoughtful warm brown eyes, thin round bronze glasses, cream shirt with rolled sleeves under a muted olive overshirt, holding a small worn tan notebook and fountain pen at waist height. Calm friendly expression, approachable and quietly smart rather than a salesman. Hand-painted anime character illustration with clean fine linework, natural restrained proportions, soft warm amber rim-light on the right, subtle midnight blue shadows matching a cozy evening study. Character centered with generous transparent margin and a fully transparent background. No environment, no frame, no writing, no logos, no graphs, no extra characters, no floating accessories, no cropped head, no photorealism.


## Window homepage

The existing scene fills the first screen, without the character. One native, keyboard-accessible button opens the notebook; a second pauses decorative motion. Window view returns home. The workspace remains mounted but hidden while home is visible so keyed and unkeyed inputs, uploads, and saved scenarios retain their session state. Calculations stay local to the same session; simulations still run only on request. The homepage uses the existing bundled artwork, with CSS cloud, light, steam, and slow scene movement.
