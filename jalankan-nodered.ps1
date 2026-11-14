# Memuat .env (jika ada) ke variabel lingkungan proses ini, lalu menjalankan Node-RED.
# Cara pakai (PowerShell, di folder proyek):  .\jalankan-nodered.ps1
$envFile = Join-Path $PSScriptRoot ".env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $i = $line.IndexOf("=")
            $name = $line.Substring(0, $i).Trim()
            $value = $line.Substring($i + 1).Trim()
            Set-Item -Path "Env:$name" -Value $value
        }
    }
    Write-Host "Variabel dari .env dimuat (nilainya tidak ditampilkan)."
} else {
    Write-Host "Berkas .env tidak ada. Telegram tidak akan terkirim sampai Anda membuatnya (lihat README)."
}
node-red
