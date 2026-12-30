# WingMuse CLI (v0.6.0) — One-Click Installer & Auto-Onboarding (Windows PowerShell)
# Usage:
#   irm https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.ps1 | iex

param(
    [string]$Site = 'https://www.meilinsc.com',
    [switch]$NoOnboard
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Site = $Site.TrimEnd('/')
$RepoRaw = 'https://raw.githubusercontent.com/rantilin/wingmuse-cli/main'
$LocalApp = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }
$InstallDir = Join-Path $LocalApp 'WingMuse\cli'
$RuntimeDir = Join-Path $env:USERPROFILE '.wingmuse\cli-runtime'

Write-Host "🦋 正在安装 WingMuse CLI 0.6.0..." -ForegroundColor Cyan

# 1. Install official Windows PowerShell bundle (provides zero-dependency fallback + skills)
$meta = Invoke-RestMethod -UseBasicParsing -Uri "$Site/agent-studio/api/cli/downloads/meta"
$expectedZipSha = if ($meta -and $meta.windows_amd64 -and $meta.windows_amd64.sha256) { [string]$meta.windows_amd64.sha256 } else { '' }
if ($expectedZipSha -notmatch '^[0-9a-fA-F]{64}$') {
    throw "未获取到有效的 WingMuse CLI 安装包 SHA-256 校验值，已中止安装。"
}
$zipUrl = if ($meta.windows_amd64.sha256_url) { "$Site$($meta.windows_amd64.sha256_url)" } else { "$Site/agent-studio/api/cli/downloads/wingmuse-cli-windows.zip" }

