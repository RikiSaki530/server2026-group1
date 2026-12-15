import type { Dashboard } from '../../shared/types'

type Device = Dashboard['devices'][number]

export interface EnvironmentCsvTable {
  headers: string[]
  rows: (string | number)[][]
  filename: string
}

export type OutdoorTemperaturePoint = {
  timestamp: number
  temperature: number
}

function getJstDateKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  // 'sv-SE' ロケールは YYYY-MM-DD 形式を返す
  return date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

function formatJstDateTime(value?: string | null): string {
  if (!value) return ''
  return new Date(value).toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Tokyo'
  })
}

function roundNumber(value?: number | null, digits = 1): number | '' {
  return value == null ? '' : Number(value.toFixed(digits))
}

export function formatEnvironmentTrendForCsv(
  visibleDevices: Device[],
  period: string,
  range?: { start: string; end: string }
): EnvironmentCsvTable {
  const today = getJstDateKey(new Date())

  const validRecords = visibleDevices
    .flatMap(device =>
      device.history
        .filter(p => {
          // 値が存在しない空欄レコードを除外
          const hasValue = p.temperature !== null || p.humidity !== null || p.illumination !== null
          if (!hasValue) return false

          // 1d（1日）選択時は、日本時間の当日（00:00:00 〜 23:59:59）のデータのみに絞り込む
          if (!range && period === '1d') {
            return getJstDateKey(p.timestamp) === today
          }

          return true
        })
        .map(p => ({ ...p, deviceName: device.name }))
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))

  const headers = ['時刻(JST)', 'デバイス', '温度(°C)', '湿度(%)', '照度(lx)']

  const rows = validRecords.map(record => [
    formatJstDateTime(record.timestamp),
    record.deviceName,
    roundNumber(record.temperature, 1),
    roundNumber(record.humidity, 1),
    roundNumber(record.illumination, 0)
  ])

  return {
    headers,
    rows,
    filename: range ? `environment_${range.start}_${range.end}.csv` : `environment_${period}_${today}.csv`
  }
}

export function attachOutdoorTemperatureToExportRows(
  rawRows: unknown[][],
  outdoorTemperatures?: OutdoorTemperaturePoint[],
  includeOutdoor = true
): { headers: string[]; rows: unknown[][] } {
  const baseHeaders = ['時刻(JST)', 'デバイス', '温度(°C)', '湿度(%)', '照度(lx)']

  if (!includeOutdoor || !outdoorTemperatures?.length) {
    return { headers: baseHeaders, rows: rawRows }
  }

  // "YYYY/MM/DD HH" をキーにして外気温をマップ化
  const outdoorByHourKey = new Map<string, number>()
  for (const point of outdoorTemperatures) {
    // formatJstDateTime は "YYYY/MM/DD HH:MM:SS" を返すため先頭13文字 ("YYYY/MM/DD HH") で時間単位を一致させる
    const hourKey = formatJstDateTime(new Date(point.timestamp).toISOString()).slice(0, 13)
    outdoorByHourKey.set(hourKey, point.temperature)
  }

  const mergedRows = rawRows.map(row => {
    const timeStr = String(row[0] ?? '')
    const hourKey = timeStr.slice(0, 13)
    const outdoorTemp = outdoorByHourKey.get(hourKey)
    return [...row, outdoorTemp ?? '']
  })

  return {
    headers: [...baseHeaders, '外気温(°C)'],
    rows: mergedRows
  }
}