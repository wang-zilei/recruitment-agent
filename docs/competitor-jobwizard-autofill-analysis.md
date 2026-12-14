# JobWizard v1.1.62 表单自动填充实现拆解

> **行号说明**：扩展内所有 JS 均为单行/无换行压缩（`wc -l` 返回 0）。本文行号全部指向 prettier 格式化副本：
> `~/Documents/ChatGPT/jobwizard-1.1.62-formatted/`（31 个文件，1.4 MB）。
> `bundle.js`（6.9 MB）未整体格式化，引用格式为 `bundle.js @字节偏移`。
> 原始路径：`~/Library/Application Support/Google/Chrome/Default/Extensions/kbhgdbfkbgkokgkkdhnnlmkhnokjmfib/1.1.62_0/`

---

## 0. 全局架构速览

它不是一个「填表脚本」，而是**四层所有权模型**：

| 层 | 职责 | 代表文件 |
|---|---|---|
| 发现层 | 枚举控件 → 结构签名 → 变更分类 | `formCollectionLifecycle.js`、`bundle.js _jwFormStructureControls` |
| 归属层 | 「这个 label / 这个弹层 / 这个选项属于哪个控件」 | `choiceOwnershipResolver.js`(3027行)、`ownedChoiceOptions.js`、`requirednessResolver.js` |
| 决策层 | 答案 → 选项的唯一裁决 | `choiceResolution.js`、`typeaheadFill.js`、`choiceController.js` |
| 落地层 | 写值 + 回读 + 幂等 | `nativeSelectCommit.js`、`genericAriaChoice.js`、`workdayNativeTransactions.js` |

贯穿全栈的三条硬规则：

1. **一切都是 owner + generation**：每个操作携带 `(answerId, surfaceId, documentEpoch, controlKey, controlGeneration)`，任何一步校验失败即整体作废（`fieldObservation.js:19-33`）。
2. **写完必须回读**，且回读要「稳定两拍」才算成功（`nativeSelectCommit.js:105-139`）。
3. **不确定就失败**：`ambiguous` / `fail_closed` / `page_rejected` 是常态返回值，不是异常。

---

## 1. 表单字段识别完整链路

### 1.1 枚举：一条选择器 + 三道过滤

入口 `bundle.js @3558493 _jwFormStructureControls(root)`：

```js
function _jwFormStructureControls(n){
  let e='input,select,textarea,[role="combobox"],[role="radio"],[role="checkbox"],button[aria-haspopup],button[aria-pressed"]',
  ...
  i=r?window.JW_JobContentScope.queryAll(n,e):Array.from(n?.querySelectorAll?.(e)||[]),
  ...
  l,c=i.filter(t=>{
    if(r)for(let e=t;e&&e!==n;e=e.parentElement||e.getRootNode?.()?.host)
      if(e.matches?.('[data-jw-owned],[role="listbox"],[role="option"]'))return!1;   // ① 排除自己开的弹层
    return !o?.resolveAuxiliaryChoiceControl?.(t)                                    // ② 排除附属控件
      && !_jwIsOwnedAriaChoicePopupControl(t,s)
      && _jwIsQuestionVisible(t,{context:a})                                        // ③ 可见性 + 蜜罐
  });
```

三道过滤里最值得注意的是**蜜罐检测**（`choiceOwnershipResolver.js:203-240`）——它把「别填我」当成一等公民：

```js
function s(r){
  let n=/leave.*(this|blank|empty)|do\s*not\s*(fill|complete)|bot.*(trap|detect)|honey\s*pot|robots?\s*only|this\s*input\s*is\s*for\s*robots/i;
  if(n.test(r.getAttribute("placeholder")||"")||n.test(r.getAttribute("aria-label")||""))return!1;
  var e=(r.textContent||"").trim();
  if(e.length<100&&n.test(e))return!1;
  if(r.id){ e=r.ownerDocument.querySelector(`label[for="${h(r.id)}"]`); if(e&&n.test(e.textContent||""))return!1; }
  for(let e=r.parentElement,t=0;e&&t<2;e=e.parentElement,t+=1)
    if(Array.from(e.querySelectorAll("label, span")).some(e=>n.test(e.textContent||"")))return!1;
  var e=r.getBoundingClientRect(), ... return 0<e.width&&0<e.height&&-500<=e.top+t&&...;  // 视口外 500px 判死
}
```

### 1.2 结构签名：把「页面长什么样」压成一个字符串

`formCollectionLifecycle.js:83-158 g(controls)` —— 每个控件取 13 维特征（含 label 文本、aria-labelledby 解析结果、**最多 8 层祖先的 legend/heading/aria-label/aria-required**、select 全部 option 的 value/label/disabled/hidden/placeholder）：

```js
var u = "SELECT"===t.tagName
  ? Array.from(t.options||[]).map(e=>[e.value, f(e.label||e.textContent), !!e.disabled, !!e.hidden,
      e.getAttribute?.("aria-disabled")||"", e.getAttribute?.("data-placeholder")||"",
      !!e.parentElement?.disabled, !!e.parentElement?.hidden])
  : [],
  s = t.matches?.('button[role="combobox"]')
    ? t.ownerDocument?.defaultView?.JobWizardChoiceOwnership?.resolveAriaSelectBinding?.(t) : null;
return [d?0:p(t), t.tagName, e("type"), e("name"), e("required"), e("aria-required"),
        !!t.disabled, e("aria-label"), r, o, i, u, s?.inventoryRevision||""];
```

注意 `p(t)` 是 **WeakMap 节点身份 ID**，`d=true` 时强制写 0 —— 即「物理签名」和「语义签名」分开：前者认节点身份（用于判断控件被 remount），后者只看内容（用于判断表单是否真的变了）。这个区分在 `classify()`（`:414-455`）里被用来三分：

```js
n={ kind: r?"application":s?"inventory":"quiet",
    reason: r?"application_unread":s?"inventory_changed":c?"controls_remounted":n,
    rebind: c, action: r||s?"collect":c?"rebind":"observe", collect: r||s||c, ... }
```

**应用变了 / 清单变了 / 控件换节点了 / 什么都没变** —— 四种情况走四条不同路径（重采 / 重采 / 只重绑 DOM 引用不重扫 / 只观察）。这是它能扛住 SPA 反复重渲染而不重复填充的关键。

### 1.3 语义判定：label 优先级

它有**两套**label 逻辑，优先级完全不同。

**（a）通用文本控件** —— `bundle.js @4901744 findLabel(el)`，纯启发式瀑布，顺序为：
`aria-labelledby` → `label[for]` → `legend`（需可见）→ `h1-h6/[role=heading]/.application-label/.question-title` → `> .flex-9 > span` → 兄弟节点 → 父级文本减去自身文本。

```js
if(e){ i=t.querySelector(`label[for="${CSS.escape(e)}"]`); if(i){o=getLabelText(i); if(o)return o} }
a=t.querySelector('legend');
if(a&&isVisibleForTitle($(a))){ i=getDirectText($(a))||getLabelText(a); if(i)return i }
o=t.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"],.application-label,.question-title');
if(o) if(n(o)){ a=getLabelText(o); if(a)return a }   // n() = 该节点内不含任何表单控件
```

**（b）选择型控件（radio/checkbox/下拉）** —— 走 `choiceOwnershipResolver.js:1637-1725 Re()`，这是**带分数的优先级**，不是瀑布：

```js
function Re(t,r,e,n,o,i,l){
  var a=Ee(r[0]);
  if(a?.owner===t) return n.push("prompt:checkbox_validation_label"), {text:a.prompt, score:0.99, promptRole:"primary"};
  a=P(t?.getAttribute?.("aria-label"));
  if(a&&!S.test(a)&&!E.test(a)&&!z.test(a)) return n.push("prompt:owner_aria_label"), {text:a, score:0.98, ...};
  ...
  for(p of ["primary","unknown","supporting"]){         // 三档角色依次取
    let e=m[p];
    if("supporting"===p){ ... 1<(e=Array.from(r.values())).length && return (n.push("ambiguity:multiple_supporting_prompts"), null); }
    var g=e[0]; if(g) return n.push("prompt:owned_structural_label"), g;
  }
```

分数档位：`0.99` 复选框校验标签 / `0.98` owner 的 aria-label / `0.99` legend / `0.94` primary 结构标签 / `0.90` supporting / `0.88` unknown / `0.76` 长 attestation 合并 / `0.72` 几何兜底（`prompt:lazy_geometry_above_group`，靠 boundingRect 找上方最近文本块）。

