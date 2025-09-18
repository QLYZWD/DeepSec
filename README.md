### DeepSec: VSCode 代码审计 Agent（CrewAI 本地）

- **执行方式**：纯本地。Python CLI（CrewAI）通过 VSCode 扩展以子进程调用。
- **客户端**：VSCode 扩展，支持审计当前文件/选区，面板展示结果。

#### 快速开始
1) 安装 Python 依赖
```bash
cd service
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

2) 启动 VSCode 扩展
```bash
cd vscode-extension
npm install
npm run watch
# F5 启动 Extension Development Host
```

3) 在 VSCode 中配置
- 命令面板运行：`DeepSec: Set LLM API Key`
- 设置：`DeepSec.pythonPath`、`DeepSec.cliPath`、`DeepSec.llm.baseUrl`、`DeepSec.llm.model`

#### API 示例
```bash
curl -X POST http://localhost:8000/audit \
  -H 'Content-Type: application/json' \
  -d '{"language":"python","code":"import hashlib\nprint(hashlib.md5(b\"x\").hexdigest())"}'
```

#### 注意
- 未配置 `LLM_API_KEY` 时，服务端仅执行正则初筛。
- 建议将你的模型服务暴露为 OpenAI 兼容 API（自定义 baseUrl、apiKey、model）。
