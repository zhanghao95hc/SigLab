param([string]$ArchivePath = (Join-Path (Split-Path $PSScriptRoot -Parent) 'tools/ngspice-47_64.7z'))
$ErrorActionPreference = 'Stop'
$expected = '59225971BD68CDD1199443649AA4615A9E6D684933F205AB49006A3942518F5A'
$curl = (Get-Command curl.exe -ErrorAction Stop).Source
$sources = @(
    'https://downloads.sourceforge.net/project/ngspice/ng-spice-rework/47/ngspice-47_64.7z',
    'https://master.dl.sourceforge.net/project/ngspice/ng-spice-rework/47/ngspice-47_64.7z?viasf=1',
    'https://netix.dl.sourceforge.net/project/ngspice/ng-spice-rework/47/ngspice-47_64.7z'
)
$destination = [IO.Path]::GetFullPath($ArchivePath)
$parent = Split-Path $destination -Parent
New-Item -ItemType Directory -Path $parent -Force | Out-Null
if ((Test-Path -LiteralPath $destination) -and (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash -eq $expected) {
    Write-Output "Verified cached ngspice 47 archive · $expected"
    exit 0
}
$candidate = $destination + '.partial'
$verified = $false
try {
    foreach ($source in $sources) {
        for ($attempt = 1; $attempt -le 2; $attempt++) {
            try {
                Write-Output "Downloading ngspice 47 · attempt $attempt · $source"
                $resume = @()
                if ((Test-Path -LiteralPath $candidate) -and (Get-Item -LiteralPath $candidate).Length -gt 0) { $resume = @('--continue-at', '-') }
                & $curl --fail --location --connect-timeout 15 --max-time 60 --silent --show-error @resume --output $candidate $source
                $transportCode = $LASTEXITCODE
                if ($transportCode -in @(33, 36)) { Remove-Item -LiteralPath $candidate -Force -ErrorAction SilentlyContinue }
                if ($transportCode -ne 0) { throw "Download transport exited with code $transportCode" }
                $size = (Get-Item -LiteralPath $candidate).Length
                $actual = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash
                Write-Output "Downloaded $size bytes · SHA256 $actual"
                if ($actual -ne $expected) {
                    Remove-Item -LiteralPath $candidate -Force
                    throw "Expected ngspice archive SHA256 $expected"
                }
                Move-Item -LiteralPath $candidate -Destination $destination -Force
                $verified = $true
                break
            } catch {
                Write-Warning ("Download was not verified: " + $_.Exception.Message)
                if ($attempt -lt 2) { Start-Sleep -Seconds 2 }
            }
        }
        if ($verified) { break }
    }
    if (!$verified) { throw 'Unable to obtain the pinned ngspice 47 archive from the official SourceForge download endpoints.' }
} finally {
    if (Test-Path -LiteralPath $candidate) { Remove-Item -LiteralPath $candidate -Force }
}
exit 0
