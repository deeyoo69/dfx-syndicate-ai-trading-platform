import sqlite3
conn = sqlite3.connect('atlas_trades.db')
cur = conn.cursor()
cur.execute('DELETE FROM trades')
conn.commit()
print(f"DELETED all trades. Rows affected: {cur.rowcount}")
conn.close()
