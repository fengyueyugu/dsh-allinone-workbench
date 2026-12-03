## 4. 渐进式规范路由（Progressive Disclosure）

为避免全局上下文膨胀，重型文档与专项工作流规范按需加载，仅在命中下列场景时读取对应文件或 Skill：

- **编写/更新开发计划（`docs/plan/*`）**：先读取 `~/.harness/references/dev-plan-standard.md` 并严格执行（顶部进度总表、AI 工时估算、状态 4 枚举、Mermaid DAG、零歧义步骤与完成同步交接）。
- **编写/更新建议、审计或设计评审报告（`docs/advices/*`）**：先读取 `~/.harness/references/advice-report-standard.md` 并严格执行（单文件离线 HTML 零外链、0→N 固定骨架、内联 SVG、源码行号证据与闭合自检）。
- **专项工作流**：产品调研优先调用 `product-research` Skill；产品设计与原型优先调用 `product-design` Skill；架构/流程/时序图优先调用 `archify` Skill；AI Agent 系统架构、工作流、记忆与评测设计与评审优先调用 `agent-architecture-playbook` Skill。
