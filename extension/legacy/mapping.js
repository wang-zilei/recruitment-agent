/**
 * 文件作用：标准资料值到招聘页面枚举值的本地映射表。
 * 输入输出：接收用户资料文本和枚举表，输出标准化页面选项或待复核状态。
 * 副作用：无，不访问 DOM、不调用网络。
 */
(function (root) {
  const MAJOR_CATEGORY_GROUPS = {
    哲学: ["哲学类"],
    经济学: ["经济学类", "财政学类", "金融学类", "经济与贸易类"],
    法学: ["法学类", "政治学类", "社会学类", "民族学类", "马克思主义理论类", "公安学类"],
    教育学: ["教育学类", "体育学类"],
    文学: ["中国语言文学类", "外国语言文学类", "新闻传播学类"],
    历史学: ["历史学类"],
    理学: ["数学类", "物理学类", "化学类", "天文学类", "地理科学类", "大气科学类", "海洋科学类", "地球物理学类", "地质学类", "生物科学类", "心理学类", "统计学类"],
    工学: ["力学类", "机械类", "仪器类", "材料类", "能源动力类", "电气类", "电子信息类", "自动化类", "计算机类", "土木类", "水利类", "测绘类", "化工与制药类", "地质类", "矿业类", "纺织类", "轻工类", "交通运输类", "海洋工程类", "航空航天类", "兵器类", "核工程类", "农业工程类", "林业工程类", "环境科学与工程类", "生物医学工程类", "食品科学与工程类", "建筑类", "安全科学与工程类", "生物工程类", "公安技术类"],
    农学: ["植物生产类", "自然保护与环境生态类", "动物生产类", "动物医学类", "林学类", "水产类", "草学类"],
    医学: ["基础医学类", "临床医学类", "口腔医学类", "公共卫生与预防医学类", "中医学类", "中西医结合类", "药学类", "中药学类", "法医学类", "医学技术类", "护理学类"],
    管理学: ["管理科学与工程类", "工商管理类", "农业经济管理类", "公共管理类", "图书情报与档案管理类", "物流管理与工程类", "工业工程类", "电子商务类", "旅游管理类"],
  };

  const MAJOR_CATEGORY_ALIASES = {
    力学类: "工程力学相关类",
    仪器类: "仪器仪表相关类",
    能源动力类: "能源动力相关类",
    电气类: "电气工程相关类",
    电子信息类: "电子工程相关类",
    自动化类: "信息工程相关类",
    土木类: "土建相关类",
    建筑类: "土建相关类",
    化工与制药类: "化工与制药相关类",
    地质类: "地矿相关类",
    矿业类: "地矿相关类",
    纺织类: "轻工纺织食品相关类",
    轻工类: "轻工纺织食品相关类",
    食品科学与工程类: "轻工纺织食品相关类",
    兵器类: "武器相关类",
    环境科学与工程类: "环境与安全相关类",
    安全科学与工程类: "环境与安全相关类",
  };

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
    第一: "一作",
    第一作者: "一作",
    一作: "一作",
    共同一作: "一作",
    共同第一作者: "一作",
    第二: "二作",
    第二作者: "二作",
    二作: "二作",
    第三作者: "其他",
    三作: "其他",
    通讯: "其他",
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

  const PATENT_RANK_MAP = {
    独立发明人: "独立发明人/独立著作人",
    独立著作人: "独立发明人/独立著作人",
    第一发明人: "第一发明人/第一著作人",
    第一著作人: "第一发明人/第一著作人",
    第二发明人: "第二发明人/第二著作人",
    第二著作人: "第二发明人/第二著作人",
    第三发明人: "第三及以后发明人/著作人",
    第四发明人: "第三及以后发明人/著作人",
    第五发明人: "第三及以后发明人/著作人",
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

  /**
   * 输入：确认资料中的日期文本。
   * 输出：京东日历控件可接受的完整日期，或人工处理原因。
   * 副作用：无；不使用月初、月末补造缺失的日。
   */
  function normalizeDate(value) {
    const raw = String(value || "").trim();
    if (!raw) return { value: "", status: "skipped" };
    if (raw === "至今") return { value: raw, status: "needs_review", reason: "ongoing_not_supported" };
    const match = raw.match(/^(\d{4})\s*[-/.]\s*(\d{1,2})(?:\s*[-/.]\s*(\d{1,2}))?$/)
      || raw.match(/^(\d{4})年\s*(\d{1,2})月(?:\s*(\d{1,2})日?)?$/);
    if (!match) return { value: raw, status: "needs_review", reason: "date_precision_or_format" };
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const days = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!year || month < 1 || month > 12 || (match[3] !== undefined && (day < 1 || day > days[month - 1]))) {
      return { value: raw, status: "needs_review", reason: "date_precision_or_format" };
    }
    if (match[3] === undefined) return { value: raw, status: "needs_review", reason: "date_precision_insufficient" };
    return {
      value: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      status: "mapped"
    };
  }

  function majorCategoryPath(value) {
    const raw = String(value || "").trim();
    if (!raw) return [];
    const compact = normalize(raw);
    for (const top of Object.keys(MAJOR_CATEGORY_GROUPS)) {
      if (normalize(top) === compact) return [top];
      const category = MAJOR_CATEGORY_GROUPS[top].find((item) => normalize(item) === compact);
      if (category) return [top, MAJOR_CATEGORY_ALIASES[category] || category];
    }
    return [];
  }

  function mapOption(table, value) {
    const raw = String(value || "").trim();
    if (!raw) return { value: "", status: "skipped" };
    if (table[raw]) return { value: table[raw], status: "mapped" };
    const compact = normalize(raw);
    for (const [key, mapped] of Object.entries(table)) {
      if (normalize(key) === compact) return { value: mapped, status: "mapped" };
    }
    if (table === RANKING_MAP) {
      const percent = /^(?:前|排名前|top)?\s*(\d+(?:\.\d+)?)\s*%?(?:以内)?$/i.exec(raw);
      const score = percent ? Number(percent[1]) : NaN;
      if (Number.isFinite(score) && score > 0 && score <= 100) {
        const limits = [5, 10, 20, 30, 40, 50].filter(limit => table[`前${limit}%`]);
        const covering = limits.find(limit => limit >= score);
        if (covering) return { value: table[`前${covering}%`], status: "mapped" };
        if (table["其他"]) return { value: table["其他"], status: "mapped" };
      }
    }
    return { value: raw, status: "needs_review" };
  }

  function awardType(type, name, level) {
    const confirmed = normalize(type);
    if (["奖学金", "竞赛奖项", "评优表彰"].includes(confirmed)) return confirmed;
    if (confirmed === "荣誉称号") return "评优表彰";
    const text = `${type || ""} ${name || ""} ${level || ""}`;
    if (/奖学金|助学金/.test(text)) return "奖学金";
    if (/竞赛|比赛|大赛|挑战杯|创新创业|学科竞赛/.test(text)) return "竞赛奖项";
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
    MAJOR_CATEGORY_GROUPS,
    RANKING_MAP,
    AUTHOR_ORDER_MAP,
    AWARD_LEVEL_MAP,
    PATENT_RANK_MAP,
    LANGUAGE_MAP,
    mapOption,
    normalizeDate,
    majorCategoryPath,
    awardType,
    booleanLabel,
    cityToken
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
