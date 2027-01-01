# Windows private testing. Never print client credentials or write them to the checkout.
[CmdletBinding()]
param([guid]$MicrosoftClientId, [string]$GoogleDesktopFile)
$ErrorActionPreference = "Stop"
if (!$MicrosoftClientId -and !$GoogleDesktopFile) { throw "Supply -MicrosoftClientId or -GoogleDesktopFile or both." }
$target = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) 'app.mirva.desktop'
if ($GoogleDesktopFile) {
    $raw = Get-Content -LiteralPath $GoogleDesktopFile -Raw -Encoding UTF8
    try { $client = ($raw | ConvertFrom-Json).installed } catch { throw 'Invalid Google desktop client file.' }
    if ($client.client_id -notmatch '^[\w-]+\.apps\.googleusercontent\.com$' -or !$client.client_secret) {
        throw 'Download a Google Desktop app client JSON, not a web client.'
    }
}
[void][IO.Directory]::CreateDirectory($target)
if ($MicrosoftClientId) {
    [IO.File]::WriteAllText((Join-Path $target 'microsoft-client-id.txt'), $MicrosoftClientId.ToString())
    Write-Output "OneDrive configured for this Windows user."
}
if ($GoogleDesktopFile) {
    $config = @{installed=@{client_id=$client.client_id;client_secret=$client.client_secret}} | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $target 'google-desktop.json'), $config)
    Write-Output "Google Drive configured for this Windows user."
}
