# Assets

Every image and icon shipped in the app, with its source, author and licence.
Nothing here is AI generated. Nothing goes into the build without a row in this
table and a licence that has been read, not assumed.

## Photography

Everything in this section is a real photograph taken by a person. Nothing is
generated.

### Landing slideshow

Eight 3:4 cards, 1136 x 1514 each, cropped server side by the Unsplash CDN with
`fit=crop&crop=faces,entropy` so the subject is never cut badly, then encoded to
WebP at quality 78.

The register is taken from Haawi's own two photo cards, `image7.webp` and
`black-laptop.webp`, fetched and looked at: one person, warm interior, shallow
depth of field, no crowd. The subject of each card is one step of what Rinde
does, in the order the product does it.

| File | Subject | Unsplash photo id | Caption on site |
| --- | --- | --- | --- |
| `app/app/public/img/photo/photo-1.webp` | Woman working on a laptop on a cafe sofa | `photo-1543269866-487350d6fa5e` | Sign up, no seed phrase |
| `app/app/public/img/photo/photo-2.webp` | Woman sitting outside a shop, checking her phone | `photo-1653763743252-88e29cfd635c` | It lands wherever you are |
| `app/app/public/img/photo/photo-3.webp` | Woman at a home desk with a laptop and a coffee | `photo-1773332585687-85beb4da71ab` | It works while it sits |
| `app/app/public/img/photo/photo-4.webp` | Paying by phone at a card reader across a counter | `photo-1778790025805-e013c9800e53` | Spend without cashing out |
| `app/app/public/img/photo/photo-5.webp` | Friends over a meal at a restaurant table | `photo-1789758385775-98ab6db59e00` | Split the bill in a tap |
| `app/app/public/img/photo/photo-6.webp` | Woman on a sofa with a mug, looking at her phone | `photo-1501615132733-7d7f91b5d4bf` | One balance, not five apps |
| `app/app/public/img/photo/photo-7.webp` | Traveller at an airport gate, looking at a phone | `photo-1642371182523-f09323e899fc` | Any chain, one account |
| `app/app/public/img/photo/photo-8.webp` | Quiet cafe interior with one person at the window | `photo-1787753966158-7453d883bf1c` | Nothing to bridge, nothing to swap |

An earlier set of eight market and street photographs was built and then
replaced. They were good photographs of the wrong story: busy outdoor commerce,
which is a mobile money picture, not Rinde's. They are not in the repository.

### Signup and onboarding panel

| File | Subject | Unsplash photo id | Used on | Resolution |
| --- | --- | --- | --- | --- |
| `app/app/public/img/auth-portrait.jpg` | Shop owner holding keys behind his counter | `photo-1762471712594-eadf362e7d0f` | Signup and onboarding split screen, left panel | 1200 x 1800 |

This replaced a 600 x 900 StockSnap file that was soft on a high density
display. The old record is kept below for history.

### Licence, read at source

All of the above come from Unsplash under the Unsplash License, read at
`https://unsplash.com/license`. In the page's own words, images "can be
**downloaded** and used for **free**", for "**Commercial** and **non-commercial**
purposes", with "**No permission needed** (though attribution is appreciated!)".
The longform section grants an "irrevocable, nonexclusive, worldwide copyright
license" to use them "for free, including for commercial purposes, without
permission from or attributing the photographer or Unsplash."

Two things are not permitted: selling an image without significant
modification, and compiling Unsplash images to replicate a similar or competing
service. Neither describes what Rinde does with them, so the use is in scope.
Attribution is not required. Photo ids are recorded above anyway, because
knowing where a file came from is the point of this document.

### Hero sky

| File | Used on | Resolution |
| --- | --- | --- |
| `app/app/public/img/hero-sky.webp` | Landing hero, behind the header and headline | 1920 x 1200 |

Built here, from a real photograph, in four steps that are all recorded so the
work can be redone:

1. Source. `File:Cumulus congestus Novotel Hotel The Circuit Brisbane Airport
   IMGP1216.jpg` on Wikimedia Commons, 4288 x 2848, CC0 1.0 Universal. Fetched
   at 3840 wide through `Special:FilePath`.
2. Clean. The top 1240 rows are sky. One lamp post stands in them, so its head
   and pole were healed by row wise linear interpolation between the pixels
   either side of it. Nothing was painted in by hand or by a model.
3. Extend. The band is 3840 x 1240, which is wider than the hero needs. It sits
   in the bottom of a 1920 x 1200 canvas and fades into a vertical gradient
   built from the photograph's own sky tone, so the deep sky above the clouds is
   that photograph's colour, darkened toward the top.
4. Recolour and grain. Luminance is mapped through a seven stop Rinde green
   ramp, from `#061f17` in the deep sky to `#f7fcf9` in the brightest cloud,
   with `#0a6b3d`, the brand accent, at the middle. Film grain is then added at
   a standard deviation of 4.3 of 255.

That grain figure is measured, not chosen. A flat patch of sky on Haawi's own
hero photograph reads mean RGB `[3.5, 82.2, 146.7]` with standard deviation
`[3.6, 4.7, 5.0]`. Ours reads standard deviation `[4.1, 4.3, 4.3]`. Haawi bakes
the grain into the photograph rather than laying a noise element over it, and so
does this file.

### Step stills

