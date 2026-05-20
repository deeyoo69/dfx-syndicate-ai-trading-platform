import sqlite3
conn = sqlite3.connect('atlas_trades.db')
cur = conn.cursor()
try:
    cur.execute('SELECT id, symbol, direction, entry_price, stop_loss, take_profit, status, external_id FROM trades ORDER BY id DESC LIMIT 10')
    rows = cur.fetchall()
    if not rows:
        print("DATABASE IS EMPTY - No trades found")
    for r in rows:
        print(r)
except Exception as e:
    print(f"Error: {e}")
conn.close()
