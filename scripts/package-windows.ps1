param([string]$NodePath = (Get-Command node.exe -ErrorAction Stop).Source, [string]$OutputName = 'SignalLab.exe')
$ErrorActionPreference = 'Stop'
if ($OutputName -notmatch '^[A-Za-z0-9._-]+\.exe$') { throw 'OutputName must be an EXE file name without directories.' }
function Get-PackageSha256([string]$File) {
    $algorithm = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($File)
    try { return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-', '') }
    finally { $stream.Dispose(); $algorithm.Dispose() }
}
$projectRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$appIcon = Join-Path $PSScriptRoot 'desktop/assets/signal-lab.ico'
$ngspiceBinary = Join-Path $projectRoot 'tools/ngspice/Spice64/bin/ngspice_con.exe'
$required = @($compiler, $appIcon, $ngspiceBinary, (Join-Path (Split-Path $NodePath) 'LICENSE'))
foreach ($folder in @('lib','share')) { $required += Join-Path $projectRoot "tools/ngspice/Spice64/$folder" }
foreach ($name in @('COPYING','AUTHORS','README')) { $required += Join-Path $projectRoot "tools/ngspice/Spice64/docs/$name" }
$missing = @($required | Where-Object { !(Test-Path -LiteralPath $_) })
if ($missing.Count) { throw ("Missing Windows packaging inputs:" + [Environment]::NewLine + ($missing -join [Environment]::NewLine)) }
$nodeVersion = (& $NodePath --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Node runtime unavailable.' }
$spiceDescription = (& $ngspiceBinary --version 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0) { throw 'ngspice runtime unavailable.' }
$spiceVersion = [regex]::Match($spiceDescription, 'ngspice[-\s]+([0-9]+(?:\.[0-9]+)*)').Groups[1].Value
if (!$spiceVersion) { $spiceVersion = $null }
& $NodePath --version
if ($LASTEXITCODE -ne 0) { throw 'Node runtime unavailable.' }
& (Join-Path (Split-Path $NodePath) 'npm.cmd') run build
if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
& $NodePath (Join-Path $PSScriptRoot 'build-manifest.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Web build does not match the current source.' }
$taskBuild = Join-Path $projectRoot ('.runtime/package-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $taskBuild 'payload'
New-Item -ItemType Directory -Path $payload -Force | Out-Null
try {
    Copy-Item -LiteralPath $NodePath -Destination (Join-Path $payload 'node.exe')
    Copy-Item -LiteralPath (Join-Path (Split-Path $NodePath) 'LICENSE') -Destination (Join-Path $payload 'NODE-LICENSE.txt')
    foreach ($folder in @('dist','server','src')) { Copy-Item -LiteralPath (Join-Path $projectRoot $folder) -Destination $payload -Recurse }
    New-Item -ItemType Directory -Path (Join-Path $payload 'scripts') | Out-Null
    foreach ($name in @('package.json','package-lock.json','index.html','tsconfig.json','vite.config.ts','scripts/build-info.mjs','scripts/build-manifest.mjs')) {
        Copy-Item -LiteralPath (Join-Path $projectRoot $name) -Destination (Join-Path $payload $name)
    }
    & $NodePath (Join-Path $payload 'scripts/build-manifest.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Invalid packaged course build.' }
    $spice = Join-Path $payload 'tools/ngspice/Spice64'
    New-Item -ItemType Directory -Path $spice -Force | Out-Null
    foreach ($folder in @('bin','lib','share')) { Copy-Item -LiteralPath (Join-Path $projectRoot "tools/ngspice/Spice64/$folder") -Destination $spice -Recurse }
    New-Item -ItemType Directory -Path (Join-Path $spice 'docs') | Out-Null
    foreach ($name in @('COPYING','AUTHORS','README')) { Copy-Item -LiteralPath (Join-Path $projectRoot "tools/ngspice/Spice64/docs/$name") -Destination (Join-Path $spice 'docs') }
    Copy-Item -LiteralPath (Join-Path $projectRoot 'README.md') -Destination $payload
    $courseBuild = [regex]::Match([IO.File]::ReadAllText((Join-Path $projectRoot 'src/buildInfo.ts')), "buildId = '([a-z0-9]+)'").Groups[1].Value
    $inputs = @{
        format = 'signal-lab-release-inputs'; version = 1; buildId = $courseBuild
        node = @{ version = $nodeVersion; sha256 = (Get-PackageSha256 (Join-Path $payload 'node.exe')); license = 'NODE-LICENSE.txt' }
        ngspice = @{ version = $spiceVersion; sha256 = (Get-PackageSha256 (Join-Path $spice 'bin/ngspice_con.exe')); license = 'tools/ngspice/Spice64/docs/COPYING' }
    }
    [IO.File]::WriteAllText((Join-Path $payload 'release-inputs.json'), ($inputs | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))
    $manifest = Join-Path $taskBuild 'payload-manifest.txt'
    $rows = Get-ChildItem -LiteralPath $payload -Recurse -File | Sort-Object FullName | ForEach-Object {
        $relative = $_.FullName.Substring($payload.Length + 1).Replace('\', '/')
        (Get-PackageSha256 $_.FullName) + "`t" + $_.Length + "`t" + $relative
    }
    [IO.File]::WriteAllLines($manifest, [string[]]$rows)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = Join-Path $taskBuild 'payload.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($payload, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
    $hash = (Get-PackageSha256 $zip).ToLowerInvariant()
    $courseBuild = [regex]::Match([IO.File]::ReadAllText((Join-Path $projectRoot 'src/buildInfo.ts')), "buildId = '([a-z0-9]+)'").Groups[1].Value
    if ($courseBuild.Length -ne 24) { throw 'Course build identity missing.' }
    $source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'desktop/Launcher.cs')).Replace('__PAYLOAD_HASH__', $hash.Substring(0,24)).Replace('__COURSE_BUILD__', $courseBuild)
    $generated = Join-Path $taskBuild 'Launcher.cs'
    [IO.File]::WriteAllText($generated, $source, [Text.Encoding]::UTF8)
    $output = Join-Path $projectRoot 'release'
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    $exe = Join-Path $output $OutputName
    $candidate = Join-Path $taskBuild 'SignalLab.exe'
    $cacheSource = Join-Path $PSScriptRoot 'desktop/CacheStore.cs'
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$candidate" "/win32icon:$appIcon" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:System.Web.Extensions.dll "/resource:$zip,payload.zip" "/resource:$manifest,payload-manifest" "/resource:$appIcon,signal-lab.ico" $generated $cacheSource
    if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed.' }
    Copy-Item -LiteralPath $candidate -Destination $exe -Force
    $checksum = Get-PackageSha256 $exe
    [IO.File]::WriteAllText(($exe + '.sha256'), "$checksum  $OutputName`r`n")
    Write-Output "EXE: $exe"
    Write-Output "Payload: $hash"
    Write-Output "Size: $([Math]::Round((Get-Item -LiteralPath $exe).Length / 1MB, 2)) MiB"
} finally {
    $resolved = [IO.Path]::GetFullPath($taskBuild)
    if (!$resolved.StartsWith([IO.Path]::GetFullPath((Join-Path $projectRoot '.runtime')) + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe temporary build path.' }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
