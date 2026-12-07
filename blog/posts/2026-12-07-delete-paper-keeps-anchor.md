---
title: 论文可以删，锚点删不掉
date: 2026-12-07
tags: 评测, 工程化
summary: FrontierCS 2 删掉论文堵住了泄漏，但评分锚点只剩作者代码和那几个数，agent 会退化成读 repo 逆向工程，而不是做研究。
view: 删论文只切断了泄漏，锚点仍是作者代码，测出的是逆向工程能力而非科研能力。
source: https://bair.berkeley.edu/blog/2026/12/03/fcs2/
draft: false
---
## FrontierCS 2 把论文拿掉了

BAIR 这篇的标题很直白：Delete the Paper, Beat the Authors。评测里不给论文，只给 repo 和作者留下的结果，让 coding agent 去做 CS 研究任务，看能不能超过作者。我没看到公开的题目数量和跑分，不编数字，只谈这个设计本身。

删掉论文是在堵一条最明显的泄漏路径：摘要里的方法名、正文里的超参表，本身就是答案。这一步是对的。但它顺手把另一件事也换了——评分锚点。论文在的时候，锚点是「这套方法的外部描述」；论文不在的时候，锚点只剩作者那份实现和作者跑出来的那几个数。堵泄漏和换锚点是同一个动作的两面，前者是收益，后者是代价。

## 剩下的锚点会训练出什么

只拿到 repo 的 agent，最优策略不是提出新方法，是读代码：看目录结构猜模块职责，看 commit message 猜迭代顺序，看测试文件里的期望值，看 config 里的默认参数，然后照抄一遍，调参调到那个数之上。这在工程上叫逆向工程。

我自己踩过类似的坑。世界杯预测引擎做到第三版时，我一度只保留「每日最终预测」这一份产物给下游，回看时发现整条 pipeline 变成了对着历史命中率调参，四层约束里的第二层（方法论固化）被绕过去了。后来我把评分拆开：资料库是否锁死、方法论是否按序执行、输出契约是否满足，命中率单列。任何子项不达标，命中率再高也不算通过。锚点一换，行为立刻变了。FrontierCS 2 现在的锚点只有一个：作者的数。

## 一段能跑的判分脚本

下面这段我拿来当模板，纯标准库，直接跑。它算两件事：提交相对作者的增量、提交里命中论文原文的比例。

```python
import json
import re

N = 6


def ngrams(text, n=N):
    words = re.findall(r"[a-zA-Z][a-zA-Z0-9_\-]*", text.lower())
    return {" ".join(words[i:i + n]) for i in range(len(words) - n + 1)}


def leak_rate(submission_text, paper_text):
    paper = ngrams(paper_text)
    if not paper:
        return 0.0
    return len(paper & ngrams(submission_text)) / len(paper)


def compare(submission, author, direction, tol=0.01):
    keys = set(submission["metrics"]) & set(author["metrics"])
    if not keys:
        return {"error": "no shared metric names"}
    deltas = {}
    for k in sorted(keys):
        sign = 1 if direction.get(k, True) else -1
        deltas[k] = round((submission["metrics"][k] - author["metrics"][k]) * sign, 4)
    return {
        "deltas": deltas,
        "beat_author": all(v > tol for v in deltas.values()),
        "improved": all(v > 0 for v in deltas.values()),
    }


if __name__ == "__main__":
    paper = ("We propose a gated residual encoder with span level contrastive "
             "pretraining for dense retrieval and evaluate it on three open "
             "domain collections.")
    submission = {
        "metrics": {"ndcg10": 0.431, "latency_ms": 118.0},
        "notes": "reimplemented the gated residual encoder with span level "
                 "contrastive pretraining",
    }
    author = {"metrics": {"ndcg10": 0.412, "latency_ms": 130.0}}

    verdict = compare(submission, author,
                      direction={"ndcg10": True, "latency_ms": False})
    verdict["leak_rate"] = round(leak_rate(submission["notes"], paper), 4)
    verdict["contaminated"] = verdict["leak_rate"] > 0.15
    print(json.dumps(verdict, indent=2))
```

跑出来的结果是 `beat_author: true`、`leak_rate: 0.176`、`contaminated: true`。这个例子说明脚本本身有效，也说明它的边界：文本级比对只能抓到「原样搬运」。agent 读了 repo 反推出方法、再用自己的话重写一遍，这套检测一点都抓不到——而那恰恰是 FrontierCS 2 里最可能发生的事。

## 一种流行说法的问题

这两年常听到：「benchmark 越接近真实科研场景，就越能测出 agent 的研究能力」。我不认同这个推理。

真实感和可判定性是此消彼长的。真实科研的判据是同行几年后认不认，benchmark 必须在几小时内给一个数。你越把场景做真（删论文、开 repo、允许自由探索），最后那个标量承载的信息就越少，因为中间的判断全被压平了。FrontierCS 2 做了前半段，后半段还是「超过作者」这一个标量。

同期 harness 层面的进展也值得摆在一起看：MSRA 那个「一个 bash 跑赢官方 harness」、Milletcode 那种多 agent 调度平台。这类东西在 FrontierCS 2 上会先表现为「更会读 repo、更会试错」，分数会涨。但分数涨跟「更会做研究」是两件事，混着看就会得出错误结论。

## 对我的项目意味着什么

MoneyTrack 里 AI 记账那块，输出契约是金额、分类、时间、账户四个字段加一个置信度，确定性规则先跑，模型只补规则没覆盖的部分。这个设计的好处不是准，是可判：每条记账都能被回放检验。哪天我把检验简化成「用户手动改了几次」，就退回到 FrontierCS 2 那个问题上了。

人脸识别那套 Django + dlib 的项目里，99.38% 这个数字我每次都写清前提：固定阈值、固定测试集。换摄像头、换光照，同一个系统可能掉到八十多。单一指标当锚点就是这么脆。

## 我的判断可能错在哪

最强的反方是这样：如果 agent 在完全没有论文的情况下，只靠 repo 就逆推出方法，并在作者没见过的 held-out 设置上真的超过作者，那它确实完成了一件很难的事，而工业界要的正是这个——不是写 abstract，是读懂存量代码再往前推一步。按这个标准，我贬低的「逆向工程」恰恰是最值钱的能力。

第二个反驳更实际：删论文是眼下成本最低的隔离手段。我指出了它的问题，却没给出同等成本的替代。我说的「私有 held-out 判据」要作者额外维护一套不可见配置，多数 benchmark 做不起。

第三个：作者结果本身带噪声。用「打败作者」当阈值，如果作者只跑了一个 seed，评测就变成抽奖——那我的批评该落在统计功效上，而不是锚点类型上。

这三条我都认。但我还是觉得，「删论文」被当作解法传播是有害的：它让人以为泄漏堵住了，评测就干净了。
