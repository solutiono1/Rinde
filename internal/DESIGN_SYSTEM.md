# Rinde Design System

Binding visual rules for every Rinde surface. Built from first-hand study: three reference
sites screenshotted and read section by section, plus a 112 second screen recording of
Barister and Haawi analysed frame by frame at 30fps on 2026-12-14.

If a screen breaks a rule here, the screen is wrong.

**Reference hierarchy**
- **Haawi** is the system reference. Structure, copy brevity, colour blocking, dashboard patterns, 3D asset treatment.
- **Harvey and Barister** are the craft reference. Typographic gravitas, photographic auth pages, nav behaviour, motion.

Rinde takes the system from Haawi and the polish from Harvey and Barister. It copies neither.

---

## 1. The copy rules (read first, they bind hardest)

1. **No em dashes and no en dashes.** Not in UI copy, headings, body, button labels, page titles, meta descriptions or the favicon title. Use a comma, a colon, a full stop, or rewrite the sentence. This applies to every file that produces user-visible text.
2. **Headline: 8 words maximum.** Haawi ships "Give to causes you trust" at five words.
3. **Subhead: 25 words maximum, one sentence.** Haawi: "Your own giving fund. Deposit tUSD8, pick any nonprofit, and sign every grant right from your wallet."
4. **Card body: 30 words maximum.**
5. **A section gets one idea.** If it needs two paragraphs to explain, it is two sections or it is cut.
6. **No defensive headings.** `What "Rinde holds your keys" actually means` is an apology. Haawi writes "Platforms hold keys. We don't." Say the thing.
7. **No scare quotes.** If the phrase needs quotes to survive, rewrite it.
8. **Banned words** (also a legal rule, see `LEGAL_COMPLIANCE.md`): bank, neobank, guaranteed, always, never (except as rhetoric like "We don't"), insured, risk free, instant, safe.
9. Cut before you shrink. Over the word limit means delete words, not reduce the font size.

---

## 2. Measured motion spec

Taken frame by frame from the recording. These are observed values, not invented ones.

### Hero entrance (Barister, measured at 30fps)
| Property | Measured |
|---|---|
| Unit | One word at a time |
| Travel | Rises roughly 20px into place |
| Opacity | 0 to 1 across the move |
| Duration per word | ~400ms (about 12 frames) |
| Stagger between words | ~120ms (about 3 to 4 frames) |
| Easing | Decelerating, settles softly. Use `cubic-bezier(.2,0,0,1)` |
| **Order** | **Headline first. Nav wordmark and nav items arrive AFTER the headline finishes.** |

That last row is the detail that makes it read as designed by a person. Content leads, chrome
follows. Most sites do the reverse. Rinde does it Barister's way.

### Hero product shot (Haawi)
The dashboard card is **scroll linked**: it scales up and translates upward as the page scrolls,
growing toward the viewport rather than sitting still. Bind scale and translateY to scroll
progress over the hero's height. Keep scale subtle, roughly 0.92 to 1.0.

### Everything else
| Context | Duration | Notes |
|---|---|---|
| UI state change (hover, focus, tab switch) | 120 to 200ms | |
| Section reveal on scroll | 400ms, 80ms stagger | Fire once, never replay on scroll back |
| Decorative | 800ms maximum | |
| Button active | Instant `translateY(2px)` | Lifted from Haawi's measured spec |

Honour `prefers-reduced-motion` on every animation. No exceptions. Money values never animate
their digits while a transaction is pending.

Library: **Motion** (`motion`) for all of the above. It is installed globally. The other twelve
libraries are for specific jobs only, listed in section 8.

---

## 3. Page architecture

Barister's scroll order, confirmed from the recording. This maps onto Rinde almost one to one
and is the structure to build against.

| # | Barister | Rinde equivalent |
|---|---|---|
| 1 | Hero: wordmark, segmented nav, two line headline, product shot on texture | Same |
| 2 | "Introducing Barister": centred heading, three lines, one black CTA, wide photograph | "Introducing Rinde", same shape |
| 3 | Tabbed feature band on bone: centred heading, pill tabs, two column panel that changes tint per tab | How it works, as tabs not as four cards |
| 4 | "Legal teams that move faster": dark band, testimonial carousel, big stat overlays, quote panel | Deferred. No testimonials until they are real, see `LEGAL_COMPLIANCE.md` item 10 |
| 5 | Closing band: one line left, one button right | Same |
| 6 | Dark footer: wordmark, descriptor, two link columns, back to top | Same |

