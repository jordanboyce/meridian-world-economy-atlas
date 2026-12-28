export interface LiveNewsParams {
  iso3?: string;
  name?: string;
  chokepoint?: string;
  topic?: string;
}

export function getLiveNews(params: LiveNewsParams): Promise<unknown>;
