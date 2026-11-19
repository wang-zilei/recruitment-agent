/** 文件作用：跨端集成测试，在内存中运行真实模块和模拟浏览器接口。 */
import { emptyProfile, emptyRecord } from '@recruitment/profile'
import { type Profile } from '@recruitment/contracts'


export function testProfile(): Profile {
  const profile = emptyProfile()
  profile.basic = { ...profile.basic, fullName: 'TEST_NAME', phone: '00000000000', email: 'test@example.invalid', gender: '女', birthDate: '2000-06-12', currentLocation: { province: '上海市', city: '上海市', district: '浦东新区' } }
  profile.basic.targetPosition = '产品经理'
  profile.education = [0, 1].map(index => ({ ...emptyRecord('education'), id: `test-education-${index}`, school: index ? 'TEST_SCHOOL_B' : 'TEST_SCHOOL_A', level: index ? '硕士' : '本科', academicDegree: index ? '硕士学位' : '学士学位', major: 'TEST_MAJOR', start: index ? '2023-09' : '2019-09', end: index ? '2026-06' : '2023-06' })) as Profile['education']
  profile.work = [{ ...emptyRecord('work'), id: 'test-work', organization: 'TEST_COMPANY', role: 'TEST_ROLE', start: '2024-07', end: '2026-09', description: 'TEST_DESCRIPTION' }] as Profile['work']
  profile.internships = [{ ...emptyRecord('internships'), id: 'test-intern', organization: 'TEST_ORGANIZATION', role: 'TEST_ROLE', start: '2023-07', end: '2023-12', description: 'TEST_DESCRIPTION' }] as Profile['internships']
  profile.projects = [{ ...emptyRecord('projects'), id: 'test-project', name: 'TEST_PROJECT', role: 'TEST_ROLE', start: '2025-03', end: '2025-09', description: 'TEST_DESCRIPTION' }] as Profile['projects']
  profile.papers = [{ ...emptyRecord('papers'), id: 'test-paper', title: 'TEST_TITLE', authorOrder: '第一作者', publishedAt: '2025-06', venue: 'TEST_VENUE', details: 'TEST_DETAILS' }] as Profile['papers']
  profile.languages = [{ ...emptyRecord('languages'), id: 'test-language', name: '英语', proficiency: '熟练', certificate: 'CET-6', score: '500' }] as Profile['languages']
  profile.portfolio = [{ ...emptyRecord('portfolio'), id: 'test-portfolio', name: 'TEST_PORTFOLIO', url: 'https://example.invalid/portfolio', fileName: 'test.pdf', fileType: 'application/pdf', fileSize: 1024 }] as Profile['portfolio']
  profile.awards = [{ ...emptyRecord('awards'), id: 'test-award', name: 'TEST_AWARD', date: '2025-06-01', level: '校级' }] as Profile['awards']
  profile.selfEvaluation = 'TEST_SELF_EVALUATION'
  return profile
}