最终置信度是**加权合成再减歧义惩罚**（`:1897-1907`）：

```js
e=Math.max(0,Math.min(1,Number((0.58*(f?.score||0)+0.2*u+0.22*p.score-r).toFixed(3))))
// f.score=prompt 分数  u=选项标签完整率  p.score=region 分数
// r=min(0.7, 0.45*ambiguity + 0.08*max(0,competing-1) + 选项文本撞车惩罚)
```

**关键设计**：prompt 和 option 文本撞车会被显式拒绝（`:1856-1862` `prompt:option_collision_rejected`）——「Yes / No」这种既是标题又是选项的场景，它宁可放弃也不猜。

### 1.4 必填判定：14 种证据源 + 权威度排序 + 冲突即拒

`requirednessResolver.js:340-364 z()` 收集属性证据：

```js
for([a,u,l] of [["required",!0,"native_required"],["aria-required",!1,"aria_required"],
  ["data-required",!1,"data_required"],["data-is-required",!1,"data_is_required"],
  ["data-mandatory",!1,"data_mandatory"],["mandatory",!1,"mandatory_attr"],["isrequired",!1,"is_required_attr"]]){
  var s=_(e,a,r,u); !0===s?B(t,"required",l,n,o):!1===s&&B(t,"optional",l,n,o);
}
```

证据源共 14 种（`:648-663`）：`platform_schema / native_required / aria_required / data_required / data_is_required / data_mandatory / mandatory_attr / is_required_attr / owner_class / container_class / prompt_text / prompt_class / prompt_pseudo / prompt_badge`。注意 `prompt_pseudo` —— 它读 `::before` / `::after` 的 `content`（`:447-473`），因为很多站点用 CSS 伪元素画红星。

裁决规则（`:672-698`）：

```js
R = 0<v.length && 0<S.length;                    // required 和 optional 同时存在
C = R ? "conflict" : v.length ? <按 authority 排序取第一个>.source : S.length ? "explicit_optional" : "not_detected";
return { required: 0<v.length && !R, source:C, evidence:l.items, conflict:R, ... }
```

**required 与 optional 证据并存 → `conflict` → `required:false`**。这是 fail-closed：宁可漏填一个必填项交给用户，也不误判。

文本层标记来自 `requiredMarkers.js`（9 种星号字符 + 8 语言「必填/选填」词表），并且**剥离**标记后返回干净标题：

```js
let r=['*','✱','＊','⁎','❋','✳','※','†','❗'], i=['required','optional','必填','必须','必須','选填','任意','obligatoire',...];
a=new RegExp('^['+R+']','u'), p=new RegExp('['+R+"]+(?:\\s*(?:(?:\\([^)]*\\)|（[^）]*）)|[.。)\\-：:]))*\\s*$",'u');
```

### 1.5 必填还有一条独立通道：单例必填自动选

`requiredSingletonAutofill.js:374-409` —— 如果一个必填选择框**只有一个可用选项**，它不需要简历就能填：

```js
n.all_qualified
  ? (o=C(t=r.external_proof)).valid
    ? "complete"!==i.mode||!0!==i.options_complete ? j("choices_incomplete",r,n)
      : 1!==(i=n.available).length ? j("available_choice_count_not_one",r,n)
      : ((i=i[0].identity), w(r,e.backendResult,i).usable ? ... : ...)
    : S("invalid_external_proof_contract")
  : j("choices_not_qualified",r,n)
```

失败一律 `fail_closed`（`:288-290`），并配了明确的用户文案（`:20-26`）：「这个必填项只有一个可用选项，JobWizard 未使用你的简历自动选择了它」——把「我没用你的数据」写进 UI，是合规设计。

---

## 2. 答案匹配算法

### 2.1 先纠正一个前提：Fuse.js 不是通用匹配器

全库 `new Fuse(` **只出现 1 次**（`bundle.js @1838919`），且只服务于 Workday 的「专业方向」下拉：

```js
function getWorkdayFieldOfStudy(e){
  var t=Object.keys(workdayFieldOfStudyPillId),
      t=new Fuse(t,{includeScore:!0,threshold:.3}).search(e),
      e=0<t.length?t[0].item:null;
  return e?[e,workdayFieldOfStudyPillId[e]]:[null,null]
}
```

`threshold:.3` + 直接取 `t[0]`，**没有 margin 校验**。这是全库匹配逻辑里最粗糙的一处，属于 Workday 专用补丁。通用匹配完全是自己写的。

### 2.2 通用匹配：四级策略瀑布 + 双阈值裁决

`choiceResolution.js:354-543 resolveChoiceMatch(target, choices, opts)`，策略默认 `["exact","normalized","prefix","closest"]`：

```js
for(var o=Array.isArray(n.strategies)&&n.strategies.length?n.strategies:["exact","normalized","prefix","closest"],
    l=Number.isInteger(n.minPrefixLength)?Math.max(1,n.minPrefixLength):4,
    s=r.toLowerCase(), c=F(r),
    u=Number.isFinite(n.threshold)?n.threshold:0.76,          // 置信阈值
    _=Number.isFinite(n.runnerUpMargin)?n.runnerUpMargin:0.08, // 冠亚差
    d=0; d<o.length; d++){
```

前三级是集合判定，**命中数决定一切**（`:503-533`）：

```js
z=Array.from(A.values());
if(1===z.length) return {status:"matched", choice:z[0].choice, strategy:h, score: 1, margin:1, ...};
if(1<z.length)  return {status:"ambiguous", choice:null, candidates:z.map(...), reason:"multiple_choice_identity_matches"};
// 0 命中 → 继续下一级策略
```

即：**exact 命中 2 个也是 ambiguous，不会降级到 normalized 去「救」**。只有 0 命中才往下走。

### 2.3 相似度打分：自己实现的加权 bigram Dice

`choiceResolution.js:673-720 B(a,b) scoreChoiceText`，是一串**带硬门槛的短路**：

```js
function B(e,t){
  var n=F(e), r=F(t);
  if(!n||!r) return 0;
  if(n===r&&$(e,t)) return 1;          // 规范化后相同 且 无歧义符号 → 1
  if(n===r) return 0;                   // 规范化后相同但含 C++/3.5 这类符号 → 0（防误配）
  if(T(e,t)) return 0.98;               // 紧凑等价（去空格后相同）
  ...
  if(i(o,a)) return 0.94-Math.min(0.12,(Math.max(0,r.length-n.length)/Math.max(r.length,1))*0.12);  // 子串包含
  if(4<=r.length&&i(a,o)) return 0.86*Math.min(1,r.length/n.length+0.25);
  if(a.length!==o.length) return 0;     // 词数不等 → 直接 0
  for(var l,s,c,u=[],_=0;_<a.length;_++) a[_]!==o[_]&&u.push([a[_],o[_]]);
  return 1!==u.length || Math.min(u[0][0].length,u[0][1].length)<4 || d(u[0][0],u[0][1])<0.72
    ? 0
    : Math.min(0.99, 0.42*t+0.18*s+0.15*e+0.25*c);   // 恰好 1 个词不同 且 该词 bigram Dice ≥0.72
}
```

最后那行的权重 `0.42 词召回 + 0.18 词精确 + 0.15 Jaccard + 0.25 字符 bigram Dice`，上限 0.99（永远低于 exact 的 1.0）。

**最值得学的三条硬门槛**：
- 规范化后相同但含 `+`/`#`/小数点（`C++`、`3.5`）→ 直接 0 分（`:630-643 r()`）。防止「C++」和「C」互配。
- 词数不等 → 0 分。防止「Bachelor of Arts」配「Bachelor of Science in Education」。
- 差异词必须 ≥4 字符且 bigram Dice ≥0.72。防止「Art」配「Arts」这类短词漂移。

### 2.4 多候选裁决：双阈值

`:434-470`：

```js
return !m||m.score<u
  ? {status:"no_match", reason:"below_confidence_threshold", ...}
  : z&&C<_
    ? {status:"ambiguous", reason:"runner_up_margin", score:m.score, runner_up_score:z.score, margin:C, ...}
    : {status:"matched", choice:m.choice, strategy:"closest", score:m.score, margin:C, ...}
```

**冠军分数 < 0.76 → 不填；冠亚差 < 0.08 → 不填**。两条独立卡口。

