# Signal Lab macOS 打包

应用内置 Apple 芯片和 Intel 芯片各自所需的启动器、Node.js 和 ngspice。启动器选择当前架构的程序，服务只监听本机回环地址，仿真临时文件写在应用目录外。macOS 版附使用说明和 ZIP 校验文件。

1. 在 Node.js 24 开发环境运行 `npm run build`。
2. 将 Node.js 24.16.0 官方下载目录中的 `node-v24.16.0-darwin-arm64.tar.gz` 和 `node-v24.16.0-darwin-x64.tar.gz` 放入同一输入目录，分别命名为 `node-arm64.tar.gz` 和 `node-x64.tar.gz`。打包脚本校验官方 SHA-256。
3. 用 Go 1.26 构建 `Launcher.go`。分别设置 `GOOS=darwin`、`CGO_ENABLED=0` 和 `GOARCH=arm64` 或 `GOARCH=amd64`。用 `go build -trimpath -ldflags '-s -w' -o <输出路径> scripts/desktop/macos/Launcher.go`，输出名分别为 `launcher-arm64` 和 `launcher-x64`。将 Go 发行版中的 `LICENSE` 放在输入目录的 `go/LICENSE`。
4. 在 Linux x64 或 WSL 的构建环境准备 Zig 0.15.2、make、flex、bison、m4、Python 3 和 ngspice 47 官方源归档。运行 `bash scripts/desktop/macos/build-ngspice.sh <源归档路径> <输入目录>`，生成两个本地批处理仿真引擎。保留教学和工作台使用的标准 SPICE 电路器件、内建模型与分析。构建日志留在输入目录。
5. 使用 Python 3.11 或更新版本运行 `python scripts/package-macos.py <输入目录>`。脚本核对各二进制的 Mach-O 架构、最低系统版本和动态库引用，输出 `release/SignalLab-<版本>-macOS.zip` 和 `.sha256`。

在 Mac 上可用 `./Signal\ Lab.app/Contents/MacOS/SignalLab --no-browser --port=5187` 在终端启动测试，再从源码目录运行 `node scripts/test-package.mjs http://127.0.0.1:5187`。最后用 Finder 双击检查默认浏览器打开及退出服务。

[Node.js 官方归档](https://nodejs.org/dist/v24.16.0/) · [ngspice 官方下载页](https://ngspice.sourceforge.io/download.html) · [Zig 0.15.2](https://ziglang.org/download/)

打包前会汇总缺少的输入，并校验当前源码与 `dist/build-manifest.json` 一致。修改源码后请先重新运行 `npm run build`。包内 `release-inputs.json` 保存各架构 Node、ngspice 和启动器的 SHA-256 与许可证位置；输入目录可提供 `ngspice-version.txt` 记录构建的引擎版本，缺少时版本字段保留为空，应用运行后仍会探测实际版本。
