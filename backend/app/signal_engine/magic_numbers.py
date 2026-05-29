from __future__ import annotations

def resolve_strategy_magic(symbol: str, strategy: str) -> int:
    sym = str(symbol or "").upper().replace("/", "")
    strat = str(strategy or "intraday").lower().strip()
    if "XAU" in sym:
        return {"scalping": 110101, "intraday": 110102, "swing": 110103}.get(strat, 110102)
    elif "BTC" in sym:
        return {"scalping": 120101, "intraday": 120102, "swing": 120103}.get(strat, 120102)
    else:
        return {"scalping": 123401, "intraday": 123402, "swing": 123403}.get(strat, 123402)

def resolve_strategy_from_magic(symbol: str, magic_number: int) -> str:
    magic = int(magic_number)
    if magic in {110101, 120101, 123401}:
        return "scalping"
    elif magic in {110103, 120103, 123403}:
        return "swing"
    else:
        return "intraday"
