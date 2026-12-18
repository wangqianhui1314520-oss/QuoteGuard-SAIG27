$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  Add-Type -AssemblyName System.Drawing
  Add-Type -Path "$PSScriptRoot\Emblem.cs" -ReferencedAssemblies 'System.Drawing','System','System.Core'
  [Emblem]::Build("$PSScriptRoot\QuoteGuard.ico")
  & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 /win32icon:QuoteGuard.ico /out:QuoteGuard.exe /r:System.dll /r:System.Core.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll Launcher.cs Emblem.cs
  if ($LASTEXITCODE) { throw 'Build failed' }
} finally { Pop-Location }
