import re
from typing import List, Tuple, Optional

Rule = Tuple[str, str, str]  # (rule_name, severity, pattern)

DEFAULT_RULES: List[Rule] = [
    ("hardcoded-secret", "high", r"(?i)(api[_-]?key|secret|token)\s*[:=]\s*['\"]?[A-Za-z0-9\-_]{12,}")
    ,
    ("weak-crypto", "medium", r"(?i)(md5|sha1)\s*\(")
    ,
    ("eval-exec", "high", r"\b(eval|exec)\s*\(")
    ,
    ("insecure-tmp", "medium", r"/tmp/[^\s]+")
]


def run_regex_scan(code: str, custom_rules: Optional[List[Rule]] = None):
    rules = custom_rules or DEFAULT_RULES
    findings = []
    for name, severity, pattern in rules:
        for match in re.finditer(pattern, code):
            line = code[: match.start()].count("\n") + 1
            findings.append(
                {
                    "rule": name,
                    "severity": severity,
                    "line": line,
                    "message": f"Matched pattern: {pattern}",
                }
            )
    return findings