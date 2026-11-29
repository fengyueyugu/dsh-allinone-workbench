---
name: workbench-dispatch
description: 多订阅 AI 反浪费调度与本地 oMLX 协同工作流：结合配额雷达紧迫度评分，选择最优官方 CLI/ACP 或本地 Qwen3.8 模型执行任务。
---

# Workbench Dispatch · 多订阅防浪费与混合算力协同

在个人开发工作台（DeepSeek Harness / AionUi）中启动中大型任务前，优先按以下策略调度算力：

1. **先查配额雷达（消灭 Token 浪费）**
   - 调用 `workbench-hub` MCP 的 `quota_radar` 工具，或查看本地工作台 `http://127.0.0.1:4310`；
   - 依据紧迫度公式 $\text{Urgency} = \frac{\text{剩余配额\%}}{\max(\text{剩余窗口占比},\ 0.05)}$：
     - `Urgency > 1.3`（余量多且快清零）：优先将该订阅用于当前主任务或异步清库任务（文档/单测/代码审计）；
     - `Urgency < 0.3`（即将撞限流）：主动切换余量充裕平台或本地 `oMLX`。
2. **按场景专长匹配最佳 Agent**
   - **长上下文调研 / 报告**：Gemini / DeepSeek；
   - **Spec 规范驱动开发**：AWS Kiro (`kiro-cli`)；
   - **严谨算法 / 重构 / 单测**：Codex / Claude Code；
   - **中文办公协同 / 汇报**：Tencent WorkBuddy (`codebuddy`)；
   - **无人值守云端异步迁移**：Devin；
   - **涉密代码 / 高频样板 / Diff 语义初审**：本机 `oMLX`（`http://127.0.0.1:8001/v1`，`Qwen3.8-27B-oQ6` / `Inkling-2-Mini-oQ4e-mtp`）。
3. **合规红线**
   - 订阅平台一律经由官方 CLI / ACP 通道（如 `delegate_external_agent` 工具或 AionUi ACP 切换），严禁 OAuth 反代。
