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
    if (!el) return false;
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

  async function waitFor(fn, timeout) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const found = fn();
      if (found) return found;
      await sleep(80);
    }
    return null;
  }

  function openDropdowns() {
    return [...document.querySelectorAll(".ant-select-dropdown, .ant-cascader-menus, .ant-calendar-picker-container, .ant-picker-dropdown")]
      .filter(stableVisible);
  }

  function normalize(value) {
    return String(value || "").replace(/\s+/g, "").trim();
  }

  function controlValue(el) {
    if (!el) return "";
    if (el.isContentEditable) return el.textContent || "";
    return "value" in el ? el.value : "";
  }

  async function typeSearch(input, value) {
    input.focus();
    setNativeValue(input, "", { blur: false });
    await sleep(120);
    let typed = "";
    for (const character of String(value || "")) {
      typed += character;
      input.dispatchEvent(new KeyboardEvent("keydown", { key: character, bubbles: true }));
      setNativeValue(input, typed, { blur: false });
      input.dispatchEvent(new KeyboardEvent("keyup", { key: character, bubbles: true }));
      await sleep(180);
    }
    return waitFor(() => normalize(controlValue(input)) === normalize(value), 2400);
  }

  async function setInput(el, value, options) {
    if (!el) return "failed";
    if (el.getAttribute("type") === "file") return "skipped_file";
    el.focus();
    if (normalize(controlValue(el)) && normalize(controlValue(el)) !== normalize(value)) {
      setNativeValue(el, "", { blur: false });
      await sleep(120);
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

  function dropdownForSelection(selection) {
    const controlId = selection && selection.getAttribute("aria-controls");
    if (controlId) {
      const controlled = document.getElementById(controlId);
      const parent = controlled && controlled.closest(".ant-select-dropdown");
      if (stableVisible(parent)) return parent;
    }
    return openDropdowns().filter((el) => el.classList.contains("ant-select-dropdown")).at(-1) || null;
  }

  function optionText(item) {
    return item && (item.getAttribute("title") || textOf(item));
  }

  function matchesOption(item, wanted) {
    const actual = normalize(optionText(item));
    const target = normalize(wanted);
    return actual === target;
  }

  async function setAntSelect(selectEl, optionTextValue, options) {
    const typed = options && options.type;
    if (!selectEl || !optionTextValue) return "skipped";
    selectEl.scrollIntoView({ block: "center" });
    const selector = selectEl.querySelector(".ant-select-selection, .ant-select-selector, [role=combobox]") || selectEl;
    selector.click();
    const dropdown = await waitFor(() => dropdownForSelection(selector), 3000);
    if (!dropdown) {
      selector.click();
      return "failed";
    }
    if (typed) {
      const search = await waitFor(() => {
        const candidates = [
          ...dropdown.querySelectorAll(".ant-select-search__field, input"),
          ...selectEl.querySelectorAll(".ant-select-search__field, input:not([readonly])"),
        ].filter((input) => visible(input));
        return candidates[0] || null;
      }, 1800);
      if (search) {
        await typeSearch(search, optionTextValue);
      }
    }
    const items = await waitFor(() => {
      const currentDropdown = dropdownForSelection(selector) || dropdown;
      const found = [...currentDropdown.querySelectorAll("[role=option], .ant-select-dropdown-menu-item, .ant-select-item-option, li")]
        .filter(stableVisible);
      return found.length ? found : null;
    }, 5000);
    const exact = items ? items.filter((item) => matchesOption(item, optionTextValue)) : [];
    const partial = items ? items.filter((item) => {
      const actual = normalize(optionText(item));
      const target = normalize(optionTextValue);
      return actual && (actual.includes(target) || target.includes(actual));
    }) : [];
    const match = exact.length === 1 ? exact[0] : exact.length > 1 ? null : partial.length === 1 ? partial[0] : null;
    if (!match) {
      selector.click();
      return "needs_review";
    }
    match.click();
    const verified = await waitFor(() => {
      const selected = selectEl.querySelector(".ant-select-selection-selected-value");
      return selector.getAttribute("aria-expanded") === "false"
        && !!selected && matchesOption(selected, optionTextValue);
    }, 2400);
    return verified ? "filled" : "failed";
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
    const menu = menus.querySelectorAll(".ant-cascader-menu")[index] || menus.querySelector(".ant-cascader-menu:last-child");
    if (!menu) return null;
    const items = [...menu.querySelectorAll(".ant-cascader-menu-item")].filter(stableVisible);
    const exact = items.find((item) => values.some((value) => normalize(optionText(item)) === normalize(value)));
    if (exact) return exact;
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
    input.click();
    let previous = "";
    for (let index = 0; index < parts.length; index += 1) {
      if (!parts[index]) continue;
      const menus = await waitFor(() => openDropdowns().find((el) => el.classList.contains("ant-cascader-menus")), 2200);
      if (!menus) return "failed";
      const item = cascaderItem(menus, index, cascaderVariants(parts[index], index, previous));
      if (!item) {
        input.click();
        return "needs_review";
      }
      item.click();
      previous = String(optionText(item) || parts[index]).trim();
      await sleep(220);
    }
    const verified = await waitFor(() => {
      const value = normalize(input.value).replace(/相关/g, "");
      return parts.filter(Boolean).every((part) => value.includes(normalize(part).replace(/相关/g, "").replace(/省$|市$|自治区$|特别行政区$/g, "")));
    }, 1800);
    return verified ? "filled" : "failed";
  }

  async function setDate(row, value) {
    if (!value) return "skipped";
    const input = row.querySelector("input") || row.querySelector(".ant-calendar-picker-input, .ant-picker-input input");
    if (!input) return "failed";
    input.click();
    const panel = await waitFor(() => openDropdowns().find((el) => el.classList.contains("ant-calendar-picker-container")), 1800);
    if (!panel) return "failed";
    const calendarInput = panel.querySelector(".ant-calendar-input") || input;
    calendarInput.focus();
    setNativeValue(calendarInput, value, { blur: false });
    calendarInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    calendarInput.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    let verified = await waitFor(() => normalize(input.value) === normalize(value), 1800);
    if (!verified) {
      const date = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const cellTitle = date ? `${date[1]}年${Number(date[2])}月${Number(date[3])}日` : "";
      const cell = cellTitle && [...panel.querySelectorAll("td[title]")]
        .find((item) => item.getAttribute("title") === cellTitle && !item.className.includes("last-month") && !item.className.includes("next-month"));
      if (cell) {
        cell.click();
        verified = await waitFor(() => normalize(input.value) === normalize(value), 1800);
      }
    }
    if (!verified) document.body.click();
    return verified ? "filled" : "failed";
  }

  function findAddButton(section) {
    const buttons = [...section.querySelectorAll("button, a, span")].filter(stableVisible);
    return buttons.reverse().find((el) => /^\+\s*添加$/.test(textOf(el))) || null;
  }

  root.JdPocAntd = {
    sleep,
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
