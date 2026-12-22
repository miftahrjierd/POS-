param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [string]$Notes = "Pembaruan Siomay Uhuy POS"
)

$ErrorActionPreference = "Stop"
$root = "C:\Users\USER\Documents\POS"
$tauriConf = Join-Path $root "apps\kasir-tauri\src-tauri\tauri.conf.json"
$cargoToml = Join-Path $root "apps\kasir-tauri\src-tauri\Cargo.toml"
$updaterTs = Join-Path $root "apps\kasir-tauri\src\lib\updater.ts"

# 1. Bump version across Tauri, Cargo, and frontend fallback
$cleanVer = $Version.TrimStart("v", "V")
(Get-Content $tauriConf -Raw) -replace '"version":\s*"[^"]+"', "`"version`": `"$cleanVer`"" | Set-Content $tauriConf -NoNewline
(Get-Content $cargoToml -Raw) -replace '(?m)^version\s*=\s*"[^"]+"', "version = `"$cleanVer`"" | Set-Content $cargoToml -NoNewline
(Get-Content $updaterTs -Raw) -replace 'APP_VERSION_FALLBACK\s*=\s*"[^"]+"', "APP_VERSION_FALLBACK = `"$cleanVer`"" | Set-Content $updaterTs -NoNewline

Write-Host "Version updated to v$cleanVer" -ForegroundColor Cyan

# 2. Build slim release APK (aarch64)
$env:JAVA_HOME = "C:\Users\USER\AppData\Local\Android\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "C:\Users\USER\AppData\Local\Android\Sdk"
$env:NDK_HOME = "C:\Users\USER\AppData\Local\Android\Sdk\ndk\27.2.12479018"
$env:PATH = "$env:JAVA_HOME\bin;$env:USERPROFILE\.cargo\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Push-Location (Join-Path $root "apps\kasir-tauri")
try {
  npx tauri android build --apk --target aarch64
  if ($LASTEXITCODE -ne 0) { throw "Tauri Android build failed" }
} finally {
  Pop-Location
}

# 3. Zipalign & sign with the same keystore so Android upgrades in-place without uninstall
$bt = "$env:ANDROID_HOME\build-tools\34.0.0"
$unsigned = Join-Path $root "apps\kasir-tauri\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
$aligned = Join-Path $root "app-aligned.apk"
$outApk = Join-Path $root "Siomay-Uhuy-POS.apk"

& "$bt\zipalign.exe" -f -p 4 $unsigned $aligned
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

& "$bt\apksigner.bat" sign --ks "$env:USERPROFILE\.android\debug.keystore" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out $outApk $aligned
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& "$bt\apksigner.bat" verify $outApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

Remove-Item -Force $aligned, "$outApk.idsig" -ErrorAction SilentlyContinue

$sizeMB = [math]::Round((Get-Item $outApk).Length / 1MB, 2)
$sha256 = (Get-FileHash -Path $outApk -Algorithm SHA256).Hash.ToLower()
Write-Host ""
Write-Host "APK v$cleanVer SIAP ($sizeMB MB): $outApk" -ForegroundColor Green
Write-Host "SHA256: $sha256" -ForegroundColor Cyan
Write-Host "Upload ke GitHub Releases: https://github.com/miftahrjierd/POS-/releases/new?tag=v$cleanVer" -ForegroundColor Yellow
Write-Host "Atau via GitHub CLI:" -ForegroundColor Yellow
Write-Host "  gh release create v$cleanVer `"$outApk`" --title `"Siomay Uhuy POS v$cleanVer`" --notes `"$Notes`n`nSHA256: $sha256`""
