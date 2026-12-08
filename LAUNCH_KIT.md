# SpriteForge 3D launch kit

## Before publishing

- Use https://spriteforge-3d.pages.dev/ as the public HTTPS editor URL. Open it in a fresh browser and test model import, the four styles, a single-direction PNG, and a GIF.
- Run `npm run store:assets` and `npm run verify:release`. Create a paid Downloadable itch.io product. Upload `release/spriteforge-3d-pro-offline.zip` first and add `release/spriteforge-3d-pro-itch.zip` as the optional self-hosted static build.
- Set `VITE_SITE_URL` for Pages. Open the public share-image URL and check how the card appears on the intended channels.
- Use `release/itch-store/` for the itch.io cover, screenshots, and preview loop. Keep `public/og-image.png` as the Pages share image.
- Run `npm run publish:site` with the published itch.io product URL to set the upgrade link in the free editor.
- Pro on itch.io: https://spacer-kong.itch.io/spriteforge-3d-pro

## itch.io

**Title**  
SpriteForge 3D Pro

**One-line summary**  
Turn GLB models into pixel sprites and normal maps with a single-file offline app. Try the free editor online first.

**Description**

> **[Try SpriteForge 3D Free online](https://spriteforge-3d.pages.dev/)**
>
> Turn one animated GLB into crisp sprites for your 2D game. Start with the built-in knight, or import a `.glb` or `.gltf`. Tune the palette, outline, and camera while the animation plays, then check the full atlas before exporting.
>
> ### Free vs Pro
>
> - **Free online** — Try four pixel styles, preview multi-direction atlases and normal maps, and download single-direction PNGs or looping GIFs.
> - **Pro download** — Export 4- and 8-direction sprite sheets, frame-aligned 2D normal maps, and Godot or Phaser atlas JSON. Buy once and keep the offline app.
>
> ### Download, extract, double-click
>
> 1. Download and extract `spriteforge-3d-pro-offline.zip`.
> 2. Double-click `SpriteForge3D-Pro.html` to open it in your browser.
> 3. Pick a style or import a model, then choose **Export sprites**.
>
> ### FAQ
>
> **Does it work without internet?** Yes. After downloading, the single HTML file runs offline in a desktop browser with WebGL 2 on Windows, macOS, or Linux. There is no installer, server, account, or activation.
>
> **Where do my models go?** Model processing and exports happen in your browser. For a `.gltf` with separate textures or a `.bin`, import the companion files alongside the model.
>
> **Can I host my own copy?** The optional static ZIP is included for self-hosting. Extract it and serve the folder from a static web server, keeping `index.html` and its asset paths together.

**Suggested tags**  
`tool`, `game-development`, `pixel-art`, `sprites`, `3d`, `normal-map`, `gltf`

**Classification**

Tool

**Kind of project**

Downloadable

**Base price**

$12 USD

**Early-bird sale**

$9 USD for the first 14 days (25% off)

## X

Attach the 10-second demo to the launch post, the matching atlases to reply 1, and a GIF or editor screenshot to reply 2.

**Launch post**

> I built SpriteForge 3D to turn .glb animations into crisp pixel sprites in the browser. Drop a model in, try four styles, and export a PNG or GIF. Here's the built-in knight in 10 seconds.
>
> https://spriteforge-3d.pages.dev/
>
> #indiedev #gamedev #pixelart #threejs

**Reply 1**

> One walk cycle, eight directions. Each row uses a different yaw, and every column uses the same animation time across all rows. The normal atlas lines up with the color atlas frame for frame. Both are previewable, with Pro downloads.

**Reply 2**

> No install or model upload needed. Try the knight first, then drop in your own .glb. A single-direction PNG or looping GIF is free. I'd love to hear which engine or asset workflow you'd try it with.

## Reddit

Use these as text-first discussion posts. Review the community rules before posting. For r/pixelart, keep the draft link-free and share the example only where rendered or assisted studies are allowed. [r/gamedev posting guidance](https://www.reddit.com/r/gamedev/comments/15s8ys3/) · [r/pixelart rules](https://www.reddit.com/r/pixelart/about/rules/) · [r/threejs rules](https://www.reddit.com/r/threejs/about/rules/)

### r/gamedev

**Title**  
What should an eight-direction sprite atlas include for an indie 2D pipeline?

**Body**

> I've been building a browser tool for baking animated GLB models into pixel sprites. My export layout puts one direction in each row and one time sample in each column. Color and normal maps share the same frame rectangles, so the engine can sample both with the same coordinates.
>
> One tradeoff is outline width. A two-pixel outline can close a narrow gap between the arms or legs at 32 px. A one-pixel outline is my starting point for smaller sprites.
>
> For those who've shipped directional sprites, where do you tend to lose more time during import: agreeing on direction order, lining up pivots, or keeping animation metadata in sync?

If the post venue permits a tool link, append `Example editor: https://spriteforge-3d.pages.dev/`.

### r/pixelart

**Title**  
Feedback on silhouette readability in a 48 px knight study

**Body**

> I used a low-poly knight and a four-color green palette to study how much of a walk cycle stays readable at 48 px. The sample starts from a 3D render, with a one-pixel outline and ordered dithering applied at sprite resolution.
>
> I'm comparing poses where the shield overlaps the torso. Would you reserve the lightest color for the shield rim, or put it on the helmet and sword to separate the silhouette? I'm also curious whether the dither is too busy on the shield.

### r/threejs

**Title**  
Capturing deterministic pixel sprites from Three.js animations

**Body**

> I've been using Three.js to bake sprite sheets from GLB animations. I render the model into a nearest-filtered low-resolution target, apply alpha cutoff and an outline in a second pass, and use that same post-process pass for preview and PNG capture.
>
> The export loop sets the mixer to an explicit time for each cell and flips the WebGL rows for Canvas. An optional view-normal pass uses the same grid and camera poses. I restore the active clip, time, and yaw after capturing a frame.
>
> The costly bit is synchronous pixel readback. For folks who've shipped a browser exporter, how did you batch readbacks on longer animations while keeping the interface responsive? Demo for reproduction: https://spriteforge-3d.pages.dev/.

## Product Hunt

**Name**  
SpriteForge 3D

**Tagline**  
Turn 3D models into pixel art sprite sheets in your browser

**Description**

> Drop in a GLB model or try the built-in knight. Preview animations with four pixel styles, then export a free single-direction PNG or looping GIF. Pro adds multi-direction atlases, matching normal maps, and Phaser/Godot JSON. Rendering and exporting happen in your browser.

**Maker's first comment**

> Hey Product Hunt! I built SpriteForge 3D to make it easier to test a pixel look before committing to a 2D asset pipeline.
>
> Start with the built-in knight and switch from Classic RPG to GameBoy 1989. If you have a GLB handy, drop it in and try a single-direction PNG or GIF. The export dialog also lets you compare the color sheet and its matching normal map.
>
> If you make games, I'd like to know what would save you the most time next: more control over pivots, more engine metadata, or a different direction layout?
>
> Try it here: https://spriteforge-3d.pages.dev/

Upload a square raster logo, an editor screenshot, and the atlas comparison. Use the maker comment field for the text above. [Product Hunt launch editor guide](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page)

## 10-second demo storyboard

Use the English UI at 1280 × 760 or larger. Start with the built-in knight playing **Walk**, pitch 35.264°, yaw 45°, and the checker background. Record the export shot separately with **HD Pixel**, yaw 180°, 8 directions, 8 FPS, and **Normal map** selected. Wait for the atlas to finish before filming the switch.

| Time | First second | Second second |
| --- | --- | --- |
| 00–02 | At 00, click **Classic RPG**. Keep yaw at 45° and show the live color preview. | At 01, let the knight walk and keep the palette and outline visible. |
| 02–04 | At 02, click **GameBoy 1989** and drag yaw from 45° to 90° (+45°). | At 03, hold the live four-color preview. |
| 04–06 | At 04, click **Clean Raw** and drag yaw from 90° to 135° (+45°). | At 05, hold the live preview so the outline-off change reads. |
| 06–08 | At 06, click **HD Pixel** and drag yaw from 135° to 180° (+45°). | At 07, hold the live preview with the crease lines visible. |
| 08–10 | At 08, cut to **Export sprites → Color atlas** with 8 directions visible. Keep the same preset and yaw. | At 09, click **Normal atlas** and hold through 10. End with **SpriteForge 3D · https://spriteforge-3d.pages.dev/**. |
