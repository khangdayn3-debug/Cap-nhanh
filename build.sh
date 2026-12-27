#!/bin/bash
# build.sh <iphoneos|iphonesimulator> <folder> [swiftc flags]: makes CapNhanh.app there, without an Xcode project.
set -euo pipefail
sdk=$1 app=$2/CapNhanh.app; shift 2
mkdir -p "$app"
[ "$sdk" = iphoneos ] && target=arm64-apple-ios17.0 platform=iPhoneOS || { target=arm64-apple-ios17.0-simulator platform=iPhoneSimulator; }
xcrun -sdk "$sdk" swiftc -O -swift-version 5 -target "$target" "$@" main.swift probe.swift -o "$app/CapNhanh"
cp Info.plist "$app/"
xcrun actool Assets.xcassets --compile "$app" --platform "$sdk" --minimum-deployment-target 17.0 --app-icon AppIcon --output-partial-info-plist icon.plist > /dev/null
/usr/libexec/PlistBuddy -c 'Merge icon.plist' -c "Add :CFBundleSupportedPlatforms array" -c "Add :CFBundleSupportedPlatforms:0 string $platform" \
  -c "Add :DTPlatformName string $sdk" -c "Add :DTSDKName string $sdk$(xcrun -sdk "$sdk" --show-sdk-version)" "$app/Info.plist"
plutil -convert binary1 "$app/Info.plist"
printf 'APPL????' > "$app/PkgInfo"
codesign --force --sign - "$app" # Sideloadly puts the user's own signature in its place
