import { describe, expect, it } from 'vitest'
import { buildSystemLogPath } from './system-logs'

describe('system log query', () => {
  it('serializes filters and offset pagination', () => {
    expect(buildSystemLogPath({ source: 'ADMIN_WEB', level: 'ERROR', page: 2, pageSize: 20 }))
      .toBe('/admin/system-logs?page=2&pageSize=20&source=ADMIN_WEB&level=ERROR')
  })

  it('searches by a complete request ID', () => {
    expect(buildSystemLogPath({ requestId: ' req:123 ', page: 1, pageSize: 20 }))
      .toBe('/admin/system-logs?page=1&pageSize=20&requestId=req%3A123')
  })
})
