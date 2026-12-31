#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

# Run ./build.sh first when the shared extension sources change.
python3 - <<'PY'
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

output = Path("accio-imago-firefox.zip")
with ZipFile("accio-imago-extension.zip") as source, TemporaryDirectory(dir=".") as folder:
    tmp = Path(folder) / output
    manifest = json.loads(source.read("manifest.json"))
    manifest.pop("minimum_chrome_version", None)
    manifest["browser_specific_settings"] = {
        "gecko": {
            "id": "accio-imago@weirdfisheslab.cloud",
            "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]},
        }
    }
    manifest["background"] = {"scripts": ["sw.js", "background.js"]}
    with ZipFile(tmp, "w") as target:
        for entry in source.infolist():
            data = source.read(entry)
            if entry.filename == "manifest.json":
                data = (json.dumps(manifest, indent=2) + "\n").encode()
            elif entry.filename.endswith(".js"):
                # Firefox's browser namespace supplies the Promise-based APIs.
                data = re.sub(rb"\bchrome\.", b"browser.", data)
                if entry.filename == "images.js" and b"for await (const chunk of stream)" in data:
                    # Firefox content-script streams can lack Symbol.asyncIterator.
                    if b"chunks.push(chunk);\n    }" not in data:
                        raise SystemExit("Stream reader changed; review Firefox compatibility")
                    data = data.replace(b"for await (const chunk of stream) {", b"""const reader = stream.getReader();
    try {
      while (true) {
        const {value: chunk, done} = await reader.read();
        if (done) break;""").replace(b"chunks.push(chunk);\n    }", b"""chunks.push(chunk);
      }
    } finally {
      reader.releaseLock();
    }""")
                if entry.filename == "popup.js":
                    # No Firefox listing yet: omit the Chrome Web Store invitation.
                    data = data.replace(b"  const review = ", b"  if (!$('aside')) return;\n  const review = ")
            elif entry.filename == "popup.html":
                data = re.sub(rb"(?s)  <aside hidden>.*?</aside>\n", b"", data)
            target.writestr(entry, data)
    with ZipFile(tmp) as built:
        if built.testzip() is not None:
            raise SystemExit("Firefox ZIP integrity check failed")
    tmp.replace(output)
PY
