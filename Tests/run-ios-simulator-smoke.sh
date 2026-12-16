#!/usr/bin/env bash
# This smoke test builds, installs and launches an unsigned Simulator app.
# It does not access a physical phone, a user account, a provisioning profile, or GPS.
set -Eeuo pipefail
if [[ "$#" -eq 1 && "$1" == "--plan" ]]; then
  printf '%s\n' \
    '1. Verify macOS, Xcode, iPhone Simulator SDK and an installed iOS 17+ iPhone.' \
    '2. Build AibouxDrive Debug for that iPhone Simulator without signing.' \
    '3. Install, launch, verify the process is alive, then save a screenshot and logs.' \
    '4. Report physical GPS, background recording, signing and App Store submission as not tested.'
  exit 0
fi
if [[ "$#" -gt 1 || ( "$#" -eq 1 && "$1" == --* ) ]]; then
  printf 'Usage: %s [--plan | new-report-directory]\n' "$0" >&2
  exit 2
fi
if [[ "$(uname -s)" != 'Darwin' ]] || ! command -v xcodebuild >/dev/null || \
   ! xcrun --sdk iphonesimulator --show-sdk-path >/dev/null 2>&1 || \
   ! xcrun --find simctl >/dev/null 2>&1 || ! command -v python3 >/dev/null; then
  printf 'macOS + Xcode with an iOS Simulator SDK, and python3, are required. No iOS build or launch was attempted.\n' >&2
  exit 2
fi
repo="$(cd "$(dirname "$0")/.." && pwd)"
report="${1:-$repo/artifacts/ios-smoke}"
case "$report" in /*) ;; *) report="$PWD/$report";; esac
if [[ -e "$report" ]]; then
  printf 'Choose a new empty report directory; refusing to overwrite %s\n' "$report" >&2
  exit 2
fi
mkdir -p "$(dirname "$report")"
mkdir "$report"
temp="$(mktemp -d "${TMPDIR:-/tmp}/aiboux-drive-smoke.XXXXXX")"
trap 'rm -rf -- "$temp"' EXIT
exec > >(tee -a "$report/smoke.log") 2>&1

xcodebuild -version
python3 "$repo/Tests/check_record_button.py"
if [[ -n "${SIMULATOR_UDID:-}" ]]; then
  udid="$(xcrun simctl list -j devices available | python3 "$repo/Tests/select-ios-simulator.py" "$SIMULATOR_UDID")"
else
  udid="$(xcrun simctl list -j devices available | python3 "$repo/Tests/select-ios-simulator.py")"
fi
printf 'iPhone Simulator UDID: %s\n' "$udid"

xcodebuild \
  -project "$repo/iOS/AibouxDrive.xcodeproj" -scheme AibouxDrive \
  -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$udid" \
  -derivedDataPath "$temp/DerivedData" CODE_SIGNING_ALLOWED=NO build 2>&1 | tee "$report/xcodebuild.log"
app="$temp/DerivedData/Build/Products/Debug-iphonesimulator/AIBOUX Drive.app"
[[ -d "$app" ]] || { printf 'Build did not produce the expected Simulator app.\n' >&2; exit 1; }
[[ -s "$app/DriveCore.js" ]] || { printf 'Shared calculation logic is missing from the app bundle.\n' >&2; exit 1; }
bundle_id="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")"
[[ "$bundle_id" == 'jp.aiboux.drive' ]] || { printf 'Unexpected bundle identifier.\n' >&2; exit 1; }

# bootstatus -b boots a shutdown target or waits for a booted one to be ready.
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
launch="$(xcrun simctl launch --terminate-running-process "$udid" "$bundle_id")"
printf '%s\n' "$launch"
pid="${launch##*: }"
[[ "$pid" =~ ^[1-9][0-9]*$ ]] || { printf 'Simulator did not return a launch PID.\n' >&2; exit 1; }
sleep 3
kill -0 "$pid" 2>/dev/null || { printf 'App process exited immediately after launch.\n' >&2; exit 1; }
xcrun simctl get_app_container "$udid" "$bundle_id" app >/dev/null
xcrun simctl ui "$udid" appearance light
sleep 2
xcrun simctl io "$udid" screenshot "$report/launch.png"
[[ -s "$report/launch.png" ]] || { printf 'Launch screenshot was not produced.\n' >&2; exit 1; }

xcrun simctl ui "$udid" appearance dark
sleep 2
xcrun simctl io "$udid" screenshot "$report/launch-dark.png"
[[ -s "$report/launch-dark.png" ]] || { printf 'Dark launch screenshot was not produced.\n' >&2; exit 1; }

if xcrun simctl ui "$udid" content_size accessibility-medium; then
  xcrun simctl ui "$udid" appearance light
  sleep 2
  xcrun simctl io "$udid" screenshot "$report/launch-large-text.png"
  [[ -s "$report/launch-large-text.png" ]] || { printf 'Large-text screenshot was not produced.\n' >&2; exit 1; }
  printf 'Captured accessibility-medium Dynamic Type; scroll is allowed at enlarged font sizes.\n'
else
  printf 'Larger Dynamic Type could not be set using this Simulator CLI.\n'
fi
xcrun swift "$repo/Tests/assert-ios-home.swift" "$report/launch.png"
xcrun swift "$repo/Tests/assert-ios-home.swift" "$report/launch-dark.png"
if [[ -s "$report/launch-large-text.png" ]]; then
  xcrun swift "$repo/Tests/assert-ios-home.swift" "$report/launch-large-text.png" large
fi
printf 'PASS: unsigned Simulator build, install, and process alive at launch. This is not physical-device GPS or background testing.\n'
