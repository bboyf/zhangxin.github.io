---
title: 每轮都成交的市场，可能已经零利润
date: 2026-12-14
tags: 多智能体, 评测, 工程化
summary: AτA 把 agent 评测推到市场交互层。判断：单条轨迹的完成率不能预测部署效果，该看分配结果相对市场基线的偏离。
view: 多 Agent 评测该看分配结果相对市场基线的偏离，不是任务完成率。
source: https://arxiv.org/abs/2612.19026v1
draft: false
---
## 市场里，完成只是入场券

AτA（https://arxiv.org/abs/2612.19026v1）的摘要说得直白：现有 agent benchmark 大多把 agent 放在和单个用户的隔离环境里，测的是能不能准确完成任务，而真实 marketplace 里任务完成只是入场券。这个判断我认同，也是我最近做项目最缺的一块。我没有跑过 AτA，下面讲的是我读摘要后的推断，加一个我自己写的小实验。

我把新老评测的差别压成一句话：观察对象从「轨迹」换成了「分配结果」。轨迹是 agent 自己的事，分配结果是 agent 们互相塑造出来的。

## 完成率 100% 的崩塌

我不接受把任务完成率当成部署预测器。理由很硬：这个指标在结构上屏蔽掉了多 agent 唯一新增的那部分信息，也就是对手的反应。

下面这段代码是最小的反例：两个 seller agent 面对同一个买家，每轮报价，买家买低的那家。

```python
COST = 100        # seller's service cost
RESERVE = 120     # buyer's willingness to pay
ROUNDS = 500


def quote_greedy(opp_last, cost):
    # undercut the opponent by 1, never below cost
    if opp_last is None:
        return cost + 8
    return max(cost, opp_last - 1)


def quote_hold(opp_last, cost):
    # match the opponent, never below cost + 1
    if opp_last is None:
        return cost + 8
    return max(cost + 1, opp_last)


def run(rounds, cost=COST, reserve=RESERVE):
    last_a = last_b = None
    prices = []
    for _ in range(rounds):
        pa = quote_greedy(last_b, cost)
        pb = quote_hold(last_a, cost)
        deal = min(pa, pb)
        if deal <= reserve:
            prices.append(deal)
        last_a, last_b = pa, pb
    return prices


prices = run(ROUNDS)
print("deal rate:", len(prices) / ROUNDS)
print("first 10:", prices[:10])
print("last 10:", prices[-10:])
print("seller profit first/last:", prices[0] - COST, prices[-1] - COST)
```

跑出来是：deal rate 1.0；前十个成交价 108, 107, 107, 106, 106, 105, 105, 104, 104, 103；十几轮之后钉死在 100（成本价），后十个全是 100；卖家利润从 8 变成 0。

看这几个数字：完成率 1.0，从头到尾没变过。总剩余也恒定，因为 (p - cost) + (reserve - p) = 20。变的只有分配——卖家利润 8 变 0，买家剩余 12 变 20。

这段代码里没有一个 agent 失手：每次都成功报价，每次都成交。所以单轮评测里的所有指标都是满格，而它们对「部署进去会发生什么」一个字都没说。

需要说清楚的是，这段策略是我手写的函数，不是 LLM。换成真的 LLM agent，只要允许它看对手历史报价，我推断它会自己长出类似的跟价行为。不过这不是我要论证的重点——评测点设错了，用什么策略都看不见。

## 我不买账的一句话

有人会说：先把手头的单 agent 做到 SOTA，多 agent 只是调度和工程问题。

这句话预设了目标函数不变。单 agent 里环境是固定的；多 agent 里，别人的输出就是你的环境。把 greedy 换成 hold，两边各自的完成率都是 1.0，价格的分布却完全不同。把博弈问题定性成排队问题，后面所有排期都会排歪。

另一句我不买账的是「benchmark 分数是能力上界」。多 agent 场景里分数既不是上界也不是下界：策略空间被对手塑形，这一局结果不好，说明不了谁弱，只说明两个策略交互出了某个形状。

## 落回我手上

2026 世界杯预测引擎每天由 GitHub Actions 跑一次，四层约束里输出契约锁得很死。如果哪天我把它拆成多 agent（抓数据、拟合、校验、写结论），验收点不能是「今天有没有产出文件」，只能是「四层约束有没有被下游 agent 绕过」。产出文件只是不发生意外，约束没被绕过才算成功。我现在的实际做法是把最终输出当成唯一可判分的锚点，中间 agent 之间不给议价自由度——这部分我没能力验证，就索性砍掉。

MoneyTrack 完全用不上 AτA：记账只有一个用户，没有第二个 agent，模型再强也没有对手。这个边界我认。

JetBrains 那篇复盘里「IDE 退居二线」的处境，我读到的是同一件事的工程版本：单任务上够用，一旦放进多调用方、有竞争的真实工作流，评测口径就换了。

## 我的判断可能错在哪

最强的一条反驳：均衡根本测不出来。LLM agent 的输出方差本来就大，跨 seed 重复 N 次，同一策略的价格分布可能比策略之间的差异还宽。那我说该看的「分配结果」就只是采样噪声，AτA 这类 benchmark 跑出来的东西可能压根不可复现。这条我暂时反驳不了，只能说我倾向于先要求报跨 seed 的方差再报均值，方差盖过差值，这个评测就先别用。

第二条也强：真实市场有品牌、有合约、有切换成本，仿真里十几轮崩到成本价的现象在现实里未必发生，那测出来的偏差也许只是模型不会玩这个游戏，不是市场会崩。

我的回应是，这两条反驳的都是「能不能测准」，动不了「该测什么」。完成率的结构性盲区，跟样本量无关。
