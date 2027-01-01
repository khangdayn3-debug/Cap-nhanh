#!/bin/bash
# build.sh <iphoneos|iphonesimulator> <folder> [try]: makes CapNhanh.app there from the built page in ../dist and the engine that engine.sh left in ../engine, without an Xcode project.
set -euo pipefail
cd "$(dirname "$0")"
sdk=$1 app=$2/CapNhanh.app flags=()
rm -rf "$app"; mkdir -p "$app"
[ "$sdk" = iphoneos ] && target=arm64-apple-ios17.0 platform=iPhoneOS part=arm64 || { target=arm64-apple-ios17.0-simulator platform=iPhoneSimulator part=simulator; }
cp -R ../dist "$app/web"; rm -rf "$app/web/matte" # the phone finds people by itself
cp blank.mov Info.plist "$app/"
cp -R ../matte/Matte.mlmodelc ../matte/Matte-LICENSE.txt "$app/"
if [ "${3:-}" = try ]; then flags=(-D PROBE); { cat try/walk.js; sed 's/^export //' ../prompt.js; cat try/probe.js; } > "$app/probe.js"; cp try/sample.mp4 try/photo.png try/transcribe.json "$app/"; fi
engine=$(find ../engine -name whisper.framework -path '*/ios-arm64*' | grep "$part" | { [ $part = arm64 ] && grep -v simulator || cat; } | head -1)
mkdir -p "$app/Frameworks"; cp -R "$engine" "$app/Frameworks/"; rm -rf "$app/Frameworks/whisper.framework/"{Headers,Modules}
xcrun -sdk "$sdk" swiftc -O -swift-version 5 -target "$target" ${flags[@]+"${flags[@]}"} -F "$(dirname "$engine")" -framework whisper -Xlinker -rpath -Xlinker @executable_path/Frameworks ./*.swift -o "$app/CapNhanh"
xcrun actool Assets.xcassets --compile "$app" --platform "$sdk" --minimum-deployment-target 17.0 --app-icon AppIcon --output-partial-info-plist icon.plist > /dev/null
/usr/libexec/PlistBuddy -c 'Merge icon.plist' -c "Add :CFBundleSupportedPlatforms array" -c "Add :CFBundleSupportedPlatforms:0 string $platform" \
  -c "Add :DTPlatformName string $sdk" -c "Add :DTSDKName string $sdk$(xcrun -sdk "$sdk" --show-sdk-version)" "$app/Info.plist"
# the version with nodes installs next to the one with layers (the walk on the simulator keeps the old name, which the workflow knows)
[ "$sdk" != iphoneos ] || /usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier app.capnhanh.nodes' -c 'Set :CFBundleDisplayName CN Node' "$app/Info.plist"
rm icon.plist
plutil -convert binary1 "$app/Info.plist"
printf 'APPL????' > "$app/PkgInfo"
codesign --force --sign - "$app/Frameworks/whisper.framework"
codesign --force --sign - "$app" # Sideloadly puts the user's own signature in its place
