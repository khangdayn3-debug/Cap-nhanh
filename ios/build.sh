#!/bin/bash
# build.sh <iphoneos|iphonesimulator> <folder> [try]: makes CapNhanh.app there from the built page in ../dist, without an Xcode project.
set -euo pipefail
cd "$(dirname "$0")"
sdk=$1 app=$2/CapNhanh.app flags=()
rm -rf "$app"; mkdir -p "$app"
[ "$sdk" = iphoneos ] && target=arm64-apple-ios17.0 platform=iPhoneOS || { target=arm64-apple-ios17.0-simulator platform=iPhoneSimulator; }
cp -R ../dist "$app/web"; rm -rf "$app/web/matte" # the phone finds people by itself
cp blank.mov Info.plist "$app/"
if [ "${3:-}" = try ]; then flags=(-D PROBE); cat try/walk.js try/probe.js > "$app/probe.js"; cp try/sample.mp4 try/photo.png try/transcribe.json "$app/"; fi
xcrun -sdk "$sdk" swiftc -O -swift-version 5 -target "$target" ${flags[@]+"${flags[@]}"} ./*.swift -o "$app/CapNhanh"
xcrun actool Assets.xcassets --compile "$app" --platform "$sdk" --minimum-deployment-target 17.0 --app-icon AppIcon --output-partial-info-plist icon.plist > /dev/null
/usr/libexec/PlistBuddy -c 'Merge icon.plist' -c "Add :CFBundleSupportedPlatforms array" -c "Add :CFBundleSupportedPlatforms:0 string $platform" \
  -c "Add :DTPlatformName string $sdk" -c "Add :DTSDKName string $sdk$(xcrun -sdk "$sdk" --show-sdk-version)" "$app/Info.plist"
rm icon.plist
plutil -convert binary1 "$app/Info.plist"
printf 'APPL????' > "$app/PkgInfo"
codesign --force --sign - "$app" # Sideloadly puts the user's own signature in its place