### 2.5 模糊匹配准入：短目标直接禁

`:721-734 D()`：

```js
function D(e,t){
  t=Number.isInteger(t.minTargetLength)?Math.max(4,t.minTargetLength):4;
  e=Array.from(F(e).replace(/\s+/g,"")).length;
  return { eligible: t<=e, reason: t<=e?null:"fuzzy_target_too_short", target_length:e, min_target_length:t };
}
```

目标规范化后不足 4 字符（「US」「No」「C」），**不进入 fuzzy**，直接返回 `no_match`。这是防「Yes」乱配的核心。

### 2.6 不透明 ID 拒答

`:735-762 n() isOpaqueSemanticTarget` —— 目标本身长得像机器 ID 就整体拒绝：

```js
!( !e || (!/(?:^|[^0-9a-f])(?:[0-9a-f]{24}|[0-9a-f]{32})(?=$|[^0-9a-f])/i.test(e) && !(
     /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i.test(e) ||
     /(?:^|\D)\d{12,}(?:$|\D)/.test(e) ||
     /^(?:question|applicant|application|answer|option|select|choice|field)[_:-]/i.test(e) || ...)))
```

24/32 位 hex、UUID、12+ 位数字、`question_`/`option_` 前缀 —— 一律 `page_rejected` / `opaque_semantic_target`。

### 2.7 动态下拉：多轮查询 + 跨轮去重 + 位置感知

`typeaheadFill.js:725-945 V()` 处理「输入才出选项」的 combobox。

**查询计划生成**（`:398-470 E()`）不是简单用答案搜，而是拆词降级：

```js
if(1<s.length){                                    // 答案含逗号（如 "Boston, MA, USA"）
  a(s[0]);                                          // 先搜第一段
  let e=u[0]||"", t=new Set(["university","college","school","institute","of","the","at"]);
  r=s[0].split(/\s+/).filter(e=>{e=R(e);return 2<e.length&&!t.has(e)}).slice(-2).join(" ");
  r&&e&&a(r+" "+e);                                 // 再搜「关键词 + 末段」
}
a(e.replace(/[-\u2010-\u2015,;:/|()\[\]{}]+/g," ")); // 再搜去标点版
```

**跨轮选项去重**（`:625-712 p(rounds)`）—— 同一 label 在不同查询轮次出现时，合并成一条并记录 `first_round/last_round/seen_in_rounds/queries`：

```js
Array.from(c.values())   // Map<label, {option, first_round, first_index, last_round, last_index, seen_in_rounds, queries}>
```

**裁决时的关键细节**（`:876-894`）：分数相同时，**优先选「最后一轮出现」的实例**：

```js
c=u.filter(e=>e.label===u[0].label).sort((e,t)=>t.last_round-e.last_round||e.last_index-t.last_index)[0];
c!==u[0]&&(u.splice(u.indexOf(c),1),u.unshift(c));
```

理由：typeahead 的选项列表会随后续查询刷新，同名 label 的旧节点可能已失效。

**位置字段专用策略**（`:826-866`）：`identityPolicy==="location"` 时，把候选和目标都解析成 `{city, region, country}` 三元组，要求 city/region 精确相等、country 相等或可从目标推断 —— 而不是靠字符串相似度。「Cambridge, MA」不会被「Cambridge, UK」骗走。

### 2.8 路由决策：先看能不能直接选，再看能不能搜

`choiceController.js:43-65 o() chooseRoute`：

```js
function o(e,t,r){
  var n=((e&&e.options)||[]).filter(t=>!t.disabled&&(r||[]).some(e=>m(e)&&(m(t.label)===m(e)||m(t.value)===m(e))));
  return 1===n.length ? {route:"select",option:n[0]}
    : 1<n.length ? {route:"blocked",reason:"ambiguous_option"}
    : e&&!0===e.complete ? {route:"blocked",reason:"answer_outside_complete_options"}
    : t&&"supported"===t.queryability ? {route:"search"}
    : {route:"blocked",reason:"search_capability_"+((t&&t.queryability)||"unknown")};
}
```

第 3 条特别重要：**选项清单已确认完整，但答案不在里面 → 直接 blocked，不去搜索**。只有「清单不完整」才允许降级到 typeahead 搜索。

### 2.9 依赖排序

`choiceController.js:241-276 orderByDependencies` —— 字段间有依赖（选了 A 才出现 B）时做拓扑排序，**检测到环就放弃排序用原序**：

```js
t.forEach(function t(e){
  var r=String(e.answerId);
  if(!o.has(r)){
    if(a.has(r)) throw new Error("choice_dependency_cycle");
    a.add(r); (n(e)||[]).forEach(e=>{e=i.get(String(e))&&t(e)}); a.delete(r); o.add(r); s.push(e);
  }
}), s
}catch(e){ return t }   // 有环 → 静默回退原序
```

---

## 3. 写值落地：为什么普通 set value 不行，怎么绕

### 3.1 根因

React 受控组件在 DOM 实例上装了自己的 `value` setter（value tracker）。`el.value = x` 走的是实例 setter，React 内部 `_valueTracker` 看到「值没变」→ 不触发 `onChange`；即使触发，React state 没变，下一次 render 会把值刷回去。

### 3.2 原生 select：绕过实例 setter + 双事件 + 稳定两拍回读

`nativeSelectCommit.js:92-139`：

```js
var c,d=n.ownerDocument?.defaultView,
  u=d&&Object.getOwnPropertyDescriptor(d.HTMLSelectElement.prototype,"value")?.set;   // ← 拿原型 setter
if(!u||!d.Event) return a(!1,"native_select_realm_unavailable");
(u.call(n,r), i=!0);                                    // 用原型 setter 直接写，绕过实例拦截
for(c of["input","change"]){
  if((l=e())) return a(!1,l,{preserved:!0});             // 每次派发前重验 owner
  n.dispatchEvent(new d.Event(c,{bubbles:!0}))
}
```

注意 `d.HTMLSelectElement` 取自 `n.ownerDocument.defaultView` —— **跨 iframe 时必须用控件自己 document 的 realm**，否则 `Event` 构造器不匹配（`native_select_realm_unavailable`）。

回读不是「看一眼」，是**稳定两拍**（`:105-139`）：

```js
var p=()=>{ var e=t.observe?.(n), e=!1===n.validity?.valid||"true"===n.getAttribute("aria-invalid")
              ||"rejected"===(e?.observationOutcome||e?.outcome)||!0===e?.rejected;
            return {accepted:String(n.value)===r&&!e, rejected:e} };
...
for(var m=t.wait||..., f=Math.min(1e3,Math.max(0,t.settleMs??600)), _=0, g=0; _<f;){
  var b=Math.min(25,f-_); await m(b); _+=b;
  if((l=e())) return a(!1,l,{preserved:!0});
  if(2<=(g=(v=p()).accepted?g+1:0)) return a(!0,"native_select_committed");   // 连续 2 次通过
}
return a(!1, v.rejected?"native_select_rejected":"native_select_readback_mismatch");
```

25ms 一跳、上限 600ms、**连续两次 accepted** 才算成功。单次通过不算——因为 React/Vue 的重绘可能晚一拍把值改回去。

### 3.3 写之前的四道闸

同一文件 `:46-90`，顺序即优先级：

```js
e=()=>t.signal?.aborted||!1===t.isCurrent?.(n) ? "owner_stale"
     : n?.isConnected&&t.resolveElement()===n ? t.isUserOwned?.(n)?"user_owned":""
     : "target_replaced",
l=e(); if(l) return a(!1,l,{preserved:!0});                        // ① owner 失效 / 用户正在操作 / 节点被换
if(!h(n)||n.disabled||n.matches?.(":disabled")||"true"===n.getAttribute("aria-disabled"))
  return a(!1,"native_select_unavailable");                        // ② 控件不可用
var o,s=Array.from(n.options||[]).filter(e=>String(e.value)===r);
if(1!==s.length||s[0].disabled||s[0].parentElement?.disabled)
  return a(!1,1<s.length?"native_option_ambiguous":"native_option_unavailable");  // ③ 选项必须唯一
if(u&&!s&&!/^(?:no selection|(?:please\s+)?(?:select|choose|pick)...)/i.test(o)&&!0!==t.allowReplacement)
  return a(!1,"existing_value_preserved",{preserved:!0});         // ④ 已有非占位值 → 保留
```

