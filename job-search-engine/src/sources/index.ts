/** 岗位来源台账公共入口。 */
export {
  attributionStatusValues,
  officialSourceCandidateSchema,
  pageTypeValues,
  parseSourceClusterRecord,
  platformFamilyValues,
  sourceClusterRecordSchema,
  validateOfficialSourceCandidate,
  type OfficialSourceCandidate,
  type SourceClusterRecord,
  type SourceLedgerError,
} from './official-source-schema';
export {
  convertSourceClusterRecord,
  convertSourceClusterRecords,
  filterSourceClusterRecordsBySnapshot,
  type DiscoverySnapshot,
  type DiscoverySnapshotRecord,
  type FilteredSourceClusterRecords,
} from './official-source';
export { canonicalizeEntryUrl, createSourceId, entryUrlHostname, UnsafeSourceUrlError } from './url';
