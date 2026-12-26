# Copia semanal de la app de macros en esta computadora.
#
#   -Instalar  toma la clave del portapapeles, hace la primera copia y la programa cada domingo
#   (nada)     hace una copia ahora; es lo que corre la tarea programada
#
# La clave se guarda cifrada por Windows: solo la abre este usuario en esta
# computadora. No esta en el repositorio ni debe estarlo nunca.
param([switch]$Instalar)
$ErrorActionPreference = 'Stop'

# Fuera de OneDrive y del repositorio a proposito: lleva datos de salud de
# varias personas y este repositorio es publico.
$destino = Join-Path $env:USERPROFILE 'Respaldos Macros'
$clave   = Join-Path $destino 'clave.cifrada'
$bitacora = Join-Path $destino 'bitacora.txt'
$tarea   = 'Respaldo Macros'
New-Item -ItemType Directory -Force $destino | Out-Null

function Read-Clave {
  $s = Get-Content $clave -Raw | ForEach-Object { $_.Trim() } | ConvertTo-SecureString
  (New-Object System.Net.NetworkCredential('', $s)).Password
}
function Invoke-Copia {
  # Por entorno y no como argumento: los argumentos se ven en el
  # administrador de tareas.
  $env:MACROS_CLAVE = Read-Clave
  $ErrorActionPreference = 'Continue'
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  try { $txt = (& node (Join-Path $PSScriptRoot 'respaldo.mjs') $destino 2>&1 | Out-String).Trim(); $ok = ($LASTEXITCODE -eq 0) }
  catch { $txt = "$_"; $ok = $false }
  finally { $env:MACROS_CLAVE = $null }
  $estado = 'FALLO'; if ($ok) { $estado = 'BIEN' }
  Add-Content $bitacora "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $estado  $txt" -Encoding UTF8
  @{ ok = $ok; txt = $txt }
}

if ($Instalar) {
  # Del portapapeles y no pegada: al pegar a ciegas en una terminal llegaban
  # doce caracteres y no habia forma de ver por que.
  Write-Host ''
  Write-Host 'Copia la clave secreta en Supabase (con su boton de copiar).'
  $s = $null
  while (-not $s) {
    # Tapado: si alguien pega la clave aqui de todas formas, no se ve.
    Read-Host 'Cuando la hayas copiado, vuelve aqui y pulsa Enter' -AsSecureString | Out-Null
    $c = "$(Get-Clipboard -Raw)".Trim()
    if ($c -match '^(sb_secret_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$') {
      $s = ConvertTo-SecureString $c -AsPlainText -Force
      Set-Clipboard -Value ' '
      Write-Host 'Clave recibida.'
    }
    elseif ($c -like 'sb_publishable_*') { Write-Host 'Esa es la publica. Hace falta la que empieza por sb_secret_' }
    elseif ($c -like 'sb_secret_*') { Write-Host 'Esa esta tapada o cortada. Usa el boton de copiar, no la selecciones a mano.' }
    else { Write-Host 'Lo copiado no es una clave secreta. Tiene que empezar por sb_secret_' }
    $c = $null
  }
  $anterior = $null; if (Test-Path $clave) { $anterior = Get-Content $clave -Raw }
  $s | ConvertFrom-SecureString | Set-Content $clave -Encoding ASCII
  Write-Host 'Haciendo la primera copia...'
  $r = Invoke-Copia
  Write-Host $r.txt
  if (-not $r.ok) {
    if ($anterior) { Set-Content $clave $anterior -Encoding ASCII } else { Remove-Item $clave }
    Write-Host 'No salio, asi que no se ha programado nada.'; exit 1
  }
  $accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $PSCommandPath)
  $cuando = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 8pm
  # Si estaba apagada a esa hora, se hace en cuanto se encienda.
  $como = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
  Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $cuando -Settings $como -Description 'Copia semanal de la app de macros' -Force | Out-Null
  Write-Host 'Listo: se repetira cada domingo a las 8 de la noche.'
  exit 0
}

if (Test-Path $clave) { $r = Invoke-Copia } else { $r = @{ ok = $false; txt = 'Falta la clave: hay que volver a instalar la copia.' } }
if (-not $r.ok) {
  # Un respaldo que deja de hacerse en silencio es como no tenerlo.
  (New-Object -ComObject WScript.Shell).Popup("La copia semanal de la app de macros no se hizo.`n`n$($r.txt)", 0, 'Respaldo Macros', 48) | Out-Null
  exit 1
}
Write-Output $r.txt
