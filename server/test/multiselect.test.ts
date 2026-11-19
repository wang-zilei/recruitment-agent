/** 文件作用：服务端测试，使用测试占位值验证接口、状态机和安全边界。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { testProfile } from '../../tests/support/profile'
import { analyze, plan } from '../src/planner'
import { field, snapshot } from './helpers'
import type { MemoryCandidate } from '@recruitment/contracts'
test('checkbox answers require one unique offered option for every confirmed choice', () => {
  const page = snapshot([field('cities', '可接受的工作城市', { controlType: 'checkbox', options: [{ id: 'sh', label: '上海市', value: '上海市' }, { id: 'bj', label: '北京市', value: '北京市' }] })])
  const memory: MemoryCandidate = { id: 'memory', sessionId: 'session', resumeId: 'resume', hostname: 'example.com', sourceLabel: '可接受的工作城市', value: '上海市 / 北京市', scope: 'application', confidence: 'observed', profilePath: null, status: 'confirmed', createdAt: '2026-10-11T00:00:00.000Z' }
  const result = plan(page, analyze(page), testProfile(), '', [memory])
  assert.equal(result.actions[0].type, 'choose_checkbox')
  assert.deepEqual(result.actions[0].value, ['上海市', '北京市'])
  memory.value = '上海市 / 不存在的城市'
  assert.equal(plan(page, analyze(page), testProfile(), '', [memory]).actions.length, 0)
})
