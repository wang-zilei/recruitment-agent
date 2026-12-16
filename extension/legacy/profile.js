/**
 * 文件作用：将标准 Profile 展平为填写引擎使用的字段和值。
 * 输入输出：接收本地 Profile，输出确认后的基本信息和重复记录集合。
 * 副作用：无，不修改原始 Profile。
 */
(function (root) {
  function isObject(value) {
    return value !== null && typeof value === "object";
  }

  function unwrap(field) {
    if (field === undefined || field === null || field === "") return "";
    if (typeof field === "string" || typeof field === "number" || typeof field === "boolean") {
      return String(field).trim();
    }
    if (isObject(field) && "value" in field) {
      if (field.verification && field.verification !== "confirmed" && field.verification !== "needs_review") {
        return "";
      }
      return unwrap(field.value);
    }
    return "";
  }

  function regionText(value) {
    if (!value) return "";
    if (typeof value === "string") return value.trim();
    if (!isObject(value)) return "";
    const province = unwrap(value.province) || value.province || "";
    const city = unwrap(value.city) || value.city || "";
    const district = unwrap(value.district) || value.district || "";
    return [province, city, district].filter(Boolean).join(" / ");
  }

  function recordList(profile, key) {
    const list = profile && Array.isArray(profile[key]) ? profile[key] : [];
    return list.filter(Boolean);
  }

  function confirmedOrText(field) {
    if (isObject(field) && field.verification === "needs_review") {
      return unwrap(field);
    }
    return unwrap(field);
  }

  function highestEducation(records) {
    return records.find((item) => confirmedOrText(item.isHighestDegree) === "是") || null;
  }

  function flattenProfile(profile) {
    const basic = (profile && profile.basic) || {};
    const education = recordList(profile, "education").map((item) => ({
      id: item.id || "",
      school: confirmedOrText(item.school),
      college: confirmedOrText(item.college),
      schoolLocation: regionText(item.schoolLocation),
      degree: confirmedOrText(item.level) || confirmedOrText(item.academicDegree) || confirmedOrText(item.degree),
      major: confirmedOrText(item.major),
      majorCategory: confirmedOrText(item.majorCategory),
      tutorName: confirmedOrText(item.tutorName),
      laboratory: confirmedOrText(item.laboratory),
      labLevel: confirmedOrText(item.labLevel),
      researchDirection: confirmedOrText(item.researchDirection),
      start: item.period ? item.period.start || "" : item.start || "",
      end: item.period ? item.period.end || "" : item.end || "",
      studyMode: confirmedOrText(item.studyMode),
      isHighestDegree: confirmedOrText(item.isHighestDegree),
      ranking: confirmedOrText(item.majorRanking) || confirmedOrText(item.ranking) || confirmedOrText(item.classRanking)
    }));
    const highest = highestEducation(education);
    return {
      fullName: confirmedOrText(basic.fullName),
      gender: confirmedOrText(basic.gender),
      phone: confirmedOrText(basic.phone),
      email: confirmedOrText(basic.email),
      idNumber: confirmedOrText(basic.idNumber),
      birthDate: confirmedOrText(basic.birthDate),
      nativePlace: regionText(basic.nativePlace) || confirmedOrText(basic.nativePlace),
      currentLocation: regionText(basic.currentLocation) || confirmedOrText(basic.currentLocation),
      ethnicity: confirmedOrText(basic.ethnicity),
      school: highest?.school || "",
      graduationDate: highest?.end || "",
      degreeType: highest?.studyMode || "",
      highestDegree: highest?.degree || "",
      education,
      work: recordList(profile, "work").map((item) => ({
        id: item.id || "",
        organization: confirmedOrText(item.organization),
        role: confirmedOrText(item.role),
        start: item.period ? item.period.start || "" : item.start || "",
        end: item.period ? item.period.end || "" : item.end || "",
        description: confirmedOrText(item.description)
      })),
      internships: recordList(profile, "internships").map((item) => ({
        id: item.id || "",
        organization: confirmedOrText(item.organization),
        role: confirmedOrText(item.role),
        start: item.period ? item.period.start || "" : item.start || "",
        end: item.period ? item.period.end || "" : item.end || "",
        description: confirmedOrText(item.description)
      })),
      projects: recordList(profile, "projects").map((item) => ({
        id: item.id || "",
        name: confirmedOrText(item.name),
        role: confirmedOrText(item.role),
        start: item.period ? item.period.start || "" : item.start || "",
        end: item.period ? item.period.end || "" : item.end || "",
        description: confirmedOrText(item.description)
      })),
      campusActivities: recordList(profile, "campusActivities").map((item) => ({
        id: item.id || "",
        name: confirmedOrText(item.name),
        organization: confirmedOrText(item.organization),
        role: confirmedOrText(item.role),
        start: item.period ? item.period.start || "" : item.start || "",
        end: item.period ? item.period.end || "" : item.end || "",
        description: confirmedOrText(item.description),
        achievements: confirmedOrText(item.achievements)
      })),
      papers: recordList(profile, "papers").map((item) => ({
        id: item.id || "",
        title: confirmedOrText(item.title),
        authorOrder: confirmedOrText(item.authorOrder),
        publishedAt: confirmedOrText(item.publishedAt),
        venue: confirmedOrText(item.venue),
        details: confirmedOrText(item.details)
      })),
      patents: recordList(profile, "patents").map((item) => ({
        type: confirmedOrText(item.type),
        name: confirmedOrText(item.name),
        registrationNumber: confirmedOrText(item.registrationNumber),
        registrationDate: confirmedOrText(item.registrationDate),
        inventorOrder: confirmedOrText(item.inventorOrder),
        summary: confirmedOrText(item.summary)
      })),
      awards: recordList(profile, "awards").map((item) => ({
        id: item.id || "",
        type: confirmedOrText(item.type),
        name: confirmedOrText(item.name),
        date: confirmedOrText(item.date),
        level: confirmedOrText(item.level),
        description: confirmedOrText(item.description)
      })),
      languages: recordList(profile, "languages").map((item) => ({
        id: item.id || "",
        name: confirmedOrText(item.name),
        proficiency: confirmedOrText(item.proficiency),
        certificate: confirmedOrText(item.certificate),
        score: confirmedOrText(item.score)
      })),
      portfolio: recordList(profile, "portfolio").map((item) => ({
        id: item.id || "",
        name: confirmedOrText(item.name),
        url: confirmedOrText(item.url),
        fileName: confirmedOrText(item.fileName),
        fileType: confirmedOrText(item.fileType),
        fileSize: confirmedOrText(item.fileSize)
      })),
      selfEvaluation: confirmedOrText(profile.selfEvaluation)
    };
  }

  root.JdPocProfile = {
    unwrap,
    regionText,
    flattenProfile
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
