# Accio Imago

Save images and animated GIFs from Google Slides for free. No extension account, usage limits, ads or analytics. The interface follows Chrome’s language (English or Simplified Chinese).

## Try the extension

Install the [published version](https://chromewebstore.google.com/detail/geiiegcdagboeemhdlombhmapghbfbce). To try the 2.0 changes locally in Chrome 124 or later, open `chrome://extensions`, enable Developer mode, choose **Load unpacked** and select `extension/`. Reload any open Slides tabs.

Open a presentation, then click Accio Imago in the toolbar.

- **Select an image**: click a highlighted image to save it. Repeat for more images. Press Escape to finish. Reopening the popup shows the current mode. The default shortcut is Alt+H.
- **Current slide**: save accessible images from the editing surface in a ZIP. Repeated sources are included once. Images blocked by cross-origin restrictions may be skipped.
- **Entire presentation**: request Google’s PowerPoint export and extract supported image files from its media folder locally. Requires permission to export. The archive may include theme assets and omit linked images. The order is the export’s media order. Google may resize, convert or deduplicate images.

The extension preserves the bytes it can read and identifies file formats from those bytes. File processing is limited to 256 MiB per input archive and 256 MiB of extracted images. For larger decks, try one slide at a time.

## Development

No build dependencies are needed to load the extension. Run `node --test tests/*.test.js` with Node 22+ and Python 3 available. Run `./build.sh` with `zip` and `unzip` installed to create `accio-imago-extension.zip`. Extract the ZIP before loading it manually.

### Browser tests

Build the ZIP first. Install `playwright-core` and `fflate` as test dependencies in a separate directory (see `tests/browser.cjs`), set `NODE_PATH` to its `node_modules` and install matching Playwright browser binaries. The extension itself has no runtime dependencies.

- `node tests/browser.cjs` loads the ZIP in a disposable profile with a simulated Slides page. It checks the real toolbar popup, overlay, drag and Escape behavior, GIF bytes and both ZIPs. Set `CHROMIUM_BIN` to a compatible browser executable to repeat the checks.
- `node tests/live.cjs` contacts Google and downloads files from a public read-only demo deck. The test deletes its temporary profile and downloads. If the template changes, verify the selected slide and expected media before interpreting failures.
- `node tests/popup.cjs` checks light and dark modes, English and Simplified Chinese, keyboard navigation, busy feedback and dismissal in Chromium and WebKit. These layout tests simulate extension APIs. Set `WEBKIT_BIN` for an alternate WebKit executable and `CAPTURES` for a screenshot directory.

Before release, also test an editable deck and one where the owner disabled downloads. Check the [store checklist](docs/webstore-privacy-answers.md).

[Privacy](docs/privacy-policy.md) · [Store materials](docs/webstore-listing.md) · [MIT license](LICENSE)
