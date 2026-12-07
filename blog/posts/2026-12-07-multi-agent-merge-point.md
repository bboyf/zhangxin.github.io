---
title: 合流口没定，多 Agent 只是并行加班
date: 2026-12-07
tags: 多智能体, 工程化, 工具调用
summary: 多个 coding agent 共享工作台，收益不来自并发调度，而来自写隔离与合流顺序。没有合流规则，并行只是把 debug 成本乘 N。
view: 多 Agent 编程平台的收益来自合流规则，不是调度并发；共享可写目录是负资产。
source: https://www.infoq.cn/article/Lo0V8Aefb8ofVGeE6lrZ?utm_source=rss&utm_medium=article
draft: false
---
## 一个工作台里塞三个 agent，最先崩的是 git

InfoQ 这篇讲 Milletcode，把多个 AI 编程 agent 装进同一个工作台调度。我读完的第一反应不是「终于有平台了」，而是：这东西的难点不在编排界面，在你把三个 agent 指向同一个 repo 之后，`git status` 会变成什么样。

我自己的项目里有过一个很具体的对照。世界杯预测引擎那套四层约束（资料库锁死 / 方法论固化 / 输出契约 / 动态更新）是单 agent 的产物，但它跑在 GitHub Actions 上，每天自动更新数据、重算、提交。我试过让两个 agent 同时改它：一个改 `data/` 下的抓取脚本，一个改 `engine/` 下的权重逻辑。文件上完全不重叠，结果还是撞了——它们都改了 `requirements.txt`，还都跑了同一条 pytest，第二个跑的时候把第一个生成的中间文件覆盖了。

这不是模型能力问题，是共享可变状态的问题。

## 我要反驳的那个说法

流行说法大概是这样：「多 Agent 编程的关键是让 agent 之间互相 review、互相讨论，通过协作涌现出更好的方案。」不少工作台的产品文案也往这个方向写，把「agent 之间能对话」当核心卖点。

我的反驳是：写代码这件事上，agent 之间的通信带宽低得可怜，而冲突成本高得离谱。两个 agent 来回讨论三轮，交换的信息量大概相当于一段两百行的 diff；但同一次讨论里它们对同一个文件的两次写入，需要人来判断保留哪一份。收益和成本差一个数量级。

更实际的一点：互相 review 要成立，前提是 review 的一方有一份稳定的、可独立读取的产物。如果两个 agent 共享可写目录，那个「产物」随时在变，review 的结论就没有锚点。所以我见过的多 agent 增益，绝大多数来自任务切分的正交性，而不是来自对话次数。

## 隔离粒度是 commit，不是目录

我现在的做法是：每个 agent 一个独立 git worktree，各自一条分支，各自一个可写范围，只允许改自己 scope 里的路径，越界直接打回。合流在主仓库单线程排队做。

