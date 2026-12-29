# Shows the notification now and leaves it scheduled for the next mornings, so closing it doesn't lose the item.
# Windows keeps the schedule; the local page service handles answers. Without -Xml, only removes what is there.
param([Parameter(Mandatory)][string]$Tag, [string]$Name = 'Pending decisions', [string]$Xml, [switch]$Quiet, [int]$Days = 3, [int]$Hour = 9)
$ErrorActionPreference = 'Stop'
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.UI.Notifications.ScheduledToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$app = 'PendingDecisions.Skill'
$group = 'pending-decisions'
# the name shown on the notification; without the key it wouldn't appear at all
$key = "HKCU:\Software\Classes\AppUserModelId\$app"
if (-not (Test-Path $key)) { $null = New-Item -Path $key -Force }
Set-ItemProperty -Path $key -Name DisplayName -Value $Name
$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app)
foreach ($old in $notifier.GetScheduledToastNotifications()) { if ($old.Tag -eq $Tag) { $notifier.RemoveFromSchedule($old) } }
if (-not $Quiet) { [Windows.UI.Notifications.ToastNotificationManager]::History.Remove($Tag, $group, $app) }
if (-not $Xml) { 'removed'; exit }
$content = New-Object Windows.Data.Xml.Dom.XmlDocument
$content.LoadXml([IO.File]::ReadAllText($Xml, [Text.Encoding]::UTF8))
if (-not $Quiet) {
  $now = New-Object Windows.UI.Notifications.ToastNotification $content
  $now.Tag = $Tag; $now.Group = $group
  $notifier.Show($now)
}
for ($day = 1; $day -le $Days; $day++) {
  $at = [DateTimeOffset](Get-Date).Date.AddDays($day).AddHours($Hour)
  $next = New-Object Windows.UI.Notifications.ScheduledToastNotification $content, $at
  $next.Tag = $Tag; $next.Group = $group
  $notifier.AddToSchedule($next)
}
"notifications: $($notifier.Setting)"
