[CmdletBinding()]
param([string]$ElectronZip)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot
$version = (Get-Content -Raw -Encoding UTF8 "$root\app\package.json" | ConvertFrom-Json).version
$runtime = '45.8.2'
$digest = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (!(Test-Path -LiteralPath $compiler)) { throw 'Install the .NET Framework 4.x compiler on Windows x64.' }
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
if (!$ElectronZip) {
    $name = "electron-v$runtime-win32-x64.zip"
    $ElectronZip = Join-Path $dist $name
    if (!(Test-Path -LiteralPath $ElectronZip)) {
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/electron/electron/releases/download/v$runtime/$name" -OutFile $ElectronZip
    }
}
$ElectronZip = (Resolve-Path -LiteralPath $ElectronZip).Path
if ((Get-FileHash -LiteralPath $ElectronZip -Algorithm SHA256).Hash -ne $digest) {
    throw 'Wrong Electron version or SHA256 mismatch. Check the download and retry.'
}
# Create a fresh staging directory and only package the files listed here.
$stage = Join-Path $dist ([guid]::NewGuid().ToString('N'))
$out = Join-Path $stage 'Lulu'
$zip = [IO.Compression.ZipFile]::OpenRead($ElectronZip)
try {
    $files = @('chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll',
        'dxcompiler.dll','electron.exe','electron_wer.dll','ffmpeg.dll','icudtl.dat',
        'LICENSE','LICENSES.chromium.html','resources.pak','snapshot_blob.bin',
        'v8_context_snapshot.bin','version','vk_swiftshader.dll','vk_swiftshader_icd.json',
        'vulkan-1.dll','locales/en-US.pak','locales/zh-CN.pak','locales/zh-TW.pak')
    New-Item -ItemType Directory "$out\locales" -Force | Out-Null
    foreach ($name in $files) {
        $entry = $zip.GetEntry($name)
        if (!$entry) { throw "Missing runtime file $name" }
        $dest = if ($name -eq 'electron.exe') { 'Lulu.exe' } else { $name }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $out $dest))
    }
} finally { $zip.Dispose() }
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$out\LuluFollow.exe" "$root\helper\LuluFollow.cs"
if ($LASTEXITCODE) { throw 'Failed to compile LuluFollow.cs' }
$target = "$out\resources\app"
New-Item -ItemType Directory "$target\poses" -Force | Out-Null
$code = @('activity.cjs','alpha.js','events.cjs','follow.cjs','main.cjs','menu.html','menu.js',
    'move.js','outline.cjs','package.json','pet.html','pet.js','poses.json','preload.cjs',
    'settings.html','settings.js','shelf.cjs','shelf.html','shelf.js','show.html','show.js','tree.webm')
foreach ($name in $code) { Copy-Item -LiteralPath "$root\app\$name" -Destination $target }
foreach ($i in 0..11) {
    foreach ($ext in 'webp','png') {
        Copy-Item -LiteralPath "$root\app\poses\$i.$ext" -Destination "$target\poses"
    }
}
Copy-Item -LiteralPath "$root\LICENSE" -Destination "$out\LICENSE-Lulu.txt"
Copy-Item -LiteralPath "$root\NOTICE.md" -Destination $out
Copy-Item -LiteralPath "$root\docs\guide.txt" -Destination "$out\先看这里.txt"
Copy-Item -LiteralPath "$root\scripts\Start-Lulu-Codex.cmd" -Destination "$out\同时启动 Codex 和噜噜.cmd"
if (Test-Path "$root\native\lulu-starlight\spritesheet.webp") {
    New-Item -ItemType Directory "$out\native\lulu-starlight" -Force | Out-Null
    foreach ($name in 'Install-Lulu.cmd','Readme.txt','lulu-starlight\pet.json','lulu-starlight\spritesheet.webp') {
        Copy-Item -LiteralPath "$root\native\$name" -Destination "$out\native\$name"
    }
}
$result = Join-Path $stage "Lulu-v$version-Windows-x64.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($out,$result,[IO.Compression.CompressionLevel]::Optimal,$true,[Text.Encoding]::UTF8)
Get-FileHash -LiteralPath $result -Algorithm SHA256 | Format-List
