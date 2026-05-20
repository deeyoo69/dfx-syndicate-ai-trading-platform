import time
# pyrefly: ignore [missing-import]
import MetaTrader5 as mt5
from supabase import create_client, Client
import traceback
import os
from datetime import datetime, timezone
from pathlib import Path
# pyrefly: ignore [missing-import]
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
ROOT_DIR = BACKEND_DIR.parent

for env_file in (ROOT_DIR / ".env.local", ROOT_DIR / ".env", BACKEND_DIR / ".env"):
    load_dotenv(env_file, override=False)

SUPABASE_URL = os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL")
SUPABASE_KEY = (
    os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    or os.getenv("SUPABASE_ANON_KEY")
    or os.getenv("VITE_SUPABASE_ANON_KEY")
)

supabase: Client | None = create_client(SUPABASE_URL, SUPABASE_KEY) if SUPABASE_URL and SUPABASE_KEY else None

def init_mt5():
    if not mt5.initialize():
        print(f"[ERROR] initialize() failed, error code = {mt5.last_error()}")
        return False
    return True

def sync_admin_account():
    print("\n--- Starting Admin MT5 Sync Cycle ---")

    if supabase is None:
        print("[ERROR] Supabase URL/key tidak ditemukan. Isi SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY atau VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY.")
        return
    
    admin_login = os.getenv("MT5_LOGIN")
    admin_password = os.getenv("MT5_PASSWORD")
    admin_server = os.getenv("MT5_SERVER")
    
    if not admin_login or not admin_password or not admin_server:
        print("[ERROR] Kredensial Admin tidak ditemukan di file .env. Pastikan MT5_LOGIN, MT5_PASSWORD, dan MT5_SERVER terisi.")
        return

    print(f"[SYNC] Memproses akun Admin: {admin_login}")

    try:
        login_int = int(admin_login)
    except ValueError:
        print(f"[WARNING] Login ID Admin tidak valid: {admin_login}")
        return

    # Login ke MT5 untuk Admin (Server Node)
    authorized = mt5.login(login_int, admin_password, admin_server)
    if not authorized:
        print(f"[ERROR] Gagal login ke akun Admin {admin_login}. Error: {mt5.last_error()}")
        return
        
    print(f"[SUCCESS] Berhasil login ke {admin_login}")

    # Tarik Equity & Balance
    account_info = mt5.account_info()
    if account_info is None:
        print(f"[ERROR] Gagal mengambil info akun Admin {admin_login}")
        return
        
    equity = account_info.equity
    balance = account_info.balance

    # Tarik Open Positions
    positions = mt5.positions_get()
    open_positions = []
    
    if positions is not None and len(positions) > 0:
        for pos in positions:
            # MT5 position type: 0 = BUY, 1 = SELL
            pos_type = "BUY" if pos.type == 0 else "SELL"
            open_positions.append({
                "symbol": pos.symbol,
                "lot": pos.volume,
                "type": pos_type,
                "pnl": round(pos.profit, 2)
            })

    # Push kembali ke Supabase berdasarkan mt5_login
    try:
        update_data = {
            "equity": equity,
            "balance": balance,
            "verified": True,
            "open_positions": open_positions,
            "last_active": datetime.now(timezone.utc).isoformat(),
        }
        
        # Admin dicari berdasarkan mt5_login yang cocok di .env
        response = supabase.table('broker_accounts').update(update_data).eq('mt5_login', admin_login).execute()
        
        if len(response.data) > 0:
            print(f"[SUCCESS] Database di-update untuk {admin_login}. Equity: ${equity}, Posisi: {len(open_positions)}")
        else:
            print(f"[WARNING] Akun Admin {admin_login} belum terdaftar di tabel broker_accounts Supabase.")
    except Exception as e:
        print(f"[ERROR] Gagal mengupdate Supabase untuk Admin {admin_login}: {e}")
        traceback.print_exc()

if __name__ == "__main__":
    if init_mt5():
        print("[INFO] Engine MT5 Sinkronisasi Admin Berjalan...")
        try:
            while True:
                sync_admin_account()
                # Tunggu 30 detik sebelum cycle berikutnya
                time.sleep(30)
        except KeyboardInterrupt:
            print("\n[INFO] Dihentikan oleh user.")
            mt5.shutdown()
    else:
        print("[FATAL] MT5 tidak bisa diinisialisasi. Pastikan Terminal MT5 terinstal.")
