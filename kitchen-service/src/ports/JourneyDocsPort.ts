export type JourneyDocHit = {
  text: string
}

export interface JourneyDocsPort {
  search(query: string): Promise<JourneyDocHit[]>
}
