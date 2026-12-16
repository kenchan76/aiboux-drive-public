#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
if ! command -v xcodebuild >/dev/null 2>&1 || ! xcrun --sdk iphonesimulator --show-sdk-path >/dev/null 2>&1; then
  printf 'iOS SDKを含むXcodeが必要です。この環境ではiOSビルド未実施。\n' >&2
  exit 2
fi
xcodebuild -project iOS/AibouxDrive.xcodeproj -scheme AibouxDrive -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "${TMPDIR:-/tmp}/AibouxDrive-DerivedData" CODE_SIGNING_ALLOWED=NO build
