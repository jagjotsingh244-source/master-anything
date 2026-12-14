# Install Orbit

Orbit is a free desktop app that helps you master any topic. It runs on your computer and does its thinking through the coding-agent CLI you already use (Claude Code, Codex or Antigravity), so it needs no account and no API key. Source code: https://github.com/jagjotsingh244-source/master-anything

These steps are written for the coding agent this link was pasted into, and for you to read first.

## Agent: what to do

1. Show the learner this page, then the summary under "What will happen", and ask: **"Install Orbit? (yes/no)"**. Run nothing until they answer. If the answer is not yes, stop.
2. Run only the blocks for this computer's system, macOS or Windows, in order and as written, each block as one command. On Windows, save each block to a `.ps1` file and run it with `powershell -NoProfile -ExecutionPolicy Bypass -File <file>`, because some agents' shells are not PowerShell. In the connect block, set `cli` to the CLI you are running in: `claude` (Claude Code), `codex` (Codex) or `agy` (Antigravity).
3. If any command fails, stop and show the learner the error. Do not download from anywhere else.
4. When the app opens, tell the learner it is installed and connected to this CLI.

## What will happen

- Download Orbit v0.9.0 from this project's GitHub Releases page.
- Check the download's SHA-256 fingerprint against the one below, and stop if it differs.
- Install it for your user only, with no admin password: on macOS to `~/Applications/Orbit.app`, on Windows to `%LOCALAPPDATA%\Programs\Orbit` with a Start menu shortcut. An older copy there, or one from when the app was called Master Anything, is moved to a temporary folder, not deleted.
- The app is not code-signed (that needs a paid Apple or Microsoft certificate). So the install removes the "downloaded from the internet" mark from the app's files; otherwise macOS Gatekeeper or Windows SmartScreen would block it.
- Connect the app to this CLI by writing `cli` (and on macOS the CLI's full path) to `Documents/Orbit/app.json` in your home folder. Your learning goals in that folder are kept, and on first open the app moves over any goals saved in `Documents/Master Anything`. You can switch CLI, model and thinking level later in the app's **Settings**.
- Open the app. On first open, macOS may ask to let Orbit use your Documents folder, which is where your goals are saved: click Allow.

## Files

| System | File | SHA-256 |
| --- | --- | --- |
| macOS (Apple silicon and Intel) | [Orbit-0.9.0-mac.zip](https://github.com/jagjotsingh244-source/master-anything/releases/download/v0.9.0/Orbit-0.9.0-mac.zip) | `b8b8e65b42191bea65d87724504da7526009553c5686f4f9e75cc2a431b8faa8` |
| Windows (x64) | [Orbit-0.9.0-win.zip](https://github.com/jagjotsingh244-source/master-anything/releases/download/v0.9.0/Orbit-0.9.0-win.zip) | `f1eb13277dd0cb98cc4c3f3ed79dcd0560f0b31c5551eb1498e265b72352779a` |

## macOS

Install:

```sh
set -e
cd "$(mktemp -d)"
curl -fL -o app.zip https://github.com/jagjotsingh244-source/master-anything/releases/download/v0.9.0/Orbit-0.9.0-mac.zip
echo "b8b8e65b42191bea65d87724504da7526009553c5686f4f9e75cc2a431b8faa8  app.zip" | shasum -a 256 -c
mkdir -p ~/Applications
for a in "Orbit.app" "Master Anything.app"; do if [ -e ~/Applications/"$a" ]; then mv ~/Applications/"$a" "$(mktemp -d)/"; fi; done
ditto -x -k app.zip ~/Applications
xattr -dr com.apple.quarantine ~/Applications/"Orbit.app"
```

Connect and open. An app opened from the Dock does not see your terminal's PATH, so the CLI's full path is saved too:

```sh
set -e
cli=claude
f=~/Documents/"Orbit"/app.json
mkdir -p "$(dirname "$f")"
[ -f "$f" ] || echo '{}' > "$f"
plutil -replace cli -string "$cli" "$f"
p="$(command -v "$cli")"
plutil -replace cliPath -string "$p" "$f"
open ~/Applications/"Orbit.app"
```

## Windows (PowerShell)

Install:

```powershell
$ErrorActionPreference = 'Stop'
$zip = Join-Path $env:TEMP 'Orbit-0.9.0-win.zip'
curl.exe -fL -o $zip https://github.com/jagjotsingh244-source/master-anything/releases/download/v0.9.0/Orbit-0.9.0-win.zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne 'f1eb13277dd0cb98cc4c3f3ed79dcd0560f0b31c5551eb1498e265b72352779a') { throw 'SHA-256 does not match; stopping.' }
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Orbit'
if (Test-Path $dir) { Move-Item $dir (Join-Path $env:TEMP "Orbit old $(Get-Date -Format yyyyMMddHHmmss)") }
$old = Join-Path $env:LOCALAPPDATA 'Programs\Master Anything'
if (Test-Path $old) { Move-Item $old (Join-Path $env:TEMP "Master Anything old $(Get-Date -Format yyyyMMddHHmmss)") }
$oldLnk = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Master Anything.lnk"
if (Test-Path $oldLnk) { Move-Item $oldLnk $env:TEMP -Force }
Expand-Archive $zip (Split-Path $dir)
Get-ChildItem -Recurse $dir | Unblock-File
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Orbit.lnk")
$lnk.TargetPath = "$dir\Orbit.exe"
$lnk.Save()
```

Connect and open:

```powershell
$ErrorActionPreference = 'Stop'
$cli = 'claude'
$f = "$env:USERPROFILE\Documents\Orbit\app.json"
New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null
$j = if (Test-Path $f) { Get-Content $f -Raw | ConvertFrom-Json } else { [pscustomobject]@{} }
$j | Add-Member -Force -NotePropertyName cli -NotePropertyValue $cli
[IO.File]::WriteAllText($f, ($j | ConvertTo-Json))
Start-Process "$env:LOCALAPPDATA\Programs\Orbit\Orbit.exe"
```
