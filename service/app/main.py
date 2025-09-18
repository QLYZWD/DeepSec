import json
import logging
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from .models import AuditRequest, AuditResponse, Finding
from .config import settings
from .tools.regex_rules import run_regex_scan
from .agents.audit_agent import run_audit_with_llm

app = FastAPI(title="DeepSec Audit Service", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

logger = logging.getLogger("deepsec")
logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/audit", response_model=AuditResponse)
async def audit(request: AuditRequest):
    if not settings.llm_api_key:
        logger.warning("LLM_API_KEY not set, running regex-only scan")

    regex_findings = run_regex_scan(request.code)

    llm_summary = ""
    llm_raw = None
    if settings.llm_api_key:
        llm_config = {
            "model": settings.llm_model,
            "base_url": settings.llm_base_url,
            "api_key": settings.llm_api_key,
        }
        prompt = (
            "Audit the following code. Language: "
            + request.language
            + "\nRules: "
            + ",".join(request.rules or [])
            + "\nSeverity: "
            + (request.severity or "medium")
            + "\nCode:\n" + request.code
        )
        llm_raw = run_audit_with_llm(llm_config, prompt)
        # Try parse JSON from llm_raw if present
        try:
            data = json.loads(llm_raw)
            llm_summary = data.get("summary", "")
            for f in data.get("findings", []):
                regex_findings.append(f)
        except Exception:
            llm_summary = "Model response could not be parsed. See raw."

    # Normalize findings
    findings = [
        Finding(
            rule=f.get("rule", "regex"),
            severity=f.get("severity", "medium"),
            line=f.get("line"),
            message=f.get("message", ""),
            fix=f.get("fix"),
        )
        for f in regex_findings
    ]

    summary = llm_summary or (
        "Regex scan completed. Configure LLM to enable deeper analysis."
    )

    return AuditResponse(summary=summary, findings=findings, raw=llm_raw)
