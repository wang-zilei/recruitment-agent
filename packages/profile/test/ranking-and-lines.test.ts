/** 验证离散排名档位只做保守归并，以及单文本框逐行保留全部确认条目。 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { joinConfirmedLines, matchRankingBucket, sameConfirmedLines, sameRankingBucket } from '../src/index'

test('连续排名映射到覆盖它的最小档位，不伪造更优名次', () => {
  const options = ['TOP5%', 'TOP10%', 'TOP20%', 'TOP25%', 'TOP50%', '其他']
  assert.deepEqual(matchRankingBucket('TOP10%', options), { value: 'TOP10%', tier: 'exact' })
  assert.deepEqual(matchRankingBucket('前10%', options), { value: 'TOP10%', tier: 'normalized' })
  assert.deepEqual(matchRankingBucket('前15%', options), { value: 'TOP20%', tier: 'normalized' })
  assert.deepEqual(matchRankingBucket('排名前15%以内', options), { value: 'TOP20%', tier: 'normalized' })
  assert.deepEqual(matchRankingBucket('前30%', options), { value: 'TOP50%', tier: 'normalized' })
  assert.deepEqual(matchRankingBucket('前60%', options), { value: '其他', tier: 'fallback_other' })
  assert.equal(matchRankingBucket('前15%', ['TOP5%', 'TOP10%']), undefined, '页面没有覆盖档位时不得映射到前10%')
  assert.equal(matchRankingBucket('前60%', ['前5%', '前10%', '前20%']), undefined, '没有其他兜底时保持人工')
  assert.equal(matchRankingBucket('前10名', options), undefined, '名次不是百分比排名，不参与百分比归并')
})

test('单文本框按原序逐行合并并严格回读换行', () => {
  const text = joinConfirmedLines(['https://github.com/example/one', '  ', 'https://github.com/example/two\r\nhttps://github.com/example/three'])
  assert.equal(text, 'https://github.com/example/one\nhttps://github.com/example/two\nhttps://github.com/example/three')
  assert.equal(sameConfirmedLines('https://github.com/example/one\r\nhttps://github.com/example/two\nhttps://github.com/example/three\n', text), true)
  assert.equal(sameConfirmedLines('https://github.com/example/one https://github.com/example/two https://github.com/example/three', text), false)
  assert.equal(sameConfirmedLines('https://github.com/example/two\nhttps://github.com/example/one', text), false)
})

test('回读只接受目标按页面档位归并后的实际值', () => {
  assert.equal(sameRankingBucket('前15%', 'TOP20%'), true)
  assert.equal(sameRankingBucket('前15%', '前10%'), false, '不得把已选值当成更优档位')
  assert.equal(sameRankingBucket('前60%', '其他'), true)
  assert.equal(sameRankingBucket('前10名', '前20%'), false)
})
