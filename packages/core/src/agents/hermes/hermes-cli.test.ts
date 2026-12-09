import { describe, expect, it } from 'vitest'
import { hermesOffered } from './hermes-cli'

describe('Hermes catalog', () => {
  it('offers OpenRouter’s free models only, keeping the user’s own endpoints', () => {
    const catalog = {
      models: [
        { id: 'openrouter:paid/model', label: 'Paid', description: null, efforts: [], isDefault: false },
        { id: 'openrouter:nvidia/nemotron-3.5-lightning:free', label: 'Free', description: null, efforts: [], isDefault: false },
        { id: 'openrouter:openrouter/free', label: 'Free router', description: null, efforts: [], isDefault: false },
        { id: 'custom:magpie:auto/deepseek-v4.1-flash', label: 'Magpie', description: null, efforts: ['high'], isDefault: true }
      ]
    }
    expect(hermesOffered(catalog)?.models.map((model) => model.id)).toEqual([
      'openrouter:nvidia/nemotron-3.5-lightning:free',
      'openrouter:openrouter/free',
      'custom:magpie:auto/deepseek-v4.1-flash'
    ])
    expect(hermesOffered(null)).toBeNull()
  })
})
