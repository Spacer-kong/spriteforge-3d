# Deploy SpriteForge 3D

## Cloudflare Pages

1. Connect the repository to a Pages project. Use the repository root as the build directory, `npm run build` as the build command, and `dist` as the output directory. The default asset base is `/`. [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
2. Under **Settings → Variables and Secrets**, set the build variables below. The app uses only static files.
3. Deploy and open the public HTTPS URL. Verify the share-card URL, model import, and PNG/GIF downloads.

| Build variable | When to set it |
| --- | --- |
| `NODE_VERSION` | Set to `24` to match the locally verified Node major version. [Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/) |
| `VITE_SITE_URL` | Set to the public site URL, such as your Pages domain or custom domain. It supplies the canonical URL and absolute social-card URLs. |
| `VITE_PRO_PRODUCT_ID` | Set to the public Lemon Squeezy product ID to enable verification for that product. |
| `VITE_PRO_CHECKOUT_URL` | Set to the public HTTPS checkout link if the purchase button should appear. |
| `VITE_DEV_BYPASS_KEY` | Leave empty for deployments. Only the Vite development server uses it. |

Use [the environment template](.env.example) for local builds. Vite exposes `VITE_*` variables to the browser. Keep API tokens and other credentials out of these variables.

## itch.io

1. Run `npm ci` and `npm run verify:release` from the project root. The verification builds both targets and writes `release/spriteforge-3d-itch.zip`. To rebuild the itch.io ZIP alone, run `npm run package:itch`.
2. Upload the validated ZIP to an **HTML Game** project and mark it **This file will be played in the browser**. Set a 1280 × 760 embed and enable fullscreen. Check import and downloads in the draft embed before making it public. [itch.io HTML5 upload guide](https://itch.io/docs/creators/html5)
3. Upload `public/og-image.png` as the itch.io project cover. Regenerate it with `node scripts/generate-og-image.mjs` after editing the source artwork. Use the main site URL for Pages sharing and the itch.io listing for the embedded build.
