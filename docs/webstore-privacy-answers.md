# Chrome Web Store privacy form

For the ZIP-capable release. Use only the permissions present in the submitted package. The [public policy](privacy-policy.md) covers English and Simplified Chinese.

## Single purpose

Save images from Google Slides to the user’s device, individually or in a ZIP for the current slide or the entire presentation.

## Permission justifications

- **Google Docs host access:** Identify Google Slides presentations, locate images on the slide, and request Google’s built-in PowerPoint export when the user chooses the whole presentation. Chrome grants host access at the origin level; the extension targets presentation pages.
- **`scripting`:** Run the packaged download controls in the active Slides tab so the user can highlight and save images.
- **`downloads`:** Save Google-hosted images when the page cannot read their bytes. Match download events against extension-initiated saves so only completed downloads count toward the optional review invitation. The extension does not query download history.

No `storage` permission is requested. The extension uses local IndexedDB for one value: a download count capped at three or a dismissal marker replacing that count.

## Remote code

**No.** All executable code, including ZIP processing, must ship in the extension. Images and Google’s PowerPoint export are data. The extension does not execute code from the presentation or a remote server.

## Data usage

**Collection categories: none** for the described build if the form asks about data collected or transmitted off-device beyond requests needed to retrieve the user’s own files from their source. The extension processes website content and pointer interactions locally. The download count stays local. There is no developer backend, account, analytics or advertising. Google receives normal image/export requests through the browser’s existing session. Opening the optional review link navigates to the store.

If the form asks about **access or processing**, disclose website content (image references, image bytes and the exported presentation), the active Slides URL and user activity (hover, click and local download count). If it asks about **all** off-device requests, include the presentation identifier sent to Google for export and image URLs requested from their hosts. Check actual request destinations before certifying.

Confirm that data is never sold, used for unrelated purposes, or used to assess creditworthiness or for lending. Provide the public URL of the released [privacy policy](privacy-policy.md) and verify it is accessible when signed out.

## Release checklist

- Compare the packaged manifest and code to these justifications. Document any additional host grants and remove unused answers. Confirm both ZIP actions, local extraction and a clear failure when Google denies export.
- Inspect network traffic and IndexedDB after each download path. Verify that only the count or dismissal marker persists, the review link opens only on click, and no tracking or presentation details reach the developer.
- Verify the developer contact in the listing, localized [store copy](webstore-listing.md) and [screenshots](webstore-screenshots.md). Confirm an open-source license before using the licensed wording.