```python
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path


def git(repo, *args, check=True):
    p = subprocess.run(["git", "-C", str(repo), *args],
                       capture_output=True, text=True)
    if check and p.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {p.stderr.strip()}")
    return p.stdout.strip()


@dataclass
class Task:
    name: str
    scope: tuple
    branch: str = ""
    worktree: Path = None


class Workbench:
    """每个 agent 一条 worktree + 一条分支，合流在 base 上单线程排队。"""

    def __init__(self, repo, base="main"):
        self.repo = Path(repo).resolve()
        self.base = base
        self.root = Path(tempfile.mkdtemp(prefix="wb-"))
        self.pending = []

    def spawn(self, task):
        task.branch = f"agent/{task.name}"
        task.worktree = self.root / task.name
        git(self.repo, "worktree", "add", "-b", task.branch,
            str(task.worktree), self.base)
        return task.worktree

    def collect(self, task, message):
        wt = task.worktree
        git(wt, "add", "-A")
        if not git(wt, "status", "--porcelain"):
            return "empty"
        changed = git(wt, "diff", "--cached", "--name-only").splitlines()
        outside = [f for f in changed
                   if not any(f.startswith(s) for s in task.scope)]
        if outside:
            git(wt, "reset")
            raise ValueError(f"{task.name} 越界改动: {outside}")
        git(wt, "-c", "user.name=agent", "-c", "user.email=agent@local",
            "commit", "-m", message)
        self.pending.append(task)
        return "staged"

    def merge_all(self):
        report = []
        for task in list(self.pending):
            r = subprocess.run(["git", "-C", str(task.worktree), "rebase", self.base],
                               capture_output=True, text=True)
            if r.returncode != 0:
                subprocess.run(["git", "-C", str(task.worktree), "rebase", "--abort"],
                               capture_output=True, text=True)
                report.append((task.name, "conflict"))
                continue
            git(self.repo, "checkout", self.base)
            git(self.repo, "merge", "--ff-only", task.branch)
            self.pending.remove(task)
            report.append((task.name, "merged"))
        return report

    def close(self, task):
        git(self.repo, "worktree", "remove", "--force", str(task.worktree), check=False)
        git(self.repo, "branch", "-D", task.branch, check=False)


if __name__ == "__main__":
    wb = Workbench(".")
    a = wb.spawn(Task("fetch", scope=("data/", "requirements.txt")))
    b = wb.spawn(Task("engine", scope=("engine/",)))
    # 两个 agent 分别在 a、b 目录里干活，彼此看不见对方的写入
    wb.collect(a, "feat: 抓取脚本加超时重试")
    wb.collect(b, "feat: 权重按时间衰减")
    for name, status in wb.merge_all():
        print(f"{name}: {status}")
```

两个细节值得说。`scope` 检查放在 `git add` 之后、`commit` 之前，越界就 reset，坏改动进不了分支。合流阶段的 rebase 在各自 worktree 里做，主仓库只负责 `merge --ff-only`——不是快进就说明有人绕过了队列，直接失败比自动 merge 安全。

## 合流顺序必须是单线程的

调度器可以并发，合流不能。我的队列是 FIFO：第一个任务 rebase 失败就被退回，第二个任务继续基于原 base 前进。这里有个取舍，FIFO 会让卡住的任务一直卡住，后面的任务可能反复冲突。我选它是因为可解释——出问题时我能指着队列说「它排第三，前面两个合完了才轮到它」。

这和 MoneyTrack 那边的经验一致。ArkTS + ArkUI 的四层解耦架构里，AI 智能记账模块要动数据层和 UI 层，我让 agent 一次只动一层，改完跑一遍本地数据库的迁移测试再进下一层。不是慢工出细活，是一旦两层同时动，出错时我分不清是 schema 变了还是渲染绑定错了。

## 对我的项目意味着什么

Milletcode 这类平台对我有用的地方，不是「能同时开几个 agent」，是它把 agent 的产出变成了工作台里可比较、可回退的对象。如果它内部没做写隔离，我宁可在外面用 worktree 自己搭一层，成本也就上面那几十行。

人脸识别监控那套 Django + dlib 系统同理：我从不让 agent 同时改推理逻辑和摄像头权限自检，因为后者的 bug 表现是「画面黑屏」，前者是「框错位」，两个一起出现时日志里全是噪音。DjangoFilm 那边也一样，Spark 协同过滤和 Redis 缓存层的改动，串行做比并行省时间。

## 我的判断可能错在哪

反方最强的论点是：真实项目里任务切分往往不正交，硬切反而制造假边界。一个重构要改接口定义、调用方、测试，三处必须一起改才编译得过。这种情况下 worktree 隔离会退化成三次 rebase 冲突，比单 agent 串行还慢。

这个反驳我认。我的回应是：那就别并行，重构类任务本来就该单线程。多 Agent 的适用边界是「可切分且切分后各自可验证」，不是「所有任务」。如果 Milletcode 的实践里真有大量非正交任务跑得很好，说明它解决的问题和我说的问题不是同一个。我没有实测过它的实现，以上只是从工程角度推的。
