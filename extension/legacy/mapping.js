/**
 * 文件作用：标准资料值到招聘页面枚举值的本地映射表。
 * 输入输出：接收用户资料文本和枚举表，输出标准化页面选项或待复核状态。
 * 副作用：无，不访问 DOM、不调用网络。
 */
(function (root) {
  const DEGREE_MAP = {
    专科: "专科",
    大专: "专科",
    本科: "本科",
    学士: "本科",
    硕士: "硕士",
    硕士研究生: "硕士",
    研究生: "硕士",
    博士: "博士",
    博士研究生: "博士",
    MBA: "MBA"
  };

  const STUDY_MODE_MAP = {
    全日制: "全日制",
    全日制统招: "全日制",
    全日制非统招: "全日制",
    非全日制: "非全日制",
    "成人/自学": "成人/自学",
    成人教育: "成人/自学",
    成人高等教育: "成人/自学",
    自学: "成人/自学",
    其他: "其他"
  };

  const RANKING_MAP = {
    "前5%": "前5%",
    "前10%": "前10%",
    "前20%": "前20%",
    "前30%": "前30%",
    "前40%": "前40%",
    "前50%": "前50%",
    其他: "其他"
  };

  const AUTHOR_ORDER_MAP = {
    独立: "独立",
    第一作者: "一作",
    一作: "一作",
    共同第一作者: "一作",
    第二作者: "二作",
    二作: "二作",
    通讯作者: "其他",
    其他: "其他"
  };

  const AWARD_LEVEL_MAP = {
    国际级: "国际级",
    国家级: "国家级",
    省级: "省市级",
    市级: "省市级",
    省市级: "省市级",
    校级: "校级",
    院系级: "院系级",
    企业级: "企业级",
    其他: "院系级"
  };

  const LANGUAGE_MAP = {
    英语: "英语",
    English: "英语",
    日语: "日语",
    韩语: "韩语",
    德语: "德语",
    法语: "法语",
    阿拉伯语: "阿拉伯语",
    马来西亚语: "马来西亚语",
    西班牙语: "西班牙语",
    其他: "其他"
  };

  function normalize(value) {
    return String(value || "").replace(/\s+/g, "").trim();
  }

  function mapOption(table, value) {
    const raw = String(value || "").trim();
    if (!raw) return { value: "", status: "skipped" };
    if (table[raw]) return { value: table[raw], status: "mapped" };
    const compact = normalize(raw);
    for (const [key, mapped] of Object.entries(table)) {
      if (normalize(key) === compact) return { value: mapped, status: "mapped" };
    }
    return { value: raw, status: "needs_review" };
  }

  function awardType(name, level) {
    const text = `${name || ""} ${level || ""}`;
    if (/奖学金/.test(text)) return "奖学金";
    if (/竞赛|比赛|大赛/.test(text)) return "竞赛奖项";
    return "评优表彰";
  }

  function booleanLabel(value) {
    const raw = String(value || "").trim();
    if (raw === "是" || raw === "true") return "是";
    if (raw === "否" || raw === "false") return "否";
    if (raw === "1") return "是";
    if (raw === "0") return "否";
    return "";
  }

  function cityToken(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    const parts = text.split(/\s*\/\s*/);
    const city = parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1] || text;
    return city.replace(/市$/, "");
  }

  root.JdPocMapping = {
    DEGREE_MAP,
    STUDY_MODE_MAP,
    RANKING_MAP,
    AUTHOR_ORDER_MAP,
    AWARD_LEVEL_MAP,
    LANGUAGE_MAP,
    mapOption,
    awardType,
    booleanLabel,
    cityToken
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
