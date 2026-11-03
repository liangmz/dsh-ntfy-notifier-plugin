param(
    [Parameter(Mandatory = $true)]
    [string]$PayloadBase64
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null
[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null

try {
    $json = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($PayloadBase64))
    $data = $json | ConvertFrom-Json
} catch {
    [Console]::Error.WriteLine("invalid payload: $($_.Exception.Message)")
    exit 2
}

function Get-Text($value, [int]$maxLength) {
    if ($null -eq $value) { return '' }
    $text = [string]$value
    $text = $text -replace "`r`n", "`n"
    $text = $text -replace "`r", "`n"
    $text = $text -replace '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', ''
    if ($text.Length -gt $maxLength) {
        $text = $text.Substring(0, $maxLength - 1) + [char]0x2026
    }
    return $text
}

$title = (Get-Text $data.title 120).Trim()
if ([string]::IsNullOrWhiteSpace($title)) { $title = 'ntfy' }
$title = $title -replace '\s+', ' '

$body = (Get-Text $data.message 1200).Trim()
if ([string]::IsNullOrWhiteSpace($body)) { $body = '(empty message)' }

$priority = 3
if ($null -ne $data.priority) {
    $parsed = 0
    if ([int]::TryParse([string]$data.priority, [ref]$parsed)) {
        $priority = [Math]::Max(1, [Math]::Min(5, $parsed))
    }
}

$appId = [string]$data.appId
if ([string]::IsNullOrWhiteSpace($appId)) { $appId = 'ntfy' }

$sound = $true
if ($null -ne $data.sound) { $sound = [bool]$data.sound }
$alarm = $true
if ($null -ne $data.alarm) { $alarm = [bool]$data.alarm }

$titleXml = [System.Security.SecurityElement]::Escape($title).Replace(']]>', ']]&gt;')
$bodyXml = [System.Security.SecurityElement]::Escape($body).Replace(']]>', ']]&gt;')

if (-not $sound) {
    $audioXml = '<audio silent="true"/>'
} elseif ($priority -ge 4 -and $alarm) {
    $audioXml = '<audio src="ms-winsoundevent:Notification.Looping.Alarm"/>'
} elseif ($priority -ge 3) {
    $audioXml = '<audio src="ms-winsoundevent:Notification.IM"/>'
} else {
    $audioXml = '<audio src="ms-winsoundevent:Notification.Default"/>'
}

$duration = if ($priority -ge 4) { 'long' } else { 'short' }
$template = @"
<toast duration="$duration">
  <visual>
    <binding template="ToastText02">
      <text id="1">$titleXml</text>
      <text id="2">$bodyXml</text>
    </binding>
  </visual>
  $audioXml
</toast>
"@

try {
    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml($template)
    $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
} catch {
    [Console]::Error.WriteLine("invalid toast xml: $($_.Exception.Message)")
    exit 3
}

function Show-Toast([string]$id) {
    $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id)
    $notifier.Show($toast)
}

try {
    Show-Toast $appId
    [Console]::Out.Write('ok')
    exit 0
} catch {
    $firstError = $_.Exception.Message
    if ($appId -ne 'Microsoft.Windows.PowerShell') {
        try {
            Show-Toast 'Microsoft.Windows.PowerShell'
            [Console]::Out.Write('ok-fallback')
            exit 0
        } catch {
            [Console]::Error.WriteLine("toast failed: $firstError; fallback failed: $($_.Exception.Message)")
            exit 1
        }
    }
    [Console]::Error.WriteLine("toast failed: $firstError")
    exit 1
}
