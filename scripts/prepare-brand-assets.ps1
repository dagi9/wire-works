param(
  [Parameter(Mandatory = $true)][string]$SourceLogo,
  [string]$OutputDirectory = ''
)

<#
  Prepare the Windows icon from the supplied second koko logo.

  This script does not draw or generate artwork. It crops the empty black
  margin of the supplied PNG, centres it on the same black background and
  resamples it to the sizes Windows requires. The source is never modified.
#>

Add-Type -AssemblyName System.Drawing

if (-not $OutputDirectory) {
  $OutputDirectory = if ($PSScriptRoot) { Join-Path $PSScriptRoot '..\build' } else { Join-Path (Get-Location) 'build' }
}
$sourcePath = (Resolve-Path $SourceLogo).Path
New-Item -ItemType Directory -Force $OutputDirectory | Out-Null
$outputPath = (Resolve-Path $OutputDirectory).Path
$source = [System.Drawing.Bitmap]::FromFile($sourcePath)

function Get-ContentBounds([System.Drawing.Bitmap]$bitmap) {
  $minX = $bitmap.Width
  $minY = $bitmap.Height
  $maxX = -1
  $maxY = -1
  for ($y = 0; $y -lt $bitmap.Height; $y += 2) {
    for ($x = 0; $x -lt $bitmap.Width; $x += 2) {
      $pixel = $bitmap.GetPixel($x, $y)
      if ($pixel.R -gt 20 -or $pixel.G -gt 20 -or $pixel.B -gt 20) {
        if ($x -lt $minX) { $minX = $x }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  if ($maxX -lt 0) { throw 'The supplied logo has no visible content.' }
  return [System.Drawing.Rectangle]::FromLTRB([Math]::Max(0,$minX), [Math]::Max(0,$minY), [Math]::Min($bitmap.Width,$maxX + 2), [Math]::Min($bitmap.Height,$maxY + 2))
}

function New-IconBitmap([System.Drawing.Bitmap]$bitmap, [System.Drawing.Rectangle]$bounds, [int]$size) {
  $result = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($result)
  try {
    $graphics.Clear([System.Drawing.Color]::Black)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $available = $size * 0.86
    $scale = [Math]::Min($available / $bounds.Width, $available / $bounds.Height)
    $width = [int][Math]::Round($bounds.Width * $scale)
    $height = [int][Math]::Round($bounds.Height * $scale)
    $x = [int][Math]::Round(($size - $width) / 2)
    $y = [int][Math]::Round(($size - $height) / 2)
    $destination = New-Object System.Drawing.Rectangle($x, $y, $width, $height)
    $graphics.DrawImage($bitmap, $destination, $bounds, [System.Drawing.GraphicsUnit]::Pixel)
  } finally {
    $graphics.Dispose()
  }
  return $result
}

try {
  $bounds = Get-ContentBounds $source
  $pngPath = Join-Path $outputPath 'icon.png'
  $iconBitmap = New-IconBitmap $source $bounds 512
  $iconBitmap.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $iconBitmap.Dispose()

  $sizes = @(16, 24, 32, 48, 64, 128, 256)
  $frames = @()
  foreach ($size in $sizes) {
    $bitmap = New-IconBitmap $source $bounds $size
    $stream = New-Object System.IO.MemoryStream
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $frames += ,@{ Size = $size; Bytes = $stream.ToArray() }
    $stream.Dispose()
    $bitmap.Dispose()
  }

  $iconPath = Join-Path $outputPath 'icon.ico'
  $file = [System.IO.File]::Create($iconPath)
  $writer = New-Object System.IO.BinaryWriter($file)
  try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$frames.Count)
    $offset = 6 + (16 * $frames.Count)
    foreach ($frame in $frames) {
      $dimension = if ($frame.Size -ge 256) { 0 } else { $frame.Size }
      $writer.Write([byte]$dimension)
      $writer.Write([byte]$dimension)
      $writer.Write([byte]0)
      $writer.Write([byte]0)
      $writer.Write([uint16]1)
      $writer.Write([uint16]32)
      $writer.Write([uint32]$frame.Bytes.Length)
      $writer.Write([uint32]$offset)
      $offset += $frame.Bytes.Length
    }
    foreach ($frame in $frames) { $writer.Write($frame.Bytes) }
  } finally {
    $writer.Dispose()
    $file.Dispose()
  }

  Write-Output "Icon prepared from $sourcePath"
  Write-Output "  $pngPath"
  Write-Output "  $iconPath"
} finally {
  $source.Dispose()
}
