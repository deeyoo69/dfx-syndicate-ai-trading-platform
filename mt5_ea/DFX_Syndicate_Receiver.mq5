//+------------------------------------------------------------------+
//|                                     DFX_Syndicate_Receiver.mq5   |
//|                                  Copyright 2026, DFX Syndicate   |
//+------------------------------------------------------------------+
#property copyright "DFX Syndicate"
#property link      "https://dfx-ai.com"
#property version   "1.00"

input string Supabase_URL = "https://your-project.supabase.co";
input string Supabase_Key = "your-supabase-anon-key";
input double Risk_Lot_Size = 0.01; // Default Lot Size Per Trade

string last_signal_id = "";
datetime last_sync_time = 0;

// Termasuk library standar trade untuk eksekusi
#include <Trade\Trade.mqh>
CTrade trade;

int OnInit()
  {
   // Set timer untuk mengecek sinyal setiap 2 detik
   EventSetTimer(2); 
   Print("DFX SYNDICATE Receiver EA Initialized. Waiting for signals...");
   Print("Logged in as MT5 Account: ", AccountInfoInteger(ACCOUNT_LOGIN));
   // SyncEquity() TIDAK BOLEH dipanggil di OnInit() menurut aturan MT5
   // Akan dieksekusi oleh OnTimer dalam 2 detik pertama.
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Print("DFX SYNDICATE Receiver EA Stopped.");
  }

void OnTimer()
  {
   // 1. Sync Equity & Status Aktif ke Supabase (setiap 60 detik)
   if(TimeLocal() - last_sync_time > 60)
     {
      Print("Mencoba Sync Equity (Auto-Timer)...");
      SyncEquity();
      last_sync_time = TimeLocal();
     }
     
   // 2. Cek Sinyal Baru (setiap 2 detik)
   static datetime last_signal_check = 0;
   if(TimeLocal() - last_signal_check >= 2)
     {
      CheckNewSignals();
      last_signal_check = TimeLocal();
     }
  }

void OnChartEvent(const int id, const long& lparam, const double& dparam, const string& sparam)
  {
   // Jika layar chart di-klik dengan mouse
   if(id == CHARTEVENT_CLICK)
     {
      Print("Mencoba Sync Equity (Paksa via Klik)...");
      SyncEquity();
      CheckNewSignals();
     }
  }

string GetOpenPositionsJSON()
  {
   int total = PositionsTotal();
   if(total == 0) return "[]";
   
   string json = "[";
   for(int i = 0; i < total; i++)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket > 0)
        {
         string symbol = PositionGetString(POSITION_SYMBOL);
         double volume = PositionGetDouble(POSITION_VOLUME);
         long type = PositionGetInteger(POSITION_TYPE);
         double profit = PositionGetDouble(POSITION_PROFIT);
         string type_str = (type == POSITION_TYPE_BUY) ? "BUY" : "SELL";
         
         json += "{\"symbol\":\"" + symbol + "\",\"lot\":" + DoubleToString(volume, 2) + ",\"type\":\"" + type_str + "\",\"pnl\":" + DoubleToString(profit, 2) + "}";
         
         if(i < total - 1) json += ",";
        }
     }
   json += "]";
   
   // Hapus koma berlebih di akhir array jika terjadi
   StringReplace(json, ",]", "]");
   return json;
  }

