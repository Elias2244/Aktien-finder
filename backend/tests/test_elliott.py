from app.analysis.elliott import analyze_elliott
from app.analysis.pivots import SwingPoint


def _swing(index, price, kind):
    return SwingPoint(index=index, price=price, kind=kind)


def _valid_impulse():
    """Ein regelkonformer Aufwärts-Impuls (1-5)."""
    return [
        _swing(0, 100.0, "low"),   # Start
        _swing(10, 130.0, "high"),  # Welle 1
        _swing(20, 115.0, "low"),   # Welle 2 (über Start)
        _swing(30, 180.0, "high"),  # Welle 3 (längste)
        _swing(40, 155.0, "low"),   # Welle 4 (über Welle-1-Hoch=130)
        _swing(50, 200.0, "high"),  # Welle 5
    ]


def test_valid_impulse_no_violations():
    res = analyze_elliott(_valid_impulse())
    assert res.rule_violations == []
    assert res.confidence >= 0.9
    assert res.pattern is not None and "Impuls" in res.pattern
    labels = [w.label for w in res.waves]
    assert labels[:6] == ["0", "1", "2", "3", "4", "5"]


def test_wave4_overlap_violation():
    pivots = _valid_impulse()
    # Welle 4 unter das Hoch von Welle 1 (130) drücken -> Overlap-Verstoß.
    pivots[4] = _swing(40, 120.0, "low")
    res = analyze_elliott(pivots)
    assert any("Welle 4" in v for v in res.rule_violations)
    assert res.confidence < 0.9


def test_wave2_retrace_violation():
    pivots = _valid_impulse()
    # Welle 2 unter den Start (100) -> Verstoß gegen Regel 1.
    pivots[2] = _swing(20, 95.0, "low")
    res = analyze_elliott(pivots)
    assert any("Welle 2" in v for v in res.rule_violations)


def test_too_few_pivots():
    res = analyze_elliott([_swing(0, 100.0, "low"), _swing(5, 110.0, "high")])
    assert res.confidence == 0.0
    assert "Zu wenige" in res.description
