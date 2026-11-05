# Renders each slide of presentation/PRISM-talk.pptx to presentation/preview/slide-N.png
# with PowerPoint itself (1920 x 1080). Quits PowerPoint afterwards only if this script started it.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$pptx = Join-Path $root 'presentation\PRISM-talk.pptx'
$out = Join-Path $root 'presentation\preview'
New-Item -ItemType Directory -Force $out | Out-Null
Get-ChildItem $out -Filter 'slide-*.png' | Remove-Item -Force -Confirm:$false

$wasRunning = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
$app = New-Object -ComObject PowerPoint.Application
try {
    # Open(FileName, ReadOnly, Untitled, WithWindow): msoTrue = -1, msoFalse = 0
    $pres = $app.Presentations.Open($pptx, -1, 0, 0)
    foreach ($s in $pres.Slides) {
        $file = Join-Path $out ("slide-{0}.png" -f $s.SlideIndex)
        $s.Export($file, 'PNG', 1920, 1080)
        $file
    }
    $pres.Close()
} finally {
    if (-not $wasRunning) { $app.Quit() }
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
