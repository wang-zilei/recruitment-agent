/**
 * 文件作用：招聘表单控件执行器。
 * 运行环境：Chrome Content Script，可访问当前招聘页面 DOM。
 * 输入输出：接收结构化字段对象和目标值，执行一次受控填写动作，返回状态、回读值和失败原因；不修改本地资料。
 * 设计边界：本文件只负责控件写入与回读，不负责资料读取、字段语义匹配、AI 调用、页面提交或文件上传。
 */
(function (root) {
  const DEFAULT_TIMEOUT = 2200;
  const POLL_INTERVAL = 80;
  const POPUP_SELECTOR = [
    "[role='listbox']",
    "[role='menu']",
    ".ant-select-dropdown",
    ".ant-picker-dropdown",
    ".el-popper",
    ".el-select-dropdown",
    ".el-picker-panel",
    ".mtd-select-dropdown",
    ".mtd-popup",
    ".semi-select-option-list",
    ".arco-select-popup",
    "[class*='dropdown']",
    "[class*='popover']",
    "[class*='popup']"
  ].join(", ");

  /**
   * 输入：毫秒数。
   * 输出：在指定时间后完成的 Promise。
   * 副作用：暂停当前控件执行协程，不修改页面。
   */
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 输入：返回真值或空值的检查函数、超时时间和轮询间隔。
   * 输出：第一个真值结果，超时返回 null。
   * 副作用：周期性读取 DOM 状态，不主动改变页面。
   */
  function waitFor(check, timeout = DEFAULT_TIMEOUT, interval = POLL_INTERVAL) {
    const startedAt = Date.now();
    const Observer = root.MutationObserver || (typeof MutationObserver !== "undefined" ? MutationObserver : null);
    return new Promise((resolve) => {
      let observer = null;
      const finish = (value) => {
        if (observer) observer.disconnect();
        resolve(value);
      };
      function poll() {
        let result = null;
        try {
          result = check();
        } catch (_error) {
          result = null;
        }
        if (result) {
          finish(result);
          return;
        }
        if (Date.now() - startedAt >= timeout) {
          finish(null);
          return;
        }
        setTimeout(poll, interval);
      }
      if (Observer && typeof document !== "undefined" && document.body) {
        observer = new Observer(poll);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true });
      }
      poll();
    });
  }

  /**
   * 输入：任意页面元素。
   * 输出：元素当前是否可见且具有可交互尺寸。
   * 副作用：读取计算样式和布局信息。
   */
  function visible(element) {
    if (!element || !element.ownerDocument || !element.ownerDocument.contains(element)) return false;
    const view = element.ownerDocument.defaultView || window;
    const style = view.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== "none"
      && style.visibility !== "hidden"
      && style.opacity !== "0"
      && !element.hidden
      && rect.width + rect.height > 0;
  }

  /**
   * 输入：页面文本或字段值。
   * 输出：去掉空白和常见标点后的比较字符串。
   * 副作用：无。
   */
  function normalize(value) {
    return String(value == null ? "" : value)
      .replace(/\s+/g, "")
      .replace(/[：:*（）()\[\]【】]/g, "")
      .toLowerCase();
  }

  /**
   * 输入：DOM 元素。
   * 输出：元素可见文本，去除多余空白。
   * 副作用：无。
   */
  function textOf(element) {
    return String(element && (element.innerText || element.textContent) || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * 输入：控件和事件类型。
   * 输出：无。
   * 副作用：向控件派发冒泡事件，通知 React/Vue/原生表单状态更新。
   */
  function dispatch(element, type) {
    if (!element) return;
    const ownerWindow = element.ownerDocument?.defaultView || window;
    element.dispatchEvent(new ownerWindow.Event(type, { bubbles: true, cancelable: type !== "blur" }));
  }

  /**
   * 输入：控件和目标值。
   * 输出：无。
   * 副作用：使用原生 prototype setter 写入文本，触发 input/change/blur 事件。
   */
  function setNativeValue(element, value) {
    if (!element) return;
    if (element.isContentEditable) {
      element.textContent = String(value == null ? "" : value);
      dispatch(element, "input");
      dispatch(element, "change");
      dispatch(element, "blur");
      return;
    }
    const ownerWindow = element.ownerDocument?.defaultView || window;
    const prototype = element.tagName === "TEXTAREA"
      ? ownerWindow.HTMLTextAreaElement?.prototype
      : element.tagName === "SELECT"
        ? ownerWindow.HTMLSelectElement?.prototype
        : ownerWindow.HTMLInputElement?.prototype;
    const setter = prototype && Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, String(value == null ? "" : value));
    else element.value = String(value == null ? "" : value);
    dispatch(element, "input");
    dispatch(element, "change");
    dispatch(element, "blur");
  }

  /**
   * 输入：控件。
   * 输出：控件当前可读值。
   * 副作用：只读取 DOM，不修改页面。
   */
  function readValue(element) {
    if (!element) return "";
    if (element.isContentEditable) return String(element.textContent || "").trim();
    if (element.tagName === "SELECT") {
      const selected = element.selectedOptions?.[0];
      return String(textOf(selected) || element.value || "").trim();
    }
    if (element.type === "radio" || element.type === "checkbox") return element.checked ? "是" : "否";
    return String("value" in element ? element.value || "" : textOf(element)).trim();
  }

  /**
   * 输入：控件和目标值。
   * 输出：两个值是否代表同一填写结果。
   * 副作用：无。
   */
  function equivalent(element, expected) {
    const actual = normalize(readValue(element));
    const wanted = normalize(expected);
    return Boolean(wanted) && (actual === wanted || actual.includes(wanted) || wanted.includes(actual));
  }

  /**
   * 输入：当前页面中的打开状态。
   * 输出：无。
   * 副作用：关闭当前可见的下拉和弹层，确保同一时间只处理一个控件。
   */
  function closeOpenPopups() {
    const active = document.activeElement;
    const ownerWindow = document.defaultView || window;
    const event = new ownerWindow.KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true
    });
    (active || document).dispatchEvent(event);
    document.dispatchEvent(event);
  }

  /**
   * 输入：触发控件。
   * 输出：当前触发控件关联的可见弹层节点列表。
   * 副作用：只读取 DOM，不打开控件。
   */
  function popupRootsFor(element) {
    if (!element) return [];
    const roots = [];
    const controlsId = element.getAttribute?.("aria-controls")
      || element.querySelector?.("[aria-controls]")?.getAttribute("aria-controls");
    if (controlsId) {
      const controlled = document.getElementById(controlsId);
      if (controlled && visible(controlled)) roots.push(controlled);
    }
    if (roots.length) return roots;
    const wrapper = element.closest?.(".ant-select, .el-select, .mtd-select, [role='combobox']") || element;
    const all = [...document.querySelectorAll(POPUP_SELECTOR)].filter(visible);
    if (all.length <= 1) return all;
    const origin = wrapper.getBoundingClientRect?.();
    if (!origin) return [];
    return all
      .map((popup) => {
        const rect = popup.getBoundingClientRect();
        return { popup, distance: Math.abs(rect.left - origin.left) + Math.abs(rect.top - origin.bottom) };
      })
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 1)
      .map((item) => item.popup);
  }

  /**
   * 输入：弹层节点列表。
   * 输出：候选项节点列表，已去除隐藏项和嵌套重复项。
   * 副作用：只读取 DOM。
   */
  function optionNodes(roots) {
    const selectors = [
      "[role='option']",
      "[role='menuitem']",
      ".ant-select-item-option",
      ".el-select-dropdown__item",
      ".el-cascader-node",
      ".mtd-option",
      "li",
      "[class*='option']",
      "[class*='menu-item']",
      "[class*='list-item']"
    ].join(", ");
    const found = [];
    const seen = new Set();
    for (const rootElement of roots || []) {
      for (const option of rootElement.querySelectorAll(selectors)) {
        if (visible(option) && !seen.has(option)) {
          seen.add(option);
          found.push(option);
        }
      }
    }
    return found;
  }

  /**
   * 输入：候选节点列表和目标文本。
   * 输出：唯一精确或唯一包含匹配的候选节点；多个同等候选返回 null。
   * 副作用：无。
   */
  function matchOption(options, value) {
    const wanted = normalize(value);
    if (!wanted) return null;
    const exact = options.filter((option) => normalize(textOf(option)) === wanted);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const partial = options.filter((option) => {
      const text = normalize(textOf(option));
      return text && (text.includes(wanted) || wanted.includes(text));
    });
    return partial.length === 1 ? partial[0] : null;
  }

  /**
   * 输入：文本控件和目标文本。
   * 输出：包含 status、actual、reason 的执行结果。
   * 副作用：清空并写入文本，触发受控组件事件，再等待回读。
   */
  async function executeText(field, value) {
    const element = field?.element;
    if (!element || element.disabled || element.readOnly) return { status: "needs_review", reason: "control_not_editable", actual: readValue(element) };
    element.focus?.();
    setNativeValue(element, "");
    setNativeValue(element, value);
    const verified = await waitFor(() => equivalent(element, value) ? readValue(element) : null);
    return verified ? { status: "filled", actual: verified } : { status: "failed", reason: "readback_mismatch", actual: readValue(element) };
  }

  /**
   * 输入：原生 select 控件和目标显示值。
   * 输出：执行结果。
   * 副作用：选择唯一匹配 option，触发 input/change/blur 并回读。
   */
  async function executeNativeSelect(field, value) {
    const element = field?.element;
    if (!element || element.disabled) return { status: "skipped_disabled", actual: readValue(element) };
    const wanted = normalize(value);
    const options = [...(element.options || [])];
    const exact = options.filter((option) => normalize(option.text) === wanted || normalize(option.value) === wanted);
    const partial = options.filter((option) => {
      const text = normalize(option.text);
      return text && (text.includes(wanted) || wanted.includes(text));
    });
    const option = exact.length === 1 ? exact[0] : exact.length > 1 ? null : partial.length === 1 ? partial[0] : null;
    if (!option) return { status: "needs_review", reason: "option_not_unique", actual: readValue(element) };
    const ownerWindow = element.ownerDocument?.defaultView || window;
    const setter = Object.getOwnPropertyDescriptor(ownerWindow.HTMLSelectElement?.prototype || {}, "value")?.set;
    if (setter) setter.call(element, option.value);
    else element.value = option.value;
    dispatch(element, "input");
    dispatch(element, "change");
    dispatch(element, "blur");
    const verified = await waitFor(() => equivalent(element, option.text) ? readValue(element) : null);
    return verified ? { status: "filled", actual: verified } : { status: "failed", reason: "readback_mismatch", actual: readValue(element) };
  }

  /**
   * 输入：自定义下拉触发控件和目标选项。
   * 输出：执行结果。
   * 副作用：打开当前下拉、只在关联弹层内点击唯一选项，并回读选中值。
   */
  async function executeDropdown(field, value) {
    const element = field?.element;
    if (!element || element.disabled) return { status: "skipped_disabled", actual: readValue(element) };
    const antd = root.JdPocAntd;
    if (antd && element.closest?.(".ant-select")) {
      const status = await antd.setAntSelect(element, value, { type: true });
      return status === "filled"
        ? { status, actual: readValue(element) }
        : { status: status || "needs_review", reason: "antd_option_not_confirmed", actual: readValue(element) };
    }
    closeOpenPopups();
    const trigger = element.matches?.("input, button, [role='combobox']")
      ? element
      : element.querySelector?.("input, button, [role='combobox']") || element;
    trigger.click?.();
    await sleep(180);
    const match = matchOption(optionNodes(popupRootsFor(trigger)), value);
    if (!match) {
      closeOpenPopups();
      return { status: "needs_review", reason: "option_not_unique", actual: readValue(element) };
    }
    match.click();
    const verified = await waitFor(() => {
      const actual = readValue(element) || textOf(element);
      const wanted = normalize(value);
      return actual && (normalize(actual).includes(wanted) || wanted.includes(normalize(actual))) ? actual : null;
    });
    return verified ? { status: "filled", actual: verified } : { status: "failed", reason: "readback_mismatch", actual: readValue(element) };
  }

  /**
   * 输入：日期字段和目标日期文本。
   * 输出：执行结果。
   * 副作用：优先使用已验证的 Ant Design 日期驱动器，否则通过受控 setter 写入可编辑日期输入并回读。
   */
  async function executeDate(field, value) {
    const element = field?.element;
    if (!element) return { status: "needs_review", reason: "control_not_found", actual: "" };
    const antd = root.JdPocAntd;
    if (antd && element.closest?.(".ant-calendar-picker, .ant-picker")) {
      const status = await antd.setDate(element.closest("span") || element, value);
      return status === "filled"
        ? { status, actual: readValue(element) }
        : { status: status || "needs_review", reason: "date_picker_not_confirmed", actual: readValue(element) };
    }
    if (element.readOnly || element.getAttribute?.("aria-readonly") === "true") {
      return { status: "needs_review", reason: "date_picker_driver_missing", actual: readValue(element) };
    }
    const formatted = element.closest?.(".el-date-editor--month, .el-date-editor--monthrange")
      ? String(value).replace(/^(\d{4}-\d{2})-\d{2}$/, "$1")
      : value;
    return executeText(field, formatted);
  }

  /**
   * 输入：radio/checkbox 字段和目标值。
   * 输出：执行结果。
   * 副作用：点击唯一匹配选项，并确认 checked/aria 状态。
   */
  async function executeChoice(field, value) {
    const element = field?.element;
    const group = field?.group || element?.closest?.("[role='radiogroup'], .ant-radio-group, [class*='radio-group']") || element?.parentElement;
    if (!group) return { status: "needs_review", reason: "choice_group_not_found", actual: "" };
    const nodes = [...group.querySelectorAll("label, [role='radio'], [role='checkbox'], input[type='radio'], input[type='checkbox'], button")]
      .filter(visible);
    const match = nodes.find((node) => normalize(textOf(node)) === normalize(value))
      || nodes.find((node) => normalize(textOf(node)).includes(normalize(value)));
    if (!match) return { status: "needs_review", reason: "choice_not_found", actual: "" };
    const input = match.matches?.("input") ? match : match.querySelector?.("input[type='radio'], input[type='checkbox']") || match;
    input.click?.();
    const verified = await waitFor(() => input.checked || input.getAttribute?.("aria-checked") === "true" ? "是" : null, 1400);
    return verified ? { status: "filled", actual: verified } : { status: "failed", reason: "choice_not_confirmed", actual: "否" };
  }

  /**
   * 输入：字段对象、目标值和可选执行参数。
   * 输出：统一字段执行结果，状态为 filled/skipped_disabled/needs_review/failed。
   * 副作用：根据字段类型操作当前页面控件；不会点击页面最终提交按钮。
   */
  async function execute(field, value, options = {}) {
    const kind = options.kind || field?.kind || "text";
    if (value === undefined || value === null || String(value) === "") return { status: "skipped", reason: "empty", actual: readValue(field?.element) };
    if (kind === "select" || kind === "native-select") return executeNativeSelect(field, value);
    if (kind === "dropdown") return executeDropdown(field, value);
    if (kind === "date") return executeDate(field, value);
    if (kind === "radio" || kind === "checkbox") return executeChoice(field, value);
    if (["text", "textarea", "number"].includes(kind)) return executeText(field, value);
    return { status: "needs_review", reason: "unsupported_control_kind", actual: readValue(field?.element) };
  }

  root.JobfillFormExecutor = {
    execute,
    _internal: {
      normalize,
      textOf,
      readValue,
      equivalent,
      matchOption,
      optionNodes,
      waitFor
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
