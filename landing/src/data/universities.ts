import catalog from '../../assets/universities/catalog.json'

export type WallVariant = 'white' | 'original'

export type UniversityLogo = {
  id: string
  nameZh: string
  nameEn: string
  format: 'PNG' | 'SVG'
  width: number
  height: number
  originalPath: string
  whitePath: string
  originalUrl: string
  whiteUrl: string
}

type AssetModuleMap = Record<string, string>

const originalModules = import.meta.glob(
  '../../assets/universities/original/*.{png,svg}',
  { eager: true, query: '?url', import: 'default' },
) as AssetModuleMap

const whiteModules = import.meta.glob(
  '../../assets/universities/white/*.{png,svg}',
  { eager: true, query: '?url', import: 'default' },
) as AssetModuleMap

function resolveAssetUrl(modules: AssetModuleMap, relativePath: string) {
  const key = `../../assets/universities/${relativePath}`
  const url = modules[key]
  if (!url) {
    throw new Error(`缺少高校 Logo 素材：${relativePath}`)
  }
  return url
}

/** 从资产目录清单生成页面可用的 Logo 数据，避免页面与 catalog 双维护。 */
export const universities: UniversityLogo[] = catalog.items.map((item) => ({
  id: item.id,
  nameZh: item.nameZh,
  nameEn: item.nameEn,
  format: item.format as 'PNG' | 'SVG',
  width: item.width,
  height: item.height,
  originalPath: item.original,
  whitePath: item.white,
  originalUrl: resolveAssetUrl(originalModules, item.original),
  whiteUrl: resolveAssetUrl(whiteModules, item.white),
}))
