import { describe, expect, it } from 'vitest'
import { createOrdersSchema } from '../../../../src/presentation/api/schemas/create-orders.schema.js'

describe('createOrdersSchema', () => {
  it('acepta una cantidad entre 1 y 1000', () => {
    expect(createOrdersSchema.validate({ count: 5 }, { abortEarly: false }).error).toBeUndefined()
    expect(createOrdersSchema.validate({ count: 1000 }, { abortEarly: false }).error).toBeUndefined()
  })

  it('rechaza cero, decimales y más de 1000', () => {
    expect(createOrdersSchema.validate({ count: 0 }).error).toBeDefined()
    expect(createOrdersSchema.validate({ count: 1.5 }).error).toBeDefined()
    expect(createOrdersSchema.validate({ count: 1001 }).error).toBeDefined()
  })
})
