---
title: 索引很便宜，失败现场很贵
date: 2026-12-14
tags: 工程化, 工具调用
summary: JetBrains 的复盘说明符号索引在 Agent 时代贬值。Coding Agent 缺的是可复现的失败现场，不是更聪明的补全；附一个把失败压成 JSON 的脚本。
view: Coding Agent 的竞争力不在编辑器索引，而在能否拿到可复现的失败现场。
source: https://www.infoq.cn/article/RJ7irfhhxdy5PpNDCpQh?utm_source=rss&utm_medium=article
draft: false
---
## 索引卖的是人的时间，不是 Agent 的时间

JetBrains 这次复盘里最扎心的一句是：自家 Coding Agent 难敌 Claude Code，IDE 退居二线。我读下来觉得这不是产品能力的事，是计价单位错了。

IDE 的核心资产是索引和符号解析。它省的是人翻代码的时间。一个能力不错的大模型，读整仓的成本已经降下来了，它更缺的是运行时事实：这次构建挂在哪一行？依赖版本是谁锁的？那条 assert 失败时的输入是什么。这些事实不在符号表里，在裸进程、环境变量和 CI 日志里。

我的判断是：Coding Agent 的竞争点已经从「看得懂代码」移到「拿得到现场」。JetBrains 输在把 Agent 做成插件里的能力——更快的 Tab、更会补的 Copilot——而不是做成一个挂着 CI、能把失败切碎回传的东西。

## 「编辑器是 Agent 的天然入口」这句该拆了

这句话流行，直觉也顺：Agent 要写代码，写代码在编辑器里。但它是路径依赖，不是约束条件。

第一，Agent 的产出单位是一次可验证的改动，不是一次补全。补全的反馈循环是毫秒级，改动的反馈循环是秒到分钟级，跑的是测试、构建、类型检查。这套循环的宿主不可能是编辑器 UI，只能是能跑命令的地方。

第二，编辑器里「显示什么」是人做的判断。面板再精美，解决的也是人看着舒服。Agent 不需要看，它需要 exit code、traceback 和 diff 的文件列表。

第三，索引是有损压缩。它懂符号引用，不懂这次为什么失败。给 Agent 一份完美的跳转图，它照样得猜输入是什么。

那个从 Mac 刘海看「哪个 Agent 需要人」的小工具，正好从反面印证这一点：真正的缺口不是让 Agent 更好写，是让 Agent 卡住时把话说清楚。

## 把失败现场做成可复现的输入

我写了个脚本，把一次失败的验证命令压成 JSON 交给 Agent。原则是只给事实不给摘要，只给帧不给整段日志。

```python
#!/usr/bin/env python3
"""fail_brief.py: 把一次失败的验证命令压成一条可复现的简报。"""
import json
import re
import subprocess
import sys
from pathlib import Path

FRAME = re.compile(r'File "(?P<file>[^"]+)", line (?P<line>\d+), in (?P<func>\S+)')
TAIL_LINES = 40


def split_argv(argv: list[str]) -> tuple[list[str], list[str]]:
    if "--" not in argv:
        raise SystemExit("usage: fail_brief.py [--root DIR] -- <command...>")
    i = argv.index("--")
    return argv[:i], argv[i + 1:]


def changed_files(root: Path) -> list[str]:
    proc = subprocess.run(
        ["git", "-C", str(root), "diff", "--name-only", "HEAD"],
        capture_output=True, text=True,
    )
    if proc.returncode != 0:
        return []
    return [ln for ln in proc.stdout.splitlines() if ln.strip()]


def frames(text: str) -> list[dict]:
    seen: set[tuple[str, str]] = set()
    out: list[dict] = []
    for m in FRAME.finditer(text):
        key = (m["file"], m["line"])
        if key in seen:
            continue
        seen.add(key)
        out.append({"file": m["file"], "line": int(m["line"]), "func": m["func"]})
    return out


def main() -> int:
    head, cmd = split_argv(sys.argv[1:])
    root = Path(".")
    for i, arg in enumerate(head):
        if arg == "--root" and i + 1 < len(head):
            root = Path(head[i + 1])

    proc = subprocess.run(cmd, cwd=str(root), capture_output=True, text=True)
    combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
    brief = {
        "exit_code": proc.returncode,
        "command": cmd,
        "root": str(root.resolve()),
        "changed_files": changed_files(root),
        "frames": frames(combined),
        "tail": "\n".join(combined.splitlines()[-TAIL_LINES:]),
    }
    print(json.dumps(brief, ensure_ascii=False, indent=2))
    return 0 if proc.returncode == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
```

用法：

```bash
python fail_brief.py --root . -- python -m pytest tests/test_forecast.py -x
```

Agent 拿到的东西长这样（示意）：

```json
{
  "exit_code": 1,
  "changed_files": ["src/constraints.py"],
  "frames": [{"file": "src/constraints.py", "line": 42, "func": "check_output"}],
  "tail": "AssertionError: missing field 'model_version'"
}
```

这里有个刻意的取舍：tail 截到 40 行，帧去重。整段日志塞给模型很省事，但下一轮它就开始猜它没看见的部分。这个坑我在世界杯预测引擎那套四层约束里踩过——资料库锁死、方法论固化、输出契约——本质都是把模型要自己猜的空间压到最小。

## 对我手上这几个项目意味着什么

世界杯预测引擎跑在 GitHub Actions 上，每天更新数据，它天生没有 IDE，只有 exit code。我把每天的失败输出按上面这套结构存成 artifact，人看着清楚，也顺手能喂给 Agent。

HarmonyOS 的 MoneyTrack 是 ArkTS 分层加本地数据库，构建在 DevEco 里。IDE 的索引在这里确实好用，但那是给我写代码时用的，不是 Agent 替我把记账分类逻辑改对时用的。

所以我不打算把 Agent 的入口挂在编辑器上。我更愿意它是一个会跑命令、会回报失败的协作者，IDE 只是我偶尔瞄一眼的地方。

## 我的判断可能错在哪

最强的反方论点：运行时事实并不难拿，符号信息才难拿。CI 日志是明文，谁都能跑；但十万行仓库里「这个函数被谁调、改了它会影响哪几条路径」，只有长期维护项目模型的 IDE 给得准。Agent 读文件是线性的，读不出调用图，靠 grep 拼出来的只是近似。

这个反驳我承认一半：如果失败来自「改错地方」而不是「报错看不懂」，索引的价值会回来。假如 Claude Code 这类工具把 LSP 接得足够深，IDE 厂商卖的东西就从面板变成语言服务的 API，那我的判断也只对半截。
