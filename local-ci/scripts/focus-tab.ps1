# Traz para a frente a aba já aberta do CI NossaCasa, no Chrome ou no Edge. Sai com 0 se achou e com 1 se não.
# Página nenhuma consegue focar outra aba; a automação de acessibilidade do Windows consegue.
param([string]$Title = 'CI NossaCasa')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Ci -Name Window -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint from, uint to, bool attach);
[DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
'@

$element = [System.Windows.Automation.AutomationElement]
$type = [System.Windows.Automation.ControlType]
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker

# Não entra no conteúdo das páginas: seria lento e ligaria a acessibilidade delas.
function Find-Tab($Parent) {
  for ($child = $walker.GetFirstChild($Parent); $child; $child = $walker.GetNextSibling($child)) {
    $kind = $child.Current.ControlType
    if ($kind -eq $type::Document) { continue }
    if ($kind -eq $type::TabItem) {
      # o navegador acrescenta ao nome, como em "CI NossaCasa (fixada)"
      if ($child.Current.Name -match "^$([regex]::Escape($Title))(\W|$)") { return $child }
      continue
    }
    $found = Find-Tab $child
    if ($found) { return $found }
  }
}

# O Windows só deixa trocar a janela da frente quem está na frente: o script se junta à thread dela para pedir.
function Show-Window([IntPtr]$Window) {
  if ([Ci.Window]::IsIconic($Window)) { [Ci.Window]::ShowWindow($Window, 9) | Out-Null }
  $me = [Ci.Window]::GetCurrentThreadId()
  foreach ($try in 1..5) {
    $front = [Ci.Window]::GetWindowThreadProcessId([Ci.Window]::GetForegroundWindow(), [IntPtr]::Zero)
    [Ci.Window]::AttachThreadInput($me, $front, $true) | Out-Null
    [Ci.Window]::SetForegroundWindow($Window) | Out-Null
    [Ci.Window]::AttachThreadInput($me, $front, $false) | Out-Null
    # a troca não é imediata, e o programa da frente pode tomá-la de volta
    Start-Sleep -Milliseconds 150
    if ([Ci.Window]::GetForegroundWindow() -eq $Window) { return }
  }
}

$browser = New-Object System.Windows.Automation.PropertyCondition($element::ClassNameProperty, 'Chrome_WidgetWin_1')
foreach ($window in $element::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $browser)) {
  # o Orca e outros programas têm a mesma classe de janela
  if ((Get-Process -Id $window.Current.ProcessId).ProcessName -notin 'chrome', 'msedge') { continue }
  $tab = Find-Tab $window
  if (-not $tab) { continue }
  $tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Show-Window ([IntPtr]$window.Current.NativeWindowHandle)
  exit 0
}
exit 1
