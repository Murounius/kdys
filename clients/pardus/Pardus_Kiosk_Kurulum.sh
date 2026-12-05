#!/bin/bash
# ==============================================================================
# KDYS - PARDUS MASAUSTU NATIVE KIOSK, OTOMATIK SUNUCU IP KESFI, MAC ESLESTIRME,
# ACIL DURUM SABIT MODU, UYKU ONLEYICI VE EKRAN KILIDI KURULUM BETIGI
# ==============================================================================

DEFAULT_SERVER_IP="${1:-10.100.1.49}"
APP_DIR="$HOME/.local/share/kdys"
AUTOSTART_DIR="$HOME/.config/autostart"

echo "=================================================================="
echo "  KDYS PARDUS NATIVE KIOSK (OTOMATIK IP KESFI + MAC ESLESTIRME)"
echo "=================================================================="
echo "Varsayilan Sunucu IP: $DEFAULT_SERVER_IP"
echo ""

mkdir -p "$APP_DIR"
mkdir -p "$AUTOSTART_DIR"

if [ ! -f "$APP_DIR/server_ip.txt" ]; then
    echo -n "$DEFAULT_SERVER_IP" > "$APP_DIR/server_ip.txt"
fi

# 1. Gerekli ise python3-tk paketini kontrol et
if ! python3 -c "import tkinter" >/dev/null 2>&1; then
    echo "[Bilgi] python3-tk paketi yukleniyor (sudo sifreniz istenebilir)..."
    sudo apt-get update && sudo apt-get install -y python3-tk x11-xserver-utils
fi

# 2. Pardus Uyku, Ekran Kararma ve Ekran Koruyucu Kapatma Ayarlari
echo "[1/3] Pardus ekran kararma ve uyku modlari devre disi birakiliyor..."
xset s off >/dev/null 2>&1
xset -dpms >/dev/null 2>&1
xset s noblank >/dev/null 2>&1

if command -v xfconf-query >/dev/null 2>&1; then
    xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/blank-on-ac -n -t int -s 0 >/dev/null 2>&1
    xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/dpms-on-ac-sleep -n -t int -s 0 >/dev/null 2>&1
    xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/dpms-on-ac-off -n -t int -s 0 >/dev/null 2>&1
    xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/dpms-enabled -n -t bool -s false >/dev/null 2>&1
    xfconf-query -c xfce4-screensaver -p /saver/enabled -n -t bool -s false >/dev/null 2>&1
    xfconf-query -c xfce4-screensaver -p /lock/enabled -n -t bool -s false >/dev/null 2>&1
fi

if command -v gsettings >/dev/null 2>&1; then
    gsettings set org.gnome.desktop.session idle-delay 0 >/dev/null 2>&1
    gsettings set org.gnome.desktop.screensaver lock-enabled false >/dev/null 2>&1
    gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing' >/dev/null 2>&1
fi

# 3. Python Tabanli Pardus Native Kiosk (Auto-Discovery + MAC Pairing + Acil Mod)
echo "[2/3] Pardus Native Kiosk uygulamasi yaziliyor..."
cat << 'EOF' > "$APP_DIR/kdys_pardus_kiosk.py"
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import os
import sys
import time
import json
import socket
import shutil
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
import tkinter as tk
from tkinter import simpledialog, messagebox

APP_DIR   = os.path.expanduser("~/.local/share/kdys")
PIN_FILE  = os.path.join(APP_DIR, "kiosk_pin.txt")
IP_FILE   = os.path.join(APP_DIR, "server_ip.txt")
MODE_FILE = os.path.join(APP_DIR, "connection_mode.txt")
CODE_FILE = os.path.join(APP_DIR, "fixed_device_code.txt")

os.makedirs(APP_DIR, exist_ok=True)

if "--emergency-fixed" in sys.argv:
    with open(MODE_FILE, "w", encoding="utf-8") as f:
        f.write("FIXED_DEVICE")

