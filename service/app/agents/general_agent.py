from typing import Dict, Any, Optional

from crewai import Agent, Task, Crew, LLM


def build_general_agent(llm_config: Dict[str, Any]) -> Agent:
    llm = LLM(
        model=llm_config.get("model", "gpt-4o-mini"),
        base_url=llm_config.get("base_url", "https://api.openai.com/v1"),
        api_key=llm_config.get("api_key", ""),
    )
    return Agent(
        role="Software Assistant",
        goal="Help developers understand, improve, and test code",
        backstory=(
            "You are a helpful senior engineer. Keep outputs concise and actionable. "
            "Return STRICT JSON for structured tasks."
        ),
        llm=llm,
        verbose=False,
    )


def run_general_with_llm(
    llm_config: Dict[str, Any],
    task: str,
    language: str,
    code: str,
    prompt: Optional[str] = None,
    history: Optional[Any] = None,
) -> str:
    agent = build_general_agent(llm_config)

    if task == "chat":
        expected = "Return STRICT JSON: {\\"answer\\": string}"
        desc = (
            "You are in a developer chat. Answer the user question concisely and helpfully. "
            + ("Prior messages: " + str(history) + "\n" if history else "")
            + ("Language: " + language + "\n" if language else "")
            + ("Code:\n" + code + "\n" if code else "")
            + ("User:\n" + (prompt or ""))
        )
    elif task == "explain":
        expected = "Return STRICT JSON: {\\"explanation\\": string}"
        desc = (
            "Explain the following code clearly for a developer. Language: "
            + language
            + "\nCode:\n" + code
        )
    elif task == "refactor":
        expected = "Return STRICT JSON: {\\"suggestions\\":[string]}"
        desc = (
            "Suggest concrete refactorings to improve readability, safety, and performance. "
            "Avoid trivial style nits. Provide actionable steps. Language: "
            + language
            + "\nCode:\n" + code
        )
    elif task == "tests":
        expected = "Return STRICT JSON: {\\"tests\\": string}  // Provide test code snippet"
        desc = (
            "Generate tests covering key paths and edge cases. Prefer lightweight frameworks. Language: "
            + language
            + "\nCode:\n" + code
        )
    else:
        expected = "Return STRICT JSON: {\\"message\\": string}"
        desc = "Echo unsupported task"

    t = Task(description=desc, expected_output=expected, agent=agent)
    crew = Crew(agents=[agent], tasks=[t], verbose=False)
    result = crew.kickoff()
    return str(result)