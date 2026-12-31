# Chrome Web Store screenshots

The [screenshots](screenshots/) folder includes two 1280 × 800 popup captures per language, with captions. The popup ran against simulated Chrome tab and command APIs. The captures show selection on (`pick`) and off (`zip`).

## Additional live captures for release testing

Capture four 1280 × 800 PNGs per locale (`en`, `zh_CN`) from the release build. Use the same demo deck in both languages: a travel photo journal with two distinct photos on the first slide, a GIF on the second and a third photo on the last. Use owned or licensed assets. Localize the deck, Chrome, Slides and extension where supported. Keep actual controls as rendered.

| Order | Capture | English caption | 简体中文标题 |
| --- | --- | --- | --- |
| 01 | Open the extension on slide one. Keep the popup and both photos visible so users can see the available actions. | Choose one image, a slide or the whole deck | 下载单张图片、当前页或整份演示文稿中的图片 |
| 02 | Activate download mode on slide two. Capture the highlighted GIF with the pointer on it and the stop control visible. Verify the saved GIF plays before using this shot. | Click a highlighted image to save it | 点击高亮显示的图片即可保存 |
| 03 | Download slide one’s ZIP. Show the current slide and the opened archive with the two matching image thumbnails. | Save this slide’s images in one ZIP | 将当前页的图片打包下载为 ZIP |
| 04 | Run the whole-deck action on an exportable deck. Show the resulting archive beside the slide thumbnails. Use the files actually returned by Google. | Extract images from Google’s PowerPoint export | 从 Google 导出的 PowerPoint 文件中提取图片 |

Use a clean browser profile and an empty downloads folder. Crop out account details, presentation URLs, unrelated tabs, file paths and notifications. Keep captions clear of controls and legible at half size. Check each locale’s order and ZIP contents against the captures. Avoid review prompts, ratings and claims about original quality or exact image counts.
