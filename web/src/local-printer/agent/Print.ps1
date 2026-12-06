# Windows PowerShell 5.1, using the till's installed printer driver.
$ErrorActionPreference = 'Stop'
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'pairing.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$endpoint = [Uri]$config.endpoint
if ($endpoint.Scheme -ne 'https' -and !($endpoint.Scheme -eq 'http' -and $endpoint.IsLoopback)) { throw '需要 HTTPS 服务地址' }
if ($config.ticket -cnotmatch '^[0-9a-f]{64}$') { throw '无效的绑定文件' }
$folder = Join-Path $env:LOCALAPPDATA ('LingDian\Printers\' + $config.ticket)
[void][IO.Directory]::CreateDirectory($folder)
$devicePath = Join-Path $folder 'device.xml'
$pdfPrinter = '保存为 PDF（测试）'
if (!(Test-Path -LiteralPath $devicePath)) {
  Add-Type -AssemblyName System.Drawing
  $queues = @([Drawing.Printing.PrinterSettings]::InstalledPrinters)
  $queues += $pdfPrinter
  for ($i=0; $i -lt $queues.Count; $i++) { Write-Host ($i + 1) $queues[$i] }
  $index = 0
  if (![int]::TryParse((Read-Host '选择小票打印机编号'), [ref]$index) -or $index -lt 1 -or $index -gt $queues.Count) { throw '无效的打印机编号' }
  if ($queues[$index-1] -eq $pdfPrinter -and $queues -notcontains 'Microsoft Print to PDF') {
    throw '请先在 Windows 功能中启用 Microsoft Print to PDF，再重新打开助手。'
  }
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $key = ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
  $device = [PSCredential]::new($queues[$index-1], (ConvertTo-SecureString $key -AsPlainText -Force))
  # Export-Clixml protects the credential using this Windows user's DPAPI key.
  $device | Export-Clixml -LiteralPath $devicePath
}
$device = Import-Clixml -LiteralPath $devicePath
if ($device.UserName -eq $pdfPrinter) {
  $outputDir = Join-Path $PSScriptRoot '测试小票'
  [void][IO.Directory]::CreateDirectory($outputDir)
  Write-Host "PDF 将保存在 $outputDir"
}
$headers = @{ Authorization = 'Bearer ' + $device.GetNetworkCredential().Password }
function Post-Printer($route, $body) {
  $json = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))
  try {
    $r = Invoke-RestMethod -Method Post -Uri ($config.endpoint + '/' + $route) -Headers $headers -Body $json -ContentType 'application/json; charset=utf-8' -TimeoutSec 20 -MaximumRedirection 0
  } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -in 401,403) {
      Write-Host '绑定已失效。请在门店设置重新下载助手。'; exit 1
    }
    throw
  }
  if ($r.code -ne 0) { throw '请求失败' }
  return $r.data
}
function Post-UntilReady($route, $body) {
  while ($true) {
    try { return Post-Printer $route $body }
    catch { Write-Host '连接失败，正在重试…'; Start-Sleep 5 }
  }
}
Add-Type -Path (Join-Path $PSScriptRoot 'ReceiptSpooler.cs') -ReferencedAssemblies System.Drawing,System.Windows.Forms

$null = Post-UntilReady 'enroll' @{ ticket=$config.ticket; printerName=$device.UserName }
Write-Host "已连接 $($device.UserName)。请保持助手运行，可以关闭商家网页。"
while ($true) {
  $job = Post-UntilReady 'next' @{}
  if (!$job.id) { Start-Sleep 4; continue }
  if ($job.id -cnotmatch '^[a-zA-Z0-9_-]+$') { throw '打印任务编号无效' }
  $claim = Post-UntilReady ($job.id + '/start') @{}
  if (!$claim.acquired) { continue }
  $result = 'FAILED'
  try {
    $title = "LingDian-" + $job.id
    if ($device.UserName -eq $pdfPrinter) {
      $fileName = Join-Path $outputDir ($job.id + '.pdf')
      [ReceiptSpooler]::Submit('Microsoft Print to PDF', $title, $job.receipt, $job.rtf, $fileName)
      for ($wait = 0; $wait -lt 40; $wait++) {
        if ([IO.File]::Exists($fileName) -and (Get-Item -LiteralPath $fileName).Length -gt 0) { break }
        Start-Sleep -Milliseconds 250
      }
      if (![IO.File]::Exists($fileName) -or (Get-Item -LiteralPath $fileName).Length -eq 0) { throw 'PDF 未生成' }
      $result = 'PDF_SAVED'
    } else {
      [ReceiptSpooler]::Submit($device.UserName, $title, $job.receipt, $job.rtf, $null)
      $result = 'SUBMITTED'
    }
  } catch { Write-Host '提交失败，请检查打印队列后补打。' }
  $null = Post-UntilReady ($job.id + '/finish') @{ status=$result }
}
