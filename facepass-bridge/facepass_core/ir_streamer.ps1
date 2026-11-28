# Antigravity Attendance System V3.0 - High-Performance Windows IR Streamer
# Continuously streams raw 640x360 Gray8 frames (230,400 bytes) to stdout for Python IRCaptureWorker

$OutputEncoding = [System.Text.Encoding]::GetEncoding("iso-8859-1")
[Console]::OutputEncoding = [System.Text.Encoding]::GetEncoding("iso-8859-1")
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asActionGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]

function AwaitOp($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

function AwaitAction($WinRtAction) {
    $netTask = $asActionGeneric.Invoke($null, @($WinRtAction))
    $netTask.Wait(-1) | Out-Null
}

try {
    [Windows.Media.Capture.Frames.MediaFrameSourceGroup, Windows.Media, ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.Capture.MediaCapture, Windows.Media, ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.Capture.MediaCaptureInitializationSettings, Windows.Media, ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.Capture.Frames.MediaFrameReader, Windows.Media, ContentType=WindowsRuntime] | Out-Null

    $op = [Windows.Media.Capture.Frames.MediaFrameSourceGroup]::FindAllAsync()
    $groups = AwaitOp $op ([System.Collections.Generic.IReadOnlyList[Windows.Media.Capture.Frames.MediaFrameSourceGroup]])

    $irGroup = $groups | Where-Object {
        ($_.SourceInfos | Where-Object { "$($_.SourceKind)" -eq "Infrared" }) -and
        -not ($_.SourceInfos | Where-Object { "$($_.SourceKind)" -eq "Color" })
    } | Select-Object -First 1
    if (-not $irGroup) {
        $irGroup = $groups | Where-Object {
            $_.DisplayName -like "*IR*" -or
            ($_.SourceInfos | Where-Object { "$($_.SourceKind)" -eq "Infrared" })
        } | Select-Object -First 1
    }
    if (-not $irGroup) {
        [Console]::Error.WriteLine("ERROR: No IR camera found")
        exit 1
    }

    $settings = New-Object Windows.Media.Capture.MediaCaptureInitializationSettings
    $settings.SourceGroup = $irGroup
    $settings.MemoryPreference = [Windows.Media.Capture.MediaCaptureMemoryPreference]::Cpu
    $settings.StreamingCaptureMode = [Windows.Media.Capture.StreamingCaptureMode]::Video

    $mc = New-Object Windows.Media.Capture.MediaCapture
    AwaitAction ($mc.InitializeAsync($settings))

    $irSource = $null
    foreach ($kv in $mc.FrameSources) {
        if ("$($kv.Value.Info.SourceKind)" -eq "Infrared") {
            $irSource = $kv.Value
            break
        }
    }

    if (-not $irSource) {
        [Console]::Error.WriteLine("ERROR: No Infrared source found in group")
        exit 1
    }

    try {
        [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType=WindowsRuntime] | Out-Null
        [Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Graphics, ContentType=WindowsRuntime] | Out-Null
    } catch {}

    # Keep Windows Hello native default format (640x360 @ 15/1) so active IR LED illuminator stays ON;
    # only call SetFormatAsync if current subtype is not L8/Gray8/D8 (preferring <= 15fps illuminated mode).
    try {
        $curSub = "$($irSource.CurrentFormat.Subtype)".ToUpper()
        if ($curSub -ne "L8" -and $curSub -ne "GRAY8" -and $curSub -ne "D8") {
            $bestFmt = $irSource.SupportedFormats | Where-Object {
                $sub = "$($_.Subtype)".ToUpper()
                $sub -eq "L8" -or $sub -eq "GRAY8" -or $sub -eq "D8"
            } | Sort-Object -Property @(
                @{ Expression = { if ($_.VideoFormat.Width -eq 640 -and $_.VideoFormat.Height -eq 360) { 1 } else { 0 } }; Descending = $true },
                @{ Expression = {
                    $den = [double][Math]::Max(1, $_.FrameRate.Denominator)
                    if (([double]$_.FrameRate.Numerator / $den) -le 15.5) { 1 } else { 0 }
                }; Descending = $true },
                @{ Expression = { $_.VideoFormat.Width * $_.VideoFormat.Height }; Descending = $true }
            ) | Select-Object -First 1

            if ($null -ne $bestFmt) {
                AwaitAction ($irSource.SetFormatAsync($bestFmt))
            }
        }
    } catch {
        [Console]::Error.WriteLine("WARN: SetFormatAsync failed, using default format: $_")
    }

    $w = 640
    $h = 360
    try {
        if ($null -ne $irSource.CurrentFormat -and $null -ne $irSource.CurrentFormat.VideoFormat) {
            $cw = [int]$irSource.CurrentFormat.VideoFormat.Width
            $ch = [int]$irSource.CurrentFormat.VideoFormat.Height
            if ($cw -gt 0 -and $ch -gt 0) {
                $w = $cw
                $h = $ch
            }
        }
    } catch {}
    $frameBytes = $w * $h

    $reader = AwaitOp ($mc.CreateFrameReaderAsync($irSource)) ([Windows.Media.Capture.Frames.MediaFrameReader])
    $startStatus = AwaitOp ($reader.StartAsync()) ([Windows.Media.Capture.Frames.MediaFrameReaderStartStatus])

    if ($startStatus -ne [Windows.Media.Capture.Frames.MediaFrameReaderStartStatus]::Success) {
        [Console]::Error.WriteLine("ERROR: Failed to start IR reader: $startStatus")
        exit 1
    }

    [Console]::Error.WriteLine("IR_META:${w}x${h}")
    [Console]::Error.WriteLine("IR_READY")

    $stdoutStream = [Console]::OpenStandardOutput()
    $buffer = New-Object Windows.Storage.Streams.Buffer $frameBytes
    $lastTicks = $null

    # Stream continuous frames (skip duplicate timestamps)
    while ($true) {
        $f = $reader.TryAcquireLatestFrame()
        if ($null -ne $f) {
            try {
                $rel = $f.SystemRelativeTime
                if ($null -ne $rel -and $null -ne $lastTicks -and $rel.Ticks -eq $lastTicks) {
                    Start-Sleep -Milliseconds 2
                    continue
                }
                if ($null -ne $rel) {
                    $lastTicks = $rel.Ticks
                }
                $vmf = $f.VideoMediaFrame
                if ($null -ne $vmf -and $null -ne $vmf.SoftwareBitmap) {
                    $sb = $vmf.SoftwareBitmap
                    $conv = $null
                    try {
                        if ($sb.BitmapPixelFormat -ne [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8) {
                            $conv = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($sb, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
                            $conv.CopyToBuffer($buffer)
                        } else {
                            $sb.CopyToBuffer($buffer)
                        }
                        $bytes = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::ToArray($buffer)
                        if ($null -ne $bytes -and $bytes.Length -ge $frameBytes) {
                            $stdoutStream.Write($bytes, 0, $frameBytes)
                            $stdoutStream.Flush()
                        }
                    } finally {
                        if ($null -ne $conv) { $conv.Dispose() }
                    }
                }
            } finally {
                $f.Dispose()
            }
            Start-Sleep -Milliseconds 2
        } else {
            Start-Sleep -Milliseconds 5
        }
    }
} catch {
    [Console]::Error.WriteLine("EXCEPTION: $_")
    exit 1
} finally {
    if ($null -ne $reader) { $reader.Dispose() }
    if ($null -ne $mc) { $mc.Dispose() }
}
