from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class AuditRequest(BaseModel):
    language: str = Field(..., description="Programming language of the code snippet")
    code: str = Field(..., description="Code content to audit")
    context: Optional[Dict[str, Any]] = Field(default_factory=dict)
    rules: Optional[List[str]] = Field(default_factory=list)
    severity: Optional[str] = Field(default="medium")


class Finding(BaseModel):
    rule: str
    severity: str
    line: Optional[int] = None
    message: str
    fix: Optional[str] = None


class AuditResponse(BaseModel):
    summary: str
    findings: List[Finding]
    raw: Optional[str] = None