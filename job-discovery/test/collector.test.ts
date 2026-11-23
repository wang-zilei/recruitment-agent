/** Sanitized fixtures verify facts, access boundaries, schema failures and bounded discovery. */
import assert from "node:assert/strict";
import test from "node:test";
import { collectAdapter, parseBaidu, parseKuaishou, parseMeituan, parsePdd, parseShopee, parseTencent } from "../src/adapters.ts";
import { HttpClient, cleanUrl, type ResponseData, type Transport } from "../src/http.ts";
import { normalizeJob, plain, readInitialState, sourceDate } from "../src/normalize.ts";
import { sources } from "../src/sources.ts";
import { RunSchema } from "../src/contracts.ts";

const json = (value: unknown): ResponseData => ({ status: 200, headers: { "content-type": "application/json" }, text: JSON.stringify(value) });
function client(transport: Transport, max = 4) {
  return new HttpClient(["example.com"], { requests: 0, max, deadline: Date.now() + 10000 }, max, 0, 1000, transport);
}
const seenAt = "2026-11-23T12:00:00.000Z";
const raw = { sourceJobId: "sample-001", title: "测试岗位", description: "公开岗位职责", requirements: "熟悉 Python 和数据分析", locations: ["北京"], sourceUrl: "https://example.com/jobs/1", endpointUrl: "https://example.com/api/jobs/1" };

