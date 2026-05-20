import { useEffect, useRef } from "react";

type TradingViewWidgetProps = {
  symbol: string;
  interval: "5" | "15";
};

export default function TradingViewWidget({ symbol, interval }: TradingViewWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    let disposed = false;
    let loaded = false;
    let script: HTMLScriptElement | null = null;

    const mountTimer = window.setTimeout(() => {
      if (disposed) {
        return;
      }

      container.querySelectorAll("script[data-tradingview-widget-script='true']").forEach((node) => node.remove());

      const widgetRoot = container.querySelector(".tradingview-widget-container__widget");
      if (widgetRoot) {
        widgetRoot.innerHTML = "";
      }

      script = document.createElement("script");
      script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
      script.type = "text/javascript";
      script.async = true;
      script.dataset.tradingviewWidgetScript = "true";
      script.onload = () => {
        loaded = true;
        if (disposed) {
          script?.remove();
        }
      };
      script.text = JSON.stringify({
        autosize: true,
        symbol,
        interval,
        timezone: "Etc/UTC",
        theme: "dark",
        style: "1",
        locale: "id",
        withdateranges: true,
        hide_side_toolbar: false,
        allow_symbol_change: false,
        save_image: false,
        studies: ["Volume@tv-basicstudies", "MASimple@tv-basicstudies"],
        backgroundColor: "rgba(8, 11, 23, 1)",
        gridColor: "rgba(148, 163, 184, 0.08)",
        watchlist: ["OANDA:XAUUSD", "BITSTAMP:BTCUSD", "CAPITALCOM:US100"],
        support_host: "https://www.tradingview.com"
      });

      container.appendChild(script);
    }, 0);

    return () => {
      disposed = true;
      window.clearTimeout(mountTimer);
      if (loaded) {
        script?.remove();
      }
      const cleanupRoot = container.querySelector(".tradingview-widget-container__widget");
      if (cleanupRoot) {
        cleanupRoot.innerHTML = "";
      }
    };
  }, [symbol, interval]);

  return (
    <div className="relative h-[440px] overflow-hidden rounded-[28px] border border-white/10 bg-[#080b17] shadow-[0_20px_90px_rgba(15,23,42,0.55)]">
      <div ref={containerRef} className="tradingview-widget-container h-full w-full">
        <div className="tradingview-widget-container__widget h-full w-full" />
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-white/10 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/50 px-4 py-3 text-[11px] uppercase tracking-[0.22em] text-slate-400">
        <span>TradingView live embed</span>
        <span>
          Symbol {symbol} • TF {interval === "15" ? "M15" : "M5"}
        </span>
      </div>
    </div>
  );
}
