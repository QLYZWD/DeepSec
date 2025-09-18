# DeepSec（LangChain.js + LangGraph.js）

一个使用 VSCode 官方脚手架初始化、以 TypeScript 开发的安全审计与编码助手扩展。核心能力采用原生 `fetch` + 最小 LangGraph 流水线（可选对接 OpenAI 兼容接口），无需 Python 服务。

## 功能
- 审计当前文件的潜在安全问题（本地正则启发式 + 可选 LLM 分析）
- 导出 SARIF 报告
- 在 VSCode Secret Storage 中安全保存 API Key
- 代码选择区域一键替换修复片段

## 环境要求
- VSCode ≥ 1.104
- Node.js ≥ 18
- 可选：OpenAI 兼容 Base URL 与 API Key（若仅使用本地正则，可不配置）

## 快速开始
1) 安装依赖
```bash
npm install
```
2) 编译
```bash
npm run compile
```
3) 在 VSCode 中 F5 启动调试，会打开新的窗口加载本扩展。

## 配置项
- `DeepSec.llm.baseUrl`：OpenAI 兼容接口 Base URL（默认 `https://api.openai.com/v1`）
- `DeepSec.llm.model`：模型名称（默认 `gpt-4o-mini`）

在命令面板执行 “DeepSec: Set LLM API Key” 以保存密钥。

## 常用命令
- `DeepSec: Audit Current File`：审计当前文件
- `DeepSec: Export SARIF`：导出 SARIF
- `DeepSec: Set LLM API Key`：设置密钥
- `DeepSec: Apply Suggested Fix (Selection)`：将选中区域替换为修复片段

## 代码结构
- `src/extension.ts`：扩展入口，包含最小 LangGraph 流水线与命令注册
- 产物输出目录：`out/`

## 打包发布
```bash
npm run vscode:prepublish
npx @vscode/vsce package
```

## 许可证
MIT