第 ④ 条是**不覆盖用户输入**的兜底：`existing_value_preserved`。占位符识别很细——首项 + value 匹配 `no_selection` + label 是 `no answer|no selection` 才算占位。

### 3.4 文本控件：按 ATS 分派的 setter 表

`bundle.js @2101379 setValGH` + `@2102476 SETTERS`：

```js
async function setValGH(e,t){
  e&&(('TEXTAREA'===e.tagName?Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')
                            :Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')).set.call(e,t),
      e.dispatchEvent(new Event('input',{bubbles:!0})),
      e.dispatchEvent(new Event('change',{bubbles:!0})))
}
let SETTERS={greenhouse:setValGH,ashby:setValAshby,lever:setValLever,bamboohr:setValBambooHR,workday:setValWorkday,default:setValGeneric};
```

注意 `setValBambooHR` 多一步 `focus → 写 → 事件 → blur`（有些框架只在 blur 时同步 state）；`setValGeneric` 反而**故意用 `e.value=t`**（`:2102258`）—— 这是给非 React 页面的普通路径，避免触发某些站点的自定义拦截。

### 3.5 ARIA 自定义下拉：点击 + 60ms 稳定窗口

`genericAriaChoice.js:102-132 commit()`：

```js
commit: async function(e){
  if(!(m()&&te(r)&&i.includes(e.element)&&ee(e.element)&&ue(e.element))) return {ok:!1,reason:"option_stale"};
  e.element.click();                                   // 不是写值，是真实 click
  for(var t=0; m();){
    var n=ne(r);
    if(n.committed&&B(n.values[0])===B(e.label)){
      if((t=t||Date.now()), 60<=Date.now()-t)            // 提交态稳定 60ms
        return {ok:!0, committed:n.values[0], selectedStateVerified:!0};
    } else t=0;
    await new Promise(e=>{setTimeout(e,20)});
  }
  return {ok:!1, reason:f()};
}
```

`i.includes(e.element)` 是**选项节点身份校验**——防止选项列表在点击前被换掉，点到旧节点。

### 3.6 ARIA listbox 的读取：证明「选项清单完整」

`ownedChoiceOptions.js:11-101 read()` —— 它不满足于「读到了 N 个选项」，还要证明「N 就是全部」：

```js
(n=Number(a.getAttribute("aria-rowcount"))),
(n="grid"===e&&Number.isInteger(n)&&0<n&&n===i.length),          // 证明①: aria-rowcount 吻合
(o=i.map(e=>Number(e.node.getAttribute("aria-setsize")))),
(l=i.map(e=>Number(e.node.getAttribute("aria-posinset")))),
(o=0<o.length&&o.every(e=>Number.isInteger(e)&&e===i.length)
   &&new Set(l).size===i.length&&l.every(e=>Number.isInteger(e)&&1<=e&&e<=i.length)),  // 证明②: setsize/posinset 连续
(l=d(a)&&r.length===i.length&&(n||o)),
{ menu:a, options:i, complete:l, closureSource: l?(n?"aria_rowcount":"aria_setsize"):null, ... }
```

没有 `aria-rowcount` 或 `aria-setsize/posinset` 连续性证明 → `complete:false` → 上层 `chooseRoute` 会拒绝「答案不在清单里」的判定，转而走搜索。**「完整」是被证明的，不是被假设的。**

### 3.7 React 受控组件穿透（Workday 专用，走 MAIN world）

这是全库技术含量最高的一块。`workdayNativeTransactions.js` 以 `world:"MAIN"`、`run_at:"document_start"` 注入（见 `manifest.json`），因为它必须访问页面的 React fiber。

**第一步：从 DOM 节点反查 fiber 树**（`:27-122 k()`）：

```js
var n=e?.[Object.keys(e||{}).find(e=>e.startsWith("__reactFiber$")||e.startsWith("__reactInternalInstance$"))],
    r=a(n), n=a(n?.alternate),
    n=!(r=r?.stateNode?.current?r.stateNode:n?.stateNode)?.current||(n?.stateNode&&n.stateNode!==r)?null:r;
function a(e){ let t=new Set(),n=null; for(;e&&t.size<256;){ if(t.has(e))return null; (t.add(e),(e=(n=e).return)); } return e?null:n; }
```

带环检测（`t.size<256` 且 `t.has(e)`）、走 `alternate` 双缓冲。然后 BFS 建 `DOM 节点 → fiber` 映射（上限 2 万节点 / 256 层深），再沿祖先链找 `memoizedProps.instance` 上带 `setValueAtom` + `valueAtom` 的那个，且 name 必须是三种 questionnaire 之一。

**第二步：hook atom 的 write 方法**（`:363-441 P()`）：

```js
let a=n.value, e=function(...e){
  let t={revision:++i.revision, update:e[2], kind:o, outcome:"active", result:null, deadline:w()+3e3};
  ((i.latestDeadline=t.deadline), i.active.set(t.revision,t));
  for(var n of i.captures) n.push(t); j(i);
  let r; try{ r=Reflect.apply(a,this,e); }catch(e){ throw(t.outcome="rejected"), ... }
  if((t.result=r) instanceof(_.Promise||Promise))
    Reflect.apply(l,r,[()=>{(t.outcome="settled"),i.active.delete(t.revision),j(i)}, ()=>{(t.outcome="rejected"),...}]);
  else ((t.outcome="unsupported"),(i.capability="native_write_not_promise"),(i.coverage="unknown"), ...);
  return r;
};
Object.defineProperty(e,r,{value:!0}); try{ t.write=e }catch(e){ return }
```

它**不直接写 state**，而是包住 React 自己的 atom writer，从而：① 拿到每次写入的 revision 和 Promise 完成时机；② 能判断「写入是否真的落地」（`settled`/`rejected`/`unsupported`）；③ 3 秒 deadline 超时检测。`native_write_not_promise` 表示这个 atom 版本它看不懂 → 老实降级，不假装成功。

### 3.8 typeahead 写入：清空 → 写 → 事件 → MutationObserver 等稳定

`genericAriaChoice.js:356-500 executeQuery`，注意它**先清空再写**（防止旧查询残留）：

```js
Object.getOwnPropertyDescriptor(v.defaultView.HTMLInputElement.prototype,"value").set.call(w,"");
w.dispatchEvent(new v.defaultView.Event("input",{bubbles:!0}));
w.dispatchEvent(new v.defaultView.KeyboardEvent("keyup",{key:"Backspace",bubbles:!0}));
...
u=new v.defaultView.MutationObserver(function(e){ ((t=Date.now()), e.forEach(function(t){
   (i=!i&&t.target===n&&r.length&&r.every(e=>Array.from(t.removedNodes).includes(e))?!0:i) &&   // ① 检测「整列表被清空」
   Array.from(t.addedNodes).forEach(e=>{1===e.nodeType&&(e.matches(o)&&a.add(e), e.querySelectorAll(o).forEach(e=>a.add(e)))})  // ② 累积新选项
}))});
u.observe(n,{childList:!0,subtree:!0,characterData:!0});
```

稳定判据（`:460`）：`t && i && P(n) && 60<=Date.now()-t` —— **必须先观察到「整列表被清空」再观察到「60ms 无新变更」**。只等 60ms 静默是不够的，因为可能选项还没开始加载。

---

## 4. 时序与幂等

### 4.1 等待：指数退避 + rAF 的双层循环

`formCollectionLifecycle.js:550-602 createLoop`：

```js
let f=async()=>{
  if(!l&&!s){
    s=!0;
    try{ (await e(),(d=0)); }catch(e){ d++; try{ t?.(e) }catch(e){} }
    finally{ ((s=!1), l||(c=r(()=>{ ((c=null), l||(u=i(()=>{ ((u=null),f()); }))); },
                              Math.min(5e3, n*Math.pow(2,Math.min(d,5)))))); }   // 200ms → 400 → 800 → ... → 5s 封顶
  }
};
```

`setTimeout`（退避）+ `requestAnimationFrame`（对齐帧）串联；`!l && !s` 保证**单飞**——上一次没跑完不会重入。

### 4.2 结算：区分「不需要等」和「等不到」

`formEffectSettlement.js:20-89 settle()` 返回五种结局：`settled` / `not_needed` / `not_observed` / `unconfirmed` / `cancelled`。

