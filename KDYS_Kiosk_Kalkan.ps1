# KDYS Windows 11 Native Kiosk Uygulamasi
# Ozellikler: Otomatik Sunucu IP Kesfi (Auto-Discovery) + Gercek Donanim MAC Eslestirme + Acil Durum Sabit Modu + Dokunmatik Kalkan + Uyku Onleyici
param(
    [switch]$EmergencyFixedMode = $false,
    [string]$FixedDeviceCode = ""
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName Microsoft.VisualBasic
Add-Type -AssemblyName System.Net.Http

$Win32Code = @"
using System;
using System.Runtime.InteropServices;
public class Win32KioskHelper {
    [DllImport("user32.dll")]
    public static extern int FindWindow(string className, string windowText);
    [DllImport("user32.dll")]
    public static extern int ShowWindow(int hwnd, int command);
    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, int dwExtraInfo);

    public const int SW_HIDE = 0;
    public const int SW_SHOW = 5;
    public const uint ES_CONTINUOUS = 0x80000000;
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    public const uint ES_DISPLAY_REQUIRED = 0x00000002;
    public const uint MOUSEEVENTF_MOVE = 0x0001;

    public static void HideTaskbar() {
        int h = FindWindow("Shell_TrayWnd", "");
        if (h != 0) ShowWindow(h, SW_HIDE);
        int h2 = FindWindow("Shell_SecondaryTrayWnd", "");
        if (h2 != 0) ShowWindow(h2, SW_HIDE);
    }
    public static void ShowTaskbar() {
        int h = FindWindow("Shell_TrayWnd", "");
        if (h != 0) ShowWindow(h, SW_SHOW);
        int h2 = FindWindow("Shell_SecondaryTrayWnd", "");
        if (h2 != 0) ShowWindow(h2, SW_SHOW);
    }
    public static void PreventScreenSleep() {
        SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED);
        mouse_event(MOUSEEVENTF_MOVE, 0, 0, 0, 0);
    }
}
"@
Add-Type -TypeDefinition $Win32Code -Language CSharp

# Yapilandirma Dosyalari (%APPDATA%)
$PinFile  = "$env:APPDATA\kdys_kiosk_pin.txt"
$IpFile   = "$env:APPDATA\kdys_server_ip.txt"
$MacFile  = "$env:APPDATA\kdys_hardware_mac.txt"
$ModeFile = "$env:APPDATA\kdys_connection_mode.txt"
$CodeFile = "$env:APPDATA\kdys_fixed_device_code.txt"

if (!(Test-Path $PinFile))  { "1453" | Out-File -FilePath $PinFile -Encoding ascii -NoNewline }
if (!(Test-Path $IpFile))   { "10.100.1.49" | Out-File -FilePath $IpFile -Encoding ascii -NoNewline }
if (!(Test-Path $ModeFile)) { "AUTO_MAC" | Out-File -FilePath $ModeFile -Encoding ascii -NoNewline }
if (!(Test-Path $CodeFile)) { "KDYS-DINE-01" | Out-File -FilePath $CodeFile -Encoding ascii -NoNewline }

if ($EmergencyFixedMode) {
    "FIXED_DEVICE" | Out-File -FilePath $ModeFile -Encoding ascii -NoNewline
}
if ($FixedDeviceCode -ne "") {
    $FixedDeviceCode.Trim().ToUpper() | Out-File -FilePath $CodeFile -Encoding ascii -NoNewline
}

function Get-CurrentPin {
    if (Test-Path $PinFile) { return (Get-Content $PinFile -Raw).Trim() }
    return "1453"
}

# 1. Cihazin Gercek Donanim MAC Adresini Oku (XX:XX:XX:XX:XX:XX)
function Get-HardwareMacAddress {
    try {
        $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
            $_.OperationalStatus -eq 'Up' -and
            $_.NetworkInterfaceType -ne 'Loopback' -and
            $_.NetworkInterfaceType -ne 'Tunnel' -and
            $_.GetPhysicalAddress().ToString().Length -eq 12
        }
        if (-not $nics) {
            $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
                $_.NetworkInterfaceType -ne 'Loopback' -and
                $_.GetPhysicalAddress().ToString().Length -eq 12
            }
        }
        if ($nics) {
            $raw = ($nics | Select-Object -First 1).GetPhysicalAddress().ToString().ToUpper()
            $formatted = ($raw -replace '(..)(?!$)', '$1:')
            $formatted | Out-File -FilePath $MacFile -Encoding ascii -NoNewline
            return $formatted
        }
    } catch {}
    if (Test-Path $MacFile) { return (Get-Content $MacFile -Raw).Trim() }
    return "E4:5F:01:D1:9E:01"
}

