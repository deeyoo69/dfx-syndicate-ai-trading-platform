from __future__ import annotations

from typing import Any

OPPOSITE_SIDE = {
    "BUY": "SELL",
    "SELL": "BUY",
    "YES": "NO",
    "NO": "YES",
}

def normalize_symbol(symbol: str) -> str:
    value = str(symbol or "").upper().replace("/", "")
    for suffix in (".M", ".S", ".F", ".PRO", ".ECN", ".CASH"):
        if value.endswith(suffix):
            value = value[: -len(suffix)]
            break
    if value.endswith("I"):
        value = value[:-1]
    if value in {"US100", "NAS100", "USTEC"}:
        return "NAS100"
    return value

def normalize_side(side: str) -> str:
    return str(side or "").upper().strip()

def check_directional_conflict(
    *,
    symbol: str,
    side: str,
    confluence_score: int | None,
    open_positions: list[dict[str, Any]],
    strategy: str | None = None,
    magic_number: int | None = None,
) -> dict[str, Any]:
    normalized_symbol = normalize_symbol(symbol)
    normalized_side = normalize_side(side)
    opposite_side = OPPOSITE_SIDE.get(normalized_side)

    if not opposite_side:
        return {
            "allowed": False,
            "priority": "invalid_side",
            "reason": f"Directional guard blocked unsupported side: {side}.",
        }

    same_symbol_positions = []
    for position in open_positions:
        pos_sym = normalize_symbol(str(position.get("symbol", "")))
        if pos_sym != normalized_symbol:
            continue
        
        # If strategy and magic_number are provided, filter strictly by symbol + strategy + magic_number
        if strategy is not None and magic_number is not None:
            pos_strat = str(position.get("strategy") or "").lower().strip()
            pos_magic = position.get("magic") or position.get("magic_number")
            try:
                pos_magic_int = int(pos_magic) if pos_magic is not None else None
            except (ValueError, TypeError):
                pos_magic_int = None
                
            if pos_strat != strategy.lower().strip() or pos_magic_int != int(magic_number):
                continue
        elif strategy is not None:
            pos_strat = str(position.get("strategy") or "").lower().strip()
            if pos_strat != strategy.lower().strip():
                continue
                
        same_symbol_positions.append(position)

    if not same_symbol_positions:
        return {
            "allowed": True,
            "priority": "no_existing_symbol_exposure",
            "reason": "No active same-symbol exposure.",
        }

    # If strategy and magic_number were matched, any existing trade on it blocks any new trade!
    if strategy is not None and magic_number is not None:
        # Get the first position that matched
        pos = same_symbol_positions[0]
        existing_side = normalize_side(pos.get("bias") or pos.get("side"))
        if existing_side == opposite_side:
            return {
                "allowed": False,
                "priority": "opposite_direction_hedge_blocked",
                "reason": f"Opposite-direction hedge blocked: incoming {normalized_symbol} {normalized_side} conflicts with open {existing_side}.",
            }
        else:
            return {
                "allowed": False,
                "priority": "duplicate_signal_blocked",
                "reason": f"Duplicate active trade blocked: {normalized_symbol} {strategy} (magic {magic_number}) already has open {existing_side} position.",
            }

    # Fallback to symbol-only checking for legacy compatibility
    opposite_positions = [
        position
        for position in same_symbol_positions
        if normalize_side(position.get("bias") or position.get("side")) == opposite_side
    ]
    if not opposite_positions:
        return {
            "allowed": True,
            "priority": "same_direction_stack",
            "reason": f"Same-direction {normalized_symbol} exposure only; stacking is allowed.",
        }

    try:
        incoming_score = int(confluence_score or 0)
    except (TypeError, ValueError):
        incoming_score = 0

    def _get_pos_score(p):
        try:
            return int(p.get("confluence_score") or p.get("confluence") or p.get("score") or 0)
        except (TypeError, ValueError):
            return 0

    strongest_opposite = max(opposite_positions, key=_get_pos_score)
    strongest_score = _get_pos_score(strongest_opposite)
    pos_strat = str(strongest_opposite.get("strategy") or "unknown").upper()
    pos_side = normalize_side(strongest_opposite.get("bias") or strongest_opposite.get("side"))
    ticket = strongest_opposite.get("ticket") or strongest_opposite.get("external_id")
    ticket_part = f" ticket {ticket}" if ticket else ""
    strongest_label = f"{pos_strat} {pos_side} {strongest_score}/125{ticket_part}"

    if incoming_score > strongest_score:
        return {
            "allowed": False,
            "priority": "incoming_higher_requires_manual_review",
            "reason": (
                f"Manual review required: incoming {normalized_symbol} {normalized_side} "
                f"{incoming_score}/125 is stronger than open {strongest_label}. "
                "Hedging is blocked; existing exposure must be closed or protected first."
            ),
        }

    return {
        "allowed": False,
        "priority": "existing_higher_or_equal",
        "reason": (
            f"Skipped: incoming {normalized_symbol} {normalized_side} {incoming_score}/125 "
            f"conflicts with stronger/equal open {strongest_label}."
        ),
    }
