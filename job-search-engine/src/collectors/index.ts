/** 岗位采集器公共入口。 */
export { CollectorHttpError, collectorErrorReason } from './http.ts';
export {
  collectFeishuSnapshot,
  feishuJtConfig,
  feishuSource,
  normalizeFeishuJob,
  type FeishuCollectorOptions,
  type FeishuSourceConfig,
} from './feishu.ts';
export {
  beisenSource,
  collectBeisenSnapshot,
  normalizeBeisenJob,
  type BeisenCollectorOptions,
  type BeisenSourceConfig,
} from './beisen.ts';
export {
  collectHotjobSnapshot,
  hotjobDetailUrl,
  hotjobSource,
  normalizeHotjobJob,
  type HotjobCollectorOptions,
  type HotjobSourceConfig,
} from './hotjob.ts';
export {
  collectTupu360Snapshot,
  parseTupu360DetailHtml,
  parseTupu360ListHtml,
  tupu360Source,
  type Tupu360CollectorOptions,
  type Tupu360SourceConfig,
} from './tupu360.ts';
export {
  collectMokaSnapshot,
  MOKA_PUBLIC_LIST_ENDPOINT,
  MOKA_PUBLIC_RESPONSE_IV,
  mokaJobUrl,
  mokaSource,
  normalizeMokaJob,
  splitMokaJobDescription,
  type MokaCollectorOptions,
  type MokaSourceConfig,
} from './moka.ts';
