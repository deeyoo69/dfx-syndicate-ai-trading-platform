import sqlite3
import os

db_paths = ['atlas_trades.db', 'backend/atlas_trades.db']

for db_path in db_paths:
    if os.path.exists(db_path):
        print(f"Mengupdate database: {db_path}")
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        
        # 1. Update tabel signals
        try:
            cur.execute("ALTER TABLE signals ADD COLUMN strategy VARCHAR(20) DEFAULT 'intraday'")
            print("  Kolom 'strategy' ditambahkan ke tabel 'signals'.")
        except Exception as e:
            print(f"  Gagal/Lewati update tabel 'signals': {e}")
            
        # 2. Update tabel trades
        try:
            cur.execute("ALTER TABLE trades ADD COLUMN strategy VARCHAR(20) DEFAULT 'intraday'")
            print("  Kolom 'strategy' ditambahkan ke tabel 'trades'.")
        except Exception as e:
            print(f"  Gagal/Lewati update tabel 'trades': {e}")
            
        conn.commit()
        conn.close()
        print("Selesai.\n")
    else:
        print(f"Database tidak ditemukan di path: {db_path}")
