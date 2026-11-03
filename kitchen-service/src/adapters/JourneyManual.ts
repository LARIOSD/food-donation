import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { BedrockAgentClient, StartIngestionJobCommand } from '@aws-sdk/client-bedrock-agent'
import { CONFIG } from '../config.js'
import { journeyDocuments } from '../domain/journeyDocuments.js'
import { ConfigError, IntegrationError, logError } from '../errors.js'

export async function uploadManual(): Promise<{ uploaded: number }> {
  if (!CONFIG.manualBucket) throw new ConfigError('MANUAL_BUCKET no configurada', { name: 'MANUAL_BUCKET' })
  const s3 = new S3Client({ region: CONFIG.region })
  const documents = journeyDocuments()
  for (const document of documents) {
    await s3.send(new PutObjectCommand({
      Bucket: CONFIG.manualBucket,
      Key: document.key,
      Body: document.body,
      ContentType: 'text/markdown; charset=utf-8',
    }))
    await s3.send(new PutObjectCommand({
      Bucket: CONFIG.manualBucket,
      Key: `${document.key}.metadata.json`,
      Body: JSON.stringify({ metadataAttributes: document.metadata }),
      ContentType: 'application/json',
    }))
  }
  return { uploaded: documents.length }
}

export async function startIngestion(): Promise<{ started: boolean }> {
  if (!CONFIG.knowledgeBaseId || !CONFIG.journeyDataSourceId) {
    throw new ConfigError('Falta la Knowledge Base o el data source', { name: 'JOURNEY_DATA_SOURCE_ID' })
  }
  const client = new BedrockAgentClient({ region: CONFIG.region })
  try {
    await client.send(new StartIngestionJobCommand({
      knowledgeBaseId: CONFIG.knowledgeBaseId,
      dataSourceId: CONFIG.journeyDataSourceId,
    }))
    return { started: true }
  } catch (error: unknown) {
    if (isNamed(error, 'ConflictException')) return { started: false }
    logError(error)
    throw new IntegrationError('No se pudo iniciar la ingesta del manual')
  }
}

function isNamed(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === name
}
