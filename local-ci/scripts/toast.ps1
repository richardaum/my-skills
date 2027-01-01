# Shows one notification of the local CI, or with -Remove takes out what it registered. All of it in the user's own registry:
#   Software\Classes\AppUserModelId\LocalCI.Skill   the name that appears on the notification
#   Software\Classes\local-ci                       what opens `local-ci:<project>/<round>`, the address of the click
param([string]$Xml, [string]$Tag, [string]$Name = 'Local CI', [string]$Command, [switch]$Remove)
$ErrorActionPreference = 'Stop'
$app = 'LocalCI.Skill'
$appKey = "HKCU:\Software\Classes\AppUserModelId\$app"
$linkKey = 'HKCU:\Software\Classes\local-ci'
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]

if ($Remove) {
  if (Test-Path $appKey) { [Windows.UI.Notifications.ToastNotificationManager]::History.Clear($app) }
  foreach ($key in $appKey, $linkKey) { if (Test-Path $key) { Remove-Item -Path $key -Recurse -Force -Confirm:$false } }
  exit 0
}

if (-not (Test-Path $appKey)) { $null = New-Item -Path $appKey -Force }
Set-ItemProperty -Path $appKey -Name DisplayName -Value $Name
if (-not (Test-Path "$linkKey\shell\open\command")) { $null = New-Item -Path "$linkKey\shell\open\command" -Force }
Set-ItemProperty -Path $linkKey -Name '(default)' -Value 'URL:Local CI'
Set-ItemProperty -Path $linkKey -Name 'URL Protocol' -Value ''
Set-ItemProperty -Path "$linkKey\shell\open\command" -Name '(default)' -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Command)))

$content = New-Object Windows.Data.Xml.Dom.XmlDocument
$content.LoadXml([IO.File]::ReadAllText($Xml, [Text.Encoding]::UTF8))
$toast = New-Object Windows.UI.Notifications.ToastNotification $content
# one per project: "passing again" takes the place of "failing"
$toast.Tag = $Tag.Substring(0, [Math]::Min(64, $Tag.Length)); $toast.Group = 'local-ci'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show($toast)
