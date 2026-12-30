#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${BUDDIES_HOST:?iOS deployment hostname required}" "${BUDDIES_TEAM_ID:?Team ID required}" "${BUDDIES_BUNDLE_ID:?Bundle ID required}"
[[ "$BUDDIES_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || exit 2
assets=Buddies/Assets.xcassets
mkdir -p "$assets/AppIcon.appiconset"
echo '{"info":{"author":"xcode","version":1}}' > "$assets/Contents.json"
echo '{"images":[{"filename":"Icon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}' > "$assets/AppIcon.appiconset/Contents.json"
sips -z 1024 1024 ../public/icons/icon-512.png --out "$assets/AppIcon.appiconset/Icon.png"
xcodegen generate
args=(-project Buddies.xcodeproj -scheme Buddies BUDDIES_HOST="$BUDDIES_HOST" BUDDIES_TEAM_ID="$BUDDIES_TEAM_ID" BUDDIES_BUNDLE_ID="$BUDDIES_BUNDLE_ID" CURRENT_PROJECT_VERSION="${BUILD_NUMBER:-1}")
xcodebuild "${args[@]}" -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
if [[ ${1:-} == archive ]]; then
  xcodebuild "${args[@]}" -configuration Release -destination 'generic/platform=iOS' -archivePath build/Buddies.xcarchive archive
fi
