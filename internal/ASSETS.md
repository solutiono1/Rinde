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

| Set | Source | Licence | Used on |
| --- | --- | --- | --- |
| None yet | | | |

3D objects for the feature band are still to be sourced. 3dicons.co was
reachable and confirms CC0 in its own page text; it has not been pulled in yet.

## Rules

1. No AI generated imagery anywhere in the product.
2. Every file gets a row here before it is committed.
3. Read the licence at the source. Do not infer it from the site's reputation.
4. Self host. Do not hotlink another service's CDN from production.
