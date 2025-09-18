// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

// 说明：为兼容 VSCode 运行时与类型差异，这里在函数内部按需动态加载 LangGraph
// 并对其类型使用 any，避免编译时的签名不匹配问题。

function runRegexScan(code: string) {
	const rules = [
		{ name: 'hardcoded-secret', severity: 'high', pattern: /(api[_-]?key|secret|token)\s*[:=]\s*['"]?[A-Za-z0-9\-_]{12,}/i },
		{ name: 'weak-crypto', severity: 'medium', pattern: /(md5|sha1)\s*\(/i },
		{ name: 'eval-exec', severity: 'high', pattern: /\b(eval|exec)\s*\(/ },
		{ name: 'insecure-tmp', severity: 'medium', pattern: /\/tmp\/\S+/ }
	];
	const findings: any[] = [];
	for (const r of rules) {
		const matches = code.matchAll(r.pattern as any);
		for (const m of matches as any) {
			const idx = (m.index as number) ?? 0;
			const line = code.slice(0, idx).split('\n').length;
			findings.push({ rule: r.name, severity: r.severity, line, message: `Matched pattern: ${r.pattern}` });
		}
	}
	return findings;
}

function toSarif(findings: any[]) {
	return {
		"$schema": "https://schemastore.azurewebsites.net/schemas/json/sarif-2.1.0.json",
		version: "2.1.0",
		runs: [
			{
				toolDriver: { name: 'DeepSec', version: '0.1.0' },
				results: findings.map((f) => ({
					ruleId: f.rule || 'unknown',
					level: String(f.severity || 'medium').toLowerCase(),
					message: { text: f.message || '' },
					locations: f.line ? [{ physicalLocation: { region: { startLine: f.line } } }] : []
				}))
			}
		]
	};
}

async function runGraphAudit(code: string, language: string, baseUrl: string, model: string, apiKey: string | undefined) {
	const { StateGraph, MemorySaver } = require('@langchain/langgraph') as any;
	const graph = new StateGraph({
		channels: {
			code: { value: (_: any, next: any) => next },
			language: { value: (_: any, next: any) => next },
			regexFindings: { value: (_: any, next: any) => next, default: () => [] },
			llmFindings: { value: (_: any, next: any) => next, default: () => [] }
		}
	})
		.addNode('llmAudit', async (state: any) => {
			if (!apiKey) return { llmFindings: [] };
			const systemPrompt = [
				'您是一名资深应用安全工程师，请分析以下代码的安全问题。',
				'只输出严格 JSON：{ "findings": [{"rule": string, "severity": "high|medium|low", "line": number?, "message": string, "fix": string?}] }'
			].join('\n');
			const user = [
				`Analyze the following code for security issues. Language: ${state.language}`,
				'Rules: ',
				'Severity: medium',
				'Code:\n',
				state.code
			].join('\n');
			const endpoint = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '') + '/chat/completions';
			const res = await fetch(endpoint as any, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
				},
				body: JSON.stringify({ model, temperature: 0, messages: [ { role: 'system', content: systemPrompt }, { role: 'user', content: user } ] })
			});
			if (!(res as any).ok) return { llmFindings: [] };
			const json: any = await (res as any).json().catch(() => ({}));
			let items: any[] = [];
			try {
				const content = String(json?.choices?.[0]?.message?.content || '');
				const parsed = JSON.parse(content);
				items = Array.isArray(parsed?.findings) ? parsed.findings : [];
			} catch {}
			return { llmFindings: items };
		})
		.addEdge('__start__', 'llmAudit')
		.addEdge('llmAudit', '__end__')
		.compile({ checkpointer: new MemorySaver() });

	const regexFindings = runRegexScan(code);
	const out = await graph.invoke({ code, language, regexFindings, llmFindings: [] });
	const all = ([] as any[]).concat(regexFindings, (out as any).llmFindings || []);
	const seen = new Set<string>();
	const merged: any[] = [];
	for (const f of all) {
		const k = `${f?.rule}|${f?.line}|${f?.message}`;
		if (seen.has(k)) continue; seen.add(k); merged.push(f);
	}
	const counts: any = { high: 0, medium: 0, low: 0 };
	for (const f of merged) { const s = String(f?.severity||'medium').toLowerCase(); counts[s] = (counts[s]||0) + 1; }
	const total = merged.length;
	const top = counts.high ? 'high' : (counts.medium ? 'medium' : 'low');
	const summary = `Findings: total=${total}, high=${counts.high||0}, medium=${counts.medium||0}, low=${counts.low||0} (top=${top}).`;
	return { summary, findings: merged };
}

function showMarkdownPanel(title: string, markdown: string) {
	const panel = vscode.window.createWebviewPanel('deepsecAudit', title, vscode.ViewColumn.Beside, { enableScripts: false });
	panel.webview.html = `<!DOCTYPE html><html><body><pre style=\"white-space:pre-wrap\">${markdown.replace(/</g, '&lt;')}</pre></body></html>`;
}

export function activate(context: vscode.ExtensionContext) {
	// 中文注释：审计当前文件命令
	const auditFile = vscode.commands.registerCommand('deepsec.auditFile', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const code = editor.document.getText(); const language = editor.document.languageId;
		const cfg = vscode.workspace.getConfiguration();
		const baseUrl = cfg.get<string>('DeepSec.llm.baseUrl') || 'https://api.openai.com/v1';
		const model = cfg.get<string>('DeepSec.llm.model') || 'gpt-4o-mini';
		const apiKey = await context.secrets.get('deepsec.apiKey');
		try {
			const result = await runGraphAudit(code, language, baseUrl, model, apiKey || '');
			const f = result.findings || [];
			const md = `Summary\n${result.summary}\n\nFindings\n${f.map((x:any)=>`- [${x.severity}] ${x.rule} (line ${x.line||'-'}): ${x.message}${x.fix?`\n  Fix: ${x.fix}`:''}`).join('\n')}`;
			showMarkdownPanel('DeepSec Audit', md);
		} catch (e:any) { vscode.window.showErrorMessage(e.message); }
	});

	// 中文注释：设置 API Key 命令
	const setApiKey = vscode.commands.registerCommand('deepsec.setApiKey', async () => {
		const current = await context.secrets.get('deepsec.apiKey');
		const input = await vscode.window.showInputBox({ title: '设置 LLM API Key', password: true, placeHolder: current ? '•••••• (已保存)' : '请输入 API Key' });
		if (typeof input === 'string') { await context.secrets.store('deepsec.apiKey', input); vscode.window.showInformationMessage('DeepSec API Key 已保存'); }
	});

	// 中文注释：导出 SARIF 命令
	const exportSarifCmd = vscode.commands.registerCommand('deepsec.exportSarif', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const code = editor.document.getText(); const language = editor.document.languageId;
		const cfg = vscode.workspace.getConfiguration();
		const baseUrl = cfg.get<string>('DeepSec.llm.baseUrl') || 'https://api.openai.com/v1';
		const model = cfg.get<string>('DeepSec.llm.model') || 'gpt-4o-mini';
		const apiKey = await context.secrets.get('deepsec.apiKey');
		const res = await runGraphAudit(code, language, baseUrl, model, apiKey || '');
		const uri = await vscode.window.showSaveDialog({ filters: { 'SARIF': ['sarif','json'] }, saveLabel: '导出 SARIF' });
		if (!uri) return;
		const sarif = JSON.stringify(toSarif(res.findings||[]), null, 2);
		await vscode.workspace.fs.writeFile(uri, Buffer.from(sarif, 'utf8'));
		vscode.window.showInformationMessage(`DeepSec: 已导出 SARIF 到 ${uri.fsPath}`);
	});

	// 中文注释：占位命令（审计前提示）
	const reviewFindings = vscode.commands.registerCommand('deepsec.reviewFindings', async () => {
		vscode.window.showInformationMessage('请先执行审计以生成结果');
	});

	// 中文注释：将选中内容替换为修复代码
	const applyFix = vscode.commands.registerCommand('deepsec.applyFix', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const selection = editor.selection; const input = await vscode.window.showInputBox({ title: '替换为修复片段（粘贴代码或描述）', value: '' });
		if (!input) return; await editor.edit((b) => { if (!selection.isEmpty) b.replace(selection, input); });
	});

	context.subscriptions.push(auditFile, setApiKey, exportSarifCmd, reviewFindings, applyFix);
}

export function deactivate() {}
