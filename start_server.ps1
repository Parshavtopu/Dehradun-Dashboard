<#
.SYNOPSIS
    Opens the site on this computer only: http://localhost:8080. Press Ctrl+C to stop.
    It only sends files. It cannot change them or publish anything.
#>
param ([int]$Port = 8080)

$root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
$types = @{ ".html" = "text/html; charset=utf-8"; ".css" = "text/css"; ".js" = "text/javascript"; ".json" = "application/json"; ".geojson" = "application/json"
    ".png" = "image/png"; ".jpg" = "image/jpeg"; ".svg" = "image/svg+xml"; ".woff2" = "font/woff2"; ".wasm" = "application/wasm"; ".csv" = "text/csv" }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Dehradun water planning: http://localhost:$Port/  (Ctrl+C to stop)"
try {
    while ($listener.IsListening) {
        $wait = $listener.GetContextAsync()
        while (-not $wait.AsyncWaitHandle.WaitOne(200)) { }
        $context = $wait.Result; $request = $context.Request; $response = $context.Response
        try {
            $name = $request.Url.LocalPath.TrimStart('/')
            if ($name -eq '') { $name = 'index.html' }
            $file = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $name))
            $inside = $file.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -and $name -notmatch '(^|[\\/])\.'
            if ($request.HttpMethod -ne 'GET' -and $request.HttpMethod -ne 'HEAD') { $response.StatusCode = 405 }
            elseif (-not $inside -or -not [System.IO.File]::Exists($file)) { $response.StatusCode = 404 }
            else {
                $bytes = [System.IO.File]::ReadAllBytes($file); $from = 0; $to = $bytes.Length - 1
                $type = $types[[System.IO.Path]::GetExtension($file).ToLower()]
                if (-not $type) { $type = 'application/octet-stream' }
                $response.ContentType = $type
                $response.AddHeader('Accept-Ranges', 'bytes')
                if ($request.Headers['Range'] -match '^bytes=(\d+)-(\d*)$' -and [long]$Matches[1] -le $to) {      # the 3D buildings are read in parts
                    $from = [int]$Matches[1]
                    if ($Matches[2] -ne '') { $to = [int][Math]::Min([long]$Matches[2], [long]$to) }
                    $response.StatusCode = 206
                    $response.AddHeader('Content-Range', "bytes $from-$to/$($bytes.Length)")
                }
                $response.ContentLength64 = $to - $from + 1
                if ($request.HttpMethod -eq 'GET') { $response.OutputStream.Write($bytes, $from, $to - $from + 1) }
            }
        } catch { Write-Verbose "$_" }      # the browser closed the connection
        finally { try { $response.Close() } catch { } }
    }
} finally { $listener.Close() }
