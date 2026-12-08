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
  collectHotjobSnapshot,
  hotjobDetailUrl,
  hotjobSource,
  normalizeHotjobJob,
  type HotjobCollectorOptions,
  type HotjobSourceConfig,
} from './hotjob.ts';
