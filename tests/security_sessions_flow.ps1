$ErrorActionPreference = 'Stop'
$baseUrl = if ($env:CVP_API_URL) { $env:CVP_API_URL.TrimEnd('/') } else { 'http://localhost:8080/api/v1' }

function Assert-True([bool]$condition, [string]$message) {
    if (-not $condition) { throw $message }
}

function Login([Microsoft.PowerShell.Commands.WebRequestSession]$session) {
    return (Invoke-RestMethod -Uri "$baseUrl/auth/login" -Method Post -WebSession $session -ContentType 'application/json' -Body (@{
        email = 'cliente@chezvoust.test'; password = 'Cliente@123'
    } | ConvertTo-Json)).data
}

$firstBrowser = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$secondBrowser = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$first = Login $firstBrowser
$second = Login $secondBrowser
$deadline = [DateTimeOffset]$first.sessionExpiresAt
$remaining = ($deadline - [DateTimeOffset]::UtcNow).TotalSeconds
Assert-True ($remaining -ge 7190 -and $remaining -le 7202) 'O login deve iniciar uma sessão de duas horas.'
$staleTab = New-Object Microsoft.PowerShell.Commands.WebRequestSession
foreach ($cookie in $firstBrowser.Cookies.GetCookies("$baseUrl/auth/refresh")) {
    Assert-True ($cookie.HttpOnly -and $cookie.Expires.ToUniversalTime() -eq $deadline.UtcDateTime) 'O cookie HttpOnly deve sobreviver ao fechamento do navegador até o prazo da sessão.'
    $staleTab.Cookies.Add((New-Object System.Net.Cookie($cookie.Name, $cookie.Value, $cookie.Path, $cookie.Domain)))
}
$firstRefresh = (Invoke-RestMethod -Uri "$baseUrl/auth/refresh" -Method Post -WebSession $firstBrowser).data
$graceRefresh = (Invoke-RestMethod -Uri "$baseUrl/auth/refresh" -Method Post -WebSession $staleTab).data
Assert-True ($null -ne $graceRefresh.accessToken) 'A renovação concorrente de duas abas não recebeu um access token.'
Assert-True ($firstRefresh.sessionExpiresAt -eq $first.sessionExpiresAt -and $graceRefresh.sessionExpiresAt -eq $first.sessionExpiresAt) 'A renovação não deve ampliar o prazo original.'
$rotatedCookie = $firstBrowser.Cookies.GetCookies("$baseUrl/auth/refresh")['cv_refresh']
Assert-True ($null -ne $rotatedCookie -and $rotatedCookie.Expires.ToUniversalTime() -eq $deadline.UtcDateTime) 'O cookie renovado deve expirar no prazo original.'
$firstHeaders = @{ Authorization = "Bearer $($firstRefresh.accessToken)" }
$secondHeaders = @{ Authorization = "Bearer $($second.accessToken)" }

Invoke-RestMethod -Uri "$baseUrl/me" -Headers $firstHeaders | Out-Null

$sessions = @((Invoke-RestMethod -Uri "$baseUrl/auth/sessions" -Headers $firstHeaders).data)
Assert-True ($sessions.Count -ge 2) 'A conta deveria listar as duas sessões de teste.'
$current = @($sessions | Where-Object current)
$others = @($sessions | Where-Object { -not $_.current })
Assert-True ($current.Count -eq 1 -and $others.Count -ge 1) 'A API não identificou corretamente a sessão atual.'

$secondSession = @((Invoke-RestMethod -Uri "$baseUrl/auth/sessions" -Headers $secondHeaders).data | Where-Object current)
Assert-True ($secondSession.Count -eq 1) 'A segunda sessão de teste deve estar ativa.'
Invoke-RestMethod -Uri "$baseUrl/auth/sessions/$($secondSession[0].id)" -Method Delete -Headers $firstHeaders | Out-Null
$revokedStatus = 0
try {
    Invoke-RestMethod -Uri "$baseUrl/me" -Headers $secondHeaders | Out-Null
    $revokedStatus = 200
} catch {
    $revokedStatus = [int]$_.Exception.Response.StatusCode
}
Assert-True ($revokedStatus -eq 401) "A sessão revogada respondeu HTTP $revokedStatus em vez de 401."

$bodyOnlyRefreshStatus = 0
try {
    Invoke-RestMethod -Uri "$baseUrl/auth/refresh" -Method Post -ContentType 'application/json' -Body (@{ refreshToken = 'token-no-corpo' } | ConvertTo-Json) | Out-Null
    $bodyOnlyRefreshStatus = 200
} catch {
    $bodyOnlyRefreshStatus = [int]$_.Exception.Response.StatusCode
}
Assert-True ($bodyOnlyRefreshStatus -eq 401) 'A renovação aceitou token enviado no corpo em vez do cookie HttpOnly.'

Invoke-RestMethod -Uri "$baseUrl/auth/logout" -Method Post -WebSession $firstBrowser -Headers $firstHeaders | Out-Null
Assert-True ($null -eq $firstBrowser.Cookies.GetCookies("$baseUrl/auth/refresh")['cv_refresh']) 'O logout deve apagar o cookie.'
$afterLogout = Invoke-WebRequest -Uri "$baseUrl/me" -Headers $firstHeaders -SkipHttpErrorCheck
Assert-True ($afterLogout.StatusCode -eq 401) 'O logout deve impedir o uso de um token ainda dentro do prazo.'

Write-Output 'PASS segurança de sessão: duas horas fixas, cookie persistente HttpOnly, renovação concorrente, revogação e logout.'