The four images the how it works band shows, one per tab. Each is the product
composed on a photographic backdrop.

| File | Tab | Screen shown | Resolution |
| --- | --- | --- | --- |
| `app/app/public/img/shot/shot-signup.webp` | Sign up | Home, new account, balance at zero | 1520 x 1080 |
| `app/app/public/img/shot/shot-arrive.webp` | Money arrives | Wallet, money arriving from four chains | 1520 x 1080 |
| `app/app/public/img/shot/shot-earn.webp` | It earns | Earn, what the balance has earned | 1520 x 1080 |
| `app/app/public/img/shot/shot-spend.webp` | Spend it | Send, what a payment costs | 1520 x 1080 |

Two layers, and they are not the same kind of thing.

**The product.** Rinde's own interface, rendered from `ProductShot` at its
authored 880 x 580 with the fit scale pinned to 1, captured at three times
device scale. Our own work, no licence question.

**The backdrop.** A blue sky over a meadow with a footpath, one of the built in
backgrounds in PostSpark, https://postspark.app, a screenshot composer. Not
`hero-sky.webp`, which is a different photograph and recoloured green.

Licence, read at the source on 2026-12-22. PostSpark's support page answers
"Can I use PostSpark for commercial projects?" with: "You can use PostSpark
for any purpose, including commercial projects. No restrictions - even on the
free plan." The answers sit in collapsed panels, so they have to be opened in
a browser; a plain fetch of the page returns the questions alone. Their terms
of service, effective 2025-07-30, carry no clause about exports either way:
section 2a reserves PostSpark's own intellectual property and section 2b is a
licence from the user to them, not the other way round. The support answer is
the grant we are relying on.

One thing the site does not say, recorded so nobody assumes it was checked:
where the backgrounds come from. No page names a stock provider, a licence for
them, or whether any are generated. The one built in background filename
visible on their homepage is `BUILT_IN__26-tahoe-light-6k`, and Tahoe is the
name of macOS 26, which suggests the built in set can include operating system
wallpapers. PostSpark can grant what it owns or licenses and no more, so if
this particular backdrop is a third party's, their answer does not reach it.
Low risk for a testnet build, worth closing before anything ships for real:
either ask them which photograph it is, or recompose on a backdrop whose
licence we already hold, the way `hero-sky.webp` was built.

### Retired

| File | Subject | Source | Author | Licence | Resolution |
| --- | --- | --- | --- | --- | --- |
| `auth-portrait.jpg`, until this round | Man checking his phone on a street | StockSnap, found through the Openverse API | Kristin Hardwick | CC0 1.0 Universal | 600 x 900 |

Source record: `https://stocksnap.io/photo/man-browsing-3AJAX32ZFK`
Openverse record id: `4192b940-50d6-4f29-a118-b0cbe0473f4f`

### Host reachability, tested this round

| Host | Result | Note |
| --- | --- | --- |
| `images.unsplash.com` | 200 | Serves files up to 2400 wide, with Imgix crop parameters. This is the source used above |
| `unsplash.com` search pages | 307 to curl | Readable with a browser grade fetch, which is how the photo ids were found |
| `api.unsplash.com` | 401 | Needs a key, which is not needed now that the CDN works |
| `www.pexels.com` | 403 | Cloudflare interstitial |
| `cdn.stocksnap.io` | 403 | Cloudflare |
| `images.rawpixel.com` | 200 | CC0 collection, but clean files cap at 1024 and anything larger carries a visible watermark, so unusable here |
| `api.openverse.org` | 200 | Works, caps its own proxy at 600 x 400 |
| `commons.wikimedia.org` | 200 | Used for the hero sky |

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
| `app/app/public/img/3d/link.png` | Chain link | realvjy/3dicons | Vijay Verma | CC0 1.0 | Held, the chain list it sat in was removed |
| `app/app/public/img/3d/3d-coin.png` | Coin | realvjy/3dicons | Vijay Verma | CC0 1.0 | Home, yield and earn card |
| `app/app/public/img/3d/rocket.png` | Rocket | realvjy/3dicons | Vijay Verma | CC0 1.0 | Held, not yet placed |
| `app/app/public/img/3d/star.png` | Star | realvjy/3dicons | Vijay Verma | CC0 1.0 | Onboarding, account ready |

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
2. **The star was recoloured a second way, to the same place.** The six stop
   ramp above was not recorded stop by stop, so for the star the ramp was read
   back out of the eight already shipped: every opaque pixel of those files,
   pooled, as a table of output luminance to output RGB in five point buckets.
   The star's own clay luminance was stretched onto that table's range at the
   1st and 99th percentile and looked up. Measured result: its opaque pixels
   run `#095c37` to `#95e3bc`, inside the range the other eight occupy, and it
   sits beside the coin and the wallet without reading as a different set. The
   script is `scripts/recolour-3dicon.py`.
3. **Trimmed and squared.** Transparent margin removed, then padded back to a
   square and resized to 384 x 384, so every icon carries the same optical
   weight at the same CSS size.

CC0 waives all copyright, so modification and redistribution are permitted and
attribution is not legally required. It is recorded here regardless.

## Rules

1. No AI generated imagery anywhere in the product.
2. Every file gets a row here before it is committed.
3. Read the licence at the source. Do not infer it from the site's reputation.
4. Self host. Do not hotlink another service's CDN from production.