```js
var f=(c=!t?.busy||c)&&!!t?.busy,                        // c: 曾经 busy 过
  w=f||!0===t?.unconfirmed||0<Number(t?.pendingDependencies||0);
if(!e.known&&!m&&!w) return {outcome:"not_needed", waitedMs:n()-r};      // 不知道有副作用且无活动 → 不用等
((m||=f||0<Number(t?.pendingDependencies||0)||(void 0!==e.initialRevision&&void 0!==t?.revision&&t.revision!==e.initialRevision)), ...);
f=e.known?(e.dispatchGraceMs??300):0;
if(e.known&&!m&&!w&&n()-r>=f) return {outcome:"not_observed", waitedMs:n()-r};   // 给了 300ms 宽限仍无动静
if((!e.known||m)&&!w&&n()-r>=f&&n()-l>=(e.quietMs??100)) return {outcome:"settled", ...};  // 静默 100ms
```

关键是 `not_observed` —— **「我以为会有副作用，但 300ms 内什么都没发生」被当成一种独立结论**，而不是成功也不是失败。配合 `read()` 用 `Promise.race` 加 500ms 超时（`:40-48`），防止读取函数本身卡死。

### 4.3 幂等：签名 + 已写集合 + 版本三重去重

`autofillBatchQueue.js:50-70 O()` 定义字段签名：

```js
function O(e,t=!1){
  let n=new WeakSet();
  return JSON.stringify([ (t?N:M)(e), String(e?.type||""), j(e?.title), i(e),
    e?.custom_field?.choices||e?.choices||[], !0===e?.multiple||!0===e?.$element?.[0]?.multiple, e?.supportingText||"" ],
    (e,t)=>{ if(t&&"object"==typeof t){ if(t.nodeType||n.has(t))return; n.add(t); } return "function"==typeof t?void 0:t; });
}
```

`i(e)`（`:18-46`）是**区块身份**：sectionId → 最近的 `fieldset/[data-section-id]/[data-repeatable-id]` → form 的 WeakMap ID，组合成 `JSON.stringify([sectionKey, formNodeId, sectionNodeId])`。这让「重复区块里的同名字段」不会互相覆盖。

去重逻辑（`:92-164`）：

```js
observe(e){
  ...
  if(1<s.get(u)||1<a.get(String(i?.answerId||""))){          // ① 同 identity 或同 answerId 出现多次
    (w.delete(u), q.add(d)); ... p.onUnconfirmed?.(i);          //    → 标记不可信，不入队
  } else {
    ...
    ((f=(g.has(u)&&g.get(u)!==d)||y.has(d)),                   // ② 签名变了 或 曾被判不可信
     (c=v.has(d)&&!h.has(d)&&!1===p.isFilled?.(i)));           // ③ 写过的签名 且 字段现在是空的
    i?.answerId&&(f||c||!g.has(u))&&p.eligible(i,{changed:f,cleared:c})
      ? w.set(u,{question:i,revision:d,changed:f,cleared:c}) : w.delete(u);
  }
}
```

三个状态集：`g` 已入队签名、`v` 已写签名、`h` 已写后被清空的签名。组合出四种情形：
- 签名没变 + 之前写过 + 现在有值 → **跳过**（幂等）
- 签名没变 + 之前写过 + 现在被清空 → **重填**（`cleared:true`）
- 签名变了 → 重填（`changed:true`）
- 同一 answerId 出现多次 → 标记 unconfirmed，交给上层

### 4.4 扫描单飞 + 尾随重跑

`bundle.js @3287061 _jwRunQuestionScanSingleFlight`：

```js
var t=i._jwQuestionScanFlight;
if(t?.promise){
  if(t.ownerKey===s){ ...sameEvidence(t.change,a.formChange)||(i._jwQuestionScanInvalidationGeneration=...+1, t.change=a.formChange), t.joinCount+=1; ... return t.promise }
  ...  // 不同 owner → 进队列
}
...
i._jwQuestionScanPromise?(i._jwQuestionScanTrailingRequested=!0, i._jwQuestionScanPromise)
  : function t(){ i._jwQuestionScanInvalidationGeneration=...+1;
      let n=null, e=async function(){ let e=[], t=Number(i._jwQuestionScanInvalidationGeneration||0);
        return i._jwQuestionScanTrailingRequested=!1, e=await o(),
          Number(i._jwQuestionScanInvalidationGeneration||0)>t&&(t=..., e=await o()),   // 扫描期间又变了 → 补一次
          {result:e, needsNextFlight:...} }(), ...
```

同 owner 复用同一个 Promise（`scan_join` / `busy_join`），扫描过程中若 generation 变化则**自动补跑一次**。这解决了「扫描期间页面又变了」的竞态。

### 4.5 所有权令牌：全局唯一的操作身份

`fieldObservation.js:19-33` 定义 owner 五元组 + 六个可选域：

```js
c=Object.freeze(["answerId","surfaceId","documentEpoch","controlKey","controlGeneration"]),
a=Object.freeze(["jobOwnerKey","formOwnerGeneration","fieldInstanceId","frameId","channelId","liveFormEpoch"]);
```

`w(t,n)`（`:72-84`）做逐字段比对，任何一个不等即失配。失配后果（`:159-200`）：

```js
if(n&&!w(n,r)) return T(n,r,t,"owner_mismatch",{identityAmbiguous:!0});
if(!o||"object"!=typeof o||Array.isArray(o)) return T(n,r,t,"snapshot_unavailable",{ownershipMatched:!0});
if(!0===o.remounted||!0===o.identityAmbiguous) return T(n,r,t,"control_identity_ambiguous",{...});
```

`iframeWriteScope.js` 更进一步：每个写入 scope 带 `runGeneration + attemptSequence + expiresAt`，`isCurrent()` 每次都重验「控件数组身份 + 手动修订号 + owner 未取消」（`capture` 内 `y()` 函数）。**任何一项漂移，整个 scope 退休**（`b(scope)` → `abort()`）。

### 4.6 用户接管：真实输入事件一票否决

`manualInteractionController.js:41-52` 监听 10 种事件，`choicePopupLifecycle.js:95-99` 判定：

```js
function y(e){
  !0!==e.isTrusted ||                                              // 只认真实用户事件
  (e.composedPath?.()||[e.target]).some(e=>e?.matches?.(E)) ||     // 排除插件自己的 UI
  (n=!0);
}
```

`E` 是插件 UI 根选择器白名单（`careerdog-autofiller,jobwizard-copilot,.jw-extension-ui-host,...`）。**`isTrusted` 是防自触发的关键**——插件自己 dispatch 的事件 `isTrusted=false`，不会误判为用户接管。

接管后 `manualInteractionController.js:294-319 P()` 进入 pause，记录 `baseline`（当前已提交态的 JSON 快照）和 `queryBaseline`（输入框当前值），resume 时用 `A()` 比对是否真的变了（`:253-261`）。

---

## 5. 失败与兜底

### 5.1 状态机：5 个终态

`bundle.js @2995241`：

```js
_JW_LEGACY_TO_FIELD_STATUS={pending:'field_pending',loading:'field_loading',successed:'field_succeed',
  succeed:'field_succeed',success:'field_succeed',already_filled:'field_succeed',field_already_filled:'field_succeed',
  failed:'field_failed',missing:'field_missing',missing_info:'field_missing',not_processed:'field_not_processed',
  disabled:'field_disabled',skipped:'field_skipped'};
```

终态判定 `@2995730`：

```js
return['field_succeed','field_failed','field_missing','field_disabled','field_skipped'].includes(e)
```

**「already_filled」被归一为 `field_succeed`** —— 页面已有值不算失败，但也不算「我填的」。这个区分在统计覆盖率时很关键。

### 5.2 写入守卫失败：明确分类而非笼统 failed

`bundle.js @3363104 _jwMarkFrontendGuardedMissing`：

```js
r=Object.assign({category:'frontend_validation_failed', reason:c, stage:'pre_dom_commit'}, r&&'object'==typeof r?r:{});
return e&&(e.status='failed', e.jwFrontendGuardedMissing=!0, e.answer_failure_reason=c, e.failure_category=r.category, ...),
       t&&(t.isEdited=!1, t.jwFrontendGuardedMissing=!0, ...),
       i&&_jwSetField(i,{status:...
```

`stage:'pre_dom_commit'` 表明**在写 DOM 之前就被拦下**。而 `initialQuestionHydration.js` 里 `planInitialQuestionHydration` 对「DOM 已有值」的字段有完全不同的处理：标记 `answer_source:'dom_existing_value'` / `source_from:'frontend_dom'`，且要求 `!r.attemptOwner`（没有正在进行的写入）才允许。

