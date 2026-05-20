import sqlite3

def check_signals():
    conn = sqlite3.connect('atlas_trades.db')
    cur = conn.cursor()
    
    print("--- ALL SCALPING SIGNALS ---")
    cur.execute("SELECT id, symbol, strategy, bias, confidence, is_active, created_at FROM signals WHERE strategy='scalping' ORDER BY id DESC")
    for r in cur.fetchall():
        print(r)
        
    print("\n--- ALL SCALPING TRADES ---")
    cur.execute("SELECT id, symbol, strategy, direction, status, external_id, exit_reason, created_at FROM trades WHERE strategy='scalping' ORDER BY id DESC")
    for r in cur.fetchall():
        print(r)
        
    conn.close()

if __name__ == '__main__':
    check_signals()
