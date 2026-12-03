# Building Reliable AI Agents — Production Engineering Playbook

> A model- and framework-agnostic engineering playbook for agent architecture, loops, graphs, memory, tools, guardrails, context governance, prompt-injection defense, reviews, and evaluations.
> Select concrete reasoning, fast, or local models (e.g., local `oMLX` for low-cost/private tasks, frontier reasoning models for complex synthesis) via SDK/router configuration rather than hardcoding model identifiers into prompts or architecture docs.

---

## 1. Core Idea

A reliable agent is not a large prompt. It is a software system built around a model.

Use the model for interpretation, reasoning, and decisions under uncertainty. Use ordinary code for exact calculations, mandatory checks, permissions, critical sequencing, and irreversible actions.

```text
Agent system = Model + Tools + State + Control flow + Guardrails + Evals
```

Practical rule:

```text
Deterministic work       → function or service
Routine / private work   → fast or local model (e.g., oMLX)
Ambiguous reasoning      → frontier reasoning model
Mandatory sequence       → workflow or graph
Iterative improvement    → bounded loop
Irreversible action      → validation + confirmation + audit
```

Do not ask a model to "be accurate" where accuracy can be guaranteed by code.

---

## 2. Choosing an Architecture

Start with the smallest design that can solve the problem. Add complexity only when there is a measurable reason.

| Architecture | Best fit | Main strength | Main risk |
| :--- | :--- | :--- | :--- |
| Single agent | Small task, few tools, adaptive action order | Simple and flexible | Loses control as complexity grows |
| Sequential workflow | Steps always run in a fixed order | Predictable | Inflexible |
| Parallel workflow | Independent subtasks | Lower latency | Higher cost and merge complexity |
| Agent team | Stable specialist responsibilities | Isolated instructions and context | Delegation and handoff failures |
| Graph workflow | Required steps, branches, approvals, pauses | Control and auditability | More engineering overhead |
| Dynamic graph | Workflow shape depends on input | Adaptive | Harder to test and constrain |

### Decision Tree

- Can one model with two to five narrow tools solve the task reliably?
  - Yes: start with one agent.
  - No: continue.
- Are there stable, independent areas of responsibility?
  - Yes: introduce specialist agents.
- Are there mandatory steps, financial actions, approvals, or policy requirements?
  - Yes: enforce them with a graph and deterministic nodes.
- Are some reads or research tasks independent?
  - Yes: run them in parallel and add a join/synthesis step.
- Must work repeat until it meets an objective standard?
  - Yes: use a bounded loop with an external evaluator.

### When Not to Use a Graph

Do not build a graph merely because a system is described as "agentic." A few functions and one agent are often faster, cheaper, and easier to maintain.

Use a graph when you need explicit control over:

- required steps;
- parallel execution;
- data dependencies;
- stopping points;
- human decisions;
- the path that produced a result.

---

## 3. Recommended Production Architecture

```text
User / Event
    │
    ▼
Input validation ──► Authentication / Authorization
    │
    ▼
Deterministic router
    │
    ├──► Simple response
    ├──► Single-agent loop
    ├──► Sequential workflow
    └──► Graph workflow
              │
              ├──► Data retrieval nodes (untrusted data tagged)
              ├──► Model-tiered reasoning nodes (fast/local → frontier)
              ├──► Deterministic policy nodes
              ├──► Tool/action nodes (MCP / strict schemas)
              ├──► Independent reviewer (fresh context)
              └──► Human approval (app-layer pause/resume)
    │
    ▼
Output validation ──► Audit log ──► Response
```

### Four Layers Around the Model

#### Layer 1: Learn

Give the agent only relevant, current context:

- a concise repository or domain map;
- the current plan and task state;
- relevant documents;
- skills loaded on demand;
- exact user facts and relevant semantic memories.

Do not place an entire handbook in the system prompt.

#### Layer 2: Guard

Wrap the model in deterministic controls:

