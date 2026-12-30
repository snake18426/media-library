/**
 * 全局类型别名（无顶层 import/export，因此对整个项目可见）。
 * 具体定义集中在 ./types.ts，此处只负责让 app / server 两侧无需重复 import type。
 */
type MovieInfo = import('./types').MovieInfo
type MovieListItem = import('./types').MovieListItem
type ScrapeInfo = import('./types').ScrapeInfo
type ScrapeSettings = import('./types').ScrapeSettings
type PlaybackSettings = import('./types').PlaybackSettings
type AutoScanSettings = import('./types').AutoScanSettings
type Library = import('./types').Library
type VideoEncoderPreference = import('./types').VideoEncoderPreference
type AppSettings = import('./types').AppSettings
type TaskRecord = import('./types').TaskRecord
type TaskStatus = import('./types').TaskStatus
type ProgressUpdater = import('./types').ProgressUpdater
type ScanOptions = import('./types').ScanOptions
type ScrapeOptions = import('./types').ScrapeOptions
type SiteKey = import('./types').SiteKey
type SourcePriority = import('./types').SourcePriority
type SourceFieldKey = import('./types').SourceFieldKey
type FieldSourceMap = import('./types').FieldSourceMap
type FieldSources = import('./types').FieldSources
type ActorProfileSource = import('./types').ActorProfileSource
type DataSourceEntry = import('./types').DataSourceEntry
type DataSourceInfo = import('./types').DataSourceInfo
type WsMessage = import('./types').WsMessage
type GlobalAppState = import('./types').GlobalAppState
type FaceBox = import('./types').FaceBox
type ApiResult<T = Record<string, unknown>> = import('./types').ApiResult<T>
type ErrorLike = import('./types').ErrorLike
