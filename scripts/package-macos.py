"""Assemble the macOS release from verified Node archives and native binaries."""

import argparse
import hashlib
import json
import os
import subprocess
from pathlib import Path
import plistlib
import re
import stat
import struct
import tarfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parent.parent
NODE_VERSION = "24.16.0"
ARCHES = {
    "arm64": (0x0100000C, "39189dab4eeb15706c424af0ac08a3044c9e48f7db12a7d77f6b7aafc7dd5df6"),
    "x64": (0x01000007, "298b4c7b3cb80765c8703e42b90324a4ece3b6634947b89e769c3c980ab55185"),
}
CONTENTS = "Signal Lab.app/Contents"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def macho(binary, arch, name):
    magic, cpu, subtype, kind, count, size, _, _ = struct.unpack_from("<8I", binary)
    if (magic, cpu, kind) != (0xFEEDFACF, ARCHES[arch][0], 2):
        raise ValueError(f"{name} is not a macOS {arch} executable")

    offset, minimum, signature = 32, 0, False
    for _ in range(count):
        command, length = struct.unpack_from("<II", binary, offset)
        if length < 8 or offset + length > 32 + size:
            raise ValueError(f"Invalid Mach-O load command in {name}")
        if command == 0x32:
            platform, minimum = struct.unpack_from("<II", binary, offset + 8)
            if platform != 1:
                raise ValueError(f"{name} targets a platform other than macOS")
        elif command == 0x24:
            minimum = struct.unpack_from("<I", binary, offset + 8)[0]
        elif command == 0x1D:
            signature = True
        elif command & 0x7FFFFFFF in {0xC, 0x18, 0x1F, 0x20, 0x23}:
            start = offset + struct.unpack_from("<I", binary, offset + 8)[0]
            dependency = binary[start:offset + length].split(b"\0", 1)[0].decode("utf-8")
            if not dependency.startswith(("/usr/lib/", "/System/Library/")):
                raise ValueError(f"{name} requires an external library: {dependency}")
        offset += length
    if not minimum or (arch == "arm64" and not signature):
        raise ValueError(f"Missing minimum macOS version or Apple silicon code signature in {name}")
    return cpu, subtype, minimum


def universal(launchers):
    alignment = 14
    result = bytearray(struct.pack(">II", 0xCAFEBABE, len(launchers)))
    offset = 1 << alignment
    for binary, cpu, subtype in launchers:
        result.extend(struct.pack(">5I", cpu, subtype, offset, len(binary), alignment))
        offset = (offset + len(binary) + (1 << alignment) - 1) & -(1 << alignment)
    for binary, _, _ in launchers:
        result.extend(bytes(-len(result) % (1 << alignment)))
        result.extend(binary)
    return result


def write_entry(zipfile, name, data, executable=False):
    entry = ZipInfo(name)
    entry.create_system = 3
    entry.external_attr = (stat.S_IFREG | (0o755 if executable else 0o644)) << 16
    entry.compress_type = ZIP_DEFLATED
    zipfile.writestr(entry, data)


def app_icon():
    ico = (ROOT / "scripts/desktop/assets/signal-lab.ico").read_bytes()
    count = struct.unpack_from("<H", ico, 4)[0]
    sizes = {32: b"icp5", 64: b"icp6", 128: b"ic07", 256: b"ic08"}
    images = []
    for start in range(6, 6 + 16 * count, 16):
        width, height = (dimension or 256 for dimension in ico[start:start + 2])
        if width == height and width in sizes:
            size, offset = struct.unpack_from("<II", ico, start + 8)
            png = ico[offset:offset + size]
            if not png.startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError("The app icon must contain PNG images")
            images.append(struct.pack(">4sI", sizes[width], size + 8) + png)
    return struct.pack(">4sI", b"icns", 8 + sum(map(len, images))) + b"".join(images)


def validate_inputs(inputs):
    required = ["ngspice-COPYING", "go/LICENSE"]
    for arch in ARCHES:
        required.extend([f"launcher-{arch}", f"ngspice-{arch}", f"node-{arch}.tar.gz"])
    missing = [name for name in required if not (inputs / name).is_file()]
    if missing:
        raise ValueError("Missing macOS packaging inputs: " + ", ".join(missing))