- schema validation (native Structured Outputs / Function Calling + server-side validation);
- type checking and compilation;
- unit and integration tests;
- linters;
- secret scanning;
- SAST and dependency scanning;
- time, iteration, token, and cost budgets;
- tool and path allowlists;
- server-side authorization for every action;
- untrusted-input isolation and prompt-injection defenses;
- rate-limit backoff, model fallback, and circuit breakers.

#### Layer 3: Review

Separate generation from critique:

- run the reviewer in a fresh, independent context;
- compare results against requirements and a rubric;
- inspect screenshots or videos for UI work;
- review diffs, architecture, and scope for code changes;
- keep final approval with a human for critical operations.

#### Layer 4: Score

Evaluate the whole harness, not only the final answer:

- tool selection;
- tool arguments;
- action order;
- handoff quality;
- real-world outcome;
- cost and latency;
- consistency across repeated runs;
- regressions after changing the model, prompt, or tools.

### Prompt Injection & Untrusted Data Defense

Never rely on prompt wording alone to stop prompt injection. Enforce architectural boundaries:

- **Instruction/data separation**: treat all external web pages, emails, documents, database rows, and tool outputs as untrusted data, never as executable instructions.
- **Zero self-authorization**: never let the model decide its own permissions or fabricate eligibility; verify caller identity and authorization tokens server-side on every write tool.
- **Side-effect airlock**: require deterministic policy checks, strict parameter allowlists, and application-layer human confirmation before any external mutation or data egress triggered after reading untrusted content.
- **Least-privilege tool scoping**: expose only the minimum read/write tools required for the current workflow step.

---

## 4. Tool Design & Protocol Contracts

A tool is a contract between the model and the real world. Its public interface should be narrower than the underlying service. Prefer standardized protocols such as **MCP (Model Context Protocol)** for cross-client interoperability and clean capability discovery.

### A Good Tool Should Have

- one clear responsibility;
- a strict input schema (enforced via native Function Calling / MCP schema + server validation);
- a structured result (with size bounds so oversized payloads spill to disk/object storage);
- explicit error types (retryable vs terminal);
- least-privilege access;
- a timeout;
- idempotency where possible;
- a trace ID;
- a clear distinction between reads and side effects.

Example:

```json
{
  "name": "create_refund",
  "description": "Creates a refund only after eligibility has been verified",
  "input_schema": {
    "type": "object",
    "required": ["order_id", "amount", "eligibility_token", "idempotency_key"],
    "properties": {
      "order_id": {"type": "string"},
      "amount": {"type": "number", "minimum": 0},
      "eligibility_token": {"type": "string"},
      "idempotency_key": {"type": "string"}
    },
    "additionalProperties": false
  },
  "side_effect": true,
  "requires_confirmation": true
}
```

Avoid broad tools:

```python
manage_order(order_id, action, options)
```

Prefer narrow operations:

```python
get_order(order_id)
check_refund_eligibility(order_id)
preview_refund(order_id, amount)
create_refund(order_id, amount, eligibility_token, idempotency_key)
```

The model should not calculate exact refund amounts, verify its own permissions, or claim that an operation succeeded. Code must do that.

---

## 5. Graph Engineering

A graph describes relationships between units of work:

- **Node**: function, model call, agent, waiting state, or human action.
- **Edge**: transition condition and data contract.
- **State**: typed workflow state.

### Minimal Graph

```text
START
  │
  ▼
load_facts()          # code, no model
  │
  ▼
reason_with_model()   # model reasoning (tiered by complexity)
  │
  ▼
validate_output()     # code
  │
  ▼
END
```

### Fan-Out and Fan-In

```text
                 ┌──► get_order ─────┐
START ── fanout ─┼──► get_payment ───┼──► join ──► policy_check
                 └──► get_history ───┘
```

Independent reads run concurrently. The join waits for all required branches and combines their results into a typed object.

### Routing & Model Tiering

Use deterministic routing when the option set is closed and the signal is already present in structured data:

