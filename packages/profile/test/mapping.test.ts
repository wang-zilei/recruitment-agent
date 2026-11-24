/** Verify one canonical source per fact, many label aliases and non-mutating derivations. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldCatalog, matchProfileField, resolveFormMapping, resolveProfileFact, type FormMappingRule } from '../src/index'
import { testProfile } from '../../../tests/support/profile'

const field = (label: string, name = '') => ({ label, name, ariaLabel: '', controlType: 'text' as const })

test('aliases map many-to-one without prefix stealing or crossing sections', () => {
  for (const label of ['学校', '学校名称', '毕业院校', '就读院校', '毕业学校']) assert.equal(matchProfileField(field(label), 'education'), 'education[].school')
  assert.equal(matchProfileField(field('公司名称'), 'work'), 'work[].organization')
  assert.equal(matchProfileField(field('公司名称'), 'education'), null)
  assert.equal(matchProfileField(field('最高学历毕业时间'), 'basic'), 'derived.highestGraduation')
  assert.equal(matchProfileField(field('毕业时间（月）'), 'basic'), 'derived.highestGraduation')
  assert.equal(matchProfileField(field('手机区号'), 'basic'), 'derived.phoneCountryCode')
  assert.equal(matchProfileField(field('紧急联系人手机号'), 'basic'), 'basic.emergencyPhone')
  assert.equal(matchProfileField(field('紧急人联系电话'), 'basic'), 'basic.emergencyPhone')
  assert.equal(matchProfileField(field('国籍/地区'), 'basic'), 'basic.nationality')
  assert.equal(matchProfileField(field('出生日期（年龄）'), 'basic'), 'basic.birthDate')
  assert.equal(matchProfileField(field('婚姻状况'), 'basic'), 'basic.maritalStatus')
  assert.equal(matchProfileField(field('身高(cm)'), 'basic'), 'basic.height')
  assert.equal(matchProfileField(field('体重（kg）'), 'basic'), 'basic.weight')
  assert.equal(matchProfileField(field('受教育类型'), 'education'), 'education[].studyMode')
  assert.equal(matchProfileField(field('英语等级'), 'languages'), 'languages[].certificate')
  assert.equal(matchProfileField(field('英语分数'), 'languages'), 'languages[].score')
  assert.equal(matchProfileField(field('英语证书获得时间'), 'languages'), 'languages[].certificateDate')
  assert.equal(matchProfileField(field('微信号'), 'basic'), 'basic.wechat')
  assert.equal(matchProfileField(field('其它技能'), 'basic'), 'basic.skills')
  assert.equal(matchProfileField(field('个人爱好'), 'basic'), 'basic.hobbies')
  assert.equal(matchProfileField(field('听说能力'), 'languages'), 'languages[].proficiency')
  assert.equal(matchProfileField(field('读写能力'), 'languages'), 'languages[].proficiency')
  assert.equal(matchProfileField(field('是否有获得校级以上奖学金'), 'awards'), 'derived.hasScholarship')
  assert.equal(matchProfileField(field('职位名称'), 'internships'), 'internships[].role')
  assert.equal(matchProfileField(field('工作职责'), 'internships'), 'internships[].description')
  assert.equal(matchProfileField(field('实习成果'), 'internships'), null)
  assert.equal(matchProfileField(field('职务'), 'projects'), 'projects[].role')
  assert.equal(matchProfileField(field('项目中职责'), 'projects'), 'projects[].responsibilities')
  assert.equal(matchProfileField(field('成果类型'), 'patents'), 'patents[].type')
  assert.equal(matchProfileField(field('专利名称'), 'patents'), 'patents[].name')
  assert.equal(matchProfileField(field('软著登记号'), 'patents'), 'patents[].registrationNumber')
  assert.equal(matchProfileField(field('登记日期'), 'patents'), 'patents[].registrationDate')
  assert.equal(matchProfileField(field('发明人排名'), 'patents'), 'patents[].inventorOrder')
  assert.equal(matchProfileField(field('证书名称'), 'certificates'), 'certificates[].name')
  assert.equal(matchProfileField(field('发证机构'), 'certificates'), 'certificates[].issuer')
  assert.equal(matchProfileField(field('奖项类型'), 'awards'), 'awards[].type')
  assert.equal(matchProfileField(field('获奖情况'), 'awards'), 'awards[].description')
  assert.equal(matchProfileField(field('职位名称'), null), null)
  assert.equal(matchProfileField(field('最高学历是否全日制', 'degree'), 'education'), null)
  assert.equal(matchProfileField(field('专业排名'), 'education'), 'education[].majorRanking')
  assert.equal(matchProfileField(field('班级排名'), 'education'), 'education[].classRanking')
  assert.equal(matchProfileField(field('学位'), 'education'), 'education[].academicDegree')
  assert.equal(matchProfileField(field('学历'), 'education'), 'education[].level')
  assert.equal(matchProfileField(field('备用联系电话'), 'basic'), null)
  assert.equal(matchProfileField(field('现居城市'), 'basic'), 'basic.currentLocation.city')
  assert.equal(matchProfileField(field('学校城市'), 'basic'), null)
  assert.equal(matchProfileField(field('专业排名'), 'work'), null)
})

test('education summaries retain source record IDs and never write back', () => {
  const profile = testProfile(), before = structuredClone(profile)
  const resolved = resolveProfileFact(profile, 'derived.highestSchool')!
  assert.equal(resolved.value, 'TEST_SCHOOL_B')
  assert.equal(resolved.source.type, 'derived')
  assert.deepEqual(resolved.source.recordIds, ['test-education-1'])
  assert.equal(resolveProfileFact(profile, 'derived.bachelorSchool')?.value, 'TEST_SCHOOL_A')
  assert.deepEqual(profile, before)
  profile.education.push({ ...profile.education[1], id: 'conflict' })
  assert.equal(resolveProfileFact(profile, 'derived.highestSchool'), undefined)
})

test('phone country code derives only from explicit or unambiguous confirmed phone facts', () => {
  const profile = testProfile()
  profile.basic.phone = '+86 13900000000'
  assert.deepEqual(resolveProfileFact(profile, 'derived.phoneCountryCode'), {
    value: '+86',
    source: { type: 'derived', path: 'derived.phoneCountryCode', inputPaths: ['basic.phone'] },
  })
  profile.basic.phone = '00852 91234567'
  assert.equal(resolveProfileFact(profile, 'derived.phoneCountryCode')?.value, '+852')
  profile.basic.phone = '13900000000'
  assert.equal(resolveProfileFact(profile, 'derived.phoneCountryCode')?.value, '+86')
  profile.basic.phone = '00000000000'
  assert.equal(resolveProfileFact(profile, 'derived.phoneCountryCode'), undefined)
})

test('scholarship gate answers yes only from an award that names a scholarship', () => {
  const profile = testProfile()
  profile.awards = [{ ...profile.awards[0], id: 'award-scholarship', name: '国家励志奖学金' }]
  assert.deepEqual(resolveProfileFact(profile, 'derived.hasScholarship'), {
    value: '是',
    source: { type: 'derived', path: 'derived.hasScholarship', inputPaths: ['awards[].name'], recordIds: ['award-scholarship'] },
  })
  profile.awards = [{ ...profile.awards[0], id: 'award-honor', name: '优秀学生干部' }]
  assert.equal(resolveProfileFact(profile, 'derived.hasScholarship'), undefined)
})

test('unknown levels, multiple highest markers and ambiguous legacy values never become facts', () => {
  const profile = testProfile()
  profile.education[0].level = ''; profile.education[0].academicDegree = ''
  profile.education[0].degree = '未知'
  assert.equal(resolveProfileFact(profile, 'derived.highestSchool'), undefined)
  profile.education.forEach(row => { row.isHighestDegree = '是' })
  assert.equal(resolveProfileFact(profile, 'derived.highestSchool'), undefined)
  profile.education[0].degree = '硕士'
  assert.equal(resolveProfileFact(profile, 'education[].academicDegree', 0), undefined)
  assert.equal(resolveProfileFact(profile, 'education[].level', 0), undefined)
  profile.education[0].degree = '本科'
  assert.equal(resolveProfileFact(profile, 'education[].level', 0)?.value, '本科')
  assert.deepEqual(resolveProfileFact(profile, 'education[].level', 0)?.source.inputPaths, ['education[].degree'])
  assert.equal(resolveProfileFact(profile, 'education[].school', 99), undefined)
  assert.equal(new Set(fieldCatalog.map(field => field.path)).size, fieldCatalog.length)
})

test('highest marker conflicting with a higher level is manual, not an arbitrary record choice', () => {
  const profile = testProfile()
  profile.education[0].isHighestDegree = '是'
  assert.equal(resolveProfileFact(profile, 'derived.highestSchool'), undefined)
  profile.education[0].isHighestDegree = ''
  profile.education[1].level = '未取得博士学历'
  assert.equal(resolveProfileFact(profile, 'derived.highestSchool'), undefined)
})

test('tenant mappings are hostname/route scoped and conflict rather than picking an arbitrary path', () => {
  const page = { url: 'https://tenant.test/form', hostname: 'tenant.test', title: '', platform: 'beisen' as const }
  const rules: FormMappingRule[] = [
    { id: 'platform', revision: 1, platform: 'beisen', group: 'education', label: '院校信息', path: 'education[].school' },
    { id: 'tenant', revision: 2, hostname: 'tenant.test', pathname: '/form', group: 'education', label: '院校信息', path: 'education[].college' },
  ]
  assert.equal(resolveFormMapping(page, field('院校信息'), 'education', rules).path, 'education[].college')
  assert.equal(resolveFormMapping({ ...page, hostname: 'other.test', url: 'https://other.test/form' }, field('院校信息'), 'education', rules).path, 'education[].school')
  assert.equal(resolveFormMapping({ ...page, url: 'https://tenant.test/list' }, field('院校信息'), 'education', rules).path, 'education[].school')
  assert.equal(resolveFormMapping(page, field('院校信息'), 'education', [...rules, { ...rules[1], id: 'conflict', path: 'education[].major' }]).path, null)
})
