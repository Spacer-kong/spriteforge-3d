# Deploy SpriteForge 3D

## Cloudflare Pages

1. Connect the repository to a Pages project. Use the repository root as the build directory, `npm run build` as the build command, and `dist` as the output directory. The default asset base is `/`. [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
2. Under **Settings → Variables and Secrets**, set the build variables below. The app uses only static files.
3. Deploy and open the public HTTPS URL. Verify the share-card URL, model import, and PNG/GIF downloads.

| Build variable | When to set it |
| --- | --- |
| `NODE_VERSION` | Set to `24` to match the locally verified Node major version. [Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/) |
| `VITE_SITE_URL` | Set to the public site URL, such as your Pages domain or custom domain. It supplies the canonical URL and absolute social-card URLs. |
| `VITE_EDITION` | Keep Pages on `free`. `npm run package:pro` selects `pro` for the paid artifacts. |
| `VITE_PRO_CHECKOUT_URL` | Public itch.io product URL. The Free upgrade button remains disabled until this is set. |
| `VITE_CF_ANALYTICS_TOKEN` | Optional public Web Analytics site token. The Pages build injects the official beacon when this is set. Use either the manual beacon or Cloudflare's automatic injection. |

Use [the environment template](.env.example) for local builds. Vite exposes `VITE_*` variables to the browser. Keep API tokens and other credentials out of these variables.

`npm run deploy:site` checks GitHub and Pages. It bootstraps missing deployments and replaces unresolved `[LIVE_URL]` entries after the site passes the browser smoke test. Run it in an interactive PowerShell window for first-time GitHub or Wrangler authorization.

`npm run smoke:live` checks the live URL with system Chrome. Run `npm run smoke:live -- --local` after a local build to check its WebGL canvas, HTTP status, and browser errors. The app's **Feedback** link opens a prefilled GitHub Issue. After the first 48 hours, review Issues alongside Cloudflare Web Analytics.

### Publish the Free edition

Once the itch.io product URL is ready, run this from PowerShell to build Free, deploy to Pages, verify the upgrade link, and refresh the launch kit and local hub.

```powershell
npm run publish:site -- --itch "https://<YOUR-ACCOUNT>.itch.io/<YOUR-PRO-PRODUCT>"
```

Add `--analytics "<PUBLIC_SITE_TOKEN>"` to set Web Analytics for that build. Omit it to use the value already configured in the local environment.

## itch.io

1. Run `npm ci` and `npm run verify:release`. To build just the paid artifacts, run `npm run package:pro`. It writes `release/spriteforge-3d-pro-itch.zip` with root-level `index.html`, and `release/spriteforge-3d-pro-offline.zip` with `SpriteForge3D-Pro.html` and `README.txt`.
2. Create a **Downloadable** product with a minimum price. Upload the offline ZIP as the primary download. Offer the web ZIP as an optional self-hosted static build. Test both downloads with a buyer account before launch. [itch.io pricing](https://itch.io/docs/creators/pricing)
3. Run `npm run store:assets`. Use the upload files and listing copy in `release/itch-store/`. The free trial runs on Cloudflare Pages.

`npm run package:itch` and `npm run push:itch` continue to build the Free web ZIP for a separate demo listing. The paid listing uses the two Pro ZIPs above. [Butler upload guide](https://itch.io/docs/butler/pushing.html)

## Local launch hub

Run `npm run launch:hub` to open the generated dashboard in your default browser. It reads copy from `LAUNCH_KIT.md`, links to the public editor and publishing pages, and saves the release checklist in your browser. Run `npm run record:demo` if the demo MP4 is missing. FFmpeg generates the five-frame contact sheet when installed.

## Guided launch

Run `npm run auto:launch` in an interactive PowerShell window. It opens a separate Chrome profile under the ignored `.cache/` directory, reads the generated itch.io listing guide, and prepares the downloadable listing. Complete sign-in and any browser verification yourself. Review each upload, select the offline package platforms, and publish the listing in itch.io.

Once the listing is public, the script checks it, deploys Free, verifies the purchase link from the locked eight-direction export, and commits and pushes the release. If the browser closes after publishing, resume with `npm run auto:launch -- --itch "<PUBLIC_ITCH_URL>"`. The script opens the launch hub and promotions after the push.

If Pages already deployed and only verification or archiving needs to be retried, run `npm run auto:launch -- --itch "<PUBLIC_ITCH_URL>" --resume-deployed`. This checks the live checkout link before updating the launch materials and pushing Git.
