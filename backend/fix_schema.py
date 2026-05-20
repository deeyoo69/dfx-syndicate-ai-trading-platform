import sqlite3
import os

db_path = 'atlas_trades.db'
if os.path.exists(db_path):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cols = ['entry_price FLOAT', 'stop_loss FLOAT', 'take_profit FLOAT', 'is_active BOOLEAN DEFAULT 1']
    for col in cols:
        try:
            cur.execute(f"ALTER TABLE signals ADD COLUMN {col}")
            print(f"Added {col}")
        except Exception as e:
            print(f"Skipping {col}: {e}")
    conn.commit()
    conn.close()
else:
    print("DB not found")
