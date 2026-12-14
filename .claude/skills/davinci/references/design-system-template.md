# Design System Template

This is the fixed skeleton every davinci output must follow — same sections, same subsections, same table shapes, every time. Nothing here is content; it's the mold. The actual colors, type, and component values always come from the image(s) being analyzed, never from this file.

Do not add sections. Do not drop sections. If an image gives no evidence for a subsection (e.g. no visible form input anywhere in the source), still fill it in with a value that's consistent with the rest of the derived system rather than leaving it blank — a design system with gaps isn't usable.

---

# Design System Inspired by [Name]

## 1. Visual Theme & Atmosphere
One paragraph capturing the overall mood/feel the image conveys (e.g. "cutting-edge and tech-forward," "warm and handcrafted," "clinical and minimal") — then a "Key Characteristics" bullet list (6-8 bullets) naming the specific visual habits that produce that mood.

## 2. Color Palette & Roles
Break every color pulled from the image into roles, each with a name, hex code, and 1-sentence usage note:
### Primary
### Accent Colors
### Interactive
### Neutral Scale
### Surface & Borders

## 3. Typography Rules
### Font Family
Primary (display) and Secondary (UI/body) stacks, each with a real font name + realistic fallback stack.
### Hierarchy
Table with columns: Role | Font | Size | Weight | Line Height | Letter Spacing | Notes. Cover at minimum: Display 1, Display 2, Heading 3, Body Large, Body Regular, Link, Input, Caption.
### Principles
5-7 bullets on how/when to use each font and weight.

## 4. Component Stylings
### Buttons
Primary Button, Secondary/Ghost Button, Tertiary Button — each with Background, Text Color, Padding, Border Radius, Border, Font Size, Font Weight, Font Family, Height, Line Height, Hover State, Active State.
### Cards & Containers
Standard Card, Feature Card (Wide), Highlighted Container — each with the same property list as buttons (minus font weight rules that don't apply) plus Box Shadow and Width where relevant.
### Inputs & Forms
Text Input, Input Label, Input Helper Text — background, text color, padding, border radius/border, font, height, placeholder color, focus state, disabled state.
### Navigation
Primary Navigation, Navigation Link — background, text color, padding, active/hover link treatment.

## 5. Layout Principles
### Spacing System
Base unit + a spacing scale (8-12 steps) with a usage-context breakdown.
### Grid & Container
Max width, column strategy, section patterns (hero/feature/card grid/content block).
### Whitespace Philosophy
One paragraph on how generous or tight the spacing feels and why, tied back to the mood from section 1.
### Border Radius Scale
A scale from sharp to fully rounded with a use-case per step.

## 6. Depth & Elevation
Table: Level | Treatment | Use. Cover Flat, Subtle, Base, Medium, High, Extra (or the equivalent that fits the image — e.g. a flat-design source might only need 2-3 levels, don't force 6 if the source doesn't support it).

## 7. Do's and Don'ts
### Do
6-8 concrete, checkable rules.
### Don't
6-8 concrete, checkable rules — these should be the natural inverse of what would break the aesthetic captured in section 1.

## 8. Responsive Behavior
### Breakpoints
Table: Name | Width | Key Changes (Mobile/Tablet/Desktop/Wide).
### Touch Targets
Minimum size, recommended size, spacing between targets.
### Collapsing Strategy
How hero/cards/nav/forms/buttons/spacing behave as viewport shrinks.

## 9. Agent Prompt Guide
### Quick Color Reference
Short bullet list mapping role → color, for fast lookup.
### Iteration Guide
10-12 numbered, imperative rules an AI coding agent could follow verbatim to stay on-system (mirrors the Do's/Don'ts but written as direct build instructions with exact values, e.g. "Always use `#XXXXXX` for primary buttons").
