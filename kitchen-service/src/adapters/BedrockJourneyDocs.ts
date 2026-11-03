import { BedrockAgentRuntimeClient, RetrieveCommand } from '@aws-sdk/client-bedrock-agent-runtime'
import { injectable } from 'tsyringe'
import { CONFIG } from '../config.js'
import { ConfigError, IntegrationError, logError } from '../errors.js'
import type { JourneyDocHit, JourneyDocsPort } from '../ports/JourneyDocsPort.js'

@injectable()
export class BedrockJourneyDocs implements JourneyDocsPort {
  private readonly runtime = new BedrockAgentRuntimeClient({ region: CONFIG.region })

  async search(query: string): Promise<JourneyDocHit[]> {
    if (!CONFIG.knowledgeBaseId) {
      throw new ConfigError('JOURNEY_KNOWLEDGE_BASE_ID no configurada', { name: 'JOURNEY_KNOWLEDGE_BASE_ID' })
    }
    try {
      const result = await this.runtime.send(new RetrieveCommand({
        knowledgeBaseId: CONFIG.knowledgeBaseId,
        retrievalQuery: { text: query },
      }))
      return (result.retrievalResults ?? []).flatMap((hit) => {
        const text = hit.content?.text
        return typeof text === 'string' && text.length > 0 ? [{ text }] : []
      })
    } catch (error: unknown) {
      if (error instanceof ConfigError || error instanceof IntegrationError) throw error
      logError(error, { name: 'Retrieve' })
      throw new IntegrationError('No se pudo consultar el manual')
    }
  }
}
