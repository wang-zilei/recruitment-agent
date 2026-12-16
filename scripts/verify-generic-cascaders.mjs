/** 用本地隔离安装的 Vue 2 与 Element UI 验证级联控件的真实数据绑定，不访问招聘页。 */
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const deps = resolve('.local/element/node_modules')
const bundle = await build({
  stdin: {
    contents: [
      "export { PageCapture } from './extension/src/capture'",
      "export { FormExecutor } from './extension/src/executor'",
      "export { planOffline } from './extension/src/planner'",
      "export { VERSION } from './extension/src/client'",
      "export { testProfile } from './tests/support/profile'",
    ].join('\n'),
    resolveDir: process.cwd(), loader: 'ts',
  },
  bundle: true, write: false, format: 'iife', globalName: 'fixture', platform: 'browser',
})
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1200, height: 800 } })
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ body: '<!doctype html><title>招聘申请</title><div id="app"></div>', contentType: 'text/html;charset=utf-8' })
    : route.abort())
  await page.goto('https://fixture.invalid/apply')
  await page.addStyleTag({ path: resolve(deps, 'element-ui/lib/theme-chalk/index.css') })
  await page.addStyleTag({ content: '.el-form-item{display:flex;margin:14px}.el-form-item__label{width:140px}.el-cascader{width:520px}' })
  for (const file of ['vue/dist/vue.min.js', 'element-ui/lib/index.js']) await page.addScriptTag({ path: resolve(deps, file) })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const report = await page.evaluate(async () => {
    const dictionaries = [
      ['国籍', true, [['亚洲', '中国'], ['亚洲', '日本']]],
      ['籍贯', true, [['吉林省', '长春市', '朝阳区'], ['北京市', '北京市', '朝阳区']]],
      ['毕业学校', true, [['中国', '江苏省', '示范测试大学'], ['中国', '湖北省', '示范测试大学南校区']]],
      ['校区所在地址', false, [['北京市', '北京市', '海淀区'], ['湖北省', '武汉市', '武昌区']]],
      ['专业', true, [['管理学', '工商管理类', '工商管理'], ['管理学', '工商管理类', '其他专业']]],
    ]
    const rows = dictionaries.map(([name, filterable, paths], i) => {
      let id = i * 100
      const options = []
      for (const path of paths) {
        let nodes = options
        for (const [index, itemName] of path.entries()) {
          let node = nodes.find(item => item.itemName === itemName)
          if (!node) {
            node = { id: String(++id), itemName }
            nodes.push(node)
          }
          if (index < path.length - 1) nodes = node.children ??= []
        }
      }
      return { name, filterable, options, value: [] }
    })
    const vm = new Vue({
      el: '#app', data: { rows, year: '' },
      template: `<main>
        <section v-for="(title,i) in ['基本信息','教育经历']" :key="i">
          <h2>{{title}}</h2><div class="record">
            <div v-for="(row,k) in rows" v-if="(k<2)===(i===0)" :key="k" class="el-form-item">
              <label class="el-form-item__label">{{row.name}}</label>
              <el-cascader v-model="row.value" :options="row.options" :filterable="row.filterable"
                :props="{label:'itemName',value:'id'}" clearable></el-cascader>
            </div>
            <div v-if="i===1" class="el-form-item">
              <label class="el-form-item__label">入学年份</label>
              <el-date-picker v-model="year" type="year" value-format="yyyy" placeholder="请选择年份"
                default-value="2035-01-01"></el-date-picker>
            </div>
          </div>
        </section>
        <button type="button" id="pageSave">保存</button>
      </main>`,
    })
    await vm.$nextTick()
    const clicks = []
    document.addEventListener('click', event => {
      if (event.target.closest('.el-cascader-node,.el-cascader__suggestion-item,#pageSave')) clicks.push(event.target.textContent.trim())
    }, true)
    const profile = fixture.testProfile()
    profile.basic.nativePlace = { province: '吉林省', city: '长春市', district: '朝阳区' }
    profile.basic.nationality = '中国'
    profile.education = [{
      ...profile.education[0], school: '示范测试大学', major: '工商管理',
      schoolLocation: { province: '北京市', city: '北京市', district: '海淀区' },
    }]
    const capture = new fixture.PageCapture(document)
    const plan = fixture.planOffline(capture.capture(), profile)
    const runner = new fixture.FormExecutor(capture)
    const results = await runner.execute(plan)
    await new Promise(resolve => setTimeout(resolve, 450))
    capture.capture()
    return {
      version: fixture.VERSION, element: window.ELEMENT.version, vue: Vue.version, year: vm.year,
      displayedYear: document.querySelector('.el-date-editor input')?.value,
      fields: results.map(item => runner.recheck(item)), clicks, ids: vm.rows.map(row => row.value),
      values: [...document.querySelectorAll('.el-cascader input')].map(input => input.value),
      expanded: document.querySelectorAll('input[aria-expanded=true]').length,
    }
  })
  console.log(JSON.stringify(report, null, 2))
  assert.equal(report.element, '2.15.14')
  assert.deepEqual(report.ids, [['1', '2'], ['101', '102', '103'], ['201', '202', '203'], ['301', '302', '303'], ['401', '402', '403']])
  assert.deepEqual(report.values, ['亚洲 / 中国', '吉林省 / 长春市 / 朝阳区', '中国 / 江苏省 / 示范测试大学', '北京市 / 北京市 / 海淀区', '管理学 / 工商管理类 / 工商管理'])
  assert.deepEqual(report.clicks, [...report.values.slice(0, 3), '北京市', '北京市', '海淀区', report.values[4]])
  assert.equal(report.year, '2019')
  assert.equal(report.displayedYear, '2019')
  assert.equal(report.fields.filter(field => field.verified && field.status === 'filled').length, 6)
  assert.equal(report.expanded, 0)
} finally {
  await browser.close()
}
