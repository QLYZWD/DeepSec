from typing import Dict, Any

from crewai import Agent, Task, Crew, LLM

SYSTEM_PROMPT = (
    "You are a senior application security engineer. Analyze the provided code for security issues. "
    "Identify vulnerabilities, insecure patterns, secrets exposure, and configuration risks. "
    "OUTPUT STRICT JSON ONLY with the following shape: {\n"
    "  \"findings\": [\n"
    "    {\"rule\": string, \"severity\": one of [high, medium, low], \"line\": integer?, \"message\": string, \"fix\": string?}\n"
    "  ]\n"
    "}\n"
    "Do not include any prose, markdown, or a summary."
)


def build_audit_agent(llm_config: Dict[str, Any]) -> Agent:
    llm = LLM(
        model=llm_config.get("model", "gpt-4o-mini"),
        base_url=llm_config.get("base_url", "https://api.openai.com/v1"),
        api_key=llm_config.get("api_key", ""),
    )
    return Agent(
        role="Security Auditor",
        goal="Audit code for security issues and propose fixes",
        backstory=SYSTEM_PROMPT,
        llm=llm,
        verbose=False,
    )


def run_audit_with_llm(llm_config: Dict[str, Any], prompt: str) -> str:
    agent = build_audit_agent(llm_config)
    task = Task(
        description=prompt,
        expected_output=(
            "Return STRICT JSON like: {\"findings\":[{\"rule\":\"...\",\"severity\":\"high|medium|low\",\"line\":12,\"message\":\"...\",\"fix\":\"...\"}]}"
        ),
        agent=agent,
    )
    crew = Crew(agents=[agent], tasks=[task], verbose=False)
    result = crew.kickoff()
    return str(result)