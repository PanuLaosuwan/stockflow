/** Public API types only. Never import database clients or secrets here. */
export interface HealthResponse {
  status: 'ok';
  service: 'stockflow-api';
}

export interface ReadinessResponse extends HealthResponse {
  database: 'ok';
}
