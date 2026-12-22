# Design System Inspired by Haawi

Reverse engineered by `/davinci` from full page captures of haawi-ten.vercel.app
plus its shipped stylesheet. Every hex below was sampled from pixels; every
font, radius, easing and shadow was read out of the live CSS rather than
guessed. Where a value is extrapolated it says so.

---

## 1. Visual Theme & Atmosphere

Serious money, told in a friendly voice. The page opens on a real photograph of
a blue sky, dark and slightly grainy, with a crisp product screenshot sitting on
top of it like an object placed on a table. Then it marches through full bleed
colour bands, royal blue, near black, white, true black, each one owning a single
idea. The typography is the whole trick: a rounded, almost hand drawn display
face carries every headline, including the ones about custody and settlement,
while a neutral grotesque handles all the small print. The casual face says
"this will not be hard". The photography, the tiny body copy and the restraint
everywhere else say "this is real infrastructure". It is warm and institutional
at the same time, and that tension is the brand.

**Key Characteristics**

- Full bleed colour bands, one idea per band, with hard edges between them and no gradient transitions
- A real photograph in the hero, darkened, never a flat colour or an illustration
- Display type set enormous (96px) and body type set small (14 to 15px), an extreme size ratio of roughly 7:1
- One accent colour, `#2A5CE6`, used for every single interactive element across the whole page
- A second accent, mint `#5EE9B5`, reserved exclusively for the payoff line of a two line headline
- Glossy 3D objects as the only decoration, floating with no container, never a flat vector icon
- Photographic cards with the caption overlaid on the image, not stacked beneath it
- Buttons with a hard 4px bottom edge that compresses on hover, so they read as physical
- Near zero shadow discipline, a single soft navy tinted float for the product shot and nothing else
- A giant ghosted wordmark closing the footer, clipped by the viewport edge

---

## 2. Color Palette & Roles

### Primary

| Name | Hex | Usage |
| --- | --- | --- |
| Royal | `#2A5CE6` | The only accent. Every button, every link, every active state, the feature band background. |
| Ink | `#171717` | All headings and primary text on white. |
| Canvas | `#FFFFFF` | Default page background. |

### Accent Colors

| Name | Hex | Usage |
| --- | --- | --- |
| Mint | `#5EE9B5` | Second line of a two line headline on the royal band only. Never on white, never on a button. |
| Deep Sky | `#002450` | Top of the hero photograph overlay, darkest point behind the navigation. |
| Horizon | `#04587A` | Bottom of the hero photograph overlay where the sky meets cloud. |

### Interactive

| Name | Hex | Usage |
| --- | --- | --- |
| Royal | `#2A5CE6` | Button fill, link text, focus ring. |
| Royal Pressed | `#2649AB` | Extrapolated from the pressed sample in the band. Active button fill. |
| Edge Light | `#E5E7EB` | The 4px hard bottom edge under a light button. |
| Edge Light Hover | `#D1D5DB` | That edge after it compresses to 1px. |
| Edge Dark | `#050F28` | The same edge under a dark or royal button. |
| Edge Dark Hover | `#030A1A` | Its compressed state. |
| Rail Active | `#E6ECFF` | Background of the selected item in the product sidebar. |

### Neutral Scale

| Name | Hex | Usage |
| --- | --- | --- |
| Ink | `#171717` | Headings, body text on white. |
| Ink Strong | `#262626` | Labels inside tinted cards. |
| Ink Muted | `#737373` | Subheads, captions, all secondary copy. |
| Navy Ink | `#0B1E3F` | Question text in the FAQ and labels inside the product surface. |
| Smoke | `#1B1B1B` | Near black section band. Warmer than the footer on purpose. |
| Void | `#000000` | Footer only. |
| Ghost | `#2E2E2E` | The oversized wordmark watermark on the footer. |

### Surface & Borders

| Name | Hex | Usage |
| --- | --- | --- |
| Canvas | `#FFFFFF` | Page and card background. |
| App Surface | `#F6F8FA` | Background inside the product screenshot. |
| Tint Sky | `#DFF2FE` | Left feature card fill. |
| Tint Iris | `#EDE9FE` | Right feature card fill. |
| Product Navy | `#0E254D` | The dark balance card inside the product surface. |
| Hairline | `#E5E7EB` | Every divider, every FAQ row rule, every card border. |

---

## 3. Typography Rules

### Font Family

