#!/usr/bin/env python3
import sys
import os
import json
from typing import Any, Dict, List

# Reuse app modules
from app.tools.regex_rules import run_regex_scan
from app.agents.audit_agent import run_audit_with_llm


def load_input(stdin_fallback: bool = True) -> Dict[str, Any]:
    # Read JSON from stdin
    data = sys.stdin.read() if stdin_fallback else ""
    if not data:
        print(json.dumps({"error": "No input provided"}))
        sys.exit(1)
    try:
        payload = json.loads(data)
    except Exception as e:
        print(json.dumps({"error": f"Invalid JSON input: {e}"}))
        sys.exit(1)
    return payload


def main():
    payload = load_input()

    task = payload.get("task", "audit")
    language = payload.get("language", "")
    code = payload.get("code", "")
    rules = payload.get("rules") or []
    severity = payload.get("severity", "medium")

    # LLM config from env (preferred) or payload override
    llm_base_url = os.environ.get("LLM_BASE_URL", payload.get("llm_base_url", "https://api.openai.com/v1"))
    llm_api_key = os.environ.get("LLM_API_KEY", payload.get("llm_api_key", ""))
    llm_model = os.environ.get("LLM_MODEL", payload.get("llm_model", "gpt-4o-mini"))

    if task != "audit":
        # Generic tasks use general agent
        from app.agents.general_agent import run_general_with_llm
        llm_raw = None
        if llm_api_key:
            llm_config = {"model": llm_model, "base_url": llm_base_url, "api_key": llm_api_key}
            try:
                llm_raw = run_general_with_llm(llm_config, task, language, code)
            except Exception:
                llm_raw = None
        parsed = None
        if isinstance(llm_raw, str):
            try:
                parsed = json.loads(llm_raw)
            except Exception:
                parsed = None
        print(json.dumps({"task": task, "data": parsed, "raw": llm_raw}, ensure_ascii=False))
        return

    # audit task
    regex_findings: List[Dict[str, Any]] = run_regex_scan(code)

    llm_raw = None
    llm_findings: List[Dict[str, Any]] = []

    if llm_api_key:
        llm_config = {"model": llm_model, "base_url": llm_base_url, "api_key": llm_api_key}
        prompt = (
            "Analyze the following code for security issues. Language: "
            + language
            + "\nRules: "
            + ",".join(rules)
            + "\nSeverity: "
            + severity
            + "\nCode:\n" + code
        )
        try:
            llm_raw = run_audit_with_llm(llm_config, prompt)
            try:
                data = json.loads(llm_raw)
                items = data.get("findings", [])
                if isinstance(items, list):
                    llm_findings.extend(items)
            except Exception:
                pass
        except Exception:
            pass

    # Merge & dedup findings deterministically
    def key(f: Dict[str, Any]):
        return (f.get("rule"), f.get("line"), f.get("message"))

    merged = []
    seen = set()
    for f in regex_findings + llm_findings:
        k = key(f)
        if k in seen:
            continue
        seen.add(k)
        merged.append(f)

    # Compute deterministic summary/stats locally
    counts = {"high": 0, "medium": 0, "low": 0}
    for f in merged:
        s = str(f.get("severity", "medium")).lower()
        if s in counts:
            counts[s] += 1
        else:
            counts["medium"] += 1
    total = len(merged)
    top = "high" if counts["high"] else ("medium" if counts["medium"] else "low")
    summary = f"Findings: total={total}, high={counts['high']}, medium={counts['medium']}, low={counts['low']} (top={top})."

    result = {
        "task": task,
        "summary": summary,
        "findings": merged,
        "raw": llm_raw,
    }

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