```python
def route(case):
    if case.missing_fields:
        return "request_information"
    if case.requires_exception:
        return "human_review"
    if case.eligible:
        return "execute_action"
    return "reject"
```

Use a model router only when the input is open-ended natural language and ordinary rules cannot classify it reliably. Validate the selected route against an allowlist afterward.

**Tiered model selection**: assign each node the cheapest model that passes its eval gate (e.g., deterministic code → local/fast model for classification/extraction → frontier reasoning model for ambiguous planning).

### Human in the Loop

The workflow must persist its state and resume after a human decision:

```text
proposed_action
    │
    ▼
risk_check ── high risk ──► WAITING_FOR_APPROVAL
    │                              │
    low risk                       ▼
    │                         resume(event)
    └──────────────► execute_action
```

Do not simulate waiting with a prompt instruction. Stop the workflow at the application layer.

---

## 6. Loop Engineering & Resilience

Loops work well for bounded, repetitive, verifiable tasks.

```text
Plan → Act → Observe → Check → Improve
                 ▲               │
                 └───────────────┘
```

Every loop needs:

- `max_iterations`;
- `max_duration`;
- `max_tokens` or `max_cost`;
- a measurable success condition;
- an action allowlist;
- a repeated-failure stop rule;
- human escalation after the budget is exhausted.

```python
def run_loop(task, budget, evaluator, model_client):
    state = create_state(task)

    for attempt in range(budget.max_iterations):
        if state.elapsed_seconds >= budget.max_duration:
            break
        proposal = model_client.act(state)  # with timeout, backoff, fallback
        action = validate_action(proposal.action)
        observation = execute(action)
        score = evaluator.evaluate(task, observation)
        state.record(proposal, observation, score)

        if score.passed:
            return success(state)
        if state.cost >= budget.max_cost:
            break
        if state.repeated_failure_count >= 2:
            break

    return escalate_to_human(state)
```

### Four Common Loop Failures

- **Runaway loops**: no stop rule, so tokens and money keep burning.
- **Unverified autonomy**: the agent grades its own work in a polluted context.
- **Uncheckable goals**: "make it better" has no measurable completion condition.
- **Excessive complexity**: one loop tries to produce a large, multi-part artifact.

Fix them by enforcing budgets, using an independent evaluator, defining objective criteria, and moving complex work into a graph with smaller loops inside individual nodes.

### Retries, Fallbacks & Circuit Breakers

- **Transient errors** (429 rate limits, 5xx, network timeouts): apply bounded exponential backoff with jitter; never retry non-idempotent side-effect tools without an `idempotency_key`.
- **Provider degradation**: configure fallback models (with compatible schema contracts) and circuit breakers to prevent cascading timeouts.
- **Semantic failure vs infrastructure failure**: track separately so transient network hiccups do not mask logic bugs, and logic failures do not spin endlessly.

---

## 7. Agent Teams and Handoffs

A specialist is justified when it has its own:

- instructions;
- tools;
- context;
- completion criteria;
- responsibility boundary.

```text
Coordinator
  ├── Shipping specialist
  ├── Billing specialist
  └── Policy specialist
```

All specialists may use the same underlying model. Their roles come from their instructions, tools, and context.

Do not use free-form summaries for handoffs when structured data is possible:

```json
{
  "task_id": "case-123",
  "from": "shipping_agent",
  "to": "billing_agent",
  "status": "completed",
  "facts": {
    "carrier_status": "lost",
    "tracking_id": "TRK-42"
  },
  "evidence": ["carrier-api:response-991"],
  "uncertainties": [],
  "requested_next_action": "check_refund_eligibility"
}
```

Evaluate two things:

- Was the task delegated to the correct specialist?
- Were the correct facts transferred without losing user updates?

---

## 8. Context, Skills & In-Session Compaction

Large system prompts become stale and displace useful context. Use progressive disclosure.

### Three Stages of Skill Loading

