#!/bin/bash
# engine.sh <folder>: puts the frameworks of whisper.cpp (MIT) there, the release named here and no other.
set -euo pipefail
name=whisper-b5907-xcframework.zip sum=2482ad38f3c8f25a0521d284c9ad3e5838aaa812f57c936f32624b9b7b1bc36c
mkdir -p "$1"; cd "$1"
curl -sSfLo engine.zip "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/$name"
echo "$sum  engine.zip" | shasum -a 256 -c - > /dev/null
unzip -qo engine.zip; rm engine.zip
find . -name whisper.framework
