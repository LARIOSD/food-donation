import { startIngestion, uploadManual } from '../../adapters/JourneyManual.js'

type S3CreatedEvent = {
  Records?: Array<{ s3?: { bucket?: { name?: string }; object?: { key?: string } } }>
}

export async function handler(event: S3CreatedEvent): Promise<{ uploaded?: number; started?: boolean }> {
  if (event.Records && event.Records.length > 0) return startIngestion()
  const uploaded = await uploadManual()
  const ingestion = await startIngestion()
  return { ...uploaded, ...ingestion }
}