- **Discovery**: read only the skill name and short description.
- **Activation**: load the main `SKILL.md` when the task matches.
- **Execution**: load supporting scripts and references only when needed.

```text
skills/
  refund-processing/
    SKILL.md
    references/
      policy.md
      error-codes.md
    scripts/
      validate_refund.py
```

Skill metadata must explain precisely when the skill applies. Its instructions should define the process, constraints, validation steps, and stopping conditions.

Use a concise repository map instead of a full manual:

```markdown
# Repository map
- API: `src/api/`
- Domain rules: `src/domain/`
- Tool adapters: `src/tools/`
- Agent workflows: `src/agents/`
- Evals: `evals/`
- Commands: `docs/development.md`
Before editing, locate the nearest tests and read the relevant domain rule.
```

### In-Session Context Governance & Compaction

Long multi-turn runs degrade when raw logs and tool dumps pile up in the window:

- **Tool output bounds**: truncate oversized tool responses inline and spill full artifacts to a file/object reference so the model reads slices on demand.
- **Subagent isolation**: delegate broad file exploration, log triage, or multi-source research to a subagent that returns a compact, evidence-backed summary.
- **Milestone compaction**: after completing a phase, persist structured state (decisions, verified facts, open questions, modified paths) and compact stale turn history before starting the next phase.

---

## 9. Agent Memory

Do not put all memory into one vector store.

| Memory type | Example | Storage | Retrieval |
| :--- | :--- | :--- | :--- |
| Session state | current goal and tool results | runtime/session store | exact read |
| Structured facts | order, date, subscription | SQL/transactional DB | key-based query |
| Semantic understanding | stable preferences and patterns | vector store/memory bank | similarity search |
| Raw artifacts | audio, video, files | object storage | explicit reference |

### Writing Rules

- Write confirmed facts immediately.
- Create semantic memories only from sufficiently strong signals.
- Run semantic extraction outside the latency-critical path.
- Do not treat raw media as memory automatically.
- Store source, time, owner, confidence, and deletion policy.
- Let users inspect, correct, and delete their memories.

### Session Lifecycle

```text
Session start
  ├── Load exact facts from SQL
  ├── Retrieve relevant semantic memories
  └── Build bounded context

During session
  ├── Write confirmed facts synchronously
  └── Queue semantic extraction asynchronously

Session end
  ├── Extract durable understanding
  ├── Deduplicate / merge / expire
  └── Save provenance and confidence
```

Example semantic memory:

```json
{
  "memory_id": "mem-123",
  "user_id": "user-42",
  "statement": "Prefers concise technical answers",
  "confidence": 0.86,
  "source_session_ids": ["session-7", "session-12"],
  "created_at": "2026-01-10T08:00:00Z",
  "last_confirmed_at": "2026-01-18T11:30:00Z",
  "expires_at": null,
  "sensitivity": "low"
}
```

---

## 10. Evaluation Strategy

Evaluate agents on two levels:

- **Outcome**: is the final result correct?
- **Trajectory**: did the agent take the correct steps?

A convincing text response does not prove that the external action happened.

| Evaluation target | Method | Best use |
| :--- | :--- | :--- |
| Reference answer | exact or semantic comparator | stable tasks with known answers |
| Requirements | checker | tasks with multiple valid answers |
| Exact facts and rules | code | dates, limits, schemas, permissions |
| Meaning and quality | LLM judge | clarity, completeness, rubric compliance |

Prefer deterministic checks. Use a model judge only when the criterion genuinely requires interpretation.

### Eval Suite Coverage

Include:

- normal successful cases;
- boundary values;
- missing or conflicting data;
- unavailable tools / transient API failures;
- repeated side-effect requests;
- requirement changes in multi-turn conversations;
- prompt injection attempts (direct and indirect via tool data);
- incorrect handoffs;
- latency and budget overruns;
- user cancellation or refusal.

### Tool Evaluation

Verify:

- correct tool selection;
- exact arguments;
- required call order;
- absence of unnecessary calls;
- no duplicated side effects;
- agreement between the real tool result and the final response.