void SyncEquity()
  {
   string headers = "apikey: " + Supabase_Key + "\r\n" +
                    "Authorization: Bearer " + Supabase_Key + "\r\n" +
                    "Content-Type: application/json\r\n" + 
                    "Prefer: return=minimal\r\n";
   
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   
   // Format Waktu ke ISO8601 agar Supabase mengerti
   MqlDateTime dt;
   TimeLocal(dt); // Gunakan waktu komputer lokal (TimeLocal) agar jalan di akhir pekan
   string time_str = StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ", dt.year, dt.mon, dt.day, dt.hour, dt.min, dt.sec);
   
   // Dapatkan data posisi terbuka
   string open_positions_json = GetOpenPositionsJSON();
   
   // Buat payload JSON
   string payload = "{\"equity\":" + DoubleToString(equity, 2) + 
                    ",\"last_active\":\"" + time_str + "\"" +
                    ",\"open_positions\":" + open_positions_json + "}";
   
   char post[], result[];
   int str_len = StringToCharArray(payload, post, 0, WHOLE_ARRAY, CP_UTF8);
   if(str_len > 0) ArrayResize(post, str_len - 1); // Penting: Buang null terminator agar JSON valid di Supabase
   
   // Update row di tabel broker_accounts di mana mt5_login cocok dengan akun saat ini
   string url = Supabase_URL + "/rest/v1/broker_accounts?mt5_login=eq." + IntegerToString(login);
   string result_headers;
   
   // Kita gunakan metode PATCH langsung secara Native, tidak lagi pakai trik POST
   int res = WebRequest("PATCH", url, headers, 5000, post, result, result_headers);
   if(res == -1)
     {
      Print("Gagal sinkronisasi Equity (Error Network). Pastikan URL Supabase sudah di-Allow WebRequest!");
     }
   else if(res != 200 && res != 204)
     {
      Print("HTTP Error saat Sync Equity: ", res);
      Print("Pesan Error dari Supabase: ", CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8));
     }
   else
     {
      Print("✅ Sinkronisasi Equity Berhasil: $", equity);
     }
  }

void CheckNewSignals()
  {
   string headers = "apikey: " + Supabase_Key + "\r\n" +
                    "Authorization: Bearer " + Supabase_Key + "\r\n" +
                    "Accept: application/json\r\n";
                    
   // Ambil 1 sinyal terbaru (diurutkan berdasarkan created_at descending)
   string url = Supabase_URL + "/rest/v1/active_signals?select=*&order=created_at.desc&limit=1";
   
   char post[], result[];
   string result_headers;
   
   int res = WebRequest("GET", url, headers, 5000, post, result, result_headers);
   if(res == 200)
     {
      string json = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
      
      // Jika data tidak kosong (ada isinya)
      if(StringLen(json) > 5)
        {
         // Ekstrak ID dari JSON (Pemisahan string sederhana)
         string id = ExtractJSONString(json, "\"id\":\"", "\"");
         
         // Jika ID valid, tidak sama dengan ID terakhir, dan ini BUKAN tarikan pertama
         if(id != "" && id != last_signal_id && last_signal_id != "")
           {
            // Sinyal Baru Tertangkap!
            string symbol = ExtractJSONString(json, "\"symbol\":\"", "\"");
            string order_type = ExtractJSONString(json, "\"order_type\":\"", "\"");
            
            Print("🔥 NEW SIGNAL DETECTED DARI SUPABASE! 🔥");
            Print("Symbol: ", symbol, " | Type: ", order_type);
            
            // Eksekusi OP di MT5
            ExecuteTrade(symbol, order_type);
            
            // Simpan ID sinyal ini agar tidak tereksekusi dua kali
            last_signal_id = id;
           }
         // Tarikan data pertama kali saat EA dipasang (Hanya mencatat ID terakhir agar tidak open trade masa lalu)
         else if (last_signal_id == "" && id != "")
           {
             last_signal_id = id;
             Print("Berhasil terhubung ke Sinyal Supabase. ID Sinyal Terakhir: ", id);
           }
        }
     }
  }

string ExtractJSONString(string json, string start_key, string end_char)
  {
   int start_pos = StringFind(json, start_key);
   if(start_pos == -1) return "";
   
   start_pos += StringLen(start_key);
   int end_pos = StringFind(json, end_char, start_pos);
   
   if(end_pos == -1) return "";
   
   return StringSubstr(json, start_pos, end_pos - start_pos);
  }

void ExecuteTrade(string symbol, string type)
  {
   // Pastikan Market Watch memiliki symbol tersebut
   SymbolSelect(symbol, true);
   
   if(type == "BUY")
     {
      trade.Buy(Risk_Lot_Size, symbol);
      Print("✅ BUY EXECUTION COMPLETED: ", symbol);
     }
   else if(type == "SELL")
     {
      trade.Sell(Risk_Lot_Size, symbol);
      Print("✅ SELL EXECUTION COMPLETED: ", symbol);
     }
  }
//+------------------------------------------------------------------+