### 5.3 失败字段的 UI 兜底：定位 + 高亮 + 一键复制

`fieldLocation.js:6-122 locateQuestionDom` —— 失败后把用户视线带到那个字段：

```js
try{ m.scrollIntoView({behavior:"smooth",block:"center"}) }catch(e){}
...
(m.classList.add("highlight-shake"), (m.style.backgroundColor="rgb(255, 230, 0, 0.2)"),
 (e.timer=setTimeout(function(){
    p.get(m)===e&&(p.delete(m),m.isConnected)&&(e.originallyHadShake||m.classList.remove("highlight-shake"),
      e.originalBackground?m.style.setProperty("background-color",e.originalBackground,e.originalBackgroundPriority)
                          :m.style.removeProperty("background-color"));
 },2e3)), p.set(m,e));
```

**保存并精确还原原始背景色（含 `getPropertyPriority`）**，2 秒后恢复。`p.get(m)===e` 保证快速连续点击时旧定时器不误删新高亮。

`bundle.js @6023191 _jwCopyFieldActionAnswer` —— 复制兜底：

```js
async function _jwCopyFieldActionAnswer(t){
  t=_jwFieldActionCopyValue(t);                       // 优先 copyValue，其次 verifiedDisplayValue
  if(!t) return {ok:!1,reason:'missing_value',value:''};
  try{ return await navigator.clipboard.writeText(t),{ok:!0,reason:'',value:t} }
  catch(e){ return {ok:!1,reason:'clipboard_failed',value:t} }
}
```

注意返回体里**失败时也带 `value`** —— 即使剪贴板失败，UI 也能把值显示出来让用户手抄。

### 5.4 失败原因码：统一 reason 词表

`formDiscoveryTimeline.js:68-108` 定义了 38 个 reason（`stale_owner`/`options_incomplete`/`fiber_missing`/`managed_controls_disappeared`/`hydration_deadline`/`receipt_rejected`/`stage_readback_failed`/`proof_changed`/`live_readback_failed`/`error_class`...），`fieldObservation.js:201-347` 按控件类型给出 20+ 个细分 reason（`selection_unverified`/`incomplete_verified_date`/`query_buffer_active`/`selected_option_disabled`/`choice_selection_conflict`/`native_upload_pending`/`file_replacement_pending`...）。

**每个 reason 都是一个可统计的桶**，不是自由文本。这让「哪些失败可以修」变成可量化的问题。

### 5.5 提交结果捕获：跨文档的身份证明链

`submissionOutcome.js:4-206 createBroker` —— 它要证明「这次成功提交确实是我这次填的那份申请」，靠四重证据：`documentId` + `jobKey` + `scope` + `referrer` + `navigationType`：

```js
: "claim"===c.action
  ? ((a=l(t?.referrer||"")),
     t?.documentId!==s.documentId ||
     (r.issuerDocumentId!==s.documentId &&
      ("back_forward"===t.navigationType||"reload"===t.navigationType||"apply"!==a?.kind||a.jobKey!==r.jobKey||a.scope!==r.scope))
       ? {ok:!1,reason:"unproven_navigation"}          // 无法证明是同一次申请 → 拒绝归属
       : r.claimDocumentId&&r.claimDocumentId!==s.documentId ? {ok:!1,reason:"already_claimed"}
       : ((r.claimDocumentId=s.documentId), await b(u,r), {ok:!0,receipt:r}))
```

`unproven_navigation` 是核心：用户按了后退再前进、或者刷新过，就**拒绝把这次提交归功于自动填充**。宁可少记一次成功，也不污染统计。收据有 TTL（`confirmed` 10 分钟 / 其他 2 分钟，`:13-20`）。

### 5.6 一个反向兜底：全局写值探针

`governedEvaluationV4Guard.js`（`document_start` 注入，所有页面）把所有原型 setter 换成**只计数不写值**的桩：

```js
const guarded = function governedEvaluationV4Setter(value){
  increment(property === "files" ? "uploadAttempts" : "formWriteAttempts");
  return value;                                        // ← 不调用原 setter
};
[ [HTMLInputElement.prototype,"value"], [HTMLInputElement.prototype,"checked"], [HTMLInputElement.prototype,"files"],
  [HTMLTextAreaElement.prototype,"value"], [HTMLSelectElement.prototype,"value"], [HTMLSelectElement.prototype,"selectedIndex"]
].forEach(([p,prop])=>{ try{ wrapSetter(p,prop) }catch(_){} });
```

同时 stub 掉 `HTMLFormElement.prototype.submit` / `requestSubmit` 并 `preventDefault` 所有 submit 事件。这是**评测/合规模式**——用来证明「这个版本在真实页面上不会写入任何东西」。对做灰度验证很有参考价值。

---

## 6. ATS 平台差异：通用与专用的边界

### 6.1 边界划分原则

| 维度 | 通用层 | 平台专用 |
|---|---|---|
| 控件枚举 | `input,select,textarea,[role=*],button[aria-haspopup]` 统一选择器 | 只在 `resolveAuxiliaryChoiceControl` 里补规则 |
| 结构签名 | `formCollectionLifecycle.structureSignature` | 通过 `readMetadata` 钩子注入平台字段 |
| 选项读取 | `ownedChoiceOptions.read`（ARIA 标准） | `createWorkdayButtonOptionsBinding`（走 MAIN world） |
| 写值 | `nativeSelectCommit` / `genericAriaChoice` | `workdayNativeTransactions`（React atom） |
| 匹配 | `choiceResolution` / `typeaheadFill` | 无（**匹配逻辑完全不分平台**） |
| 必填 | `requirednessResolver` 14 证据源 | 只通过 `platformEvidence` 注入 |

**关键判断：匹配、必填、幂等、时序全部是通用的；平台专用只出现在「读选项」和「写值」两个 I/O 边界上。**

### 6.2 平台适配器的形态：一个纯函数集合

`platforms/workday.js:2263-2294` 导出 26 个函数，全部是**无状态纯函数或工厂**：

```js
e.__JW_Platforms.workday = Object.assign({}, e.__JW_Platforms.workday, {
  readWorkdaySubmissionRoute, readWorkdayButtonSelect, createWorkdayButtonOptionsBinding,
  readWorkdayButtonOptionsBatch, getEligibleWorkdayButtonOptions, createWorkdayButtonChoiceAdapter,
  describeWorkdayDateParts, getWorkdayFormCollectionSurface, isExactPublicWorkdayHost,
  parseWorkdayJobUrl, buildWorkdayJobIdentity, normalizeWorkdayJobUrlForApi, resolveWorkdaySurface,
  classifyWorkdayDescription, normalizeWorkdaySnapshot, workdayContentFingerprint,
  extractWorkdayJobSnapshot, buildWorkdayCxsUrl, extractWorkdayCxsSnapshot,
  buildWorkdayStructuredWebContent, isWorkdayStructuredPayloadSafe,
  createWorkdayLifecycleState, reduceWorkdayLifecycleObservation, markWorkdayLifecycleDispatched,
  isWorkdayLifecycleContextCurrent, workdayResponseMatchesIdentity, assessWorkdayBasicResponse,
});
```

没有类，没有继承，没有 `if (platform === 'workday')` 分支。平台模块**只提供能力，不接管流程**——流程始终在通用层的 `choiceController.execute` 里。

`platforms/workable.js`（105 行）更极端，只做 URL 身份解析：

```js
return "https:"!==t.protocol||"apply.workable.com"!==t.hostname||t.port||t.username||t.password||
  !(e=t.pathname.match(/^\/([^/]+)\/j\/([A-Za-z0-9_-]{6,})(\/apply)?\/?$/))||/[%:\\]/.test(e[1]) ? null : ...
```

`platforms/phenomResume.js`（46 行）只做上传生命周期观测，通过 `callMainWorld` 桥接。

### 6.3 平台适配器如何接入通用执行器

`workday.js:259-... createWorkdayButtonChoiceAdapter(control, opts)` 返回一个满足通用 `adapter` 接口的对象（`acquire/search/commit/readCommitted/release/isCurrent/capability`），然后交给 `choiceController.js:366 execute({adapter, targets, isCurrent, ...})`。

通用执行器**不知道自己在操作 Workday**（`choiceController.js:397-581`）：