# 2. Belirtilen IP'de KDYS Sunucusu Var mi Kontrol Et (/api/screens/discover)
function Test-KdysServerIp {
    param([string]$CandidateIp, [int]$TimeoutMs = 1200)
    if ([string]::IsNullOrWhiteSpace($CandidateIp)) { return $false }
    try {
        $req = [System.Net.WebRequest]::Create("http://$CandidateIp/api/screens/discover")
        $req.Timeout = $TimeoutMs
        $req.Method = "GET"
        $resp = $req.GetResponse()
        $stream = $resp.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        $body = $reader.ReadToEnd()
        $reader.Close()
        $resp.Close()
        if ($body -match '"KDYS"') { return $true }
    } catch {}
    return $false
}

# 3. Otomatik Sunucu IP Kesfi (Sunucu IP Degistiyse Yerel /24 Agini 1.5 Saniyede Paralel Tarar)
function Find-KdysServerIp {
    param([switch]$ForceScan = $false)
    $savedIp = "10.100.1.49"
    if (Test-Path $IpFile) { $savedIp = (Get-Content $IpFile -Raw).Trim() }

    if ((-not $ForceScan) -and (Test-KdysServerIp -CandidateIp $savedIp -TimeoutMs 1300)) {
        return $savedIp
    }

    # Aktif yerel IPv4 /24 alt aglarini bul (Orn: 10.100.1)
    $prefixes = New-Object System.Collections.Generic.List[string]
    if ($savedIp -match '^(\d+\.\d+\.\d+)\.\d+$') {
        $prefixes.Add($Matches[1])
    }
    try {
        $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
            $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback'
        }
        foreach ($nic in $nics) {
            foreach ($uni in $nic.GetIPProperties().UnicastAddresses) {
                $ipStr = $uni.Address.ToString()
                if ($ipStr -match '^(\d+\.\d+\.\d+)\.\d+$' -and (-not $ipStr.StartsWith("127.")) -and (-not $ipStr.StartsWith("169.254."))) {
                    $p = $Matches[1]
                    if (-not $prefixes.Contains($p)) { $prefixes.Add($p) }
                }
            }
        }
    } catch {}

    $httpClient = New-Object System.Net.Http.HttpClient
    $httpClient.Timeout = [TimeSpan]::FromMilliseconds(1250)

    foreach ($prefix in $prefixes) {
        $taskMap = @{}
        for ($i = 1; $i -le 254; $i++) {
            $cand = "$prefix.$i"
            $taskMap[$cand] = $httpClient.GetStringAsync("http://$cand/api/screens/discover")
        }
        try {
            [System.Threading.Tasks.Task]::WaitAll(($taskMap.Values | ForEach-Object { $_ }), 1500) | Out-Null
        } catch {}

        foreach ($cand in $taskMap.Keys) {
            $t = $taskMap[$cand]
            if ($t.Status -eq [System.Threading.Tasks.TaskStatus]::RanToCompletion) {
                if ($t.Result -match '"KDYS"') {
                    $httpClient.Dispose()
                    $cand | Out-File -FilePath $IpFile -Encoding ascii -NoNewline
                    return $cand
                }
            }
        }
    }
    $httpClient.Dispose()
    return $savedIp
}

$script:HardwareMac = Get-HardwareMacAddress
$script:ServerIp    = Find-KdysServerIp

function Get-ActiveKioskUrl {
    $mode = "AUTO_MAC"
    if (Test-Path $ModeFile) { $mode = (Get-Content $ModeFile -Raw).Trim() }
    $fixedCode = "KDYS-DINE-01"
    if (Test-Path $CodeFile) { $fixedCode = (Get-Content $CodeFile -Raw).Trim() }

    if ($mode -eq "FIXED_DEVICE") {
        return "http://$($script:ServerIp)/player/?device=$fixedCode&mac=$($script:HardwareMac)"
    } else {
        return "http://$($script:ServerIp)/player/?mac=$($script:HardwareMac)"
    }
}