### The tabbed feature band (replaces Rinde's card soup)
This is the single most valuable pattern in the recording. Centred heading, centred one line
subcopy, then a row of pill tabs. Below, a two column panel: left is a tinted card carrying a
small label chip, a heading, body and a text button; right is a white product UI card. **The
tint changes per tab** (Barister uses pale blue for Analyze, pale green for Build workflows,
cream for Share findings).

Rinde's four "How it works" steps become four tabs. Same information, one quarter of the
visual noise, and it shows the product four times instead of zero.

---

## 4. Tokens

### Typeface
| Role | Face | Why |
|---|---|---|
| Display | **Instrument Serif**, 400 | The Harvey and Barister gravitas the brand needs for money. Distinct from Haawi's Englebert so Rinde is not a clone. |
| Body and UI | **Manrope**, 400 to 600 | Taken directly from Haawi. Geometric, warm, strong numerals. |

Both confirmed available on Google Fonts. Two faces. A third needs this document changed first.

### Type scale
| Token | Desktop | Mobile | Face | Leading | Tracking |
|---|---|---|---|---|---|
| `display-xxl` | 96px | 44px | Instrument Serif | 0.95 | -2px |
| `display-xl` | 72px | 38px | Instrument Serif | 1.0 | -1.8px |
| `display-lg` | 56px | 34px | Instrument Serif | 1.05 | -1.5px |
| `display-md` | 40px | 28px | Instrument Serif | 1.1 | -1.2px |
| `heading-sm` | 24px | 20px | Manrope 600 | 1.33 | 0 |
| `body-xl` | 20px | 18px | Manrope 400 | 1.4 | 0 |
| `body-lg` | 18px | 16px | Manrope 400 | 1.6 | 0 |
| `body` | 16px | 16px | Manrope 400 | 1.6 | 0 |
| `body-sm` | 15px | 15px | Manrope 400 | 1.5 | 0 |
| `label` | 12px | 12px | Manrope 600, +0.06em, uppercase | 1.5 | |

Negative tracking on display is mandatory. Flattening it to 0 kills the voice.

### Colour (all ratios computed, see below)
| Token | Value | Use | Contrast |
|---|---|---|---|
| `canvas` | `#FFFFFF` | Default page background | |
| `canvas-alt` | `#F7F6F3` | Alternating bone band | |
| `band` | `#0E1A14` | Full bleed dark sections, footer | 17.85:1 with white |
| `ink` | `#101510` | All primary text | 18.47:1 on white |
| `ink-muted` | `#5C6B60` | Secondary copy | 5.63:1 on white |
| `hairline` | `#E3E1DA` | 1px rules, the only divider permitted | |
| `accent` | `#0A6B3D` | Primary buttons, links, focus rings | 6.60:1 with white text |
| `accent-bright` | `#12B268` | Small accents and status dots **on dark bands only** | 6.45:1 on band |
| `signal` | `#C2410C` | Testnet badges and warnings only | |

One accent. `#0F8A4D` was tested and rejected: 4.41:1 with white fails AA for button labels.

Tab tints, used only in the section 3 feature band: `#EEF4FF`, `#EFF8F1`, `#FDF6EC`, `#F4F0FA`.

### Space
4px base. Permitted values only: 4, 8, 12, 16, 24, 32, 40, 64, 80, 112.
Section to section on marketing pages: **80px minimum, 112px preferred.** This is the rule
most often broken.

### Radius
Buttons and inputs `7px`. Small buttons `6px`. Cards and product containers `12px`.
Full bleed bands `0`. No pills, no circles.

### Elevation
Single tier, exactly as Haawi. Depth comes from colour blocking, not shadows.
One shadow exists, for the floating product shot only: `rgba(0,0,0,.7) 0 26px 80px -24px`.
Never on text, never on small UI.

---

## 5. Hard rules

