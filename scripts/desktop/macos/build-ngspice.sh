#!/usr/bin/env bash
set -euo pipefail

# Build both macOS console engines from the official ngspice 47 source tarball.
archive=$(realpath "$1")
mkdir -p "$2"
output=$(realpath "$2")
zig=$(command -v zig)
jobs=${JOBS:-4}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

echo "894e649651f1838a14095e5a5439e7d3aa63e87ede14d283173fda4fcdef675f  $archive" | sha256sum -c -
tar -xf "$archive" -C "$work"
src="$work/ngspice-47"
cp "$src/COPYING" "$output/ngspice-COPYING"

# Release 47 references the XSPICE-only RSHUNT enum even with XSPICE disabled.
python3 - "$src/src/spicelib/analysis/cktsopt.c" <<'PY'
from pathlib import Path
import sys

source = Path(sys.argv[1])
text = source.read_text()
branch = ('#else\n    case OPT_ENH_RSHUNT:\n'
          '        fprintf(stderr, "WARNING - Option Rshunt available only with XSPICE enabled.\\n");\n'
          '        break;\n#endif')
if text.count(branch) != 1:
    raise ValueError('Unexpected ngspice 47 RSHUNT source')
source.write_text(text.replace(branch, '#endif'))
PY

build() (
  arch=$1
  cpu=$2
  mkdir "$work/$arch"
  cd "$work/$arch"
  export CC="$zig cc -target $cpu-macos.13.0" CXX="$zig c++ -target $cpu-macos.13.0"
  export AR="$zig ar" RANLIB="$zig ranlib" CC_FOR_BUILD="$zig cc -target x86_64-linux-musl"
  # The Darwin C library still exposes the legacy symbol, but its SDK has no sys/timeb.h.
  export ac_cv_func_ftime=no
  "$src/configure" --host="$cpu-apple-darwin" --build=x86_64-pc-linux-gnu \
    --without-x --without-readline --without-fftw3 --disable-shared --disable-openmp \
    --disable-osdi --disable-xspice --disable-cider --disable-dependency-tracking CFLAGS=-O2
  make -j"$jobs"
  cp src/ngspice "$output/ngspice-$arch"
)

build arm64 aarch64 > "$output/ngspice-arm64-build.log" 2>&1 &
arm_pid=$!
build x64 x86_64 > "$output/ngspice-x64-build.log" 2>&1 &
intel_pid=$!
status=0
wait "$arm_pid" || status=1
wait "$intel_pid" || status=1
exit "$status"
