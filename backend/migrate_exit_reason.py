import sqlite3
import os

db_path = r"c:\Users\xcdan\Downloads\semi-autonomous-ai-trading-platform\backend\atlas_trades.db"

if os.path.exists(db_path):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("ALTER TABLE trades ADD COLUMN exit_reason VARCHAR(50)")
        print("Column exit_reason added successfully.")
    except sqlite3.OperationalError as e:
        print(f"OperationalError: {e} (Column might already exist)")
    conn.commit()
    conn.close()
else:
    print("Database file not found.")
