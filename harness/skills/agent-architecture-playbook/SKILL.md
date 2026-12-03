---
name: agent-architecture-playbook
description: AI Agent 生产级系统架构与工程实践手册（模型无关版）：覆盖架构选型、Graph/Workflow 编排、有界循环、窄工具与 MCP 契约、多 Agent 结构化交接、四层记忆、Prompt Injection 防护、上下文压缩、Outcome+Trajectory 评测与 CI 门禁。
---

# AI Agent Architecture Playbook · 生产级 Agent 系统工程指南

> 核心原则：**可靠的 Agent 不是一段巨型 Prompt，而是围绕模型构建的软件系统。**
> `Agent system = Model + Tools + State + Control flow + Guardrails + Evals`

## 职责边界速查

```text
Deterministic work       → 普通代码 / 函数 / 服务（绝不让模型“尽量算准”）
Ambiguous reasoning      → 按节点复杂度分层选模型（轻量/本机 oMLX → 高阶推理模型）
Mandatory sequence       → Workflow / Graph（强制顺序、分支、持久化审批）
Iterative improvement    → Bounded Loop（预算上限 + 客观评测 + 连续失败熔断）
Irreversible action      → Schema 校验 + 服务端鉴权 + 幂等键 + 应用层人工确认 + 审计日志
```

## 1. 架构选型决策树（最小复杂度优先）

按顺序自上而下判断，只有在存在**可度量理由**时才增加复杂度：

1. **单模型 + 2~5 个窄工具**能否稳定完成任务？→ 能：从 **Single Agent** 起步。
2. 是否存在稳定、独立的领域职责边界？→ 是：拆分为 **Agent Team**（独立指令/工具/上下文 + 结构化 JSON 交接）。
3. 是否包含必经步骤、资金/写操作、合规策略或人工审批？→ 是：升级为 **Graph Workflow**，用确定性节点强制门禁，应用层持久化挂起/恢复。
4. 是否存在互不依赖的只读检索/调研任务？→ 是：**Fan-out 并行** + **Join 汇总**节点。
5. 是否需反复迭代直到满足客观验收标准？→ 是：在节点内使用 **Bounded Loop** + 独立外部评测器。

> **何时不要用 Graph**：不要仅仅为了“显得像 Agentic”而引入图编排；几个函数加一个单 Agent 往往更快、更便宜、更易维护。

## 2. 四层防护与现代补充防线

- **Layer 1 · Learn（按需上下文）**：只注入精简 Repo Map、当前任务态、按需 Skill、精确事实与相关语义记忆；单会话内对大工具返回做截断落盘、阶段性摘要压缩与子 Agent 隔离。
- **Layer 2 · Guard（确定性护栏）**：Schema/类型校验、单测/Lint、密钥与依赖扫描、工具与路径白名单、服务端鉴权、时间/步数/Token/费用预算、**Prompt Injection 不可信数据隔离**，以及 API 限流退避与模型降级熔断。
- **Layer 3 · Review（独立上下文评审）**：生成与批评解耦，在全新独立上下文中对照验收标准审校 Diff/产物/截图，关键写操作保留人工最终审批。
- **Layer 4 · Score（全链路评测）**：同时评测 **Outcome（最终结果）** 与 **Trajectory（工具选择、参数、顺序、交接、无重复副作用）**；关键用例重复跑通并通过 Release Gate 后再发布。

## 3. 按需加载完整参考文档（Progressive Disclosure）

根据当前任务场景按需读取对应参考文件，避免一次性灌入无关章节：

- **完整 20 节架构与工程手册**（架构图、工具/MCP 契约、图/循环代码范式、四层记忆、评测矩阵、CI 防作弊门禁、可观测性、项目目录结构、6 阶段路线图、15 条反模式与生产 Checklist）：
  读取 [references/playbook.md](./references/playbook.md)
- **目标 Agent 应用的运行时 Prompt 与契约模板**（主推理节点、独立 Reviewer、多 Agent 结构化交接与语义记忆 Schema，含原生 Structured Outputs / Function Calling 建议）：
  读取 [references/prompt-templates.md](./references/prompt-templates.md)

## 4. 十句浓缩操作口诀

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