```js
e=await d.acquire({isCurrent:l});
if(!l()) return n();
if(["user_menu_open","manual_takeover","owner_busy","menu_owner_busy"].includes(e.reason))
  return {ok:!1,cancelled:!0,reason:e.reason};
if(e.committed) return "function"==typeof d.acceptCommitted&&d.acceptCommitted(),
  {ok:!0, committed:e.committed, preserved:!0, reason:"existing_choice_committed"};
```

「已提交就保留」这条逻辑对所有平台生效，Workday 适配器只需在 `acquire()` 里如实报告 `committed`。

### 6.4 平台能力声明：capability 而非硬编码

`choiceContract.js:450-472 d()` 判定「这个控件支持搜索吗」：

```js
!(!t||!0===e?.jwFreeformSuggestions||!t.matches?.('input[role="combobox"]')||!1===t.isConnected||
  t.disabled||t.readOnly||"true"===t.getAttribute("aria-disabled")||
  !["text","search","tel",""].includes(String(t.type||"").toLowerCase())) &&
((e=!0===t.classList?.contains("rbt-input-main")),
 (n=/^(list|both)$/.test(t.getAttribute("aria-autocomplete")||"")),
 (o=["aria-controls","aria-owns"].some(e=>String(t.getAttribute(e)||"").trim())),
 e||(n&&o))
```

`rbt-input-main`（react-bootstrap-typeahead）单独放行，其余要求 `aria-autocomplete=list|both` **且**有 `aria-controls`/`aria-owns`。判定结果写进 `choice_inventory.queryability`，`chooseRoute` 读它决定是否允许搜索。

`workday.js:245-258 getEligibleWorkdayButtonOptions` 的过滤条件也统一成 7 个布尔字段：

```js
return !0===e?.available&&Array.isArray(e.choices)
  ? e.choices.filter(e=>e.key&&e.value&&!1!==e.enabled&&!1!==e.available&&!e.placeholder&&!e.disabled&&!e.hidden) : []
```

`choiceContract.js:405-429 E()` 强制校验每个选项**必须**带齐 `enabled/disabled/placeholder/available/hidden` 五个布尔字段（`choicesHaveExplicitSingletonEligibility`）—— 缺一个就整批不认。这是「能力声明必须完整」的契约式设计。

### 6.5 特殊能力注册表：按需加载 + 完整性校验

`specialQuestionResolution.js:36-56`：

```js
s={ choiceContract:["annotateChoiceContract","annotateChoiceContractOnQuestion"],
    choiceResolution:["adaptChoiceResolution","sanitizeChoiceDecision","resolveChoiceMatch","normalizeChoiceMatchText","scoreChoiceText","choiceDisplayLabel"],
    choiceOwnership:["resolveChoiceOwnership","resolveQuestionRegion","createResolverContext","isResolvedOptionAuthoritative","questionRegionPromptFingerprint"],
    requiredness:["resolveRequiredness"], requiredSingleton:["evaluate","execute","clearSingletonMetadata"],
    answerTransform:["resolveDeterministicTextAnswer","resolveStableFieldRole"] },
a=(c=[...]).filter(e=>!( (i=t&&t[e]) && ("object"==typeof i||"function"==typeof i) && s[r].every(e=>"function"==typeof i[e]) ))
```

**能力模块必须提供全部声明的方法才算可用**，缺一个方法整个模块降级。这避免了「半残能力」导致的诡异失败。

### 6.6 平台 URL 解析的严格性

`bundle.js` 里的 Workday URL 规范化（格式化副本 `background.js:2500-2580`）是教科书级的防御：

```js
if((!n&&!a)||"https:"!==t.protocol||""!==t.port||t.username||t.password) return "";
var o=String(t.pathname||"").split("/"); if(""!==o.shift()) return "";
if((""===o[o.length-1]&&o.pop(),!o.length||o.some(e=>!e))) return "";
var i=(e)=>{ e=String(e||""); if(!e||/%(?![0-9A-Fa-f]{2})/u.test(e))return ""; 
  try{ var t=decodeURIComponent(e); return !t||"."===t||".."===t||t.includes("\\")||/[\x00-\x1F\x7F]/u.test(t)?"":encodeURIComponent(t); }
  catch(e){ return "" } };
```

拒绝非 https、拒绝非空端口、拒绝带 userinfo、拒绝路径穿越（`.`/`..`/`\`）、拒绝控制字符、拒绝畸形百分号编码。**平台身份解析一旦被绕过，后续所有 owner 校验都失去意义**，所以这里格外严格。

### 6.7 平台生命周期：generation 单调递增

`workday.js:2171-2216 reduceWorkdayLifecycleObservation` —— 平台状态是纯函数 reducer：

```js
var e=a.ownerKey!==n.ownerKey,                                  // owner 变了
    t=e||a.legKey!==n.legKey||a.routeKind!==n.routeKind,
    r=e?a.generation+1:a.generation,                            // 只有 owner 变才 +1
    ...
return Object.freeze({ state:n, ownerChanged:e, legChanged:t, clearedOwner:!1,
                       shouldDispatch: r!==n.lastDispatchedGeneration });
```

`shouldDispatch` 保证**同一个 generation 只派发一次**。`markWorkdayLifecycleDispatched`（`:2217-2221`）记录已派发的 generation。这是平台层的幂等。

---

## 7. 可迁移清单

### 7.1 值得直接搬（按 ROI 排序）

| # | 设计 | 出处 | 为什么值得搬 |
|---|---|---|---|
| 1 | **写值用原型 setter 绕过 React 受控拦截 + 双事件** | `nativeSelectCommit.js:92-104` | 一行代码解决 90% 的「填了没反应」。必须用 `el.ownerDocument.defaultView` 取 realm |
| 2 | **回读要「连续两拍通过」** | `nativeSelectCommit.js:105-139` | 25ms 轮询 / 600ms 上限 / 连续 2 次。单次通过会被框架重绘骗过 |
| 3 | **owner 五元组 + generation + 每次操作前重验** | `fieldObservation.js:19-84` | 异步填充的一切竞态都靠这个。抄这个结构，不抄具体字段名 |
| 4 | **结构签名 + 四分类（application/inventory/remounted/quiet）** | `formCollectionLifecycle.js:83-158, 414-455` | 直接决定「重扫 / 只重绑 / 只观察」。没有这个就会在 SPA 上无限重扫 |
| 5 | **双阈值裁决（threshold 0.76 + margin 0.08）** | `choiceResolution.js:377-378, 434-470` | 冠军不够好 → 不填；冠亚太近 → 不填。两条独立卡口 |
| 6 | **模糊匹配四条硬门槛** | `choiceResolution.js:673-734` | 目标 <4 字符禁 fuzzy / 含 `+#` 符号禁配 / 词数不等 0 分 / 差异词 bigram Dice ≥0.72 |
| 7 | **不透明 ID 拒答** | `choiceResolution.js:735-762` | UUID / 24-32 位 hex / 12+ 位数字 / `question_` 前缀 → 直接拒 |
| 8 | **选项清单「完整性」必须被证明** | `ownedChoiceOptions.js:63-95` | 用 `aria-rowcount` 或 `aria-setsize+posinset` 连续性证明。证明不了就不许判「答案不在清单里」 |
| 9 | **必填证据收集 + 权威度排序 + 冲突即拒** | `requirednessResolver.js:340-364, 648-698` | 14 证据源 / 6 级 authority / required+optional 并存 → conflict → false。fail-closed |
| 10 | **必填文本标记的多语言词表 + 剥离** | `requiredMarkers.js` | 9 种星号 + 8 语言。剥离后返回干净标题，避免 `*` 污染匹配 |
| 11 | **`isTrusted` 判用户接管 + 插件 UI 白名单** | `choicePopupLifecycle.js:95-99` | 插件自己 dispatch 的事件 `isTrusted=false`，不会误判。10 种事件全覆盖 |
| 12 | **蜜罐/「别填我」检测** | `choiceOwnershipResolver.js:203-240` | 9 条正则 + 视口外 500px 判死。合规必需 |
| 13 | **单例必填自动选 + 显式告知未用简历** | `requiredSingletonAutofill.js:374-409` | 必填 + 只有一个可用选项 → 不用简历也能填，且 UI 明说。合规设计 |
| 14 | **幂等三态集（已入队 / 已写 / 已写后被清空）** | `autofillBatchQueue.js:92-164` | 「写过且现在有值」跳过；「写过但被清空」重填。区分 `changed` 和 `cleared` |
| 15 | **区块身份（section + form + 节点 ID）** | `autofillBatchQueue.js:18-46` | 重复区块的同名字段不互相覆盖 |
| 16 | **失败原因码统一词表** | `formDiscoveryTimeline.js:68-108`、`fieldObservation.js:201-347` | 38 个 reason + 20 个控件级 reason。让「哪些失败可修」可量化 |
| 17 | **失败字段定位 + 高亮 + 精确保存还原** | `fieldLocation.js:82-121` | 保存 `background-color` 及其 priority，2s 后还原。连续点击用对象身份防误删 |
| 18 | **复制兜底失败时也返回值** | `bundle.js @6023191` | 剪贴板失败也把 value 给 UI，让用户能手抄 |
| 19 | **settle 五种结局（含 `not_observed`）** | `formEffectSettlement.js:20-89` | 「以为有副作用但 300ms 无动静」是独立结论。读取函数加 500ms race 防卡死 |
| 20 | **扫描单飞 + 尾随重跑** | `bundle.js @3287061` | 同 owner 复用 Promise；扫描期间 generation 变化 → 自动补一次 |
| 21 | **平台适配器 = 纯函数集合，不接管流程** | `platforms/workday.js:2263-2294` | 平台只提供能力，流程始终在通用 `choiceController.execute`。无类、无继承、无平台分支 |
| 22 | **能力模块完整性校验** | `specialQuestionResolution.js:36-56` | 声明的方法缺一个 → 整个模块降级。避免半残能力 |
| 23 | **选项必须带齐 5 个布尔字段** | `choiceContract.js:405-429` | `enabled/disabled/placeholder/available/hidden` 缺一整批不认 |
| 24 | **URL 身份解析的严格性** | `background.js:2500-2580` | 拒非 https / 非空端口 / userinfo / 路径穿越 / 控制字符 / 畸形编码。身份被绕过则 owner 校验全失效 |
| 25 | **提交归属的四重证据 + `unproven_navigation`** | `submissionOutcome.js:128-143` | 后退/刷新后拒绝归属。宁可少记成功也不污染统计 |
| 26 | **全局写值探针（只计数不写）** | `governedEvaluationV4Guard.js` | 做灰度/合规验证时极有用：证明「这个版本在真实页面不写任何东西」 |
| 27 | **拓扑排序 + 检测到环静默回退** | `choiceController.js:241-276` | 字段依赖排序，有环就用原序，不抛异常 |
| 28 | **typeahead 先清空再写 + 「先见清空再见稳定」** | `genericAriaChoice.js:356-500` | 只等 60ms 静默不够，必须先观察到整列表被清空 |

