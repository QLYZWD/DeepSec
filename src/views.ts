import * as vscode from 'vscode';

export class FindingsProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
	private _onDidChangeTreeData: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
	readonly onDidChangeTreeData: vscode.Event<void> = this._onDidChangeTreeData.event;
	private items: { label: string; description?: string; severity?: string }[] = [];

	refresh(items: { label: string; description?: string; severity?: string }[]) {
		this.items = items;
		this._onDidChangeTreeData.fire();
	}

	getTreeItem(element: vscode.TreeItem): vscode.TreeItem { return element; }
	getChildren(): Thenable<vscode.TreeItem[]> {
		if (!this.items.length) {
			return Promise.resolve([new vscode.TreeItem('暂无结果', vscode.TreeItemCollapsibleState.None)]);
		}
		return Promise.resolve(this.items.map(i => {
			const item = new vscode.TreeItem(i.label, vscode.TreeItemCollapsibleState.None);
			item.description = i.description || i.severity || '';
			return item;
		}));
	}
}

export class ChatProvider implements vscode.WebviewViewProvider {
	public static readonly viewType = 'deepsec.chatView';
	private view?: vscode.WebviewView;

	resolveWebviewView(webviewView: vscode.WebviewView): void {
		this.view = webviewView;
		webviewView.webview.options = { enableScripts: true };
		webviewView.webview.html = this.renderHtml();
	}

	private renderHtml(): string {
		return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><style>body{font-family:sans-serif;padding:8px} .header{display:flex;justify-content:space-between;align-items:center} textarea{width:100%;height:120px} .footer{margin-top:8px}</style></head>
<body>
	<div class="header"><h3>DeepSec Chat（占位）</h3><small>后续提供模型切换/仅本地规则开关</small></div>
	<textarea placeholder="在此输入问题（占位，不发送）"></textarea>
	<div class="footer">即将支持：对话历史、上下文插入、执行建议操作等</div>
</body>
</html>`;
	}
}
