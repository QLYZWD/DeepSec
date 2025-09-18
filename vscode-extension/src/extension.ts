import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';

function expandWorkspacePath(p: string): string {
	const wf = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
	return p.replace('${workspaceFolder}', wf);
}

async function runCli(context: vscode.ExtensionContext, code: string, language: string, task: string = 'audit') {
	const cfg = vscode.workspace.getConfiguration();
	const pythonPath = cfg.get<string>('DeepSec.pythonPath') || cfg.get<string>('CodeShield.pythonPath') || 'python3';
	const cliPathRaw = cfg.get<string>('DeepSec.cliPath') || cfg.get<string>('CodeShield.cliPath') || '${workspaceFolder}/service/cli.py';
	const cliPath = expandWorkspacePath(cliPathRaw);
	const baseUrl = cfg.get<string>('DeepSec.llm.baseUrl') || cfg.get<string>('CodeShield.llm.baseUrl') || 'https://api.openai.com/v1';
	const model = cfg.get<string>('DeepSec.llm.model') || cfg.get<string>('CodeShield.llm.model') || 'gpt-4o-mini';

	const apiKey = (await context.secrets.get('deepsec.apiKey')) || (await context.secrets.get('codeshield.apiKey'));

	return new Promise<any>((resolve, reject) => {
		const p = cp.spawn(pythonPath, [cliPath], {
			cwd: path.dirname(cliPath),
			env: {
				...process.env,
				LLM_BASE_URL: baseUrl,
				LLM_MODEL: model,
				...(apiKey ? { LLM_API_KEY: apiKey } : {})
			}
		});

		let stdout = '';
		let stderr = '';
		p.stdout.on('data', d => { stdout += d.toString(); });
		p.stderr.on('data', d => { stderr += d.toString(); });
		p.on('error', err => reject(err));
		p.on('close', codeExit => {
			if (codeExit !== 0 && !stdout) {
				return reject(new Error(stderr || `CLI exited with code ${codeExit}`));
			}
			try {
				const json = JSON.parse(stdout.trim());
				resolve(json);
			} catch (e) {
				reject(new Error(`Failed to parse CLI output: ${e}\nOutput: ${stdout}\nError: ${stderr}`));
			}
		});

		const payload = { task, language, code };
		p.stdin.write(JSON.stringify(payload));
		p.stdin.end();
	});
}

function showMarkdownPanel(title: string, markdown: string) {
	const panel = vscode.window.createWebviewPanel(
		'deepsecAudit',
		title,
		vscode.ViewColumn.Beside,
		{ enableScripts: false }
	);
	panel.webview.html = `<!DOCTYPE html><html><body><pre style="white-space:pre-wrap">${markdown.replace(/</g, '&lt;')}</pre></body></html>`;
}

let lastFindings: any[] = [];

function toSarif(findings: any[]) {
	return {
		"$schema": "https://schemastore.azurewebsites.net/schemas/json/sarif-2.1.0.json",
		version: "2.1.0",
		runs: [
			{
				toolDriver: { name: "DeepSec", version: "0.1.0" },
				results: findings.map((f) => ({
					ruleId: f.rule || 'unknown',
					level: (f.severity||'medium').toLowerCase(),
					message: { text: f.message||'' },
					locations: f.line ? [{ physicalLocation: { region: { startLine: f.line } } }] : []
				}))
			}
		]
	};
}

