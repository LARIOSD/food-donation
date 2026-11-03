import { describe, expect, it } from 'vitest'
import { orderIdRequestSchema } from '../../../../src/presentation/api/schemas/order-id.schema.js'

describe('orderIdRequestSchema', () => {
  it('acepta un id no vacío', () => {
    const { error, value } = orderIdRequestSchema.params.validate(
      { id: 'ord_123' },
      { abortEarly: false, stripUnknown: true },
    )
    expect(error).toBeUndefined()
    expect(value).toEqual({ id: 'ord_123' })
  })

  it('rechaza un id vacío o solo espacios', () => {
    expect(orderIdRequestSchema.params.validate({ id: '' }).error).toBeDefined()
    expect(orderIdRequestSchema.params.validate({ id: '   ' }).error).toBeDefined()
  })
})