**Primary (display):** `Englebert, Georgia, serif`
Read directly from the shipped `@font-face`: `Englebert_Regular`, weight 400 only.
There is no second weight. All display emphasis comes from size, never from bold.
The shipped fallback metric override is `ascent-override: 116.39%; descent-override: 33.72%; size-adjust: 86.59%` against Arial, which is worth copying to stop the first paint jumping.

**Secondary (UI and body):** `Manrope, Arial, system-ui, sans-serif`
Shipped as a variable font covering weights 200 to 800, with fallback override
`ascent-override: 106.45%; descent-override: 29.96%; size-adjust: 100.14%`.

### Hierarchy

Sizes measured off a 1440px wide render. Values marked ~ are derived from glyph
extents rather than read from the stylesheet.

| Role | Font | Size | Weight | Line Height | Letter Spacing | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Display 1 | Englebert | ~96px | 400 | 1.0 | -0.01em | Hero headline, two lines, centred. Baseline to baseline measured at 95.5px. |
| Display 2 | Englebert | ~56px | 400 | 1.05 | -0.01em | Section headings. Centred on dark bands, left aligned on the royal band. |
| Heading 3 | Englebert | 32px | 400 | 1.1 | -0.01em | Card titles and the footer call to action. |
| Body Large | Manrope | 18px | 400 | 1.5 | 0 | Hero subhead only. |
| Body Regular | Manrope | 15px | 400 | 1.6 | 0 | Section subheads and all running copy. Deliberately small against the display size. |
| Link | Manrope | 14px | 500 | 1.5 | 0 | Underlined when sitting on a photograph, otherwise `#2A5CE6` with no underline. |
| Input | Manrope | 14px | 400 | 1.5 | 0 | Search field inside the product surface. |
| Caption | Manrope | 12px | 600 | 1.5 | 0.06em to 0.14em | Uppercase. Used for `AVAILABLE TO GIVE`, `GRANTS`, `CAUSES`. |

### Principles

- One display weight exists. If a headline needs more presence, make it bigger, never bolder.
- Never set body copy in the display face. The rounded face is for headlines and the wordmark only.
- Numerals always come from Manrope, never Englebert, so that figures in the product line up in columns.
- The size ratio between Display 1 and Body Regular is roughly 6.4:1. Preserve that gap; shrinking the headline or growing the body collapses the whole voice.
- Uppercase is only ever used at 12px with positive tracking between 0.06em and 0.14em. Never uppercase a headline.
- Negative tracking of -0.01em is applied to display sizes only. Body copy runs at zero.
- Two line headlines carry their meaning in the second line, which is the line that gets the mint colour.

---

## 4. Component Stylings

### Buttons

The defining mechanic is a hard bottom edge rather than a blur. A button sits on
a 4px solid edge in a darker tone of its own surface; on hover the edge
compresses to 1px and the button translates down 3px, so it reads as physically
depressed. No blurred shadow is involved at any point.

**Primary Button**

| Property | Value |
| --- | --- |
| Background | `#2A5CE6` |
| Text Color | `#FFFFFF` |
| Padding | 0 24px |
| Border Radius | 7px |
| Border | none |
| Box Shadow | `0 4px 0 0 #050F28` |
| Font Size | 15px |
| Font Weight | 600 |
| Font Family | Manrope |
| Height | 52px (measured at 52px by 175px on the footer call to action) |
| Line Height | 1.5 |
| Hover State | `box-shadow: 0 1px 0 0 #030A1A; transform: translateY(3px)` |
| Active State | Background `#2649AB`, shadow `0 0 0 0`, `transform: translateY(4px)` |

**Secondary / Ghost Button**

| Property | Value |
| --- | --- |
| Background | `#FFFFFF` |
| Text Color | `#171717` |
| Padding | 0 20px |
| Border Radius | 7px |
| Border | none |
| Box Shadow | `0 4px 0 0 #E5E7EB` |
| Font Size | 14px |
| Font Weight | 600 |
| Font Family | Manrope |
| Height | 36px (measured on the navigation pill) |
| Line Height | 1.5 |
| Hover State | `box-shadow: 0 1px 0 0 #D1D5DB; transform: translateY(3px)` |
| Active State | Background `#F6F8FA`, `transform: translateY(4px)` |

**Tertiary Button**