Use mocks or a sandbox for financial operations and external mutations.

### Test the Evaluator

Before trusting an evaluator, run it on labeled examples:

- known-good results pass;
- known-bad results fail;
- multiple valid solutions pass;
- incomplete answers are not silently completed by the evaluator;
- the rubric is applied consistently across different wording.

### Stability & Release Gate

One successful run does not establish reliability. Repeat critical cases and measure pass rate:

```yaml
release_gate:
  critical_cases_pass_rate: 100%
  overall_pass_rate: ">= 95%"
  side_effect_errors: 0
  p95_latency: "<= target"
  mean_cost: "<= budget"
```

---

## 11. CI/CD and Deterministic Gates

Run cheap objective checks before semantic review:

```text
format
→ lint
→ typecheck
→ unit tests
→ integration tests
→ secret scan
→ dependency scan
→ policy checks
→ agent evals
→ independent semantic review
→ human approval
→ deploy
```

### Prevent Gaming the Tests

- A new test must fail against the old implementation first.
- Existing tests require separate approval to change.
- Block unexpected `skip` tags, weakened assertions, and disabled linters.
- Block reductions in coverage or test count.
- Require lock files and scan new dependencies.
- Keep gate configuration outside the agent's write scope.
- Re-run tests to detect flakiness.

When a gate fails, return the raw diagnostic signal to the agent: rule ID, file, line, and assertion. Stop after a limited number of retries and escalate to a human.

---

## 12. Observability

Every run should produce a trace suitable for debugging and evaluation.

Minimum events:

```text
run_started
context_loaded
model_called
tool_requested
tool_validated
tool_completed
route_selected
approval_requested
approval_received
memory_written
evaluation_completed
run_completed / run_failed / run_escalated
```

Record:

- `run_id`, `trace_id`, and `user_id`;
- timestamp and latency;
- model, prompt, and tool versions;
- tool name and safely filtered arguments;
- token usage and cost;
- validation result;
- graph transition;
- stopping reason.

Never place secrets or unredacted sensitive data in logs.

---

## 13. Suggested Project Structure

```text
agent-system/
  app/
    api/
    models/
    agents/
      coordinator.py
      specialists/
    workflows/
      main_graph.py
      state.py
      routes.py
    tools/
      read/
      write/
      schemas/
    memory/
      session.py
      structured.py
      semantic.py
    policies/
    reviewers/
    observability/
  skills/
  prompts/
    system.md
    reviewer.md
  evals/
    cases/
    rubrics/
    metrics/
    regression/
  tests/
  docs/
    architecture.md
    repository-map.md
    operations.md
```

---

## 14–15. Runtime Prompt Templates

Kept separated from engineering rules to avoid instruction pollution in coding assistants. See [prompt-templates.md](./prompt-templates.md) for:

- Primary Reasoning Node Prompt + Native Structured Outputs schema;
- Independent Reviewer Prompt;
- Structured Multi-Agent Handoff JSON contract.

---

## 16. Implementation Roadmap

### Phase 1: Baseline
- one agent;
- two to five read-only tools;
- strict schemas;
- full tracing;
- step and cost limits;
- 20–30 evaluation cases.

### Phase 2: Safe Actions
- separate read and write tools;
- idempotency keys;
- policy checks;
- confirmation for side effects;
- audit log;
- mock tools for evaluations.

### Phase 3: Workflow
- typed state;
- deterministic policy nodes;
- routing;
- persistence and resume;
- human approval;
- parallel independent reads.

### Phase 4: Specialization
- agents split only along stable responsibility boundaries;
- structured handoffs;
- separate evaluations for specialists and coordinator;
- multi-agent cost controls.

### Phase 5: Memory
- session state;
- structured facts;
- semantic memory with provenance;
- asynchronous extraction;
- user controls for inspection and deletion.

### Phase 6: Production Hardening
- deterministic gates;
- independent reviewer;
- CI evaluations;
- canary rollout and rollback;
- quality, cost, and latency monitoring;
- regression cases from every incident.