def package(inputs):
    validate_inputs(inputs)
    checked = subprocess.run([os.environ.get("NODE_BINARY", "node"), str(ROOT / "scripts/build-manifest.mjs")],
                             cwd=ROOT, capture_output=True, text=True)
    if checked.returncode:
        raise ValueError(checked.stderr.strip() or "Run npm run build before packaging")
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    build = (ROOT / "src/buildInfo.ts").read_text(encoding="utf-8")
    if f"courseVersion = '{version}'" not in build or not re.search(r"buildId = '[0-9a-f]{24}'", build):
        raise ValueError("Run npm run build before packaging")

    launchers, helpers, minimum = [], {}, 0
    input_manifest = {"format": "signal-lab-release-inputs", "version": 1, "courseVersion": version,
                      "buildId": re.search(r"buildId = '([0-9a-f]{24})'", build).group(1), "architectures": {}}
    for arch, (_, checksum) in ARCHES.items():
        launcher = (inputs / f"launcher-{arch}").read_bytes()
        cpu, subtype, launcher_minimum = macho(launcher, arch, "Launcher")
        launchers.append((launcher, cpu, subtype))
        spice = (inputs / f"ngspice-{arch}").read_bytes()
        node_archive = inputs / f"node-{arch}.tar.gz"
        if digest(node_archive) != checksum:
            raise ValueError(f"Node {arch} archive checksum mismatch")
        with tarfile.open(node_archive, "r:gz") as archive:
            prefix = f"node-v{NODE_VERSION}-darwin-{arch}"
            node = archive.extractfile(f"{prefix}/bin/node").read()
            node_license = archive.extractfile(f"{prefix}/LICENSE").read()
        minimum = max(minimum, launcher_minimum, macho(node, arch, "Node.js")[2], macho(spice, arch, "ngspice")[2])
        helpers[arch] = {"node": node, "ngspice": spice}
        version_file = inputs / "ngspice-version.txt"
        input_manifest["architectures"][arch] = {
            "node": {"version": NODE_VERSION, "archiveSha256": checksum, "sha256": hashlib.sha256(node).hexdigest(),
                     "license": "Node-LICENSE.txt"},
            "ngspice": {"version": version_file.read_text(encoding="utf-8").strip() if version_file.is_file() else None,
                        "sha256": hashlib.sha256(spice).hexdigest(), "license": "ngspice-LICENSE.txt"},
            "launcher": {"sha256": hashlib.sha256(launcher).hexdigest(), "license": "Go-LICENSE.txt"},
        }

    minimum_os = f"{minimum >> 16}.{(minimum >> 8) & 255}.{minimum & 255}"
    plist = plistlib.dumps({
        "CFBundleName": "Signal Lab", "CFBundleDisplayName": "Signal Lab",
        "CFBundleIdentifier": "local.signallab.course", "CFBundleExecutable": "SignalLab",
        "CFBundleIconFile": "SignalLab.icns", "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": version, "CFBundleVersion": version,
        "LSMinimumSystemVersion": minimum_os, "LSBackgroundOnly": True,
    })
    target = ROOT / "release" / f"SignalLab-{version}-macOS.zip"
    target.parent.mkdir(exist_ok=True)
    candidate = target.with_suffix(".zip.tmp")
    with ZipFile(candidate, "w", compression=ZIP_DEFLATED, compresslevel=6) as release:
        write_entry(release, f"{CONTENTS}/Info.plist", plist)
        write_entry(release, f"{CONTENTS}/MacOS/SignalLab", universal(launchers), executable=True)
        for arch, files in helpers.items():
            for name, data in files.items():
                write_entry(release, f"{CONTENTS}/Helpers/{arch}/{name}", data, executable=True)
        write_entry(release, f"{CONTENTS}/Resources/SignalLab.icns", app_icon())
        resources = f"{CONTENTS}/Resources/course"
        for name in ("dist", "server", "src"):
            for item in sorted((ROOT / name).rglob("*")):
                if item.is_file():
                    write_entry(release, f"{resources}/{item.relative_to(ROOT).as_posix()}", item.read_bytes())
        for name in ("package.json", "package-lock.json", "index.html", "tsconfig.json", "vite.config.ts",
                     "scripts/build-info.mjs", "scripts/build-manifest.mjs", "README.md"):
            write_entry(release, f"{resources}/{name}", (ROOT / name).read_bytes())
        macos = ROOT / "scripts/desktop/macos"
        write_entry(release, f"{resources}/launch-macos.mjs", (macos / "launch-macos.mjs").read_bytes())
        write_entry(release, f"{CONTENTS}/Resources/Node-LICENSE.txt", node_license)
        write_entry(release, f"{CONTENTS}/Resources/ngspice-LICENSE.txt", (inputs / "ngspice-COPYING").read_bytes())
        write_entry(release, f"{CONTENTS}/Resources/Go-LICENSE.txt", (inputs / "go" / "LICENSE").read_bytes())
        write_entry(release, f"{CONTENTS}/Resources/release-inputs.json",
                    json.dumps(input_manifest, ensure_ascii=False, indent=2).encode("utf-8"))
        instructions = (macos / "使用说明.txt").read_text(encoding="utf-8").replace("__MINIMUM_MACOS__", minimum_os)
        write_entry(release, "使用说明.txt", instructions.encode("utf-8"))
    candidate.replace(target)
    target.with_suffix(".zip.sha256").write_text(f"{digest(target)}  {target.name}\n", encoding="ascii")
    print(f"{target}\nmacOS {minimum_os}+ · {target.stat().st_size / 2**20:.1f} MiB")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, help="Directory with the prepared Node, ngspice, and launcher binaries")
    package(parser.parse_args().inputs)
