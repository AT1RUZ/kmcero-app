/** Payload mínimo de un evento SSE del push-gateway. */
export type SsePushEvent = {
  id?: string;
  type?: string;
  title?: string;
  message?: string;
  topic?: string;
  createdAt?: string | number;
  /** Epoch ms del productor (score ZSET); preferido para `since`. */
  timestamp?: number;
  /** `true` cuando el gateway reenvía backlog al reconectar con `since`. */
  replay?: boolean;
  /** Datos de negocio (orderId, link, …) del productor Next. */
  data?: unknown;
};