test("HTML parser preserves text boundaries and drops scripts", () => {
  assert.equal(plain("<p>A &amp; B</p><script>private()</script><p>C<br>D</p>"), "A & B\nC\nD");
});
test("skills are not inferred as a major requirement", () => {
  assert.equal(normalizeJob("C001", raw, seenAt).major_evidence, null);
  assert.equal(normalizeJob("C001", {...raw,requirements:"具备专业能力、专业知识，发表专业期刊文章者优先"}, seenAt).major_evidence, null);
});
test("explicit major and education evidence stays verbatim", () => {
  const job = normalizeJob("C001", { ...raw, requirements: "本科及以上学历，计算机相关专业优先\n熟悉 Python" }, seenAt);
  assert.equal(job.major_evidence, "本科及以上学历，计算机相关专业优先");
  assert.equal(job.education_evidence, job.major_evidence);
});
test("source-local dates and unknown dates are separate", () => {
  assert.equal(sourceDate("2026-07-08"), "2026-07-07T16:00:00.000Z");
  assert.equal(sourceDate("2026-08-09 17:59:47"), "2026-08-09T09:59:47.000Z");
  assert.equal(sourceDate(null), null);
  assert.equal(sourceDate("近期"), null);
  assert.equal(sourceDate(0), null);
  assert.equal(sourceDate("2026-02-30"), null);
});
test("HTTP 200 NotLogin is classified as restricted", async () => {
  await assert.rejects(client(async()=>({status:200,headers:{},text:'{"error":"NotLogin"}'})).request("https://example.com/api"), /login_required_response/);
});
test("embedded SSR data accepts literal undefined but never executes it", () => {
  assert.equal(readInitialState('<script>window.__INITIAL_DATA__={"a":undefined,"b":[1,true]};window.other=1</script>').a,null);
  assert.throws(() => readInitialState('<script>window.__INITIAL_DATA__={"a":(()=>123)()}</script>'), /unsafe/);
  assert.throws(() => readInitialState('<script>window.__INITIAL_DATA__={"__proto__":{}}</script>'), /unsafe/);
});
test("200 HTML response is rejected as JSON", async () => {
  await assert.rejects(client(async () => ({ status:200,headers:{"content-type":"text/html"},text:"<html>shell</html>" })).json("https://example.com/api"), /html_shell/);
});
test("403 and 429 stop immediately without retries", async () => {
  for (const status of [403,429]) {
    let calls=0;
    await assert.rejects(client(async()=>{ calls++; return {status,headers:{},text:"denied"}; }).request("https://example.com/api"), new RegExp(`http_${status}`));
    assert.equal(calls,1);
  }
});
test("redirect cannot leak requests to another host or a login portal", async () => {
  let calls=0;
  await assert.rejects(client(async()=>{ calls++; return {status:302,headers:{location:"https://other.example/api"},text:""}; }).request("https://example.com/api"), /allowlist/);
  assert.equal(calls,1);
  await assert.rejects(client(async()=>({status:302,headers:{location:"https://example.com/login"},text:""})).request("https://example.com/api"), /login/);
});
test("request budget and credential query checks run before transport", async () => {
  let calls=0;
  const http=client(async()=>{calls++;return json({ok:true});},1);
  await http.json("https://example.com/api");
  await assert.rejects(http.json("https://example.com/api"),/budget/);
  await assert.rejects(http.json("https://example.com/api?token=secret"),/allowlist/);
  assert.equal(calls,1);
  assert.equal(cleanUrl("https://example.com/api?id=1&ctoken=secret#x"),"https://example.com/api?id=1");
});
test("network errors do not log raw transport messages", async () => {
  await assert.rejects(client(async()=>{throw new Error("secret transport payload");}).request("https://example.com/api"), /network_error_or_timeout/);
});
test("Baidu publish and update dates remain independent", () => {
  const mapped=parseBaidu({postId:"sample",name:"测试",workContent:"职责",serviceCondition:"计算机专业",workPlace:"北京,上海",publishDate:"2026-07-08",updateDate:"2026-07-21"});
  assert.equal(mapped.postedAt,"2026-07-08"); assert.equal(mapped.updatedAt,"2026-07-21");
  assert.deepEqual(mapped.locations,["北京","上海"]);
});
test("Kuaishou releaseTime is not replaced by updateTime", () => {
  const mapped=parseKuaishou({id:1,name:"测试",description:"职责",positionDemand:"要求",workLocationDicts:[{name:"北京"}],releaseTime:"2026-08-09 17:59:47",updateTime:1793111110000});
  assert.equal(mapped.postedAt,"2026-08-09 17:59:47"); assert.equal(mapped.updatedAt,1793111110000);
});
test("Meituan and PDD preserve raw text and explicit timestamps", () => {
  const mt=parseMeituan({status:1,data:{jobUnionId:"1",name:"测试",jobDuty:"职责原文",jobRequirement:"要求原文",cityList:[],firstPostTime:1786960999000,refreshTime:1786960999000}});
  assert.equal(mt.description,"职责原文"); assert.equal(mt.postedAt,1786960999000);
  const pdd=parsePdd({success:true,result:{id:"x",name:"测试",jobDuty:"职责",serveRequirement:"要求",workLocationName:"上海",releaseTime:1788315871000}});
  assert.equal(pdd.postedAt,1788315871000);
});
test("Tencent missing schema and large numeric IDs cannot silently pass", () => {
  assert.throws(()=>parseTencent({status:0,data:{title:"缺字段"}}));
  assert.throws(()=>parseTencent({status:0,data:{postId:1282707398326592512,title:"测试",desc:"职责",request:"要求",workCityList:[]}}));
});
test("Shopee location is not guessed from the Singapore careers hostname", () => {
  const mapped=parseShopee({id:1,job_id:"TEST-1",job_name:"Role",job_description:"<p>Work</p>",requirements:"<p>Degree</p>",city_id:2});
  assert.equal(mapped.locations,undefined);
});
test("repeated pages stop and duplicates are not counted twice", async () => {
  const source=sources.find(item=>item.key==="ant")!;
  let calls=0;
  const http=new HttpClient(source.hosts,{requests:0,max:5,deadline:Date.now()+10000},5,0,1000,async()=>{
    calls++; return json({success:true,totalCount:100,content:[{id:123,name:"测试岗位",description:"职责",requirement:"要求",workLocations:["北京"]},{id:124,name:"第二个岗位",description:"职责",requirement:"要求",workLocations:["上海"]}]});
  });
  const result=await collectAdapter(source,http,{maxJobs:2,maxPages:3,seenAt});
  assert.equal(result.jobs.length,2); assert.equal(calls,1);
});
test("multi-page discovery detects ignored page parameters", async () => {
  const source=sources.find(item=>item.key==="ant")!;
  let calls=0;
  const items=Array.from({length:20},(_,i)=>({id:i+1,name:`测试岗位${i}`,description:"职责",requirement:"要求",workLocations:["北京"]}));
  const http=new HttpClient(source.hosts,{requests:0,max:5,deadline:Date.now()+10000},5,0,1000,async()=>{
    calls++; return json({success:true,totalCount:100,content:items});
  });
  const result=await collectAdapter(source,http,{maxJobs:21,maxPages:3,seenAt});
  assert.equal(result.jobs.length,20); assert.equal(calls,2);
  assert.ok(result.issues.includes("repeated_page_stop"));
});
test("network failure after a valid page preserves only validated records", async () => {
  const source=sources.find(item=>item.key==="ant")!;
  let calls=0;
  const items=Array.from({length:20},(_,i)=>({id:i+1,name:`测试岗位${i}`,description:"职责",requirement:"要求",workLocations:["北京"]}));
  const http=new HttpClient(source.hosts,{requests:0,max:5,deadline:Date.now()+10000},5,0,1000,async()=>{
    if(++calls>1)throw new Error("network disconnected");
    return json({success:true,totalCount:100,content:items});
  });
  const result=await collectAdapter(source,http,{maxJobs:21,maxPages:2,seenAt});
  assert.equal(result.jobs.length,20);
  assert.ok(result.issues.includes("network_error_or_timeout"));
});
test("HTTP output must explicitly declare no browser use", () => {
  assert.equal(RunSchema.shape.browser_used.safeParse(true).success,false);
});
