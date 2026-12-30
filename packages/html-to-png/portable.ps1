$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe).Source
$stage = Join-Path $PWD 'dist/LPictureDesigner-Agent'
Copy-Item -Recurse dist/cli $stage
Copy-Item $node "$stage/node.exe"
Copy-Item (Join-Path (Split-Path $node) 'LICENSE') "$stage/Node-LICENSE.txt"
Set-Content -Path "$stage/lpd.cmd" -Encoding ascii -Value '@"%~dp0node.exe" "%~dp0bin\cli.js" %*'
$zip = Join-Path $PWD 'dist/LPictureDesigner-Agent-Windows-x64.zip'
# Keep all dotfiles and dependency contents.
[System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, 'Optimal', $true)
$test = Join-Path $env:RUNNER_TEMP 'LPD Agent test'
Expand-Archive -LiteralPath $zip -DestinationPath $test
$cmd = Join-Path $test 'LPictureDesigner-Agent/lpd.cmd'
& $cmd doctor --json
if ($LASTEXITCODE) { exit $LASTEXITCODE }
& $cmd skill install --dir "$test/skills"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
if (!(Select-String -LiteralPath "$test/skills/lpicturedesigner/SKILL.md" -SimpleMatch $cmd)) {
  throw 'Missing portable command path'
}
& "$test/LPictureDesigner-Agent/node.exe" packages/html-to-png/test/cli.mjs "$test/LPictureDesigner-Agent/bin/cli.js"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