export function activate(context: vscode.ExtensionContext) {
	const auditFile = vscode.commands.registerCommand('codeshield.auditFile', async () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor) return;
		const code = editor.document.getText();
		const language = editor.document.languageId;
		try {
			const result = await runCli(context, code, language, 'audit');
			const findings = (result.findings||[]) as any[];
			const counts = findings.reduce((acc, f:any) => { const s=(f.severity||'medium').toLowerCase(); acc[s]=(acc[s]||0)+1; return acc; }, {high:0,medium:0,low:0} as any);
			const total = findings.length;
			const localSummary = `Findings: total=${total}, high=${counts.high||0}, medium=${counts.medium||0}, low=${counts.low||0}.`;
			const md = `Summary\n${result.summary || localSummary}\n\nFindings\n${findings.map((f: any) => `- [${f.severity}] ${f.rule} (line ${f.line||'-'}): ${f.message}${f.fix?`\n  Fix: ${f.fix}`:''}`).join('\n')}`;
			lastFindings = findings;
			showMarkdownPanel('DeepSec Audit', md);
		} catch (err: any) {
			vscode.window.showErrorMessage(err.message);
		}
	});

	const auditSelection = vscode.commands.registerCommand('codeshield.auditSelection', async () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor) return;
		const selection = editor.selection;
		const code = editor.document.getText(selection.isEmpty ? undefined : selection);
		const language = editor.document.languageId;
		try {
			const result = await runCli(context, code, language, 'audit');
			const findings = (result.findings||[]) as any[];
			const counts = findings.reduce((acc, f:any) => { const s=(f.severity||'medium').toLowerCase(); acc[s]=(acc[s]||0)+1; return acc; }, {high:0,medium:0,low:0} as any);
			const total = findings.length;
			const localSummary = `Findings: total=${total}, high=${counts.high||0}, medium=${counts.medium||0}, low=${counts.low||0}.`;
			const md = `Summary\n${result.summary || localSummary}\n\nFindings\n${findings.map((f: any) => `- [${f.severity}] ${f.rule} (line ${f.line||'-'}): ${f.message}${f.fix?`\n  Fix: ${f.fix}`:''}`).join('\n')}`;
			lastFindings = findings;
			showMarkdownPanel('DeepSec Audit (Selection)', md);
		} catch (err: any) {
			vscode.window.showErrorMessage(err.message);
		}
	});

	const openSettings = vscode.commands.registerCommand('codeshield.openSettings', async () => {
		await vscode.commands.executeCommand('workbench.action.openSettings', 'DeepSec');
	});

	const setApiKey = vscode.commands.registerCommand('codeshield.setApiKey', async () => {
		const current = (await context.secrets.get('deepsec.apiKey')) || (await context.secrets.get('codeshield.apiKey'));
		const input = await vscode.window.showInputBox({
			title: 'Set LLM API Key',
			password: true,
			placeHolder: current ? '•••••• (stored)' : 'Enter API Key',
		});
		if (typeof input === 'string') {
			await context.secrets.store('codeshield.apiKey', input);
			await context.secrets.store('deepsec.apiKey', input);
			vscode.window.showInformationMessage('DeepSec API key saved to Secret Storage');
		}
	});

	const explain = vscode.commands.registerCommand('codeshield.explain', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const code = editor.document.getText(); const language = editor.document.languageId;
		try {
			const result = await runCli(context, code, language, 'explain');
			const data = result?.data || {};
			const md = `Explanation\n${data.explanation || '(no data)'}`;
			showMarkdownPanel('DeepSec Explain', md);
		} catch (err:any) { vscode.window.showErrorMessage(err.message); }
	});

	const refactor = vscode.commands.registerCommand('codeshield.refactorSuggestions', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const code = editor.document.getText(); const language = editor.document.languageId;
		try {
			const result = await runCli(context, code, language, 'refactor');
			const data = result?.data || {};
			const suggestions: string[] = data.suggestions || [];
			const md = `Refactor Suggestions\n${suggestions.map((s)=>`- ${s}`).join('\n') || '(no data)'}`;
			showMarkdownPanel('DeepSec Refactor', md);
		} catch (err:any) { vscode.window.showErrorMessage(err.message); }
	});

	const genTests = vscode.commands.registerCommand('codeshield.generateTests', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const code = editor.document.getText(); const language = editor.document.languageId;
		try {
			const result = await runCli(context, code, language, 'tests');
			const data = result?.data || {};
			const tests = data.tests || '';
			const md = `Tests\n${tests || '(no data)'}`;
			showMarkdownPanel('DeepSec Tests', md);
		} catch (err:any) { vscode.window.showErrorMessage(err.message); }
	});

	const auditWorkspaceChanges = vscode.commands.registerCommand('codeshield.auditWorkspaceChanges', async () => {
		const gitExt = vscode.extensions.getExtension('vscode.git');
		await gitExt?.activate();
		// @ts-ignore
		const api = gitExt?.exports?.getAPI?.(1);
		const repo = api?.repositories?.[0];
		if (!repo) { return vscode.window.showWarningMessage('No git repository found'); }
		const diff = await repo.diff(true);
		const language = 'mixed';
		try {
			const result = await runCli(context, diff, language, 'audit');
			const findings = (result.findings||[]) as any[];
			lastFindings = findings;
			const md = `Workspace Changes Audit\nFindings\n${findings.map((f: any) => `- [${f.severity}] ${f.rule} (line ${f.line||'-'}): ${f.message}${f.fix?`\n  Fix: ${f.fix}`:''}`).join('\n')}`;
			showMarkdownPanel('DeepSec Audit (Workspace Changes)', md);
		} catch (err:any) { vscode.window.showErrorMessage(err.message); }
	});

	const exportSarif = vscode.commands.registerCommand('codeshield.exportSarif', async () => {
		if (!lastFindings.length) { return vscode.window.showWarningMessage('No findings to export'); }
		const uri = await vscode.window.showSaveDialog({ filters: { 'SARIF': ['sarif','json'] }, saveLabel: 'Export SARIF' });
		if (!uri) return;
		const sarif = JSON.stringify(toSarif(lastFindings), null, 2);
		await vscode.workspace.fs.writeFile(uri, Buffer.from(sarif, 'utf8'));
		vscode.window.showInformationMessage(`DeepSec: Exported SARIF to ${uri.fsPath}`);
	});

	const reviewFindings = vscode.commands.registerCommand('codeshield.reviewFindings', async () => {
		if (!lastFindings.length) { return vscode.window.showWarningMessage('No findings to review'); }
		const pick = await vscode.window.showQuickPick(lastFindings.map((f, i)=>({ label: `[${f.severity}] ${f.rule}`, description: f.message, index: i })));
		if (!pick) return;
		const f = lastFindings[pick.index as number];
		const md = `Finding Detail\n- Rule: ${f.rule}\n- Severity: ${f.severity}\n- Line: ${f.line||'-'}\n- Message: ${f.message}\n${f.fix?`- Fix: ${f.fix}`:''}`;
		showMarkdownPanel('DeepSec Finding Detail', md);
	});

	const applyFix = vscode.commands.registerCommand('codeshield.applyFix', async () => {
		const editor = vscode.window.activeTextEditor; if (!editor) return;
		const selection = editor.selection;
		const selected = editor.document.getText(selection);
		const input = await vscode.window.showInputBox({ title: 'Fix to apply (paste snippet or description)', value: '' });
		if (!input) return;
		await editor.edit(editBuilder => {
			if (!selection.isEmpty) {
				editBuilder.replace(selection, input);
			}
		});
	});

	const chat = vscode.commands.registerCommand('codeshield.chat', async () => {
		const editor = vscode.window.activeTextEditor;
		const code = editor ? editor.document.getText() : '';
		const language = editor ? editor.document.languageId : '';
		const question = await vscode.window.showInputBox({ title: 'DeepSec Chat', placeHolder: 'Ask a question...' });
		if (!question) return;
		try {
			const result = await runCli(context, code, language, 'chat');
			const data = result?.data || {};
			const md = `Chat\nQ: ${question}\n\nA: ${data.answer || '(no data)'}`;
			showMarkdownPanel('DeepSec Chat', md);
		} catch (err:any) { vscode.window.showErrorMessage(err.message); }
	});

	context.subscriptions.push(auditFile, auditSelection, openSettings, setApiKey, explain, refactor, genTests, auditWorkspaceChanges, exportSarif, reviewFindings, applyFix, chat);
}

export function deactivate() {}
