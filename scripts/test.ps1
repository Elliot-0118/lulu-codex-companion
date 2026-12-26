$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$app = Join-Path $root 'app'
$tests = Join-Path $root 'tests'
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$helper = Join-Path $tests 'TestFollow.exe'
foreach ($file in Get-ChildItem $app -File | Where-Object Extension -in '.cjs','.js') {
    node --check $file.FullName
    if ($LASTEXITCODE) { throw "Syntax check failed for $file" }
}
node "$tests\logic.cjs" $app
if ($LASTEXITCODE) { throw 'Activity and event tests failed' }
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /define:TEST /codepage:65001 "/out:$helper" "$root\helper\LuluFollow.cs"
if ($LASTEXITCODE) { throw 'Cannot build test helper' }
node "$tests\owners.cjs" $app
if ($LASTEXITCODE) { throw 'Follow helper test failed' }
