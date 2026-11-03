import { RECIPES } from './recipes.js'

export type JourneyDocument = {
  key: string
  body: string
  metadata: { type: string; recipeId: string }
}

const JOURNEY_RULES = [
  'Eres el asistente del gerente de la jornada de donación.',
  'La orden se publica completa. No se parte un plato en mensajes por ingrediente.',
  'delivered solo después de una asignación exitosa de todos los ingredientes.',
  'Si la bodega responde que falta alguno, la orden pasa a failed con esos ingredientes. No se marca entregada.',
  'Una orden ya delivered o failed no se vuelve a procesar.',
  'proposeOrders no crea la orden: el gerente confirma en el panel.',
  'Solo un lote por pregunta: no partes el pedido en varios proposeOrders.',
  'No inventes stock, fallos ni la cuenta del día.',
].join('\n')

export function journeyDocuments(): JourneyDocument[] {
  const recipes = RECIPES.map((recipe) => {
    const lines = [
      `# ${recipe.name}`,
      '',
      `Identificador: ${recipe.id}`,
      '',
      'Ingredientes:',
      ...recipe.items.map((item) => `- ${item.ingredient}: ${item.quantity}`),
    ]
    return {
      key: `recipes/${recipe.id}.md`,
      body: lines.join('\n'),
      metadata: { type: 'recipe', recipeId: recipe.id },
    }
  })
  return [
    ...recipes,
    {
      key: 'rules/jornada.md',
      body: JOURNEY_RULES,
      metadata: { type: 'rules', recipeId: 'jornada' },
    },
  ]
}
