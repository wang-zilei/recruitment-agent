/** Export only current HTTP-run records; legacy browser results are never merged into successes. */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) throw new Error("Usage: npm run export -- data/run.json outputs/<thread>/http-pilot.xlsx");
const modules = process.env.CODEX_WORKSPACE_NODE_MODULES ?? path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules");
const bundledRequire = createRequire(path.join(modules,"package.json"));
const { Workbook, SpreadsheetFile } = await import(pathToFileURL(bundledRequire.resolve("@oai/artifact-tool")).href);
const run = JSON.parse(await fs.readFile(inputPath,"utf8"));
if (run.browser_used !== false || run.schema_version !== "0.1") throw new Error("Not a validated browser-free run");
const workbook = Workbook.create();
const companySheet=workbook.worksheets.add("公司底表"), jobsSheet=workbook.worksheets.add("岗位底表"), sourceSheet=workbook.worksheets.add("采集结果"), notes=workbook.worksheets.add("口径");
const colors={ink:"#202D2A",header:"#233D36",muted:"#63716C",stripe:"#F2F6F4",amber:"#FFF3D6"};
const date=value=>value?new Date(new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))+"T00:00:00Z"):null;
function colName(index){let name="";for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;}
function table(sheet,title,headers,rows,widths){
  const last=colName(headers.length-1),end=rows.length+4;
  sheet.showGridLines=false;
  sheet.getRange(`A1:${last}${end}`).format.font={name:"Arial",size:10,color:colors.ink};
  sheet.getRange("A2").values=[[title]];sheet.getRange("A2").format.font={size:16,bold:true};
  sheet.getRange("A3").values=[[`纯 HTTP 运行 ${run.run_id}；公司属性为历史种子，未作本轮工商核验`]];
  sheet.getRange("A3").format.font={size:10,color:colors.muted};
  sheet.getRange(`A4:${last}4`).values=[headers];
  if(rows.length)sheet.getRange(`A5:${last}${end}`).values=rows.map(row=>row.map(value=>typeof value==="string"&&value.startsWith("=")?`'${value}`:value));
  const header=sheet.getRange(`A4:${last}4`);header.format.fill=colors.header;header.format.font={bold:true,color:"#FFFFFF"};header.format.rowHeight=30;header.format.wrapText=true;
  if(rows.length){
    const body=sheet.getRange(`A5:${last}${end}`);body.format.wrapText=true;body.format.verticalAlignment="top";body.format.rowHeight=48;
    for(let i=0;i<rows.length;i++)if(i%2===1)sheet.getRange(`A${i+5}:${last}${i+5}`).format.fill=colors.stripe;
    const native=sheet.tables.add(`A4:${last}${end}`,true,`Table${workbook.worksheets.items.indexOf(sheet)+1}`);native.style="TableStyleLight1";native.showBandedRows=false;
  }
  widths.forEach((width,index)=>sheet.getRange(`${colName(index)}1:${colName(index)}${end}`).format.columnWidth=width);
  sheet.freezePanes.freezeRows(4);sheet.freezePanes.freezeColumns(2);
  return end;
}
const companyEnd=table(companySheet,"公司底表（HTTP试点）",["公司ID","公司名称","公司性质（种子）","行业（种子）","属性核验状态","官方招聘入口","本轮岗位数","本轮采集状态","公司属性参考链接"],run.companies.map(company=>{const source=run.sources.find(item=>item.company_id===company.id);return[company.id,company.name,company.nature,company.industry,"待核验：历史种子",company.careers_url,run.jobs.filter(job=>job.company_id===company.id).length,source?.status??"not_run",company.company_evidence_url];}),[12,20,25,26,25,55,14,20,55]);
const companyNames=new Map(run.companies.map(item=>[item.id,item.name]));
if(run.jobs.length){const end=run.jobs.length+4;jobsSheet.getRange(`A5:B${end}`).setNumberFormat("@");jobsSheet.getRange(`E5:E${end}`).setNumberFormat("@");}
const jobEnd=table(jobsSheet,"岗位底表（本轮HTTP新采集）",["岗位ID","公司ID","公司名称","岗位名称","来源岗位ID","招聘类型","批次","工作地点","职位类别","专业要求原文证据","学历原文证据","发布时间","更新时间","职位描述（原文）","任职要求（原文）","来源链接","HTTP接口","采集方法","最近采集日期","内容SHA256"],run.jobs.map(job=>[job.id,job.company_id,companyNames.get(job.company_id),job.title,job.source_job_id,job.recruiting_type,job.batch,job.locations.join("、")||"未核实",job.job_family,job.major_evidence||"未明确（不等于不限）",job.education_evidence||"未明确",date(job.posted_at),date(job.updated_at),job.description,job.requirements,job.source_url,job.endpoint_url,job.collection_method,date(job.last_seen_at),job.content_hash]),[24,12,20,42,30,14,30,26,22,52,52,13,13,80,80,58,58,22,14,24]);
if(run.jobs.length){jobsSheet.getRange(`L5:M${jobEnd}`).setNumberFormat("yyyy-mm-dd");jobsSheet.getRange(`S5:S${jobEnd}`).setNumberFormat("yyyy-mm-dd");jobsSheet.getRange(`A5:T${jobEnd}`).format.autofitRows();}
const sourceEnd=table(sourceSheet,"10家公司纯HTTP运行记录",["公司ID","公司名称","结果","能力范围","岗位数","请求次数","原因","限制","HTTP证据"],run.sources.map(source=>[source.company_id,source.company_name,source.status,source.capability,source.job_count,source.requests,source.reason,source.issues.join("\n"),source.evidence.map(item=>`${item.method} ${item.http_status} ${item.url}\nsha256=${item.sha256}`).join("\n")]),[12,20,20,24,12,12,40,55,85]);
sourceSheet.getRange(`A5:I${sourceEnd}`).format.autofitRows();
table(notes,"采集口径",["项目","说明"],[
  ["本轮实测",`${run.companies.length}家公司，${run.jobs.length}条岗位。browser_used=false。没有读取浏览器Cookie或登录态。`],
  ["不是全量",`每家公司最多${run.policy.max_jobs_per_company}条、${run.policy.max_pages}页；本轮是连通与字段验证，不是岗位总量。`],
  ["发现与刷新","list_discovery表示本轮读取了列表；known_details只刷新已知岗位ID，不能宣传为新岗位发现。"],
  ["来源限制","这些为官网页面内部公开接口，不是承诺稳定的开放API。403/429/登录重定向即停止。"],
  ["未知字段","缺失专业要求不等于不限；字段不从历史Excel或其他岗位补入。公司性质、行业仅保留种子并标待核验。"],
  ["原文与日期","描述和要求保留官方原文。发布时间和更新时间按原始字段分列，日期按北京时间展示。"],
  ["岗位状态","observed只表示本轮收到岗位数据；未实现完整失效检测，不宣称已证明持续在招。"],
  ["断点续跑","每家公司完成后原子写checkpoint；--resume只跳过已处理公司，包括受限记录。复测请另设输出路径。"],
  ["旧结果边界","旧浏览器Excel不合并到本轮成功数。本工作簿所有岗位行必须来自本轮HTTP结果。"],
],[24,120]);
notes.getRange("A5:B13").format.autofitRows();
workbook.recalculate();
const errors=await workbook.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!|#SPILL!",options:{useRegex:true,maxResults:50}});
console.log(errors.ndjson);
await fs.mkdir(path.dirname(outputPath),{recursive:true});
const previewDir=path.resolve(".local/http-previews");await fs.mkdir(previewDir,{recursive:true});
for(const [sheetName,range,suffix]of[["公司底表",`A1:I${companyEnd}`,""],["岗位底表",`A1:M${Math.min(jobEnd,7)}`,""],["岗位底表",`N4:O${Math.min(jobEnd,7)}`,"-原文"],["采集结果",`A1:I${sourceEnd}`,""],["口径","A1:B13",""]]){
  const png=await workbook.render({sheetName,range,scale:1,format:"png"});await fs.writeFile(path.join(previewDir,`${sheetName}${suffix}.png`),new Uint8Array(await png.arrayBuffer()));
}
const output=await SpreadsheetFile.exportXlsx(workbook);await output.save(outputPath);
console.log(JSON.stringify({output:outputPath,jobs:run.jobs.length}));