1. Hero contains exactly three things: headline, one sentence, one button.
2. One primary CTA per viewport. A second action is a text link.
3. **No bordered card may sit beside another bordered card.** Use the tabbed band or a colour band.
4. No underline inside a button, ever.
5. One left margin for the whole page. Container 1280px at 1440, 24px side padding at every breakpoint.
6. The product appears above the fold on the landing page, as a real screenshot.
7. Money is always Manrope with `font-variant-numeric: tabular-nums`. Never the display serif.
8. Focus visible is a 2px solid `accent` outline on every interactive element.
9. Photography of people reflects the actual user base, which is African consumers.
10. **No AI generated imagery or icons anywhere.** See section 6.

---

## 6. Asset sources (verified 2026-12-14)

Every asset must come from a real library with a real licence. Nothing generated.

| Need | Source | Licence | Status |
|---|---|---|---|
| Photography | [Unsplash](https://unsplash.com) | Unsplash Licence, free commercial, no attribution required | Standard |
| Photography | [Pexels](https://www.pexels.com) | Pexels Licence, free commercial | Standard |
| 3D objects | [3dicons.co](https://3dicons.co) | CC0, confirmed on site: "without worrying about licenses or budgets" | Reachable, verified |
| 2D icons | [Lucide](https://lucide.dev) | ISC | Reachable, verified |
| Brand marks | Simple Icons | CC0 | For chain logos |

3dicons ships PNG at 2400x2400 plus Blender and glTF sources, which is what Haawi's glossy
objects look like in kind. Treat them the Haawi way: one object per tinted card, soft lighting,
pastel card behind it.

Shapefest was considered and **rejected for now**: its free tier caps at 512x512 and the licence
needs checking for distributed products. Not worth the ambiguity.

**Photo direction.** Barister's auth page is the model: a full height photograph on the left
half, form on the right. Real people, warm interiors, shallow depth of field, a human looking
at or handling something. For Rinde: African users with phones and laptops in real homes,
markets and small businesses. Not stock handshakes. Not laptops on empty desks.

Before any photo ships, record its source URL and licence in `internal/ASSETS.md`.

---

## 7. Current build audit

From the running dev server, 2026-12-14. Twelve defects, severity order.

| # | Defect | Rule |
|---|---|---|
| 1 | No display typeface. One sans at one weight does everything. | 4 |
| 2 | Hero headline about 34px. Barister's is 64px, Haawi's is 100px. | 4 |
| 3 | Hero is left half only, right half empty. A hole, not whitespace. | 5.1 |
| 4 | Product never appears on the landing page. | 5.6 |
| 5 | Card soup, three consecutive bordered grids. | 5.3 |
| 6 | Underlines inside buttons. Reads unstyled. | 5.4 |
| 7 | Mid green CTA reads as generic money green. | 4 |
| 8 | Section headings about 22px, too close to their content. | 4 |
| 9 | Three different left margins on one page. | 5.5 |
| 10 | `What "Rinde holds your keys" actually means`, defensive and scare quoted. | 1.6, 1.7 |
| 11 | Chain pills wrap 7 then 3 at uneven widths. | |
| 12 | No human presence anywhere. | 5.9 |

---

## 8. Motion library map

All installed globally in the cloud environment, see `DEV_TOOLS.md`.

| Job | Library |
|---|---|
| All UI motion, scroll linking, layout, gestures | `motion` |
| Timeline sequences | `animejs` |
| After Effects authored illustration | `lottie-web` |
| Canvas 2D scenes and charts | `konva`, `two.js` |
| Value smoothing | `ola`, `shifty`, `tweenjs` |
| Rendered explainer video | `@motion-canvas/*`, `manim` |
| 3D and WebGL | `lume` |

---

## 9. Build order

The flow and UX do not change. This is finishing work on screens that already function.

1. Fonts, tokens, button and underline fix. Mechanical, highest impact per hour.
2. Hero rebuild: `display-xxl` headline, one sentence, one accent button, product shot right, with the measured word stagger and nav arriving last.
3. Replace card soup with the tabbed feature band.
4. Unify to one margin and 80 to 112px section rhythm.
5. Auth pages: Barister split layout, real photograph left, form right.
6. Source photography and 3D objects, fill the empty zones, log every asset.
7. Motion pass last. Motion on a broken layout only animates the breakage.