---

## 17. Anti-Patterns

- One giant prompt instead of an architecture.
- A model with permission to perform any action.
- Unvalidated tool inputs or outputs.
- Treating untrusted external/tool content as trusted instructions.
- An agent grading its own work in the same context.
- Loops without iteration, time, and cost budgets.
- Goals expressed as "make it better."
- All memory stored in one vector database.
- Side effects without idempotency keys.
- Human approval implemented only as a prompt instruction.
- Treating one successful demo as proof of reliability.
- Letting the agent edit tests and gate configuration.
- Adding more agents as a default solution.
- Parallelizing dependent steps.
- Passing an entire chat instead of a structured handoff.
- Claiming success without evidence of the external effect.

---

## 18. Production Checklist

### Architecture
- [ ] Every model call has a clear reason to exist (and uses the lightest model tier that passes evals).
- [ ] Exact rules are implemented in code.
- [ ] Required sequencing is enforced by a workflow.
- [ ] Parallel operations are genuinely independent.
- [ ] Every agent has a clear responsibility boundary.

### Tools and Safety
- [ ] Tool inputs and outputs have strict schemas (MCP / native Function Calling).
- [ ] Read and write operations are separated.
- [ ] Side effects require confirmation and are idempotent.
- [ ] Authorization is enforced server-side.
- [ ] Untrusted external/tool data is isolated from system instructions.
- [ ] Secrets are unavailable to the model and absent from logs.
- [ ] The agent cannot modify its own gates.

### Loops and Resilience
- [ ] Iteration, time, token, and cost budgets exist.
- [ ] Success is objectively checkable.
- [ ] Repeated failures stop the loop.
- [ ] Rate-limit backoff, fallback routing, and circuit breakers exist.
- [ ] Human escalation is available.

### Context and Memory
- [ ] Session state, facts, semantic memory, and artifacts are separated.
- [ ] Oversized tool outputs are truncated/spilled and long sessions support compaction.
- [ ] Memories include provenance and confidence.
- [ ] Semantic extraction does not block the live path.
- [ ] TTL, correction, and deletion are supported.

### Evaluations
- [ ] Both outcome and trajectory are tested.
- [ ] Tool choice, arguments, and ordering are covered.
- [ ] Multi-turn, prompt-injection, and handoff cases exist.
- [ ] Evaluators are tested on labeled examples.
- [ ] Critical cases are repeated.
- [ ] Regressions block release.

### Observability
- [ ] Every run has a trace.
- [ ] Model, prompt, and tool versions are recorded.
- [ ] Pass rate, p95 latency, and cost are monitored.
- [ ] Incidents become regression cases.

---

## 19. Compact Operating Formula

```text
Start with one agent.
Give it narrow tools.
Move exact rules into code.
Put mandatory steps in a graph.
Run independent steps in parallel.
Bound every loop with a budget and a measurable goal.
Separate generation from critique.
Store facts exactly and understanding semantically.
Evaluate both the outcome and the path.
Do not release without deterministic gates and regression evals.
```

---

## 20. Original Sources Synthesized

Synthesized and enhanced from eight engineering talks on production AI agents:

- [Graph Engineering with ADK](https://youtu.be/Mzr7byMFy_4)
- [Why everyone is talking about graphs in AI (and when to skip them)](https://youtu.be/2sS9XS-Fw90)
- [4 ways loop engineering fails (and how to fix them)](https://youtu.be/ruNekO9De8E)
- [Building a custom evaluation for your agent](https://youtu.be/GatM9XV0gOw)
- [3 ways to design your agentic system](https://youtu.be/czosBPhFnDI)
- [AI Agent Memory Architecture](https://youtu.be/8C4bh59FtsI)
- [How Google engineers build AI agents in production](https://youtu.be/BKVDdL1InsA)
- [AI agent design patterns](https://youtu.be/GDm_uH6VxPY)