| Property | Value |
| --- | --- |
| Background | transparent |
| Text Color | `#2A5CE6` |
| Padding | 0 |
| Border Radius | 0 |
| Border | none, 1px underline when placed over a photograph |
| Box Shadow | none |
| Font Size | 14px |
| Font Weight | 500 |
| Font Family | Manrope |
| Height | auto, 24px minimum hit area |
| Line Height | 1.5 |
| Hover State | Text darkens to `#2649AB` |
| Active State | No transform. Text only controls never move. |

### Cards & Containers

**Standard Card** (tinted feature card)

| Property | Value |
| --- | --- |
| Background | `#DFF2FE` or `#EDE9FE`, alternating |
| Text Color | `#262626` |
| Padding | 32px |
| Border Radius | 16px |
| Border | none |
| Box Shadow | none |
| Width | 624px in a two column grid at 1440px |
| Height | 500px, fixed, so a pair always matches |
| Font Family | Englebert for the title, Manrope for everything else |
| Hover State | none. These cards are not interactive. |
| Active State | n/a |

**Feature Card (Wide)** (photographic card)

| Property | Value |
| --- | --- |
| Background | A real photograph, full bleed, no inset |
| Text Color | `#FFFFFF`, overlaid at the bottom left with 24px inset |
| Padding | 0 for the image, 24px for the overlaid caption |
| Border Radius | 16px |
| Border | none |
| Box Shadow | none |
| Width | 624px, same grid as the standard card |
| Height | 500px |
| Hover State | Caption underline thickens. The image does not scale. |
| Active State | n/a |

**Highlighted Container** (the product balance card)

| Property | Value |
| --- | --- |
| Background | `#0E254D` |
| Text Color | `#FFFFFF`, with labels in `#FFFFFF` at 60% |
| Padding | 24px |
| Border Radius | 8px |
| Border | none |
| Box Shadow | none inside the product; the product surface as a whole carries `0 10px 40px #0B1E3F1A` |
| Width | fills its column |
| Font Family | Manrope throughout, numerals tabular |
| Hover State | none |
| Active State | n/a |

### Inputs & Forms

**Text Input**

| Property | Value |
| --- | --- |
| Background | `#FFFFFF` |
| Text Color | `#0B1E3F` |
| Padding | 0 12px 0 36px when it carries a leading icon |
| Border Radius | 6px |
| Border | 1px solid `#E5E7EB` |
| Font | Manrope 14px / 400 |
| Height | 36px |
| Placeholder Color | `#737373` |
| Focus State | Border `#2A5CE6`, plus a 2px `#2A5CE6` ring at 20% alpha. Extrapolated; the capture shows no focused field. |
| Disabled State | Background `#F6F8FA`, text `#737373`, cursor not-allowed. Extrapolated. |

**Input Label**

| Property | Value |
| --- | --- |
| Font | Manrope 12px / 600, uppercase, 0.06em tracking |
| Color | `#737373` |
| Spacing | 8px below the label before the field |

**Input Helper Text**

| Property | Value |
| --- | --- |
| Font | Manrope 13px / 400 |
| Color | `#737373`, or `#2A5CE6` when it carries an action |
| Spacing | 6px under the field |

### Navigation

**Primary Navigation**

| Property | Value |
| --- | --- |
| Background | transparent over the hero photograph, `#FFFFFF` once scrolled past it |
| Padding | 24px 80px |
| Layout | Wordmark left, three links centred, a text link and one pill right |
| Height | 84px |

**Navigation Link**

| Property | Value |
| --- | --- |
| Font | Englebert 15px, the display face, not Manrope |
| Color | `#FFFFFF` over the hero, `#171717` on white |
| Padding | 8px 0 |
| Hover | Opacity to 70%. No underline, no colour change. |
| Active | No persistent active state in the marketing nav. Inside the product, the active item gets an `#E6ECFF` pill with `#2A5CE6` text and icon. |

---

## 5. Layout Principles

### Spacing System

Base unit **4px**. Every measured gap on the page is a multiple of it.

| Step | Value | Usage |
| --- | --- | --- |
| 1 | 4px | Icon to its label inside a chip. |
| 2 | 8px | Label to field, chip padding. |
| 3 | 12px | List row vertical padding in the product. |
| 4 | 16px | Gap between stacked body paragraphs. |
| 6 | 24px | Card inner padding, navigation vertical padding, caption inset. |
| 8 | 32px | Grid gutter between the two feature cards. Measured at exactly 32px. |
| 10 | 40px | Heading to its subhead. |
| 16 | 64px | Subhead to the content block beneath it. |
| 20 | 80px | Page side margin. Measured at exactly 80px on both sides. |
| 28 | 112px | Band top padding on mobile. |
| 40 | 160px | Band top and bottom padding on desktop. |

