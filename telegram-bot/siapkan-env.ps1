# Membuat ../.env dengan token bot Telegram yang Anda ketik di terminal ini.
# Token tidak ditampilkan saat diketik dan tidak disimpan ke tempat lain selain .env di komputer ini.
# Cara pakai (PowerShell, di folder telegram-bot):  .\siapkan-env.ps1
param([string]$Path = (Join-Path $PSScriptRoot "..\.env"))

if (Test-Path $Path) {
    $jawab = Read-Host ".env sudah ada. Timpa? (y/N)"
    if ($jawab -ne "y") { Write-Host "Dibatalkan. .env tidak diubah."; exit 0 }
}

$aman = Read-Host "Tempel token baru dari BotFather lalu Enter (tidak tampil di layar)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($aman)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }

if ($token -notmatch '^\d{6,12}:[A-Za-z0-9_-]{30,}$') {
    Write-Host "Format token tidak seperti token BotFather (contoh bentuk: 123456789:AAxxxxxxxx). .env tidak dibuat."
    exit 1
}

$chat = Read-Host "Chat ID (kosongkan dulu bila belum tahu; bot akan memberi tahu lewat /start)"
$isi = @(
    "TELEGRAM_BOT_TOKEN=$token",
    "TELEGRAM_CHAT_ID=$($chat.Trim())",
    "TELEGRAM_REMINDER=false"
)
Set-Content -Path $Path -Value $isi -Encoding ascii
Write-Host ".env dibuat di $((Resolve-Path $Path).Path) (token tidak ditampilkan)."
Write-Host "Lanjut: npm install   lalu   npm start"
