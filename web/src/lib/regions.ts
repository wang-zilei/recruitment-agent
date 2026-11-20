/**
 * 文件作用：本地行政区划数据和地区值格式化工具。
 * 输入输出：接收省市区值或地区树，输出地区选项和展示文本。
 * 副作用：只读取打包的本地 JSON 数据。
 */
import pca from '../data/pca.json'
import hmt from '../data/hk-mo-tw.json'

export type DivisionTree = Record<string, Record<string, string[]>>

export const divisionTree: DivisionTree = {
  ...(pca as DivisionTree),
  ...(hmt as DivisionTree),
}

export const provinces = Object.keys(divisionTree)

const skipCityNames = new Set(['市辖区', '县'])

export function citiesOf(province: string): string[] {
  return Object.keys(divisionTree[province] ?? {})
}

export function shouldSkipCity(province: string): boolean {
  const cities = citiesOf(province)
  return cities.length === 1 && skipCityNames.has(cities[0])
}

export function districtsOf(province: string, city: string): string[] {
  if (!province) return []
  if (shouldSkipCity(province)) {
    const onlyCity = citiesOf(province)[0]
    return divisionTree[province]?.[onlyCity] ?? []
  }
  return divisionTree[province]?.[city] ?? []
}

export function formatRegion(value: { province: string; city: string; district: string }): string {
  const parts = [value.province]
  if (value.city && !skipCityNames.has(value.city)) parts.push(value.city)
  if (value.district) parts.push(value.district)
  return parts.filter(Boolean).join(' / ')
}
