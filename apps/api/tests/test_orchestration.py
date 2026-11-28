from app.orchestration import _parse_plan


def test_parse_plan_limits_worker_count_and_rejects_unknown_roles():
    text = r'''```json
{"tasks":[
 {"role":"researcher","task":"Find the latest documentation","search_queries":["official docs"]},
 {"role":"analyst","task":"Compare the options"},
 {"role":"admin","task":"Do something not allowed"}
]}
```'''
    parsed = _parse_plan(text, "normal")
    assert len(parsed) == 2
    assert parsed[0]["role"] == "researcher"
    assert parsed[0]["search_queries"] == ["official docs"]


def test_invalid_plan_falls_back_to_empty_for_caller_fallback():
    assert _parse_plan("not json", "deep") == []
