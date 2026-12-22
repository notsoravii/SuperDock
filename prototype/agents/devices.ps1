# Prints this PC's paired Bluetooth devices as one JSON line whenever something changes. Started by bridge.mjs.
# Reads only. It never scans, because a scan can make headphones stutter.
param([int]$Parent)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$find = [Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
$list = [Windows.Devices.Enumeration.DeviceInformationCollection, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
$null = [Windows.Devices.Enumeration.DeviceInformationKind, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
$classic = [Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
$le = [Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
$task = ([WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0].MakeGenericMethod($list)
$aep = 'System.Devices.Aep.'; $level = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$want = 'IsConnected', 'IsPaired', 'ContainerId', 'Bluetooth.Cod.Major', 'Bluetooth.Cod.Minor', 'Bluetooth.Le.Appearance' | ForEach-Object { $aep + $_ }
$ask = $classic::GetDeviceSelectorFromPairingState($true), $le::GetDeviceSelectorFromPairingState($true)

function Search-Device($query, $props, $kind) {
  $t = $task.Invoke($null, @($find::FindAllAsync($query, [string[]]$props, $kind)))
  if (-not $t.Wait(8000)) { throw 'Windows did not answer' }
  foreach ($d in $t.Result) { $p = @{}; foreach ($e in $d.Properties) { $p[$e.Key] = $e.Value }; @{ name = $d.Name; p = $p } }
}
$last = ''; $seen = @{}
while (Get-Process -Id $Parent -ErrorAction SilentlyContinue) {
  try {
    $now = [ordered]@{}
    foreach ($q in $ask) { foreach ($d in (Search-Device $q $want 'AssociationEndpoint')) {
      $id = [string]$d.p[$aep + 'ContainerId']; $on = [bool]$d.p[$aep + 'IsConnected']
      if (-not $id -or -not $d.name -or -not $d.p[$aep + 'IsPaired']) { continue }
      if ($now.Contains($id)) { if ($on) { $now[$id].on = $true }; continue } # one device can be listed as both classic and low energy
      $now[$id] = [ordered]@{ id = $id; name = $d.name; on = $on; major = $d.p[$aep + 'Bluetooth.Cod.Major']; minor = $d.p[$aep + 'Bluetooth.Cod.Minor']; look = $d.p[$aep + 'Bluetooth.Le.Appearance']; battery = $null }
    } }
    foreach ($id in $now.Keys) {
      if (-not $now[$id].on) { $seen.Remove($id); continue }
      # the level arrives a few seconds after connecting, so look often at first and then once a minute
      $s = $seen[$id]; if (-not $s) { $s = $seen[$id] = @{ since = Get-Date; at = [datetime]::MinValue; level = $null } }
      $age = ((Get-Date) - $s.at).TotalSeconds
      if ($age -gt 60 -or (((Get-Date) - $s.since).TotalSeconds -lt 30 -and $age -gt 4)) {
        $s.at = Get-Date
        try { $s.level = Search-Device "System.Devices.ContainerId:=`"{$id}`"" @($level) 'Device' | ForEach-Object { $_.p[$level] } | Where-Object { $null -ne $_ } | Select-Object -First 1 } catch { }
      }
      $now[$id].battery = $s.level
    }
    $line = ConvertTo-Json -Compress -InputObject @($now.Values)
    if ($line -ne $last) { $last = $line; [Console]::Out.WriteLine($line); [Console]::Out.Flush() }
  } catch { if (-not $last) { exit 1 } } # a hiccup later on keeps the last good answer
  Start-Sleep -Seconds 2
}
