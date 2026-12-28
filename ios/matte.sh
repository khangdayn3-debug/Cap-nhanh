#!/bin/bash
# matte.sh <folder>: makes the model that cuts people out (Robust Video Matting, GPL-3.0) for the iPhone there, from the release named here and no other.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"; cd "$1"; to=$PWD; work=$(mktemp -d); cd "$work"
curl -sSfLO https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_resnet50.pth
curl -sSfL https://github.com/PeterL1n/RobustVideoMatting/archive/53d74c6826735f01f4406b5ca9075eee27bec094.tar.gz | tar xz
python -m pip -q install torch==2.7.0 torchvision==0.22.0 coremltools==9.0 'numpy<2.4'
PYTHONPATH=$(ls -d "$work"/RobustVideoMatting-*) python "$here/matte.py" rvm_resnet50.pth
xcrun coremlcompiler compile Matte.mlpackage "$to"
cp "$work"/RobustVideoMatting-*/LICENSE "$to/Matte-LICENSE.txt"; du -sh "$to"/*
