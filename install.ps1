# WingMuse CLI (v0.3.0) — One-Click Installer & Auto-Onboarding (Windows PowerShell)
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

Write-Host "🦋 正在安装 WingMuse CLI 0.3.0..." -ForegroundColor Cyan

# 1. Install official Windows PowerShell bundle (provides zero-dependency fallback + skills)
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('wingmuse-cli-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null
try {
    $zip = Join-Path $tmp 'wingmuse-cli.zip'
    Invoke-WebRequest -UseBasicParsing -Uri "$Site/agent-studio/api/cli/downloads/wingmuse-cli-windows.zip" -OutFile $zip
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
    Invoke-WebRequest -UseBasicParsing -Uri "$RepoRaw/bin/orchestrate.mjs" -OutFile (Join-Path $RuntimeDir 'bin\orchestrate.mjs')
    Invoke-WebRequest -UseBasicParsing -Uri "$RepoRaw/bin/singing.mjs" -OutFile (Join-Path $RuntimeDir 'bin\singing.mjs')
    Invoke-WebRequest -UseBasicParsing -Uri "$RepoRaw/bin/wingmuse.mjs" -OutFile (Join-Path $RuntimeDir 'bin\wingmuse.mjs')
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
        $helperScript = Invoke-RestMethod -UseBasicParsing -Uri "$Site/agent-studio/api/cli/downloads/helper.cmd"
        $helperPath = Join-Path ([System.IO.Path]::GetTempPath()) 'WingMuseConnectHelper.cmd'
        [System.IO.File]::WriteAllText($helperPath, $helperScript, [System.Text.Encoding]::UTF8)
        & cmd.exe /c $helperPath
    }
}
