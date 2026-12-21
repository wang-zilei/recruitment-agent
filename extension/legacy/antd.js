/**
 * 文件作用：Ant Design 控件驱动器。
 * 输入输出：接收 Ant Design 输入、单选、下拉、级联和日期控件，返回执行状态。
 * 副作用：点击或写入当前页面的 Ant 控件，并通过回读确认状态。
 */
(function (root) {
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function visible(el) {
    if (!el?.isConnected) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width + rect.height > 0;
  }

  function stableVisible(el) {
    if (!visible(el)) return false;
    const className = String(el.className || "");
    return !className.includes("hidden") && !className.includes("leave") && el.getAttribute("aria-hidden") !== "true";
  }

  function textOf(el) {
    return (el && (el.innerText || el.textContent) || "").replace(/\s+/g, " ").trim();
  }

  function setNativeValue(el, value, options) {
    if (!el) return false;
    const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    const previous = controlValue(el);
    if (descriptor && descriptor.set) descriptor.set.call(el, value);
    else el.value = value;
    // React 16+ uses a value tracker; reset it to the pre-edit value so the
    // synthetic input event is observed as a real change.
    if (el._valueTracker) el._valueTracker.setValue(previous);
    if (!options || options.beforeInput !== false) {
      el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, inputType: "insertText", data: String(value) }));
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    if (!options || options.blur !== false) el.dispatchEvent(new Event("blur", { bubbles: true }));
    return true;
  }

  /** Wait for a control state, without delaying the already-ready case. */
  async function waitFor(fn, timeout, interval = 40) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const found = fn();
      if (found) return found;
      await sleep(interval);
    }
    return null;
  }

  function openDropdowns() {
    return [...document.querySelectorAll(".ant-select-dropdown, .ant-cascader-menus, .ant-calendar-picker-container, .ant-picker-dropdown")]
      .filter(stableVisible);
  }

  function openCalendars() {
    return [...document.querySelectorAll(".ant-calendar-picker-container")].filter(stableVisible);
  }

  function normalize(value) {
    return String(value || "").replace(/\s+/g, "").trim();
  }

  function controlValue(el) {
    if (!el) return "";
    if (el.isContentEditable) return el.textContent || "";
    return "value" in el ? el.value : "";
  }

  async function setInput(el, value, options) {
    if (!el) return "failed";
    if (el.getAttribute("type") === "file") return "skipped_file";
    el.focus();
    if (normalize(controlValue(el)) && normalize(controlValue(el)) !== normalize(value)) {
      setNativeValue(el, "", { blur: false });
    }
    setNativeValue(el, value);
    const verified = await waitFor(() => normalize(controlValue(el)) === normalize(value), (options && options.timeout) || 1800);
    return verified ? "filled" : "failed";
  }

  async function clickRadio(row, label) {
    const nodes = [...row.querySelectorAll("label, span, div, .ant-radio-wrapper")];
    const target = nodes.find((n) => textOf(n) === label || textOf(n).replace(/\s+/g, "") === label);
    if (!target) return "failed";
    const input = target.matches("input[type=radio]")
      ? target
      : target.querySelector("input[type=radio]")
        || target.closest("label")?.querySelector("input[type=radio]")
        || target;
    input.click();
    const radio = input.type === "radio" ? input : target.closest("label")?.querySelector("input[type=radio]");
    const verified = await waitFor(() => Boolean(radio?.checked), 1200);
    return verified ? "filled" : "failed";
  }

  function dropdownForSelection(selection, previous) {
    const controlId = selection && selection.getAttribute("aria-controls");
    if (controlId) {
      const controlled = document.getElementById(controlId);
      const parent = controlled && controlled.closest(".ant-select-dropdown");
      if (stableVisible(parent) && !previous.has(parent)) return parent;
    }
    const opened = openDropdowns().filter((el) => el.classList.contains("ant-select-dropdown") && !previous.has(el));
    return opened.length === 1 ? opened[0] : null;
  }

  function optionText(item) {
    return item && (item.getAttribute("label") || item.getAttribute("title") || textOf(item));
  }

  function matchesOption(item, wanted) {
    const actual = normalize(optionText(item));
    const target = normalize(wanted);
    return actual === target;
  }

  async function setAntSelect(selectEl, optionTextValue, options) {
    const typed = options && options.type;
    if (!selectEl || !optionTextValue) return "skipped";
    const current = selectEl.querySelector(".ant-select-selection-selected-value");
    // 京东整页路径可重新定位当前卡片；相同选项不重选，避免重置联动字段。
    if (current && matchesOption(current, optionTextValue) && selectEl.isConnected) return "filled";
    if (current?.textContent?.trim() && !options?.resolveSelect) return "needs_review";
    selectEl.scrollIntoView({ block: "center" });
    const selector = selectEl.querySelector(".ant-select-selection, .ant-select-selector, [role=combobox]") || selectEl;
    if (selector.closest('[aria-disabled="true"], [aria-readonly="true"], [disabled]')) return "needs_review";
    const previous = new Set(openDropdowns());
    const currentDropdown = () => dropdownForSelection(selector, previous);
    selector.click();
    const dropdown = await waitFor(currentDropdown, 1800);
    const residual = () => openDropdowns().some((el) => el.classList.contains("ant-select-dropdown") && !previous.has(el));
    if (!dropdown) return residual() ? "blocked" : "failed";
    const items = () => [...(currentDropdown()?.querySelectorAll("[role=option], .ant-select-dropdown-menu-item, .ant-select-item-option") || [])]
      .filter((item) => stableVisible(item) && item.getAttribute("aria-disabled") !== "true" && !String(item.className).includes("-disabled"));
    const searchInput = () => [...new Set([
      ...selectEl.querySelectorAll("input.ant-select-search__field"),
      ...(currentDropdown()?.querySelectorAll("input.ant-select-search__field") || []),
    ])].filter((input) => !input.readOnly && !input.disabled && visible(input));
    // A normal select never waits for or types into a search box. A searchable list may already contain the answer.
    const initial = await waitFor(() => {
      const search = typed ? searchInput() : [];
      const choices = items();
      const exact = choices.filter((item) => matchesOption(item, optionTextValue));
      return choices.length || search.length ? { exact, search } : null;
    }, 1800);
    let exact = initial?.exact || [];
    if (!exact.length && initial?.search.length === 1) {
      const input = initial.search[0];
      input.focus();
      setNativeValue(input, optionTextValue, { blur: false });
      exact = await waitFor(() => {
        const matches = items().filter((item) => matchesOption(item, optionTextValue));
        return matches.length ? matches : null;
      }, 5000) || [];
    }
    const match = exact.length === 1 ? exact[0] : null;
    if (!match) {
      if (currentDropdown() && selector.isConnected) selector.click();
      return await waitFor(() => !residual(), 700) ? "needs_review" : "blocked";
    }
    match.click();
    const verified = await waitFor(() => {
      const currentSelect = options?.resolveSelect ? options.resolveSelect() : selectEl;
      const selected = currentSelect?.isConnected && currentSelect.querySelector(".ant-select-selection-selected-value");
      return !residual()
        && !!selected && matchesOption(selected, optionTextValue);
    }, 1200);
    return verified ? "filled" : residual() ? "blocked" : "failed";
  }

  function cascaderVariants(value, index, previous) {
    const raw = String(value || "").trim();
    const compact = raw.replace(/\s+/g, "");
    const stripped = compact.replace(/省$|市$|自治区$|特别行政区$/g, "");
    const result = [compact, stripped];
    if (index === 0) result.push(`${stripped}省`, `${stripped}市`, `${stripped}自治区`);
    if (index > 0 && previous) result.push(`${previous}-${compact}`, `${previous}-${stripped}`);
    return [...new Set(result.filter(Boolean))];
  }

  function cascaderItem(menus, index, values) {
    const menu = menus.querySelectorAll(".ant-cascader-menu")[index];
    if (!menu) return null;
    const items = [...menu.querySelectorAll(".ant-cascader-menu-item")].filter(stableVisible);
    const exact = items.filter((item) => values.some((value) => normalize(optionText(item)) === normalize(value)));
    if (exact.length) return exact.length === 1 ? exact[0] : null;
    const fuzzy = items.filter((item) => values.some((value) => {
      const actual = normalize(optionText(item)).replace(/相关/g, "");
      const target = normalize(value).replace(/相关/g, "");
      return actual === target || (actual.length >= 3 && target.length >= 3 && (actual.includes(target) || target.includes(actual)));
    }));
    return fuzzy.length === 1 ? fuzzy[0] : null;
  }

  async function setCascader(rowOrPicker, parts) {
    const picker = rowOrPicker && (rowOrPicker.matches(".ant-cascader-picker")
      ? rowOrPicker
      : rowOrPicker.querySelector(".ant-cascader-picker"));
    if (!picker || !parts || !parts.length || !parts.some(Boolean)) return "skipped";
    const input = picker.querySelector("input.ant-cascader-input, input") || picker;
    if (input.closest('[aria-disabled="true"], [aria-readonly="true"], [disabled]')) return "needs_review";
    const previousMenus = new Set(openDropdowns());
    const newMenus = () => openDropdowns().filter((el) => el.classList.contains("ant-cascader-menus") && !previousMenus.has(el));
    const currentMenus = () => {
      const menus = newMenus();
      return menus.length === 1 ? menus[0] : null;
    };
    input.click();
    let previous = "";
    for (let index = 0; index < parts.length; index += 1) {
      if (!parts[index]) continue;
      const menus = await waitFor(() => {
        const opened = currentMenus();
        return opened?.querySelectorAll(".ant-cascader-menu")[index] ? opened : null;
      }, 1400);
      if (!menus) {
        if (currentMenus() && input.isConnected) input.click();
        return await waitFor(() => !newMenus().length, 700) ? "failed" : "blocked";
      }
      const item = cascaderItem(menus, index, cascaderVariants(parts[index], index, previous));
      if (!item) {
        input.click();
        return await waitFor(() => !newMenus().length, 700) ? "needs_review" : "blocked";
      }
      item.click();
      previous = String(optionText(item) || parts[index]).trim();
    }
    const verified = await waitFor(() => {
      const value = normalize(input.value).replace(/相关/g, "");
      return !newMenus().length && input.isConnected && parts.filter(Boolean).every((part) => value.includes(normalize(part).replace(/相关/g, "").replace(/省$|市$|自治区$|特别行政区$/g, "")));
    }, 1800);
    return verified ? "filled" : newMenus().length ? "blocked" : "failed";
  }

  /** Drive the editable calendar popup, never the read-only display input. */
  async function setDate(rowOrInput, value, options) {
    const clearing = options?.clearValue !== undefined;
    const date = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
    if (!clearing && !date) return value ? "needs_review" : "skipped";
    const resolveInput = options?.resolveInput || (() => rowOrInput?.matches?.("input.ant-calendar-picker-input")
      ? rowOrInput : rowOrInput?.querySelector?.("input.ant-calendar-picker-input"));
    const input = resolveInput();
    if (!visible(input) || input.closest('[aria-disabled="true"], [aria-readonly="true"], [disabled]')) return "failed";
    const read = () => {
      const current = resolveInput();
      return current?.isConnected ? current.value.trim() : undefined;
    };
    const original = read();
    if (original !== (clearing ? options.clearValue : options?.original ?? "")) return "needs_review";
    if (openCalendars().length) return "blocked";
    if (original === value) return "filled";
    input.click();
    const panel = await waitFor(() => {
      const panels = openCalendars();
      return panels.length === 1 ? panels[0] : null;
    }, 1400);
    if (!panel) return openCalendars().length ? "blocked" : "failed";
    const editor = panel.querySelector("input.ant-calendar-input:not([readonly]):not([disabled])");
    if (editor && visible(editor)) {
      editor.focus();
      setNativeValue(editor, value, { blur: false });
      const activePanel = openCalendars();
      const currentEditor = activePanel.length === 1 && activePanel[0].querySelector("input.ant-calendar-input:not([readonly]):not([disabled])");
      if (currentEditor && visible(currentEditor) && currentEditor.value === value) {
        currentEditor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
    }
    const result = editor && await waitFor(() => {
      const actual = read();
      if (actual === value) return "matched";
      if (actual !== undefined && actual !== original) return "changed";
      return null;
    }, 800);
    // Fall back only to a unique enabled day in the same popup while the field is unchanged.
    const panels = openCalendars();
    if (!result && date && read() === original && panels.length === 1 && panels[0] === panel) {
      const title = `${date[1]}年${Number(date[2])}月${Number(date[3])}日`;
      const cells = [...panel.querySelectorAll("td[title]")].filter((item) => item.title === title && stableVisible(item)
        && item.getAttribute("aria-disabled") !== "true" && !/disabled|last-month|next-month/.test(item.className));
      if (cells.length === 1) {
        cells[0].click();
        await waitFor(() => read() === value || !openCalendars().length, 800);
      }
    }
    if (openCalendars().length && !await waitFor(() => !openCalendars().length, 240)) {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      document.body.click();
      if (!await waitFor(() => !openCalendars().length, 600)) return "blocked";
    }
    return await waitFor(() => read() === value && !openCalendars().length, 400) ? "filled" : "failed";
  }

  function findAddButton(section) {
    const buttons = [...section.querySelectorAll("button, a, span")].filter(stableVisible);
    return buttons.reverse().find((el) => /^\+\s*添加$/.test(textOf(el))) || null;
  }

  root.JdPocAntd = {
    sleep,
    waitFor,
    visible,
    stableVisible,
    textOf,
    setNativeValue,
    setInput,
    clickRadio,
    setAntSelect,
    setCascader,
    setDate,
    findAddButton
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
