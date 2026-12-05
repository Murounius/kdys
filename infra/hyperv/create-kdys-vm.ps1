<#
.SYNOPSIS
    KDYS (Kurum Dijital Yayın Sistemi) Hyper-V Sanal Makine Oluşturma Betiği
.DESCRIPTION
    Windows Server 2025 üzerinde Ubuntu Server 24.04 LTS için:
    - 4 vCPU, 8 GB Sabit RAM (Dynamic Memory kapalı - Veritabanı kararlılığı için)
    - Generation 2, Secure Boot (Microsoft UEFI Certificate Authority)
    - 40 GB Sistem Diski (VHDX - Dinamik genişleyen)
    - 60 GB Medya Diski (VHDX - Dinamik genişleyen)
    - External Virtual Switch bağlantısı
#>

[CmdletBinding()]
param (
    [string]$VMName = "KDYS-Server",
    [string]$VMPath = "D:\Hyper-V\KDYS",
    [string]$SwitchName = "ExternalSwitch",
    [string]$ISOPath = "D:\ISOs\ubuntu-24.04-live-server-amd64.iso",
    [int64]$MemoryStartupBytes = 8GB,
    [int]$ProcessorCount = 4,
    [int64]$OSDiskSizeBytes = 40GB,
    [int64]$MediaDiskSizeBytes = 60GB
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " KDYS - Hyper-V Sanal Makine Yapılandırması Başlatılıyor  " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Klasör Kontrolü
if (!(Test-Path $VMPath)) {
    Write-Host "[+] VM Klasörü oluşturuluyor: $VMPath" -ForegroundColor Yellow
    New-Item -ItemType Directory -Path $VMPath -Force | Out-Null
}

$VHDXPath = Join-Path $VMPath "Virtual Hard Disks"
if (!(Test-Path $VHDXPath)) {
    New-Item -ItemType Directory -Path $VHDXPath -Force | Out-Null
}

$OSDiskPath = Join-Path $VHDXPath "$VMName-OS.vhdx"
$MediaDiskPath = Join-Path $VHDXPath "$VMName-Media.vhdx"

# 2. Virtual Switch Kontrolü
$vSwitch = Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue
if (-not $vSwitch) {
    Write-Warning "Belirtilen '$SwitchName' Virtual Switch bulunamadı!"
    Write-Host "Mevcut Sanal Anahtarlar:" -ForegroundColor Cyan
    Get-VMSwitch | Select-Object Name, SwitchType, NetAdapterInterfaceDescription
    $SwitchName = Read-Host "Lütfen kullanmak istediğiniz Virtual Switch adını yazın"
}

# 3. VHDX Disklerinin Oluşturulması
if (!(Test-Path $OSDiskPath)) {
    Write-Host "[+] 100 GB Sistem Diski oluşturuluyor: $OSDiskPath" -ForegroundColor Green
    New-VHD -Path $OSDiskPath -SizeBytes $OSDiskSizeBytes -Dynamic | Out-Null
} else {
    Write-Host "[!] Sistem diski zaten mevcut: $OSDiskPath" -ForegroundColor Yellow
}

if (!(Test-Path $MediaDiskPath)) {
    Write-Host "[+] 200 GB Medya Diski oluşturuluyor: $MediaDiskPath" -ForegroundColor Green
    New-VHD -Path $MediaDiskPath -SizeBytes $MediaDiskSizeBytes -Dynamic | Out-Null
} else {
    Write-Host "[!] Medya diski zaten mevcut: $MediaDiskPath" -ForegroundColor Yellow
}

# 4. Sanal Makine Oluşturma (Generation 2)
if (Get-VM -Name $VMName -ErrorAction SilentlyContinue) {
    Write-Error "Bu isimde bir sanal makine zaten var: $VMName. Lütfen silin veya farklı bir ad seçin."
    return
}

Write-Host "[+] $VMName sanal makinesi Generation 2 olarak oluşturuluyor..." -ForegroundColor Green
New-VM -Name $VMName `
       -Generation 2 `
       -MemoryStartupBytes $MemoryStartupBytes `
       -VHDPath $OSDiskPath `
       -Path $VMPath `
       -SwitchName $SwitchName | Out-Null

# 5. İkinci Diski (200 GB Medya) SCSI Denetleyicisine Ekleme
Write-Host "[+] Medya diski SCSI denetleyicisine ekleniyor..." -ForegroundColor Green
Add-VMHardDiskDrive -VMName $VMName -ControllerType SCSI -Path $MediaDiskPath

# 6. İşlemci ve Bellek Ayarları
Write-Host "[+] İşlemci $ProcessorCount vCPU olarak yapılandırılıyor..." -ForegroundColor Green
Set-VMProcessor -VMName $VMName -Count $ProcessorCount

Write-Host "[+] Dinamik Bellek devre dışı bırakılıyor (Kararlılık için sabit 8 GB)..." -ForegroundColor Green
Set-VMMemory -VMName $VMName -DynamicMemoryEnabled $false

# 7. Linux Secure Boot Yapılandırması (Ubuntu için şart)
Write-Host "[+] Linux UEFI Secure Boot şablonu uygulanıyor..." -ForegroundColor Green
Set-VMFirmware -VMName $VMName -SecureBootTemplate "MicrosoftUEFICertificateAuthority"

# 8. ISO Dosyası Varsa DVD Sürücüsüne Ekleme ve İlk Sıraya Alma
if (Test-Path $ISOPath) {
    Write-Host "[+] Ubuntu ISO dosyası sanal DVD sürücüsüne takılıyor: $ISOPath" -ForegroundColor Green
    Add-VMDvdDrive -VMName $VMName -Path $ISOPath
    $dvd = Get-VMDvdDrive -VMName $VMName
    Set-VMFirmware -VMName $VMName -FirstBootDevice $dvd
} else {
    Write-Warning "ISO dosyası bulunamadı ($ISOPath). DVD sürücüsü boş eklendi."
    Add-VMDvdDrive -VMName $VMName
}

# 9. Otomatik Başlatma / Kapatma Davranışı (Windows Server kapanırsa veya başlarsa)
Set-VM -VMName $VMName `
       -AutomaticStartAction StartIfRunning `
       -AutomaticStopAction ShutDown

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " [BAŞARILI] KDYS Sanal Makinesi Hazır!" -ForegroundColor Green
Write-Host " VM Adı        : $VMName" -ForegroundColor White
Write-Host " vCPU          : $ProcessorCount" -ForegroundColor White
Write-Host " RAM           : 8 GB (Sabit)" -ForegroundColor White
Write-Host " Disk 1 (OS)   : 40 GB -> $OSDiskPath" -ForegroundColor White
Write-Host " Disk 2 (Medya): 60 GB -> $MediaDiskPath" -ForegroundColor White
Write-Host " Virtual Switch: $SwitchName" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "VM'i başlatmak için: Start-VM -Name '$VMName'" -ForegroundColor Yellow