### Grid & Container

- Max content width **1280px**, produced by an 80px margin on each side of a 1440px viewport.
- Two column strategy for features: two equal columns of 624px with a 32px gutter. Cards are a fixed 500px tall so a pair never goes ragged.
- Hero: single centred column, roughly 56ch maximum for the subhead, with the product shot breaking wider than the text and bleeding off the bottom of the band.
- Feature band: a single full bleed colour panel with the headline top left and a 3D object top right, copy sitting low and small in the left column.
- Card grid: the photographic pair and the tinted pair use the same grid, so the page reads as one rhythm even though the card treatments differ.
- Content block: FAQ rows run the full 1280px with a `#E5E7EB` rule under each, no card, no container.

### Whitespace Philosophy

Generous to the point of being theatrical, and deliberately uneven. The bands
are tall, roughly 1550px for the royal band and 2500px for the near black one at
desktop, and inside them the content occupies maybe half the height. That empty
space is what lets a 96px headline in a casual face read as confident rather
than loud: the page is never crowded, so nothing has to compete. The one place
the system goes tight is body copy, which is small and set close under its
heading. The result is the mood from section 1, institutional calm carrying a
friendly voice, because the restraint lives in the layout while the warmth lives
in the type.

### Border Radius Scale

| Step | Value | Use |
| --- | --- | --- |
| None | 0 | Full bleed colour bands, photographic hero, section edges. |
| XS | 5px | Chips and small status pills. |
| SM | 6px | Inputs and search fields. |
| MD | 7px | All buttons. |
| LG | 8px | Panels inside the product surface, such as the balance card. |
| XL | 16px | Marketing cards, both tinted and photographic, and the product shot frame. |
| Full | 999px | Avatars and circular progress rings only. |

---

## 6. Depth & Elevation

Haawi is close to flat. It has five levels, not six, and forcing more would
misrepresent it. Depth comes from colour blocking and from one hard edged
button mechanic, not from blur.

| Level | Treatment | Use |
| --- | --- | --- |
| Flat | No shadow, no border. Separation by background colour alone. | Colour bands, tinted cards, photographic cards. |
| Hairline | `1px solid #E5E7EB` | FAQ row rules, product surface dividers, input borders. |
| Tint | A filled block in `#DFF2FE`, `#EDE9FE` or `#E6ECFF` | Feature cards and the active sidebar item. Separation without any edge at all. |
| Edge | `0 4px 0 0` in a darker tone of the element's own surface | Buttons only. Compresses to `0 1px 0 0` on hover. This is the single mechanic that makes the page feel physical. |
| Float | `0 10px 40px #0B1E3F1A` | The product screenshot in the hero, and nothing else on the page. Navy tinted, 10% alpha, wide and very soft. |

---

## 7. Do's and Don'ts

### Do

- Give each section one full bleed background colour and one idea, with a hard edge between bands.
- Set headlines in Englebert at 56px or larger with -0.01em tracking.
- Put the payoff of a two line headline on the second line and colour it `#5EE9B5`, on the royal band only.
- Use `#2A5CE6` for every interactive element on the page, with no exceptions.
- Put a 4px hard bottom edge under every button and compress it to 1px on hover with a 3px downward translate.
- Keep body copy at 14 to 15px even when the headline above it is 96px.
- Use a real photograph or a glossy 3D render whenever a section needs an image.
- Hold the side margin at exactly 80px and the card gutter at exactly 32px on desktop.

### Don't

- Don't use a blurred drop shadow on anything except the one product screenshot.
- Don't bold a headline. Englebert ships a single weight and the system depends on that.
- Don't set body copy, numerals or table data in the display face.
- Don't introduce a third accent colour. Mint and royal are the whole range, and mint is confined to one position.
- Don't put mint on a button, on white, or on a near black band. It only works on `#2A5CE6`.
- Don't use flat vector icon illustrations in a marketing section. The system uses photographs and 3D renders, and a flat icon will read as a different brand.
- Don't let a section run more than two short sentences of body copy. The page carries its argument in headlines.
- Don't round card corners past 16px or button corners past 7px. Softer corners pull the whole thing toward a toy.

---

## 8. Responsive Behavior

### Breakpoints

