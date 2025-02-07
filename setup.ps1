param([string]$Mode='')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if($Mode -notin 'offline',''){throw 'Expected offline or no argument'}
[IO.Directory]::CreateDirectory("$pwd/.runtime/cache")|Out-Null
function Install-Archive($file,$url,$sha,$dir,$exe){
 $path=".runtime/cache/$file"
 if(!(Test-Path $path)){
  if($Mode -eq 'offline'){throw "Missing $file"}
  curl.exe --retry 2 -fsSL $url -o $path
  if($LASTEXITCODE){throw "Download $file"}
 }
 $stream=[IO.File]::OpenRead((Join-Path $pwd $path))
 $algo=[Security.Cryptography.SHA256]::Create()
 try{$actual=[BitConverter]::ToString($algo.ComputeHash($stream)).Replace('-','')}finally{$stream.Dispose();$algo.Dispose()}
 if($actual -ne $sha){throw "Modified $file"}
 Write-Output "Verified $file"
 if(!(Test-Path ".runtime/$dir/.installed")){
  [IO.Directory]::CreateDirectory("$pwd/.runtime/$dir")|Out-Null
  tar.exe -xf $path -C ".runtime/$dir" --strip-components 1
  if($LASTEXITCODE -or !(Test-Path ".runtime/$dir/$exe")){throw "Extract $file"}
  Set-Content ".runtime/$dir/.installed" $sha
 }
}
Install-Archive node.zip 'https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip' e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f node-v24.22.3-win-x64 node.exe
Install-Archive prom.zip 'https://github.com/prometheus/prometheus/releases/download/v3.17.0/prometheus-3.17.0.windows-amd64.zip' 855e5b8faef5b332da9ee49dd18cb14eaa8e215cdccf0a7e54c3f24cec39f3d9 prom prometheus.exe
Install-Archive grafana.tar.gz 'https://dl.grafana.com/grafana/release/13.4.1/grafana_13.4.1_50820429376_windows_amd64.tar.gz' 01e7d5df278d1da4d50d26c22dc32d384723cdde177685500e3e2d8fe56a5dbc gf bin/grafana.exe
$root=(Resolve-Path .runtime/node-v24.22.3-win-x64).Path
$env:PATH="$root;$env:PATH"
$env:npm_config_cache="$pwd/.runtime/cache/npm"
$env:npm_config_userconfig="$pwd/.runtime/npmrc"
$env:npm_config_audit='false'
$env:npm_config_fund='false'
$env:npm_config_update_notifier='false'
if($Mode -eq 'offline'){$env:npm_config_offline='true'}
npm.cmd ci --ignore-scripts
if($LASTEXITCODE){exit 1}
npm.cmd run build
exit $LASTEXITCODE