function Get-VerifiedFile([string]$Name, [string]$DestPath, [string]$PrimaryUrl, [string]$FallbackUrl) {
    $exp = if ($meta -and $meta.files -and $meta.files.$Name -and $meta.files.$Name.sha256) { [string]$meta.files.$Name.sha256 } else { '' }
    if ($exp -notmatch '^[0-9a-fA-F]{64}$') {
        throw "未获取到 $Name 的有效 SHA-256 校验值，已中止安装。"
    }
    $expLow = $exp.ToLowerInvariant()
    $tmpFile = "$DestPath.part"
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $PrimaryUrl -OutFile $tmpFile
        $act = (Get-FileHash -LiteralPath $tmpFile -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($act -ne $expLow -and $FallbackUrl) {
            Write-Host "ℹ️ $Name 主源哈希与站点版本不一致，切换至站点校验镜像..." -ForegroundColor Yellow
            Invoke-WebRequest -UseBasicParsing -Uri $FallbackUrl -OutFile $tmpFile
            $act = (Get-FileHash -LiteralPath $tmpFile -Algorithm SHA256).Hash.ToLowerInvariant()
        }
        if ($act -ne $expLow) {
            throw "$Name SHA-256 校验失败（期望 $expLow，实际 $act）。"
        }
        Move-Item -LiteralPath $tmpFile -Destination $DestPath -Force
    } catch {
        Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue
        if ($FallbackUrl) {
            try {
                Invoke-WebRequest -UseBasicParsing -Uri $FallbackUrl -OutFile $tmpFile
                $act2 = (Get-FileHash -LiteralPath $tmpFile -Algorithm SHA256).Hash.ToLowerInvariant()
                if ($act2 -ne $expLow) {
                    throw "$Name 镜像 SHA-256 校验失败（期望 $expLow，实际 $act2）。"
                }
                Move-Item -LiteralPath $tmpFile -Destination $DestPath -Force
                return
            } finally {
                Remove-Item -LiteralPath $tmpFile -Force -ErrorAction SilentlyContinue
            }
        }
        throw
    }
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('wingmuse-cli-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
try {
    $zip = Join-Path $tmp 'wingmuse-cli.zip'
    Invoke-WebRequest -UseBasicParsing -Uri $zipUrl -OutFile $zip
    $actualZipSha = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualZipSha -ne $expectedZipSha.ToLowerInvariant()) {
        throw "WingMuse CLI 安装包 SHA-256 校验失败（期望 $expectedZipSha，实际 $actualZipSha）。"
    }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tmp 'wingmuse.ps1') self install | Out-Null
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

# 2. If Node.js >= 18 is installed, upgrade to full cross-platform ESM runtime (includes native MCP stdio + 1-step terminal registration)
$hasNode18 = $false
if (Get-Command node -ErrorAction SilentlyContinue) {
    try {
        $verStr = (& node -p "process.versions.node.split('.')[0]" 2>$null).Trim()
        if ([int]$verStr -ge 18) { $hasNode18 = $true }
    } catch {}
}

if ($hasNode18) {
    New-Item -ItemType Directory -Path (Join-Path $RuntimeDir 'bin') -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $RuntimeDir 'skills\wingmuse-cli\references') -Force | Out-Null
    foreach ($mjs in @('orchestrate.mjs', 'singing.mjs', 'speech.mjs', 'matrix.mjs', 'wingmuse.mjs')) {
        $expMjs = if ($meta -and $meta.files -and $meta.files.$mjs -and $meta.files.$mjs.sha256) { ([string]$meta.files.$mjs.sha256).ToLowerInvariant() } else { '' }
        $mirrorUrl = if ($expMjs) { "$Site/agent-studio/api/cli/downloads/sha256/$expMjs/$mjs" } else { "$Site/agent-studio/api/cli/downloads/$mjs" }
        Get-VerifiedFile $mjs (Join-Path $RuntimeDir "bin\$mjs") "$RepoRaw/bin/$mjs" $mirrorUrl
    }
    Copy-Item -LiteralPath (Join-Path $InstallDir 'skills\wingmuse-cli\SKILL.md') -Destination (Join-Path $RuntimeDir 'skills\wingmuse-cli\SKILL.md') -Force -ErrorAction SilentlyContinue
    Copy-Item -LiteralPath (Join-Path $InstallDir 'skills\wingmuse-cli\references\commands.md') -Destination (Join-Path $RuntimeDir 'skills\wingmuse-cli\references\commands.md') -Force -ErrorAction SilentlyContinue
    $cmdContent = "@echo off`r`nnode `"$(Join-Path $RuntimeDir 'bin\wingmuse.mjs')`" %*`r`n"
    [System.IO.File]::WriteAllText((Join-Path $InstallDir 'wingmuse.cmd'), $cmdContent, [System.Text.UTF8Encoding]::new($false))
}

# Sync Skill into Doubao & WorkBuddy if present
foreach ($ag in @('.doubao', '.workbuddy')) {
    $agRoot = Join-Path $env:USERPROFILE $ag
    if (Test-Path -LiteralPath $agRoot) {
        $destSkill = Join-Path $agRoot 'skills\wingmuse-cli'
        New-Item -ItemType Directory -Path (Join-Path $destSkill 'references') -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $InstallDir 'skills\wingmuse-cli\SKILL.md') -Destination (Join-Path $destSkill 'SKILL.md') -Force -ErrorAction SilentlyContinue
        Copy-Item -LiteralPath (Join-Path $InstallDir 'skills\wingmuse-cli\references\commands.md') -Destination (Join-Path $destSkill 'references\commands.md') -Force -ErrorAction SilentlyContinue
    }
}

Write-Host "✅ WingMuse CLI 已成功安装到 $InstallDir" -ForegroundColor Green

if (-not $NoOnboard) {
    if ($hasNode18) {
        & node (Join-Path $RuntimeDir 'bin\wingmuse.mjs') onboard --site $Site
    } else {
        Write-Host "正在启动浏览器设备授权助手（新用户可一键注册领 ⚡10 积分）..." -ForegroundColor Yellow
        $helperPath = Join-Path ([System.IO.Path]::GetTempPath()) 'WingMuseConnectHelper.cmd'
        $expectedHelperSha = if ($meta -and $meta.helper -and $meta.helper.sha256) { [string]$meta.helper.sha256 } else { '' }
        if ($expectedHelperSha -notmatch '^[0-9a-fA-F]{64}$') {
            throw "未获取到 WingMuse 连接助手的有效 SHA-256 校验值，已中止启动。"
        }
        $helperUrl = if ($meta.helper.sha256_url) { "$Site$($meta.helper.sha256_url)" } else { "$Site/agent-studio/api/cli/downloads/helper.cmd" }
        Invoke-WebRequest -UseBasicParsing -Uri $helperUrl -OutFile $helperPath
        $actualHelperSha = (Get-FileHash -LiteralPath $helperPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHelperSha -ne $expectedHelperSha.ToLowerInvariant()) {
            Remove-Item -LiteralPath $helperPath -Force -ErrorAction SilentlyContinue
            throw "WingMuse 连接助手 SHA-256 校验失败（期望 $expectedHelperSha，实际 $actualHelperSha）。"
        }
        & cmd.exe /c $helperPath
    }
}
