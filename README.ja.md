# Waiting Queue（Orca 用）

[English](README.md) | **日本語**

[![version](https://img.shields.io/github/v/tag/brainy-software/orca-waiting-queue?label=version)](https://github.com/brainy-software/orca-waiting-queue/tags) [![license: MIT](https://img.shields.io/github/license/brainy-software/orca-waiting-queue)](LICENSE) [![stars](https://img.shields.io/github/stars/brainy-software/orca-waiting-queue)](https://github.com/brainy-software/orca-waiting-queue/stargazers) ![Orca 1.4.248 or later](https://img.shields.io/badge/Orca-1.4.248%2B-informational)

あなたの返事を**待っているエージェントのセッション**を、1か所で見られる Orca のプラグインです。

複数のプロジェクト・複数のマシンで、たくさんのエージェント（Claude Code・Codex など）のセッションを動かしていると、どのセッションが質問をしているのか、許可を待っているのかが分かりにくくなります。このプラグインは、それらをサイドバーのパネルに並べ、ステータスバーに件数を出します。

![待っているセッションが、古い順に並ぶパネル](assets/panel.png)

![ステータスバーの件数](assets/statusbar.png)

*画面は、架空のセッションの例です。*

- **サイドバーのパネル「Waiting」**: 待っているセッションを1行ずつ。プロジェクト名・セッション名・待っている時間・マシン名・質問の1行目（最大120文字）。
- **ステータスバーの件数**: 「Waiting 3」（日本語の Orca では「質問待ち 3」）。待っているものがあると、警告の表示になります。
- **別のマシンも**: ペアリングした Orca サーバー（`orca environment list` に出るもの）のセッションも、質問の1行目つきで集めます。
- セッションが作業に戻る・終わる・閉じられると、行は自動で消えます。
- **この Mac** の行を押すと、そのセッションへ移動します。別のマシンのセッションは、この画面からは開けません（Orca がこちらの画面を切り替えないため）。パネルが、サイドバーで開くセッションを案内します。
- 既定は英語。Orca の言語設定が日本語のときは日本語で表示します。

## 導入

```sh
orca plugin install brainy-software/orca-waiting-queue
```

最初に、Orca がプラグインの承認を求めます。このプラグインは `trusted-worker`（あなたのユーザーの権限で動く、独自の Node.js プロセス）として動きます。プラグイン自身はネットワークに接続しません（別のマシンの読み取りは、Orca 自身のそのサーバーへの接続を通ります）。実行するのは Orca 自身の CLI（`orca worktree ps`・`orca environment list`・`orca terminal list`・`orca terminal switch`）だけです。宣言する権限は `storage:own`（言語を覚えるため）の1つだけです。

Orca 1.4.248 以降が必要です。プラグインは Orca の CLI を `/Applications/Orca.app/Contents/Resources/bin/orca`（macOS）に探します。ほかの OS や、別の場所に Orca を入れている場合は、環境変数 `ORCA_CLI` に CLI のパスを指定してください。

## 仕組み

5秒おきに、この Mac と、ペアリングした各環境について `orca worktree ps --json` を実行し、状態が `waiting` か `blocked` のエージェントを一覧にします。一覧は毎回作り直します。あるマシンに接続できないときは、そのマシンの直前の行を残し、パネルにそう表示します。Orca の CLI が見つからないときは、環境変数 `ORCA_CLI` に場所を指定してください。

Orca の CLI の出力は、公開された仕様ではありません。Orca の更新で変わった場合、プラグインを更新するまで、そのマシンは「接続できません」と表示されます。

## 制限

- 質問が一覧に出るまで、最大で約5秒かかります。
- 別のマシンのセッションは、一覧に出ますが、この画面からは開けません。
- 許可の確認（質問ではなく）の表示は、「ツール名: 入力の先頭行」です。こちらは、あまり試していません。

## 開発

```sh
orca plugin test .
npx -y -p typescript tsc -p . --noEmit   # 先に `orca plugin types .`
```

## ライセンス

MIT。[LICENSE](LICENSE) を参照。English: [README.md](README.md)