def read_text_file(path, default_val):
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                val = f.read().strip()
                if val:
                    return val
        except Exception:
            pass
    return default_val

def write_text_file(path, val):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(val.strip())

def get_pin():
    return read_text_file(PIN_FILE, "1453")

def save_pin(new_pin):
    write_text_file(PIN_FILE, new_pin)

def get_hardware_mac():
    """Pardus ag kartinin gercek donanim MAC adresini (/sys/class/net) okur."""
    try:
        net_dir = "/sys/class/net"
        if os.path.exists(net_dir):
            ifaces = sorted(os.listdir(net_dir))
            for iface in ifaces:
                if iface == "lo" or iface.startswith("docker") or iface.startswith("veth") or iface.startswith("br-"):
                    continue
                addr_path = os.path.join(net_dir, iface, "address")
                if os.path.exists(addr_path):
                    with open(addr_path, "r") as f:
                        mac = f.read().strip().upper()
                        if len(mac) == 17 and mac != "00:00:00:00:00:00":
                            return mac
    except Exception:
        pass
    return "E4:5F:01:PA:RD:01"

def probe_kdys_ip(ip, timeout=1.2):
    """Belirtilen IP adresinde KDYS sunucusu (/api/screens/discover) var mi kontrol eder."""
    if not ip:
        return None
    url = f"http://{ip}/api/screens/discover"
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
                if data.get("service") == "KDYS":
                    return ip
    except Exception:
        pass
    return None

def get_local_subnets(saved_ip):
    prefixes = []
    if saved_ip and saved_ip.count(".") == 3:
        prefixes.append(".".join(saved_ip.split(".")[:3]))
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        local_ip = s.getsockname()[0]
        s.close()
        if local_ip and local_ip.count(".") == 3 and not local_ip.startswith("127."):
            p = ".".join(local_ip.split(".")[:3])
            if p not in prefixes:
                prefixes.insert(0, p)
    except Exception:
        pass
    try:
        out = subprocess.check_output(["hostname", "-I"], text=True).strip()
        for token in out.split():
            if token.count(".") == 3 and not token.startswith("127."):
                p = ".".join(token.split(".")[:3])
                if p not in prefixes:
                    prefixes.append(p)
    except Exception:
        pass
    return prefixes

def discover_kdys_server_ip(force_scan=False):
    """Önce kayıtlı IP'yi kontrol eder; yanıt yoksa yerel /24 ağını paralel tarar."""
    saved_ip = read_text_file(IP_FILE, "10.100.1.49")
    if not force_scan and probe_kdys_ip(saved_ip, timeout=1.3):
        return saved_ip

    prefixes = get_local_subnets(saved_ip)
    for prefix in prefixes:
        candidates = [f"{prefix}.{i}" for i in range(1, 255)]
        with ThreadPoolExecutor(max_workers=64) as ex:
            futures = {ex.submit(probe_kdys_ip, ip, 1.15): ip for ip in candidates}
            for fut in as_completed(futures):
                res = fut.result()
                if res:
                    write_text_file(IP_FILE, res)
                    return res
    return saved_ip

