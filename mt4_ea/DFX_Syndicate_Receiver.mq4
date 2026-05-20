//+------------------------------------------------------------------+
//|                                     DFX_Syndicate_Receiver.mq4   |
//|                                  Copyright 2026, DFX Syndicate   |
//+------------------------------------------------------------------+
#property copyright "DFX Syndicate"
#property link      "https://dfx-ai.com"
#property version   "1.00"
#property strict

input string Supabase_URL = "https://your-project.supabase.co";
input string Supabase_Key = "your-supabase-anon-key";
input double Risk_Lot_Size = 0.01; // Default Lot Size Per Trade

string last_signal_id = "";
datetime last_sync_time = 0;

int OnInit()
  {
   // Set timer untuk mengecek sinyal setiap 2 detik
   EventSetTimer(2); 
   Print("DFX SYNDICATE Receiver MT4 Initialized. Waiting for signals...");
   Print("Logged in as MT4 Account: ", AccountInfoInteger(ACCOUNT_LOGIN));
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Print("DFX SYNDICATE Receiver MT4 Stopped.");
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
   // Jika layar chart di-klik dengan mouse (sebagai tombol paksa sync)
   if(id == CHARTEVENT_CLICK)
     {
      Print("Mencoba Sync Equity (Paksa via Klik)...");
      SyncEquity();
      CheckNewSignals();
     }
  }

string GetOpenPositionsJSON()
  {
   int total = OrdersTotal();
   if(total == 0) return "[]";
   
   string json = "[";
   int active_count = 0;
   
   for(int i = 0; i < total; i++)
     {
      if(OrderSelect(i, SELECT_BY_POS, MODE_TRADES))
        {
         int type = OrderType();
         // Hanya proses OP_BUY (0) dan OP_SELL (1)
         if(type == OP_BUY || type == OP_SELL)
           {
            string symbol = OrderSymbol();
            double volume = OrderLots();
            double pnl = OrderProfit() + OrderSwap() + OrderCommission();
            string type_str = (type == OP_BUY) ? "BUY" : "SELL";
            
            if(active_count > 0) json += ",";
            
            json += "{\"symbol\":\"" + symbol + "\",\"lot\":" + DoubleToString(volume, 2) + ",\"type\":\"" + type_str + "\",\"pnl\":" + DoubleToString(pnl, 2) + "}";
            active_count++;
           }
        }
     }
   json += "]";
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
   TimeToStruct(TimeLocal(), dt); // Gunakan waktu komputer lokal di MT4
   string time_str = StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ", dt.year, dt.mon, dt.day, dt.hour, dt.min, dt.sec);
   
   // Dapatkan data posisi terbuka
   string open_positions_json = GetOpenPositionsJSON();
   
   // Buat payload JSON
   string payload = "{\"equity\":" + DoubleToString(equity, 2) + 
                    ",\"last_active\":\"" + time_str + "\"" +
                    ",\"open_positions\":" + open_positions_json + "}";
   
   char post[], result[];
   int str_len = StringToCharArray(payload, post, 0, WHOLE_ARRAY, CP_UTF8);
   if(str_len > 0) ArrayResize(post, str_len - 1); // Buang null terminator
   
   // Update row di tabel broker_accounts
   string url = Supabase_URL + "/rest/v1/broker_accounts?mt5_login=eq." + IntegerToString(login);
   string result_headers;
   
   // MT4 modern mendukung PATCH langsung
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
                    
   string url = Supabase_URL + "/rest/v1/active_signals?select=*&order=created_at.desc&limit=1";
   
   char post[], result[];
   string result_headers;
   
   int res = WebRequest("GET", url, headers, 5000, post, result, result_headers);
   if(res == 200)
     {
      string json = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
      
      if(StringLen(json) > 5)
        {
         string id = ExtractJSONString(json, "\"id\":\"", "\"");
         
         if(id != "" && id != last_signal_id && last_signal_id != "")
           {
            string symbol = ExtractJSONString(json, "\"symbol\":\"", "\"");
            string order_type = ExtractJSONString(json, "\"order_type\":\"", "\"");
            
            Print("🔥 NEW SIGNAL DETECTED DARI SUPABASE! 🔥");
            Print("Symbol: ", symbol, " | Type: ", order_type);
            
            ExecuteTrade(symbol, order_type);
            last_signal_id = id;
           }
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
   // Pastikan symbol terpilih di Market Watch sebelum mengambil harga
   RefreshRates();
   
   double ask = MarketInfo(symbol, MODE_ASK);
   double bid = MarketInfo(symbol, MODE_BID);
   
   if(ask == 0 || bid == 0)
     {
      Print("Gagal mendapatkan harga untuk symbol ", symbol, ". Pastikan symbol tersedia di Market Watch.");
      return;
     }
   
   if(type == "BUY")
     {
      int ticket = OrderSend(symbol, OP_BUY, Risk_Lot_Size, ask, 3, 0, 0, "DFX Signal", 0, 0, clrGreen);
      if(ticket > 0) Print("✅ BUY EXECUTION COMPLETED: ", symbol);
      else Print("❌ BUY EXECUTION FAILED. Error: ", GetLastError());
     }
   else if(type == "SELL")
     {
      int ticket = OrderSend(symbol, OP_SELL, Risk_Lot_Size, bid, 3, 0, 0, "DFX Signal", 0, 0, clrRed);
      if(ticket > 0) Print("✅ SELL EXECUTION COMPLETED: ", symbol);
      else Print("❌ SELL EXECUTION FAILED. Error: ", GetLastError());
     }
  }
//+------------------------------------------------------------------+