| Name | Width | Key Changes |
| --- | --- | --- |
| Mobile | up to 767px | Display 1 drops to 44px, Display 2 to 34px. Side margin 20px. Single column. Centre navigation collapses to a menu button. Product shot shows only its main panel, sidebar hidden. |
| Tablet | 768px to 1023px | Display 1 at 64px. Side margin 40px. Feature cards stack to one column at full width, height becomes auto rather than fixed 500px. |
| Desktop | 1024px to 1439px | Display 1 at 80px. Side margin 48px. Two column grid returns, gutter 24px. |
| Wide | 1440px and up | Full system as measured. 80px margin, 1280px content, 32px gutter, Display 1 at 96px. Content stops growing past 1280px and the margins absorb the rest. |

### Touch Targets

- Minimum 44px by 44px for anything tappable.
- Recommended 52px, which is the height the primary button already uses, so the desktop and touch sizes agree.
- Minimum 8px between adjacent targets; 16px between any two targets that trigger money movement.

### Collapsing Strategy

- **Hero:** stays centred at every width. The product shot narrows but never crops its left sidebar away until mobile, where the sidebar is dropped entirely rather than squeezed.
- **Cards:** the two column grid becomes one column below 1024px. Fixed 500px height is released to auto at that point, because a stacked fixed height card leaves dead space.
- **Photographic cards:** keep the overlaid caption at every width. Do not move the caption below the image on mobile; the overlay is the pattern.
- **Nav:** the three centre links collapse into a menu button below 768px. The wordmark and the primary pill stay visible at every width.
- **Forms:** fields go full width below 768px and labels stay above the field rather than beside it at any width.
- **Buttons:** full width below 768px, auto width above. The 4px bottom edge is kept at every size.
- **Spacing:** band padding steps 160px desktop, 112px tablet, 64px mobile. Side margin steps 80px, 48px, 40px, 20px.

---

## 9. Agent Prompt Guide

### Quick Color Reference

- Page background: `#FFFFFF`
- Primary text: `#171717`
- Secondary text: `#737373`
- Accent, every interactive element: `#2A5CE6`
- Headline payoff line, royal band only: `#5EE9B5`
- Feature band: `#2A5CE6`
- Dark section band: `#1B1B1B`
- Footer: `#000000`
- Footer watermark: `#2E2E2E`
- Tinted cards: `#DFF2FE` and `#EDE9FE`
- Product surface: `#F6F8FA`
- Product dark card: `#0E254D`
- Active sidebar item: `#E6ECFF`
- All dividers and borders: `#E5E7EB`
- Product shot shadow: `0 10px 40px #0B1E3F1A`

### Iteration Guide

1. Load exactly two fonts: `Englebert` at weight 400 and `Manrope` across 200 to 800. Load nothing else.
2. Set every heading in Englebert at 400 with `letter-spacing: -0.01em`. Never apply `font-weight: bold` to a heading.
3. Set every paragraph, label, number and form control in Manrope. Body copy is 15px, captions 12px uppercase with 0.06em tracking.
4. Set the hero headline to 96px with `line-height: 1.0` at 1440px, and step it to 80px, 64px and 44px at 1024px, 768px and 480px.
5. Use `#2A5CE6` for every button fill, link and focus ring. If a design calls for a second interactive colour, use `#2A5CE6` anyway.
6. Give every button `height: 52px`, `border-radius: 7px`, `padding: 0 24px` and `box-shadow: 0 4px 0 0 #050F28`. On hover set `box-shadow: 0 1px 0 0 #030A1A` and `transform: translateY(3px)`.
7. Apply `border-radius: 16px` to cards, `8px` to panels inside the product, `6px` to inputs and `7px` to buttons. Use no other radius.
8. Give cards no shadow and no border. Separate them from the page with `#DFF2FE`, `#EDE9FE` or a photograph.
9. Apply `box-shadow: 0 10px 40px #0B1E3F1A` to exactly one element per page, the product screenshot. Every other element has no blurred shadow.
10. Hold the page margin at 80px and the grid gutter at 32px above 1280px, and use the 4px base scale for every other gap.
11. Animate with `cubic-bezier(0.22, 1, 0.36, 1)`. Use 150ms for hover and focus, 300ms for an element entering, 500ms to 700ms for a scroll linked reveal.
12. Use `#5EE9B5` once per page at most, on the second line of a headline sitting on `#2A5CE6`, and never anywhere else.