def prevent_pardus_sleep():
    try:
        subprocess.Popen(["xset", "s", "off"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.Popen(["xset", "-dpms"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.Popen(["xset", "s", "noblank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.Popen(["xset", "s", "reset"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass

class PardusKioskGuard:
    def __init__(self):
        self.browser_proc = None
        self.is_locked = True
        self.corner_clicks = 0
        self.last_click_time = 0.0
        self.tick_count = 0

        self.hardware_mac = get_hardware_mac()
        self.server_ip = discover_kdys_server_ip(force_scan=False)

        self.root = tk.Tk()
        self.root.title("KDYS Guvenlik Kalkani")
        self.root.configure(bg="black")
        self.root.attributes("-fullscreen", True)
        self.root.attributes("-topmost", True)
        try:
            self.root.wait_visibility(self.root)
            self.root.wm_attributes("-alpha", 0.01)
        except Exception:
            pass

        self.root.protocol("WM_DELETE_WINDOW", lambda: None)
        self.root.bind("<ButtonPress-1>", self.on_screen_click)
        self.root.bind("<Control-Alt-k>", lambda e: self.show_pin_dialog())
        self.root.bind("<Control-Alt-K>", lambda e: self.show_pin_dialog())

        # Masaustu Modu Yuzen Kontrol Bari
        self.float_win = tk.Toplevel(self.root)
        self.float_win.title("KDYS Kiosk Kontrol")
        self.float_win.geometry("330x115+50+40")
        self.float_win.configure(bg="#0f172a")
        self.float_win.attributes("-topmost", True)
        self.float_win.resizable(False, False)
        self.float_win.protocol("WM_DELETE_WINDOW", lambda: None)

        tk.Label(
            self.float_win, text="🛡️ KDYS SERBEST MASAÜSTÜ MODU",
            bg="#0f172a", fg="#fbbf24", font=("Sans", 10, "bold")
        ).pack(pady=(8, 4))

        tk.Button(
            self.float_win, text="📺 YAYINI AÇ VE EKRANI KİLİTLE",
            bg="#059669", fg="white", activebackground="#10b981", activeforeground="white",
            font=("Sans", 10, "bold"), relief="flat", height=2,
            command=self.return_to_kiosk
        ).pack(fill="x", padx=12, pady=2)

        tk.Button(
            self.float_win, text="Kiosk Programını Tamamen Kapat",
            bg="#334155", fg="#cbd5e1", font=("Sans", 8), relief="flat",
            command=self.exit_completely
        ).pack(fill="x", padx=12, pady=(2, 6))

        self.float_win.withdraw()

        prevent_pardus_sleep()
        self.launch_browser()
        self.heartbeat_loop()

    def get_active_kiosk_url(self):
        mode = read_text_file(MODE_FILE, "AUTO_MAC")
        fixed_code = read_text_file(CODE_FILE, "KDYS-DINE-01")
        if mode == "FIXED_DEVICE":
            return f"http://{self.server_ip}/player/?device={fixed_code}&mac={self.hardware_mac}"
        return f"http://{self.server_ip}/player/?mac={self.hardware_mac}"

    def detect_browser_cmd(self):
        target_url = self.get_active_kiosk_url()
        for b in ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"]:
            if shutil.which(b):
                return [
                    b, "--kiosk", target_url,
                    "--no-first-run", "--disable-pinch", "--overscroll-history-navigation=0",
                    "--disable-infobars", "--disable-session-crashed-bubble", "--autoplay-policy=no-user-gesture-required"
                ]
        if shutil.which("firefox-esr"):
            return ["firefox-esr", "--kiosk", target_url]
        if shutil.which("firefox"):
            return ["firefox", "--kiosk", target_url]
        return ["xdg-open", target_url]

    def launch_browser(self):
        if self.browser_proc and self.browser_proc.poll() is None:
            return
        cmd = self.detect_browser_cmd()
        try:
            self.browser_proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as e:
            print("Tarayici baslatma hatasi:", e)

    def stop_browser(self):
        if self.browser_proc and self.browser_proc.poll() is None:
            try:
                self.browser_proc.terminate()
            except Exception:
                pass
        for b in ["chromium", "chromium-browser", "chrome", "msedge", "firefox-esr"]:
            subprocess.Popen(["pkill", "-f", b], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.browser_proc = None

    def on_screen_click(self, event):
        if event.x < 280 and event.y < 220:
            now = time.time()
            if now - self.last_click_time > 3.0:
                self.corner_clicks = 0
            self.corner_clicks += 1
            self.last_click_time = now
            if self.corner_clicks >= 5:
                self.corner_clicks = 0
                self.show_pin_dialog()

    def show_pin_dialog(self):
        dlg = tk.Toplevel(self.root)
        dlg.title("KDYS Ekran Güvenlik Kilidi")
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        dlg.geometry(f"370x480+{(sw-370)//2}+{(sh-480)//2}")
        dlg.configure(bg="#0f172a")
        dlg.attributes("-topmost", True)
        dlg.resizable(False, False)

        tk.Label(dlg, text="🔒 EKRAN GÜVENLİK KİLİDİ", bg="#0f172a", fg="#38bdf8", font=("Sans", 13, "bold")).pack(pady=(16, 4))
        status_lbl = tk.Label(dlg, text=f"MAC: {self.hardware_mac} | IP: {self.server_ip}", bg="#0f172a", fg="#94a3b8", font=("Sans", 9, "bold"))
        status_lbl.pack(pady=(0, 10))

        pin_var = tk.StringVar()
        pin_entry = tk.Entry(dlg, textvariable=pin_var, show="*", font=("Sans", 20, "bold"), justify="center", bg="#1e293b", fg="#fbbf24", bd=0)
        pin_entry.pack(fill="x", padx=36, pady=(0, 14), ipady=6)

        grid_frame = tk.Frame(dlg, bg="#0f172a")
        grid_frame.pack(padx=30, pady=4)

        def press_key(k):
            if k == "SİL":
                pin_var.set("")
            elif k == "GİR":
                check_pin()
            else:
                if len(pin_var.get()) < 8:
                    pin_var.set(pin_var.get() + k)
                    if pin_var.get() == get_pin():
                        dlg.destroy()
                        self.show_admin_menu()

        def check_pin():
            if pin_var.get() == get_pin():
                dlg.destroy()
                self.show_admin_menu()
            else:
                status_lbl.config(text="❌ HATALI PIN KODU!", fg="#ef4444")
                pin_var.set("")

        keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "SİL", "0", "GİR"]
        for idx, k in enumerate(keys):
            r, c = divmod(idx, 3)
            bg_c = "#7f1d1d" if k == "SİL" else ("#059669" if k == "GİR" else "#1e293b")
            btn = tk.Button(
                grid_frame, text=k, width=6, height=2, bg=bg_c, fg="white",
                font=("Sans", 12, "bold"), relief="flat",
                command=lambda val=k: press_key(val)
            )
            btn.grid(row=r, column=c, padx=5, pady=5)

        tk.Button(
            dlg, text="Vazgeç (Yayına Dön)", bg="#334155", fg="white",
            font=("Sans", 10, "bold"), relief="flat", height=2,
            command=dlg.destroy
        ).pack(fill="x", padx=36, pady=(12, 10))

    def show_admin_menu(self):
        menu = tk.Toplevel(self.root)
        menu.title("KDYS Yönetici Ekran Menüsü")
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        menu.geometry(f"420x520+{(sw-420)//2}+{(sh-520)//2}")
        menu.configure(bg="#0f172a")
        menu.attributes("-topmost", True)
        menu.resizable(False, False)

        tk.Label(menu, text="🛠️ YÖNETİCİ EKRAN MENÜSÜ", bg="#0f172a", fg="#10b981", font=("Sans", 13, "bold")).pack(pady=(14, 4))

        cur_mode = read_text_file(MODE_FILE, "AUTO_MAC")
        cur_code = read_text_file(CODE_FILE, "KDYS-DINE-01")
        mode_str = f"ACİL SABİT ({cur_code})" if cur_mode == "FIXED_DEVICE" else "OTOMATİK IP + MAC EŞLEŞTİRME"

        tk.Label(
            menu,
            text=f"MAC: {self.hardware_mac} | Sunucu IP: {self.server_ip}\nMod: {mode_str}",
            bg="#0f172a", fg="#38bdf8", font=("Monospace", 9, "bold")
        ).pack(pady=(0, 10))

        def go_desktop(close_browser=True):
            menu.destroy()
            self.is_locked = False
            if close_browser:
                self.stop_browser()
            self.root.withdraw()
            self.float_win.deiconify()
            self.float_win.attributes("-topmost", True)

        def reload_kiosk():
            menu.destroy()
            self.stop_browser()
            time.sleep(0.5)
            self.launch_browser()
            self.return_to_kiosk()

        def auto_discover_ui():
            found = discover_kdys_server_ip(force_scan=True)
            new_ip = simpledialog.askstring(
                "Sunucu IP Keşfi",
                f"Ağda Otomatik Bulunan KDYS Sunucu IP Adresi: {found}\n\nOnaylamak için Tamam'a basın veya yeni IP girin:",
                initialvalue=found, parent=menu
            )
            if new_ip and new_ip.strip():
                self.server_ip = new_ip.strip()
                write_text_file(IP_FILE, self.server_ip)
                reload_kiosk()

        def toggle_mode_ui():
            ans = messagebox.askyesnocancel(
                "Bağlantı Modu Seçimi",
                f"EVET (Yes) -> OTOMATİK IP + MAC EŞLEŞTİRME MODU (Önerilen)\n"
                f"  Sunucu IP değişse bile otomatik bulur, MAC ({self.hardware_mac}) ile eşleşir.\n\n"
                f"HAYIR (No) -> ACİL DURUM SABİT CİHAZ KODU MODU\n"
                f"  Doğrudan sabit ekran kodu (Örn: KDYS-DINE-01) ile açılır.",
                parent=menu
            )
            if ans is True:
                write_text_file(MODE_FILE, "AUTO_MAC")
                reload_kiosk()
            elif ans is False:
                code = simpledialog.askstring(
                    "Acil Durum Sabit Cihaz Kodu",
                    "Sabit Cihaz Kodunu Giriniz (Örn: KDYS-DINE-01, KDYS-CONF-DESK-01):",
                    initialvalue=read_text_file(CODE_FILE, "KDYS-DINE-01"),
                    parent=menu
                )
                if code and code.strip():
                    write_text_file(MODE_FILE, "FIXED_DEVICE")
                    write_text_file(CODE_FILE, code.strip().upper())
                    reload_kiosk()

        def change_pin_ui():
            new_p = simpledialog.askstring("PIN Değiştir", "Yeni 4-6 haneli PIN şifresini giriniz:", parent=menu)
            if new_p and len(new_p.strip()) >= 4:
                save_pin(new_p.strip())
                messagebox.showinfo("Başarılı", f"PIN şifresi güncellendi: {new_p.strip()}", parent=menu)

        tk.Button(
            menu, text="🖥️ Masaüstüne Geç (Kontrol Butonu Açık Kalır)",
            bg="#0284c7", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=lambda: go_desktop(True)
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="🌐 Tarayıcıya Müdahale Et (Yayını Kapatmadan)",
            bg="#7c3aed", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=lambda: go_desktop(False)
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="📡 Sunucu IP'sini Ağda Otomatik Bul / Değiştir",
            bg="#0e7490", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=auto_discover_ui
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="🆘 Mod Değiştir: Otomatik MAC <-> Acil Sabit Kod",
            bg="#b45309", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=toggle_mode_ui
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="🔄 Yayın Ekranını Yeniden Başlat",
            bg="#059669", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=reload_kiosk
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="🔑 PIN Şifresini Değiştir",
            bg="#475569", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=change_pin_ui
        ).pack(fill="x", padx=28, pady=4)

        tk.Button(
            menu, text="🔒 Tekrar Kilitle ve Yayına Dön",
            bg="#1e293b", fg="white", font=("Sans", 10, "bold"), relief="flat", height=2,
            command=lambda: [menu.destroy(), self.return_to_kiosk()]
        ).pack(fill="x", padx=28, pady=(10, 4))

    def return_to_kiosk(self):
        self.float_win.withdraw()
        self.launch_browser()
        self.is_locked = True
        self.root.deiconify()
        self.root.attributes("-fullscreen", True)
        self.root.attributes("-topmost", True)
        try:
            self.root.wm_attributes("-alpha", 0.01)
        except Exception:
            pass

    def exit_completely(self):
        self.stop_browser()
        self.root.destroy()
        sys.exit(0)

    def heartbeat_loop(self):
        prevent_pardus_sleep()
        if self.is_locked:
            self.root.attributes("-topmost", True)
        self.tick_count += 1
        # Her 60 saniyede bir sunucu IP degisimi kontrolu
        if self.tick_count >= 4:
            self.tick_count = 0
            if not probe_kdys_ip(self.server_ip, timeout=1.0):
                new_ip = discover_kdys_server_ip(force_scan=True)
                if new_ip and new_ip != self.server_ip:
                    self.server_ip = new_ip
                    if self.is_locked:
                        self.stop_browser()
                        time.sleep(0.4)
                        self.launch_browser()
        self.root.after(15000, self.heartbeat_loop)

    def run(self):
        self.root.mainloop()

if __name__ == "__main__":
    app = PardusKioskGuard()
    app.run()
EOF

chmod +x "$APP_DIR/kdys_pardus_kiosk.py"

# 4. Pardus Baslangic (Autostart) ve Masaustu Kisayollarini Olustur
echo "[3/3] Pardus Baslangic (Autostart) ve Masaustu kisayollari olusturuluyor..."
cat << EOF > "$AUTOSTART_DIR/kdys-kiosk.desktop"
[Desktop Entry]
Type=Application
Name=KDYS Kiosk (Otomatik IP ve MAC Eslestirme)
Comment=KDYS Dijital Yayin Sistemi Otomatik Baslatici
Exec=python3 $APP_DIR/kdys_pardus_kiosk.py
Terminal=false
X-GNOME-Autostart-enabled=true
StartupNotify=false
EOF

cat << EOF > "$APP_DIR/kdys-kiosk-emergency.desktop"
[Desktop Entry]
Type=Application
Name=KDYS Acil Durum Sabit Kiosk (KDYS-DINE-01)
Comment=KDYS Yemekhane Acil Sabit Mod Baslatici
Exec=python3 $APP_DIR/kdys_pardus_kiosk.py --emergency-fixed
Terminal=false
StartupNotify=false
EOF

chmod +x "$AUTOSTART_DIR/kdys-kiosk.desktop"
chmod +x "$APP_DIR/kdys-kiosk-emergency.desktop"

for DESK_DIR in "$HOME/Masaüstü" "$HOME/Desktop"; do
    if [ -d "$DESK_DIR" ]; then
        cp "$AUTOSTART_DIR/kdys-kiosk.desktop" "$DESK_DIR/KDYS_Kiosk_Baslat.desktop"
        cp "$APP_DIR/kdys-kiosk-emergency.desktop" "$DESK_DIR/KDYS_Acil_Sabit_Kiosk.desktop"
        chmod +x "$DESK_DIR/KDYS_Kiosk_Baslat.desktop" "$DESK_DIR/KDYS_Acil_Sabit_Kiosk.desktop"
        if command -v gio >/dev/null 2>&1; then
            gio set "$DESK_DIR/KDYS_Kiosk_Baslat.desktop" metadata::trusted true >/dev/null 2>&1
            gio set "$DESK_DIR/KDYS_Acil_Sabit_Kiosk.desktop" metadata::trusted true >/dev/null 2>&1
        fi
    fi
done

echo ""
echo "=================================================================="
echo "  PARDUS NATIVE KIOSK KURULUMU BASARIYLA TAMAMLANDI!"
echo "=================================================================="
echo "- Otomatik Baslangic : $AUTOSTART_DIR/kdys-kiosk.desktop"
echo "- Masaustu Kisayolu  : KDYS_Kiosk_Baslat (Otomatik IP + MAC)"
echo "- Acil Durum Kisayolu: KDYS_Acil_Sabit_Kiosk (Sabit KDYS-DINE-01)"
echo "- Varsayilan PIN     : 1453 (Sol ust koseye 5 kez dokunun veya Ctrl+Alt+K)"
echo ""
echo "Kiosk ve Ekran Kilidi simdi baslatiliyor..."
nohup python3 "$APP_DIR/kdys_pardus_kiosk.py" >/dev/null 2>&1 &
