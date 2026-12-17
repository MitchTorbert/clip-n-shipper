#!/bin/bash
# Copies any new sound effects from the "New SFX" folder on the Desktop into assets/.
# Every audio file in assets/ goes into each project's 03 SFX folder (the helper picks them up
# by itself), so a new sound only needs to land here before the next release.
# Existing files are never overwritten. Run it before bumping VERSION.
set -e
SRC="${1:-$HOME/Desktop/New SFX}"
DEST="$(cd "$(dirname "$0")/.." && pwd)/assets"
if [ ! -d "$SRC" ]; then echo "No folder at: $SRC"; exit 0; fi
added=0
while IFS= read -r -d '' f; do
  name="$(basename "$f")"
  if [ ! -e "$DEST/$name" ]; then cp "$f" "$DEST/$name"; echo "Added: $name"; added=$((added+1)); fi
done < <(find "$SRC" -maxdepth 1 -type f \( -iname '*.mp3' -o -iname '*.wav' -o -iname '*.aif' -o -iname '*.aiff' -o -iname '*.m4a' \) -print0)
echo "$added new sound(s) added to assets/."
