---
name: davinci
description: >
  /davinci is Endurance's design-system reverse-engineering skill. Trigger this skill
  whenever the user types /davinci, uploads or references an inspiration image — a
  Pinterest pin/board screenshot, a UI screenshot, a photo of a physical space, a mood
  image — and wants a design system, brand aesthetic, style guide, or "vibe" extracted
  from it and turned into something usable for building a site or product. Also trigger
  on "davinci", "make me a design system from this", "turn this pin into a design system",
  "extract the design system from this image", or any request to reverse-engineer a visual
  reference into concrete design tokens. If the user types /davinci with no image attached
  yet, ask for the image before doing anything else. Do not use for building the actual
  UI/landing page — that's a separate step this skill's output feeds into.
---

# davinci

davinci reads an inspiration image the way a design lead would — not to describe it, but to reverse-engineer it into a build-ready design system doc. Input is visual (a picture). Output is always the same fixed document shape, filled in fresh each time from what's actually in the image.

## The one rule that matters

**Structure is fixed. Content is never fixed.**

`references/design-system-template.md` is the mold — same 9 sections, same subsections, same tables, every single time, no exceptions, no reordering, no skipping. But every color, font, spacing value, and component spec inside that mold comes entirely from the image being analyzed in this run. Never carry over values from a past run, from the Injective example this template was originally derived from, or from a "default" palette in memory. If the image is warm terracotta and hand-lettered serif, the output is warm terracotta and hand-lettered serif — full stop.

## Workflow

### 1. Get the image(s)
If no image has been shared yet, ask for it — a Pinterest screenshot, saved pin, photo, or a few images that form a moodboard. Multiple images are fine and often better (a Pinterest board rarely has just one pin); synthesize one coherent system across all of them rather than producing a separate doc per image. If images pull in genuinely different directions, say so and ask which should lead, rather than averaging them into something generic.

### 2. Look, don't skim
View the image(s) directly and actually study them before writing anything:
- **Color** — pull the actual dominant hex values you can see: background, primary accent, secondary accent, text colors, any surface tones. Don't round to "some blue" — commit to a specific hex, the way a real design system does. Where an exact value isn't visible (e.g. an implied hover state), extrapolate a value consistent with the palette's saturation/lightness pattern.
- **Type** — the image usually won't name a font, so infer intent from letterforms, weight, spacing, and mood (serif vs. sans, condensed vs. wide, geometric vs. humanist), then commit to a real, sourceable font name that matches (plus a realistic fallback stack). If literal text is visible in the image, look closely — it may closely match an identifiable typeface family.
- **Density & spacing** — is it tight and dense or airy and generous? This drives the entire spacing scale and whitespace philosophy.
- **Shape language** — sharp corners or rounded? Heavy shadows or flat? This drives border radius and elevation.
- **Component cues** — if buttons, cards, or inputs are visible, read their real proportions (padding-to-height ratio, corner radius relative to height) rather than inventing generic ones.
- **Overall mood** — one or two adjectives that would tell a stranger the feeling in a sentence (e.g. "moody and expensive," "playful and loud," "quiet and clinical").

### 3. Fill the template
Work through `references/design-system-template.md` section by section, in order. Every value should be concrete and specific (real hex codes, real px values, real font names) — never vague placeholders like "a nice blue" or "medium spacing." Where the source image doesn't show direct evidence for something (most images won't show a disabled input state, for instance), extend the system logically rather than inventing something unrelated — ask "what would this same design language do here?"

### 4. Name and save it
Ask what the project/brand is called if it isn't already clear from context, and title the doc `# Design System Inspired by [Name]`. Save the output as a markdown file named `<project-slug>-DESIGN.md` to the outputs folder and present it, the same way the reference doc this template was built from is named (`injective_com-DESIGN.md`).

## What "good" looks like

The test isn't "does this look like a nice design system" — it's "could someone hand this doc plus zero access to the original image to a coding agent, and have it build something that looks like it came from the same visual world as the pin." That means specificity beats flourish: real hex codes over color adjectives, real px values over "generous padding," named font pairings over "a modern sans-serif."
