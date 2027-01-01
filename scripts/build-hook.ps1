$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$SourceFiles = @((Join-Path $ProjectRoot "native\win-hook.cs"), (Join-Path $ProjectRoot "native\win-desk.cs"))
$OutDir = Join-Path $ProjectRoot "native\bin"
$OutExe = Join-Path $OutDir "win-hook.exe"

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) {
    throw "Could not find Windows built-in C# compiler (csc.exe)."
}

# UI Automation is part of every Windows 10 and 11, in the folder of WPF.
$wpf = Join-Path (Split-Path -Parent $csc) "WPF"
& $csc /nologo /optimize+ /target:exe /out:$OutExe /lib:$wpf /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:WindowsBase.dll /r:UIAutomationClient.dll /r:UIAutomationTypes.dll $SourceFiles
if ($LASTEXITCODE -ne 0) {
    throw "Failed to compile the Windows helper (exit code $LASTEXITCODE)"
}
Write-Host "Built native hook helper: $OutExe"