function Start-EdgeKiosk {
    param([switch]$ForceRestart = $false)
    if ($ForceRestart) {
        Stop-Process -Name "msedge" -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 450
    }
    $edgeProcs = Get-Process -Name "msedge" -ErrorAction SilentlyContinue
    if (-not $edgeProcs) {
        $targetUrl = Get-ActiveKioskUrl
        Start-Process "msedge.exe" -ArgumentList "--kiosk `"$targetUrl`" --edge-kiosk-type=fullscreen --no-first-run --disable-pinch --disable-features=Translate"
    }
}

# 1. Ekran Kapanmasini Onle, Gorev Cubugunu Gizle ve Edge Kiosk'u Baslat
[Win32KioskHelper]::PreventScreenSleep()
[Win32KioskHelper]::HideTaskbar()
Start-EdgeKiosk -ForceRestart

# 2. Tam Ekran Seffaf Dokunmatik/Fare Koruma Kalkani
$Shield = New-Object System.Windows.Forms.Form
$Shield.Text = "KDYS Guvenlik Kalkani"
$Shield.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$Shield.WindowState = [System.Windows.Forms.FormWindowState]::Maximized
$Shield.TopMost = $true
$Shield.BackColor = [System.Drawing.Color]::Black
$Shield.Opacity = 0.01
$Shield.ShowInTaskbar = $false
$Shield.KeyPreview = $true

# 3. Masaustu Modunda Gorunecek Yuzen Kontrol Bari (Floating Widget)
$FloatBar = New-Object System.Windows.Forms.Form
$FloatBar.Text = "KDYS Kiosk Kontrol"
$FloatBar.Size = New-Object System.Drawing.Size(340, 125)
$FloatBar.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$screenBounds = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$FloatBar.Location = New-Object System.Drawing.Point(($screenBounds.Width - 360), 20)
$FloatBar.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedToolWindow
$FloatBar.ControlBox = $false
$FloatBar.TopMost = $true
$FloatBar.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$FloatBar.ForeColor = [System.Drawing.Color]::White

$FloatTitle = New-Object System.Windows.Forms.Label
$FloatTitle.Text = "KDYS SERBEST MASAUSTU MODU"
$FloatTitle.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$FloatTitle.ForeColor = [System.Drawing.Color]::FromArgb(251, 191, 36)
$FloatTitle.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$FloatTitle.Bounds = New-Object System.Drawing.Rectangle(10, 6, 305, 20)
$FloatBar.Controls.Add($FloatTitle)

$BtnReturnKiosk = New-Object System.Windows.Forms.Button
$BtnReturnKiosk.Text = "YAYINI AC VE EKRANI KILITLE"
$BtnReturnKiosk.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$BtnReturnKiosk.Bounds = New-Object System.Drawing.Rectangle(12, 30, 300, 42)
$BtnReturnKiosk.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$BtnReturnKiosk.BackColor = [System.Drawing.Color]::FromArgb(5, 150, 105)
$BtnReturnKiosk.ForeColor = [System.Drawing.Color]::White
$BtnReturnKiosk.Add_Click({
    $FloatBar.Hide()
    [Win32KioskHelper]::HideTaskbar()
    Start-EdgeKiosk
    $script:IsLocked = $true
    $Shield.Show()
    $Shield.WindowState = [System.Windows.Forms.FormWindowState]::Maximized
    $Shield.TopMost = $true
    $Shield.Activate()
})
$FloatBar.Controls.Add($BtnReturnKiosk)

$BtnExitAll = New-Object System.Windows.Forms.Button
$BtnExitAll.Text = "Kiosk Programini Tamamen Kapat"
$BtnExitAll.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$BtnExitAll.Bounds = New-Object System.Drawing.Rectangle(12, 76, 300, 26)
$BtnExitAll.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$BtnExitAll.BackColor = [System.Drawing.Color]::FromArgb(51, 65, 85)
$BtnExitAll.ForeColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$BtnExitAll.Add_Click({
    [Win32KioskHelper]::ShowTaskbar()
    $script:AllowClose = $true
    $FloatBar.Close()
    $Shield.Close()
})
$FloatBar.Controls.Add($BtnExitAll)

$script:AllowClose = $false
$script:IsLocked = $true
$script:CornerClicks = 0
$script:LastClickTime = [DateTime]::MinValue
$script:TickCounter = 0

$Shield.Add_FormClosing({
    param($s, $e)
    if (-not $script:AllowClose) {
        $e.Cancel = $true
    } else {
        [Win32KioskHelper]::ShowTaskbar()
    }
})

function Enter-DesktopMode {
    param([bool]$CloseBrowser = $true)
    $script:IsLocked = $false
    [Win32KioskHelper]::ShowTaskbar()
    if ($CloseBrowser) {
        Stop-Process -Name "msedge" -ErrorAction SilentlyContinue
    }
    $Shield.TopMost = $false
    $Shield.Hide()
    $FloatBar.Show()
    $FloatBar.TopMost = $true
    $FloatBar.Activate()
}

function Show-PinDialog {
    $Shield.TopMost = $false

    $Dlg = New-Object System.Windows.Forms.Form
    $Dlg.Text = "KDYS Ekran Guvenlik Kilidi"
    $Dlg.Size = New-Object System.Drawing.Size(380, 500)
    $Dlg.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $Dlg.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
    $Dlg.ControlBox = $false
    $Dlg.TopMost = $true
    $Dlg.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
    $Dlg.ForeColor = [System.Drawing.Color]::White

    $TitleLbl = New-Object System.Windows.Forms.Label
    $TitleLbl.Text = "EKRAN GUVENLIK KILIDI"
    $TitleLbl.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
    $TitleLbl.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248)
    $TitleLbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $TitleLbl.Bounds = New-Object System.Drawing.Rectangle(20, 15, 325, 30)
    $Dlg.Controls.Add($TitleLbl)

    $SubLbl = New-Object System.Windows.Forms.Label
    $SubLbl.Text = "MAC: $($script:HardwareMac) | IP: $($script:ServerIp)"
    $SubLbl.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
    $SubLbl.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
    $SubLbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $SubLbl.Bounds = New-Object System.Drawing.Rectangle(15, 45, 335, 22)
    $Dlg.Controls.Add($SubLbl)

    $PinBox = New-Object System.Windows.Forms.TextBox
    $PinBox.PasswordChar = '*'
    $PinBox.Font = New-Object System.Drawing.Font("Segoe UI", 18, [System.Drawing.FontStyle]::Bold)
    $PinBox.TextAlign = [System.Windows.Forms.HorizontalAlignment]::Center
    $PinBox.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
    $PinBox.ForeColor = [System.Drawing.Color]::FromArgb(251, 191, 36)
    $PinBox.Bounds = New-Object System.Drawing.Rectangle(40, 75, 285, 42)
    $Dlg.Controls.Add($PinBox)

    $keys = @("1","2","3","4","5","6","7","8","9","SIL","0","OK")
    for ($i = 0; $i -lt 12; $i++) {
        $row = [math]::Floor($i / 3)
        $col = $i % 3
        $btn = New-Object System.Windows.Forms.Button
        $btn.Text = $keys[$i]
        $btn.Font = New-Object System.Drawing.Font("Segoe UI", 13, [System.Drawing.FontStyle]::Bold)
        $btn.Bounds = New-Object System.Drawing.Rectangle((40 + $col * 98), (130 + $row * 58), 88, 50)
        $btn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
        if ($keys[$i] -eq "SIL") {
            $btn.BackColor = [System.Drawing.Color]::FromArgb(127, 29, 29)
            $btn.ForeColor = [System.Drawing.Color]::White
        } elseif ($keys[$i] -eq "OK") {
            $btn.BackColor = [System.Drawing.Color]::FromArgb(5, 150, 105)
            $btn.ForeColor = [System.Drawing.Color]::White
        } else {
            $btn.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
            $btn.ForeColor = [System.Drawing.Color]::White
        }
        $keyVal = $keys[$i]
        $btn.Add_Click({
            if ($keyVal -eq "SIL") {
                $PinBox.Text = ""
            } elseif ($keyVal -eq "OK") {
                if ($PinBox.Text -eq (Get-CurrentPin)) {
                    $Dlg.Tag = "UNLOCKED"
                    $Dlg.Close()
                } else {
                    $SubLbl.Text = "HATALI PIN KODU!"
                    $SubLbl.ForeColor = [System.Drawing.Color]::FromArgb(239, 68, 68)
                    $PinBox.Text = ""
                }
            } else {
                if ($PinBox.Text.Length -lt 8) {
                    $PinBox.Text += $keyVal
                    if ($PinBox.Text -eq (Get-CurrentPin)) {
                        $Dlg.Tag = "UNLOCKED"
                        $Dlg.Close()
                    }
                }
            }
        }.GetNewClosure())
        $Dlg.Controls.Add($btn)
    }

    $CloseBtn = New-Object System.Windows.Forms.Button
    $CloseBtn.Text = "Vazgec (Yayina Don)"
    $CloseBtn.Font = New-Object System.Windows.Forms.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $CloseBtn.Bounds = New-Object System.Drawing.Rectangle(40, 375, 285, 40)
    $CloseBtn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $CloseBtn.BackColor = [System.Drawing.Color]::FromArgb(51, 65, 85)
    $CloseBtn.ForeColor = [System.Drawing.Color]::White
    $CloseBtn.Add_Click({ $Dlg.Close() })
    $Dlg.Controls.Add($CloseBtn)

    [void]$Dlg.ShowDialog()

    if ($Dlg.Tag -eq "UNLOCKED") {
        Show-AdminActionMenu
    } else {
        $Shield.TopMost = $true
        $Shield.Activate()
    }
}

function Show-AdminActionMenu {
    $MenuDlg = New-Object System.Windows.Forms.Form
    $MenuDlg.Text = "KDYS Yonetici Kontrol Menusu"
    $MenuDlg.Size = New-Object System.Drawing.Size(430, 560)
    $MenuDlg.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $MenuDlg.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
    $MenuDlg.ControlBox = $false
    $MenuDlg.TopMost = $true
    $MenuDlg.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
    $MenuDlg.ForeColor = [System.Drawing.Color]::White

    $Lbl = New-Object System.Windows.Forms.Label
    $Lbl.Text = "YONETICI EKRAN MENUSU"
    $Lbl.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
    $Lbl.ForeColor = [System.Drawing.Color]::FromArgb(16, 185, 129)
    $Lbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $Lbl.Bounds = New-Object System.Drawing.Rectangle(20, 12, 375, 26)
    $MenuDlg.Controls.Add($Lbl)

    $curMode = (Get-Content $ModeFile -Raw).Trim()
    $curCode = (Get-Content $CodeFile -Raw).Trim()
    $modeLabelText = if ($curMode -eq "FIXED_DEVICE") { "ACIL SABIT ($curCode)" } else { "OTOMATIK IP + MAC ESLESTIRME" }

    $InfoLbl = New-Object System.Windows.Forms.Label
    $InfoLbl.Text = "MAC: $($script:HardwareMac)  |  Sunucu IP: $($script:ServerIp)`r`nMod: $modeLabelText"
    $InfoLbl.Font = New-Object System.Drawing.Font("Consolas", 9, [System.Drawing.FontStyle]::Bold)
    $InfoLbl.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248)
    $InfoLbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $InfoLbl.Bounds = New-Object System.Drawing.Rectangle(15, 40, 385, 36)
    $MenuDlg.Controls.Add($InfoLbl)

    # 1. Masaustune Gec (Kontrol Butonu Acik Kalir)
    $BtnDesktop = New-Object System.Windows.Forms.Button
    $BtnDesktop.Text = "Masaustune Gec (Kontrol Butonu Acik Kalir)"
    $BtnDesktop.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnDesktop.Bounds = New-Object System.Drawing.Rectangle(30, 84, 355, 42)
    $BtnDesktop.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnDesktop.BackColor = [System.Drawing.Color]::FromArgb(2, 132, 199)
    $BtnDesktop.Add_Click({
        $MenuDlg.Close()
        Enter-DesktopMode -CloseBrowser $true
    })
    $MenuDlg.Controls.Add($BtnDesktop)

    # 2. Tarayiciya Mudahale Et (Yayini Kapatmadan)
    $BtnInteract = New-Object System.Windows.Forms.Button
    $BtnInteract.Text = "Tarayiciya Mudahale Et (Yayini Kapatmadan)"
    $BtnInteract.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnInteract.Bounds = New-Object System.Drawing.Rectangle(30, 134, 355, 42)
    $BtnInteract.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnInteract.BackColor = [System.Drawing.Color]::FromArgb(124, 58, 237)
    $BtnInteract.Add_Click({
        $MenuDlg.Close()
        Enter-DesktopMode -CloseBrowser $false
    })
    $MenuDlg.Controls.Add($BtnInteract)

    # 3. Sunucu IP Otomatik Tara & Bul (IP Degistiyse)
    $BtnDiscover = New-Object System.Windows.Forms.Button
    $BtnDiscover.Text = "Sunucu IP'sini Agda Otomatik Bul / Degistir"
    $BtnDiscover.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnDiscover.Bounds = New-Object System.Drawing.Rectangle(30, 184, 355, 42)
    $BtnDiscover.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnDiscover.BackColor = [System.Drawing.Color]::FromArgb(14, 116, 144)
    $BtnDiscover.Add_Click({
        $BtnDiscover.Text = "Ag Taraniyor (Lutfen Bekleyin)..."
        $BtnDiscover.Enabled = $false
        $foundIp = Find-KdysServerIp -ForceScan
        $manualIp = [Microsoft.VisualBasic.Interaction]::InputBox(
            "Otomatik Bulunan Sunucu IP Adresi: $foundIp`r`n`r`nOnaylamak icin Tamam'a basin veya farkli bir IP girin:",
            "KDYS Sunucu IP Kesfi",
            $foundIp
        )
        if ($manualIp -and $manualIp.Trim() -ne "") {
            $script:ServerIp = $manualIp.Trim()
            $script:ServerIp | Out-File -FilePath $IpFile -Encoding ascii -NoNewline
            Start-EdgeKiosk -ForceRestart
            $MenuDlg.Close()
            $script:IsLocked = $true
            $Shield.Show()
            $Shield.TopMost = $true
        } else {
            $BtnDiscover.Text = "Sunucu IP'sini Agda Otomatik Bul / Degistir"
            $BtnDiscover.Enabled = $true
        }
    })
    $MenuDlg.Controls.Add($BtnDiscover)

    # 4. Baglanti Modu Secimi (Otomatik MAC Eslestirme <-> Acil Durum Sabit Cihaz Kodu)
    $BtnMode = New-Object System.Windows.Forms.Button
    $BtnMode.Text = "Mod Degistir: Otomatik MAC <-> Acil Sabit Kod"
    $BtnMode.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnMode.Bounds = New-Object System.Drawing.Rectangle(30, 234, 355, 42)
    $BtnMode.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnMode.BackColor = [System.Drawing.Color]::FromArgb(180, 83, 9)
    $BtnMode.Add_Click({
        $choice = [System.Windows.Forms.MessageBox]::Show(
            "EVET (Yes) -> OTOMATIK IP + MAC ESLESTIRME MODU (Onerilen)`r`n   Sunucu IP degisse bile otomatik bulur, MAC: $($script:HardwareMac) ile baglanir.`r`n`r`nHAYIR (No) -> ACIL DURUM SABIT CIHAZ KODU MODU`r`n   Dogrudan sabit cihaz kodu (Orn: KDYS-DINE-01) ile acilir.`r`n`r`nOtomatik MAC modunu aktif etmek icin EVET, Acil Sabit Mod icin HAYIR seciniz:",
            "Baglanti Modu Secimi",
            [System.Windows.Forms.MessageBoxButtons]::YesNoCancel,
            [System.Windows.Forms.MessageBoxIcon]::Question
        )
        if ($choice -eq [System.Windows.Forms.DialogResult]::Yes) {
            "AUTO_MAC" | Out-File -FilePath $ModeFile -Encoding ascii -NoNewline
            Start-EdgeKiosk -ForceRestart
            $MenuDlg.Close()
            $script:IsLocked = $true
            $Shield.Show()
            $Shield.TopMost = $true
        } elseif ($choice -eq [System.Windows.Forms.DialogResult]::No) {
            $defCode = (Get-Content $CodeFile -Raw).Trim()
            $inCode = [Microsoft.VisualBasic.Interaction]::InputBox(
                "Acil Durum Sabit Cihaz Kodunu Giriniz:`r`n- Yemekhane: KDYS-DINE-01`r`n- Masa 1: KDYS-CONF-DESK-01`r`n- Kursu: KDYS-CONF-LECTERN",
                "Acil Durum Sabit Mod",
                $defCode
            )
            if ($inCode -and $inCode.Trim() -ne "") {
                "FIXED_DEVICE" | Out-File -FilePath $ModeFile -Encoding ascii -NoNewline
                $inCode.Trim().ToUpper() | Out-File -FilePath $CodeFile -Encoding ascii -NoNewline
                Start-EdgeKiosk -ForceRestart
                $MenuDlg.Close()
                $script:IsLocked = $true
                $Shield.Show()
                $Shield.TopMost = $true
            }
        }
    })
    $MenuDlg.Controls.Add($BtnMode)

    # 5. Yayini Yeniden Baslat
    $BtnReload = New-Object System.Windows.Forms.Button
    $BtnReload.Text = "Yayin Ekranini Yeniden Baslat"
    $BtnReload.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnReload.Bounds = New-Object System.Drawing.Rectangle(30, 284, 355, 42)
    $BtnReload.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnReload.BackColor = [System.Drawing.Color]::FromArgb(5, 150, 105)
    $BtnReload.Add_Click({
        Start-EdgeKiosk -ForceRestart
        $MenuDlg.Close()
        $script:IsLocked = $true
        $Shield.Show()
        $Shield.TopMost = $true
    })
    $MenuDlg.Controls.Add($BtnReload)

    # 6. PIN Degistir
    $BtnPin = New-Object System.Windows.Forms.Button
    $BtnPin.Text = "PIN Sifresini Degistir"
    $BtnPin.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnPin.Bounds = New-Object System.Drawing.Rectangle(30, 334, 355, 42)
    $BtnPin.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnPin.BackColor = [System.Drawing.Color]::FromArgb(71, 85, 105)
    $BtnPin.Add_Click({
        $newPin = [Microsoft.VisualBasic.Interaction]::InputBox("Yeni 4-6 haneli PIN sifresini giriniz:", "PIN Degistir", "")
        if ($newPin -and $newPin.Trim().Length -ge 4) {
            $newPin.Trim() | Out-File -FilePath $PinFile -Encoding ascii -NoNewline
            [System.Windows.Forms.MessageBox]::Show("PIN sifresi basariyla guncellendi: " + $newPin.Trim(), "Basarili")
        }
    })
    $MenuDlg.Controls.Add($BtnPin)

    # 7. Tekrar Kilitle ve Yayina Don
    $BtnLock = New-Object System.Windows.Forms.Button
    $BtnLock.Text = "Tekrar Kilitle ve Yayina Don"
    $BtnLock.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
    $BtnLock.Bounds = New-Object System.Drawing.Rectangle(30, 394, 355, 44)
    $BtnLock.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $BtnLock.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59)
    $BtnLock.Add_Click({
        [Win32KioskHelper]::HideTaskbar()
        $MenuDlg.Close()
        $script:IsLocked = $true
        $Shield.Show()
        $Shield.TopMost = $true
        $Shield.Activate()
    })
    $MenuDlg.Controls.Add($BtnLock)

    [void]$MenuDlg.ShowDialog()
}

# Sol Ust Koseye 5 Tiklama ile PIN Ekranini Ac
$Shield.Add_MouseDown({
    param($s, $e)
    if ($e.X -lt 280 -and $e.Y -lt 220) {
        $now = [DateTime]::Now
        if (($now - $script:LastClickTime).TotalSeconds -gt 3.0) {
            $script:CornerClicks = 0
        }
        $script:CornerClicks++
        $script:LastClickTime = $now
        if ($script:CornerClicks -ge 5) {
            $script:CornerClicks = 0
            Show-PinDialog
        }
    }
})

# Klavyeden Ctrl + Alt + K ile PIN Ekranini Ac
$Shield.Add_KeyDown({
    param($s, $e)
    if ($e.Control -and $e.Alt -and $e.KeyCode -eq [System.Windows.Forms.Keys]::K) {
        Show-PinDialog
    }
})

# Her 5 saniyede bir Ekran Uykusunu Engelle, Kilitliyse Gorev Cubugunu Gizli Tut ve Her 60 sn'de Sunucu IP Degisimini Kontrol Et
$KeepTopTimer = New-Object System.Windows.Forms.Timer
$KeepTopTimer.Interval = 5000
$KeepTopTimer.Add_Tick({
    [Win32KioskHelper]::PreventScreenSleep()
    if ($script:IsLocked) {
        [Win32KioskHelper]::HideTaskbar()
        $Shield.TopMost = $true
    }
    $script:TickCounter++
    if ($script:TickCounter -ge 12) {
        $script:TickCounter = 0
        if (-not (Test-KdysServerIp -CandidateIp $script:ServerIp -TimeoutMs 1000)) {
            $newIp = Find-KdysServerIp -ForceScan
            if ($newIp -ne $script:ServerIp) {
                $script:ServerIp = $newIp
                if ($script:IsLocked) {
                    Start-EdgeKiosk -ForceRestart
                }
            }
        }
    }
})
$KeepTopTimer.Start()

[void][System.Windows.Forms.Application]::Run($Shield)