### 7.2 它特有的包袱（不要搬）

| # | 包袱 | 证据 | 为什么不要搬 |
|---|---|---|---|
| 1 | **后端黑盒生成答案** | `bundle.js @5393404`、`background.js:7516` `generate` 流式接口，`question_info` 由服务端返回答案 | 你的项目里 Web 简历是唯一事实来源，答案必须本地确定性推导。抄它的「前端只负责选选项」可以，抄「后端给答案」不行 |
| 2 | **`choiceOwnershipResolver.js` 3027 行启发式** | 七档分数 0.99/0.98/0.94/0.90/0.88/0.76/0.72 + 几何兜底 + 大量 `ambiguity:*` 补丁 | 这是被真实站点逼出来的补丁堆。**思路（带分数的归属判定 + 歧义惩罚）值得学，代码不值得抄**。你已有 `PageSnapshot → PageModel → FillPlan` 分层，归属判定应该在 PageModel 阶段一次做对 |
| 3 | **全局单例 + jQuery + `_jw*` 前缀满天飞** | `__content_handler.states` 单例、`window.__JW_*` 30+ 个全局、`$()` 混用 | 无法单测、无法并发、状态漂移不可追踪。抄它的模块划分，不抄它的全局状态 |
| 4 | **`bundle.js` 6.9 MB 单文件** | 未做代码分割，`bundle.js` 内含 UI/发现/写值/追踪全部逻辑 | 你的三端分离架构已经比它清晰 |
| 5 | **5 份几乎相同的 setter** | `setValGH/setValAshby/setValLever/setValBambooHR/setValWorkday`（`bundle.js @2101379` 起） | 只有 BambooHR 的 `focus/blur` 和 generic 的「故意用 `e.value=`」有实际差别。抄差异，不要抄 5 份 |
| 6 | **Fuse.js 只用 1 次且无 margin 校验** | `bundle.js @1838919`，`threshold:.3` 直接取 `t[0]` | 全库最粗糙的匹配点。这是 Workday 专业方向的专用补丁，**不要当通用匹配器抄** |
| 7 | **`requirednessResolver` 单函数 700 行** | `:544-700` 一个 `resolveRequiredness` 塞了证据收集 + 排序 + 冲突裁决 | 口径（14 证据源 / 6 authority / 冲突即拒）值得抄，实现应该拆成三个函数 |
| 8 | **`mainWorldScrollGuard` 全局劫持滚动** | 覆盖 `window.scrollTo/scrollBy`、`Element.prototype.scrollIntoView`、`HTMLElement.prototype.focus` | 副作用大，会影响宿主页面正常行为（用户自己滚动也被拦）。**不要抄** |
| 9 | **`repeatableLearning.js` 867 行自动点 Add 按钮** | `:657-...` `prepare()` 循环 `c.click()` 补齐重复区块记录数 | 与你「不自动点击结构按钮」的边界直接冲突。**不要抄** |
| 10 | **Workday MAIN world fiber 穿透** | `workdayNativeTransactions.js:27-122` 走 `__reactFiber$` 私有字段 + hook atom write | 强耦合 React 内部实现，React 升级即失效。只在 Workday 这种没有公开 API 的封闭平台才值得。**先做完标准 ATS，不要提前引入** |
| 11 | **`governedEvaluationV4Guard` 生产环境不能开** | 换掉所有原型 setter、stub 掉 `form.submit` | 评测专用。生产装了会导致全站无法提交 |
| 12 | **38 个 reason 词表偏 Workday/Greenhouse 语境** | `formDiscoveryTimeline.js:68-108`（`greenhouse_hydration_owner_stale`、`fiber_missing`...） | 抄「统一 reason 词表」这个做法，词表本身要按你的平台重写 |
| 13 | **`patternCacheManager` 的 0.9/0.1 成功率 EMA** | `:96` `r.successRate = 0.9*r.successRate + 0.1*(n?1:0)` | 无衰减上限、无样本量门槛。样本少时会被单次失败剧烈拉低。抄结构，自己定参数 |
| 14 | **依赖 `chrome.storage.local` 存域级模式缓存** | `patternCacheManager.js:13-28` `domainPatternCache_<host>` | 域级缓存意味着同一站点的不同租户共享模式。你的架构里模式应该绑平台+租户，不是绑域 |
| 15 | **`html2canvas.js`(196KB) + `marked.min.js`(35KB) + `jquery`(86KB)** | `manifest.json` content_scripts 全量注入所有页面 | 性能包袱。你只需要注入必要模块 |
| 16 | **`<all_urls>` + `https://*/*` host 权限** | `manifest.json` | 你的插件定位是「用户主动授权的招聘页」，应该用 `activeTab` + 按需 `scripting` |

### 7.3 如果只做三件事

1. **抄「原型 setter + 双事件 + 连续两拍回读」**（`nativeSelectCommit.js`）。这是投入产出比最高的一条，直接解决「填了没反应」。
2. **抄「owner 五元组 + 每次操作前重验 + 结构签名四分类」**（`fieldObservation.js` + `formCollectionLifecycle.js`）。这是异步填充不重复、不覆盖、不串字段的地基。
3. **抄「双阈值 + 四条硬门槛 + 不透明 ID 拒答 + 清单完整性证明」**（`choiceResolution.js` + `ownedChoiceOptions.js`）。这是「宁可漏填也不错填」的具体实现，直接对应你的「首要指标是准确率」。

**明确不要碰的三样**：后端生成答案、`choiceOwnershipResolver` 的 3027 行启发式、Workday MAIN world fiber 穿透。前两个与你「Web 简历是唯一事实来源」「PageModel 分层」的架构冲突，第三个应该等标准 ATS 稳定后再评估。
