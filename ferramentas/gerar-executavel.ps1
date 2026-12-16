# Gera somente o executável; instaladores exigem pedido e comando separados.
param([switch]$Final)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Push-Location $raiz
try {
    $relogio = [Diagnostics.Stopwatch]::StartNew()
    $perfil = if ($Final) { 'release' } else { 'rapido' }
    $release = Join-Path $raiz 'src-tauri/target/release'
    $exe = Join-Path $release 'cururu.exe'
    New-Item -ItemType Directory -Force -Path $release | Out-Null
    Get-ChildItem -LiteralPath $release -File | Where-Object {
        $_.Name -eq 'cururu.exe.old' -or $_.Name -like 'cururu.exe.*.old'
    } | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -ErrorAction SilentlyContinue
    }
    $backup = $null
    # Renomear preserva o processo aberto e evita sobrescrever um hard link
    # do Cargo, mantendo separados os artefatos dos dois perfis.
    if (Test-Path -LiteralPath $exe) {
        $backup = "$exe.old"
        if (Test-Path -LiteralPath $backup) {
            $backup = "$exe.$([Guid]::NewGuid().ToString('N')).old"
        }
        Move-Item -LiteralPath $exe -Destination $backup
    }
    try {
        & npm.cmd run tauri -- build --no-bundle -- --profile $perfil --locked
        if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar o perfil $perfil." }
        $origem = Join-Path $raiz "src-tauri/target/$perfil/cururu.exe"
        if (!(Test-Path -LiteralPath $origem)) { throw "Executável não encontrado: $origem" }
        if (!$Final) {
            Copy-Item -LiteralPath $origem -Destination $exe
        }
        if (!(Test-Path -LiteralPath "$release/instantclient/oci.dll")) {
            $cliente = Join-Path $raiz 'runtime/instantclient_19_31'
            if (!(Test-Path -LiteralPath "$cliente/oci.dll")) {
                throw 'Instant Client ausente em runtime/instantclient_19_31.'
            }
            Copy-Item -LiteralPath $cliente -Destination "$release/instantclient" -Recurse
        }
    } catch {
        if ($backup -and !(Test-Path -LiteralPath $exe)) {
            Move-Item -LiteralPath $backup -Destination $exe
        }
        throw
    }
    $relogio.Stop()
    Write-Output ("Executável pronto (perfil {0}, {1:N1} s): {2}" -f $perfil, $relogio.Elapsed.TotalSeconds, $exe)
} finally {
    Pop-Location
}
