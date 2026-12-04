param()

Add-Type -AssemblyName System.Drawing

$build = Join-Path $PSScriptRoot '..\build'
New-Item -ItemType Directory -Force -Path $build | Out-Null

$size = 256
$bitmap = New-Object System.Drawing.Bitmap $size, $size
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.Color]::FromArgb(16, 18, 22))

$accent = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(53, 196, 220)), 18
$gold = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 209, 102)), 18
$accentBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(53, 196, 220))
$goldBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 209, 102))

# Stylized wire loops: two overlapping conductive curves and a gold joint.
$graphics.DrawEllipse($accent, 34, 44, 132, 168)
$graphics.DrawEllipse($gold, 90, 44, 132, 168)
$graphics.FillEllipse($accentBrush, 112, 34, 32, 32)
$graphics.FillEllipse($goldBrush, 112, 190, 32, 32)
$graphics.DrawLine($accent, 42, 128, 214, 128)

$graphics.Dispose()
$pngPath = Join-Path $build 'icon.png'
$bitmap.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose()

# Build a standards-compliant PNG-backed ICO record.
$pngBytes = [System.IO.File]::ReadAllBytes($pngPath)
$header = [byte[]](0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0)
$icoBytes = New-Object byte[] (22 + $pngBytes.Length)
[Array]::Copy($header, 0, $icoBytes, 0, $header.Length)
$lengthBytes = [BitConverter]::GetBytes([uint32]$pngBytes.Length)
$offsetBytes = [BitConverter]::GetBytes([uint32]22)
[Array]::Copy($lengthBytes, 0, $icoBytes, 14, 4)
[Array]::Copy($offsetBytes, 0, $icoBytes, 18, 4)
[Array]::Copy($pngBytes, 0, $icoBytes, 22, $pngBytes.Length)
[System.IO.File]::WriteAllBytes((Join-Path $build 'icon.ico'), $icoBytes)

Write-Host "Wrote build/icon.png and build/icon.ico"
