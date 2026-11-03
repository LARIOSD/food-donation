import { describe, expect, it } from 'vitest'
import { assistantSchema } from '../../../../src/presentation/api/schemas/assistant.schema.js'

describe('assistantSchema analyticsInsights', () => {
  it('acepta analyticsInsights con rango válido', () => {
    const result = assistantSchema.validate({
      analyticsInsights: {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-07T23:59:59.999Z',
      },
    }, { abortEarly: false, stripUnknown: true })
    expect(result.error).toBeUndefined()
  })

  it('rechaza analyticsInsights junto con report', () => {
    const result = assistantSchema.validate({
      report: true,
      analyticsInsights: {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-01-07T23:59:59.999Z',
      },
    }, { abortEarly: false, stripUnknown: true })
    expect(result.error).toBeDefined()
  })

  it('rechaza un rango mayor a 90 días', () => {
    const result = assistantSchema.validate({
      analyticsInsights: {
        from: '2024-01-01T00:00:00.000Z',
        to: '2024-06-01T00:00:00.000Z',
      },
    }, { abortEarly: false, stripUnknown: true })
    expect(result.error).toBeDefined()
  })
})
