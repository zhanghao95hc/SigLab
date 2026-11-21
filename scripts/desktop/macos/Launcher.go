package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"
)

func main() {
	executable, err := os.Executable()
	if err == nil {
		arch := "arm64"
		if runtime.GOARCH == "amd64" {
			arch = "x64"
		}
		contents := filepath.Dir(filepath.Dir(executable))
		helper := filepath.Join(contents, "Helpers", arch)
		node := filepath.Join(helper, "node")
		entry := filepath.Join(contents, "Resources", "course", "launch-macos.mjs")
		args := append([]string{node, entry, filepath.Join(helper, "ngspice")}, os.Args[1:]...)
		err = syscall.Exec(node, args, os.Environ())
	}
	message := fmt.Sprintf("无法启动 Signal Lab。请确认已完整解压应用。\n%v", err)
	fmt.Fprintln(os.Stderr, message)
	_ = exec.Command("/usr/bin/osascript", "-e", "on run argv", "-e", `display alert "Signal Lab" message (item 1 of argv)`, "-e", "end run", message).Run()
	os.Exit(1)
}
