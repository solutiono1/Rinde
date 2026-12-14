# Assets

Every image and icon shipped in the app, with its source, author and licence.
Nothing here is AI generated. Nothing goes into the build without a row in this
table and a licence that has been read, not assumed.

## Photography

| File | Subject | Source | Author | Licence | Used on | Resolution |
| --- | --- | --- | --- | --- | --- | --- |
| `app/app/public/img/auth-portrait.jpg` | Man checking his phone on a street | StockSnap, found through the Openverse API | Kristin Hardwick | CC0 1.0 Universal, public domain dedication | Signup and onboarding split screen, left panel | 600 x 900 |

Source record: `https://stocksnap.io/photo/man-browsing-3AJAX32ZFK`
Openverse record id: `4192b940-50d6-4f29-a118-b0cbe0473f4f`

CC0 1.0 waives all copyright, so no attribution is legally required. It is
recorded here anyway, because knowing where a file came from is the point of
this document.

### Known limitation

This file is 600 x 900. That is the largest size the Openverse thumbnail proxy
serves, and it is soft on a high density display behind a half screen panel.

It is at that size because the obvious higher resolution sources are not
reachable from the build environment:

| Host | Result | Note |
| --- | --- | --- |
| `unsplash.com` | 403 | Blocks the container, in curl and in a real browser |
| `www.pexels.com` | 403 | Cloudflare interstitial |
| `cdn.stocksnap.io` | 403 | Cloudflare, so the original behind the Openverse record cannot be fetched directly |
| `upload.wikimedia.org` | 429 | Rate limited; the Commons search API itself answers fine |
| `api.openverse.org` | 200 | Works, but caps its proxy at 600 x 900 |

The fix is an Unsplash API key, which is free and lifts this to 2400px or more
at the correct licence. Until then the photograph is real and correctly
licensed, just not as sharp as it should be.

## Icons

### 2D line icons

| Set | Source | Licence | Version | Used on |
| --- | --- | --- | --- | --- |
| Lucide | `https://lucide.dev`, installed as the `lucide-react` npm package | ISC | 1.91.0 | App rail, quick actions, activity rows, FAQ control, product screenshot rail |

Lucide is the community continuation of Feather. ISC permits use and
redistribution with the copyright notice, which ships inside the package.
Nothing is hotlinked: the icons are React components compiled into the bundle.

### Token logos

| File | Token | Source | Licence | Used on |
| --- | --- | --- | --- | --- |
| `app/app/public/img/coin/usdc.svg` | USD Coin | spothq/cryptocurrency-icons | CC0 1.0 | Wallet asset list |
| `app/app/public/img/coin/xlm.svg` | Stellar Lumens | spothq/cryptocurrency-icons | CC0 1.0 | Wallet asset list |
| `app/app/public/img/coin/sol.svg` | Solana | spothq/cryptocurrency-icons | CC0 1.0 | Held, not wired yet |
| `app/app/public/img/coin/eth.svg` | Ether | spothq/cryptocurrency-icons | CC0 1.0 | Held, not wired yet |
| `app/app/public/img/coin/matic.svg` | Polygon | spothq/cryptocurrency-icons | CC0 1.0 | Held, not wired yet |
| `app/app/public/img/coin/avax.svg` | Avalanche | spothq/cryptocurrency-icons | CC0 1.0 | Held, not wired yet |

Source: `https://github.com/spothq/cryptocurrency-icons`, `svg/color/`.
Licence read at source on 2026-12-14: `LICENSE.md` is Creative Commons CC0
1.0 Universal, so these are public domain and need no attribution, though
the row above records where they came from anyway.

These are the issuers' own marks, taken from a set that collects them. No
logo on this list was drawn or generated here, and none is invented: BENJI
is a fund share rather than a listed token, so the wallet gives it a letter
chip instead of a mark that does not exist. The files are self hosted, not
hotlinked from GitHub.

### QR codes

Rendered in the browser by `qrcode.react` 4.2.0, ISC, no dependencies of its
own. Nothing is fetched from a QR service, so a deposit address never leaves
the page to be turned into an image.

### 3D objects

| File | Object | Source | Author | Licence | Used on |
| --- | --- | --- | --- | --- | --- |
| `app/app/public/img/3d/at.png` | At sign | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, Sign up panel |
| `app/app/public/img/3d/wallet.png` | Wallet | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, Money arrives panel; Home empty state |
| `app/app/public/img/3d/chart.png` | Pie chart | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, It earns panel |
| `app/app/public/img/3d/card.png` | Payment card | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, Spend it panel |
| `app/app/public/img/3d/lock.png` | Padlock | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, custody band |
| `app/app/public/img/3d/link.png` | Chain link | realvjy/3dicons | Vijay Verma | CC0 1.0 | Landing, chain list |
| `app/app/public/img/3d/3d-coin.png` | Coin | realvjy/3dicons | Vijay Verma | CC0 1.0 | Home, yield and earn card |
| `app/app/public/img/3d/rocket.png` | Rocket | realvjy/3dicons | Vijay Verma | CC0 1.0 | Held, not yet placed |

Source repository: `https://github.com/realvjy/3dicons`, commit `8884d59`,
`LICENSE` is the full CC0 1.0 Universal text.
Originals: `https://3dicons.sgp1.cdn.digitaloceanspaces.com/v1/dynamic/clay/<slug>-dynamic-clay.png`

These are rendered 3D objects, not AI output. The site offers four finishes:
clay, color, gradient and premium. Colour and gradient are purple, orange and
pink, which fight the Rinde palette, so the clay masters were taken and
recoloured.

What was changed, and why:

1. **Recoloured.** Each pixel's luminance is mapped through a six stop green
   ramp, `#042314` to `#f0fbf5`, so the original 3D shading is preserved and
   only the hue changes. A plain two point blend was tried first and went grey
   through the middle, which read as a rendering fault.
2. **Trimmed and squared.** Transparent margin removed, then padded back to a
   square and resized to 384 x 384, so every icon carries the same optical
   weight at the same CSS size.

CC0 waives all copyright, so modification and redistribution are permitted and
attribution is not legally required. It is recorded here regardless.

## Rules

1. No AI generated imagery anywhere in the product.
2. Every file gets a row here before it is committed.
3. Read the licence at the source. Do not infer it from the site's reputation.
4. Self host. Do not hotlink another service's CDN from production.
